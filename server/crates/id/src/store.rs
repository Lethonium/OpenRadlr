//! Accounts, sessions, passkeys, linked riders and their backups in SQLite.
//!
//! Session ids are stored as SHA-256 hashes and email codes as HMACs (see
//! [`crate::email`]), so the file holds nothing that signs anyone in. Deleting
//! an account deletes everything stored for it (foreign keys with cascade).

use crate::webauthn::Credential;
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest as _, Sha256};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};

/// Removes the heart rate from a ride record, of the ride and of each split; true if there was any.
/// Backups keep these fields only with the rider's consent.
fn remove_heart_rate(ride: &mut serde_json::Value) -> bool {
    let Some(ride) = ride.as_object_mut() else { return false };
    let mut removed = ride.remove("avgHeartRate").is_some();
    if let Some(splits) = ride.get_mut("splits").and_then(serde_json::Value::as_array_mut) {
        for split in splits.iter_mut().filter_map(serde_json::Value::as_object_mut) {
            removed |= split.remove("avgHeartRate").is_some();
        }
    }
    removed
}

const SCHEMA: &str = "
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    created_s INTEGER NOT NULL
);
DROP TABLE IF EXISTS email_codes;
CREATE TABLE IF NOT EXISTS sign_in_codes (
    email TEXT NOT NULL,
    code_mac BLOB NOT NULL,
    expires_s INTEGER NOT NULL,
    attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sign_in_codes_email ON sign_in_codes (email);
CREATE TABLE IF NOT EXISTS sessions (
    id_hash BLOB PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_s INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS passkeys (
    credential_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    public_key BLOB NOT NULL,
    sign_count INTEGER NOT NULL,
    name TEXT NOT NULL,
    created_s INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS riders (
    rider_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL,
    name TEXT NOT NULL,
    linked_s INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS snapshots (
    rider_id TEXT PRIMARY KEY REFERENCES riders(rider_id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    updated_s INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rides (
    rider_id TEXT NOT NULL REFERENCES riders(rider_id) ON DELETE CASCADE,
    ride_id TEXT NOT NULL,
    body TEXT NOT NULL,
    stored_s INTEGER NOT NULL,
    PRIMARY KEY (rider_id, ride_id)
);
CREATE TABLE IF NOT EXISTS deleted_rides (
    rider_id TEXT NOT NULL REFERENCES riders(rider_id) ON DELETE CASCADE,
    ride_id TEXT NOT NULL,
    deleted_s INTEGER NOT NULL,
    PRIMARY KEY (rider_id, ride_id)
);
CREATE TABLE IF NOT EXISTS api_tokens (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash BLOB NOT NULL UNIQUE,
    prefix TEXT NOT NULL,
    scopes TEXT NOT NULL,
    created_s INTEGER NOT NULL,
    last_used_s INTEGER
);
CREATE INDEX IF NOT EXISTS api_tokens_account ON api_tokens (account_id);
CREATE TABLE IF NOT EXISTS workouts (
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    workout_id TEXT NOT NULL,
    xml TEXT,
    at INTEGER NOT NULL,
    updated_s INTEGER NOT NULL,
    hash BLOB,
    PRIMARY KEY (account_id, workout_id)
);
CREATE INDEX IF NOT EXISTS workouts_account ON workouts (account_id);
";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Account {
    pub id: String,
    pub email: String,
    pub created_s: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmailCode {
    pub code_mac: Vec<u8>,
    pub expires_s: i64,
    pub attempts: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PasskeyInfo {
    pub id: String,
    pub name: String,
    pub created_s: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RiderInfo {
    pub rider_id: String,
    pub name: String,
    pub linked_s: i64,
    pub rides: u32,
    /// When the snapshot was last replaced; `None` before the first backup.
    pub snapshot_s: Option<i64>,
    /// Whether the rider consented to backing up their heart rate.
    pub heart_rate: bool,
}

/// A stored ride of one of the account's riders, as uploaded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountRide {
    pub rider_id: String,
    pub ride_id: String,
    pub body: String,
    pub stored_s: i64,
}

/// A workout in an account's library; `xml` is `None` for a tombstone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkoutRecord {
    pub id: String,
    pub at: i64,
    pub updated_s: i64,
    pub xml: Option<String>,
    pub hash: Option<Vec<u8>>,
}

/// A workout's metadata, without its ZWO.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkoutMeta {
    pub id: String,
    pub at: i64,
    pub updated_s: i64,
    pub hash: Option<Vec<u8>>,
}

/// One write to an account's workout library.
#[derive(Debug, Clone, Copy)]
pub struct WorkoutChange<'a> {
    pub id: &'a str,
    pub xml: Option<&'a str>,
    pub hash: Option<&'a [u8]>,
    pub at: i64,
    pub updated_s: i64,
}

/// What storing a workout did: wrote it, kept the newer existing copy, or was full.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WorkoutPut {
    Stored(WorkoutRecord),
    Unchanged(WorkoutRecord),
    Full(&'static str),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApiToken {
    pub id: String,
    pub name: String,
    pub prefix: String,
    /// Canonical, space-separated scope names.
    pub scopes: String,
    pub created_s: i64,
    pub last_used_s: Option<i64>,
}

#[derive(Debug)]
pub struct StoreError(pub rusqlite::Error);

impl std::fmt::Display for StoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "account store: {}", self.0)
    }
}

impl std::error::Error for StoreError {}

impl From<rusqlite::Error> for StoreError {
    fn from(error: rusqlite::Error) -> Self {
        Self(error)
    }
}

pub type Result<T> = std::result::Result<T, StoreError>;

/// Codes kept per address at once.
pub const MAX_CODES: u32 = 5;

fn account_bytes(db: &Connection, account_id: &str) -> Result<u64> {
    let bytes: i64 = db.query_row(
        "SELECT
           COALESCE((SELECT SUM(length(x.body)) FROM rides x JOIN riders r ON r.rider_id = x.rider_id WHERE r.account_id = ?1), 0)
         + COALESCE((SELECT SUM(length(x.body)) FROM snapshots x JOIN riders r ON r.rider_id = x.rider_id WHERE r.account_id = ?1), 0)
         + COALESCE((SELECT SUM(length(CAST(xml AS BLOB))) FROM workouts WHERE account_id = ?1), 0)",
        [account_id],
        |row| row.get(0),
    )?;
    Ok(u64::try_from(bytes).unwrap_or(0))
}

fn session_hash(session_id: &str) -> Vec<u8> {
    Sha256::digest(session_id.as_bytes()).to_vec()
}

fn token_hash(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// A bearer token's `last_used_s` is written at most once per this many seconds.
pub const TOKEN_TOUCH_SECONDS: i64 = 60;

pub struct Store {
    db: Mutex<Connection>,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Self::with(Connection::open(path)?)
    }

    pub fn in_memory() -> Result<Self> {
        Self::with(Connection::open_in_memory()?)
    }

    fn with(db: Connection) -> Result<Self> {
        db.execute_batch(SCHEMA)?;
        let mut store = Self { db: Mutex::new(db) };
        store.migrate()?;
        Ok(store)
    }

    /// Brings a file from an older version up to date, once (tracked in `user_version`).
    fn migrate(&mut self) -> Result<()> {
        let db = self.db.get_mut().unwrap_or_else(std::sync::PoisonError::into_inner);
        let version: i64 = db.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version < 1 {
            // Version 1: heart rate is health data and is no longer kept in backups.
            let tx = db.transaction()?;
            let rides: Vec<(String, String, String)> = tx
                .prepare("SELECT rider_id, ride_id, body FROM rides")?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
                .collect::<rusqlite::Result<_>>()?;
            for (rider_id, ride_id, body) in rides {
                let Ok(mut ride) = serde_json::from_str(&body) else {
                    continue;
                };
                if remove_heart_rate(&mut ride) {
                    tx.execute(
                        "UPDATE rides SET body = ?3 WHERE rider_id = ?1 AND ride_id = ?2",
                        params![rider_id, ride_id, ride.to_string()],
                    )?;
                }
            }
            tx.execute_batch("PRAGMA user_version = 1")?;
            tx.commit()?;
        }
        if version < 2 {
            // Version 2: a rider may consent to backing up their heart rate (when, to which wording).
            db.execute_batch(
                "BEGIN;
                 ALTER TABLE riders ADD COLUMN heart_rate_s INTEGER;
                 ALTER TABLE riders ADD COLUMN heart_rate_terms TEXT;
                 PRAGMA user_version = 2;
                 COMMIT;",
            )?;
        }
        if version < 3 {
            // Workout average and maximum are outside the ride and split consent.
            db.execute_batch(
                "BEGIN;
                 UPDATE rides SET body = json_remove(body, '$.hr')
                 WHERE CASE WHEN json_valid(body) THEN json_type(body, '$.hr') IS NOT NULL ELSE 0 END;
                 PRAGMA user_version = 3;
                 COMMIT;",
            )?;
        }
        if version < 4 {
            // Version 4: custom workouts become an account-level library (ADR 0060).
            db.execute_batch(
                "BEGIN;
                 CREATE TABLE IF NOT EXISTS workouts (
                     account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                     workout_id TEXT NOT NULL,
                     xml TEXT,
                     at INTEGER NOT NULL,
                     updated_s INTEGER NOT NULL,
                     hash BLOB,
                     PRIMARY KEY (account_id, workout_id)
                 );
                 CREATE INDEX IF NOT EXISTS workouts_account ON workouts (account_id);
                 PRAGMA user_version = 4;
                 COMMIT;",
            )?;
        }
        Ok(())
    }

    // --- consent to back up heart rate (health data, Art. 9 GDPR) ---

    /// When the rider consented and to which wording, or `None` without consent.
    #[cfg(test)]
    fn heart_rate_consent(&self, rider_id: &str) -> Result<Option<(i64, String)>> {
        Ok(self
            .db()
            .query_row(
                "SELECT heart_rate_s, heart_rate_terms FROM riders WHERE rider_id = ?1 AND heart_rate_s IS NOT NULL",
                [rider_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?)
    }

    pub fn allow_heart_rate(&self, rider_id: &str, terms: &str, now_s: i64) -> Result<()> {
        self.db().execute(
            "UPDATE riders SET heart_rate_s = ?2, heart_rate_terms = ?3 WHERE rider_id = ?1",
            params![rider_id, now_s, terms],
        )?;
        Ok(())
    }

    /// Withdraws the consent and, in the same step, deletes the heart rate from the rider's stored rides.
    pub fn withdraw_heart_rate(&self, rider_id: &str) -> Result<()> {
        let mut db = self.db();
        let tx = db.transaction()?;
        tx.execute(
            "UPDATE riders SET heart_rate_s = NULL, heart_rate_terms = NULL WHERE rider_id = ?1",
            [rider_id],
        )?;
        let rides: Vec<(String, String)> = tx
            .prepare("SELECT ride_id, body FROM rides WHERE rider_id = ?1")?
            .query_map([rider_id], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        for (ride_id, body) in rides {
            let Ok(mut ride) = serde_json::from_str(&body) else {
                continue;
            };
            if remove_heart_rate(&mut ride) {
                tx.execute(
                    "UPDATE rides SET body = ?3 WHERE rider_id = ?1 AND ride_id = ?2",
                    params![rider_id, ride_id, ride.to_string()],
                )?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        // A panic while holding the lock leaves SQLite consistent (each call is one statement
        // or one transaction), so the poisoned guard is still safe to use.
        self.db.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    // --- accounts ---

    pub fn account_by_email(&self, email: &str) -> Result<Option<Account>> {
        Ok(self
            .db()
            .query_row(
                "SELECT id, email, created_s FROM accounts WHERE email = ?1",
                [email],
                |row| {
                    Ok(Account {
                        id: row.get(0)?,
                        email: row.get(1)?,
                        created_s: row.get(2)?,
                    })
                },
            )
            .optional()?)
    }

    pub fn account(&self, id: &str) -> Result<Option<Account>> {
        Ok(self
            .db()
            .query_row("SELECT id, email, created_s FROM accounts WHERE id = ?1", [id], |row| {
                Ok(Account {
                    id: row.get(0)?,
                    email: row.get(1)?,
                    created_s: row.get(2)?,
                })
            })
            .optional()?)
    }

    pub fn create_account(&self, id: &str, email: &str, now_s: i64) -> Result<Account> {
        self.db().execute(
            "INSERT INTO accounts (id, email, created_s) VALUES (?1, ?2, ?3)",
            params![id, email, now_s],
        )?;
        Ok(Account {
            id: id.to_owned(),
            email: email.to_owned(),
            created_s: now_s,
        })
    }

    /// Deletes the account with its sessions, passkeys, riders and backups.
    pub fn delete_account(&self, id: &str) -> Result<()> {
        self.db().execute("DELETE FROM accounts WHERE id = ?1", [id])?;
        Ok(())
    }

    // --- email codes ---

    /// Adds a code for `email`. Earlier ones stay valid (a stranger asking for codes can't
    /// void the rider's), but only the newest [`MAX_CODES`] are kept.
    pub fn put_code(&self, email: &str, code_mac: &[u8], expires_s: i64) -> Result<()> {
        let db = self.db();
        db.execute(
            "INSERT INTO sign_in_codes (email, code_mac, expires_s, attempts) VALUES (?1, ?2, ?3, 0)",
            params![email, code_mac, expires_s],
        )?;
        db.execute(
            "DELETE FROM sign_in_codes WHERE email = ?1 AND rowid NOT IN
               (SELECT rowid FROM sign_in_codes WHERE email = ?1 ORDER BY rowid DESC LIMIT ?2)",
            params![email, MAX_CODES],
        )?;
        Ok(())
    }

    /// Every code stored for `email`, expired ones included.
    pub fn codes(&self, email: &str) -> Result<Vec<EmailCode>> {
        let db = self.db();
        let mut statement =
            db.prepare("SELECT code_mac, expires_s, attempts FROM sign_in_codes WHERE email = ?1 ORDER BY rowid")?;
        let rows = statement.query_map([email], |row| {
            Ok(EmailCode {
                code_mac: row.get(0)?,
                expires_s: row.get(1)?,
                attempts: row.get(2)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Counts a wrong code against every code of `email`; codes out of tries are dropped.
    pub fn count_failed_code(&self, email: &str, max_attempts: u32) -> Result<()> {
        let db = self.db();
        db.execute(
            "UPDATE sign_in_codes SET attempts = attempts + 1 WHERE email = ?1",
            [email],
        )?;
        db.execute(
            "DELETE FROM sign_in_codes WHERE email = ?1 AND attempts >= ?2",
            params![email, max_attempts],
        )?;
        Ok(())
    }

    pub fn delete_codes(&self, email: &str) -> Result<()> {
        self.db()
            .execute("DELETE FROM sign_in_codes WHERE email = ?1", [email])?;
        Ok(())
    }

    // --- sessions ---

    pub fn create_session(&self, session_id: &str, account_id: &str, expires_s: i64) -> Result<()> {
        self.db().execute(
            "INSERT INTO sessions (id_hash, account_id, expires_s) VALUES (?1, ?2, ?3)",
            params![session_hash(session_id), account_id, expires_s],
        )?;
        Ok(())
    }

    /// The account a live session belongs to.
    pub fn session_account(&self, session_id: &str, now_s: i64) -> Result<Option<Account>> {
        Ok(self
            .db()
            .query_row(
                "SELECT a.id, a.email, a.created_s FROM sessions s JOIN accounts a ON a.id = s.account_id
                 WHERE s.id_hash = ?1 AND s.expires_s > ?2",
                params![session_hash(session_id), now_s],
                |row| {
                    Ok(Account {
                        id: row.get(0)?,
                        email: row.get(1)?,
                        created_s: row.get(2)?,
                    })
                },
            )
            .optional()?)
    }

    pub fn delete_session(&self, session_id: &str) -> Result<()> {
        self.db()
            .execute("DELETE FROM sessions WHERE id_hash = ?1", [session_hash(session_id)])?;
        Ok(())
    }

    /// Drops expired sessions and codes.
    pub fn prune(&self, now_s: i64) -> Result<()> {
        let db = self.db();
        db.execute("DELETE FROM sessions WHERE expires_s <= ?1", [now_s])?;
        db.execute("DELETE FROM sign_in_codes WHERE expires_s <= ?1", [now_s])?;
        Ok(())
    }

    // --- API tokens ---

    /// Stores a new token unless the account already has `max` tokens; checked and inserted
    /// under one lock. Only the hash and display prefix are kept, never the plaintext.
    #[allow(clippy::too_many_arguments)]
    pub fn create_token(
        &self,
        id: &str,
        account_id: &str,
        name: &str,
        token: &str,
        prefix: &str,
        scopes: &str,
        now_s: i64,
        max: usize,
    ) -> Result<bool> {
        let db = self.db();
        let count: i64 = db.query_row(
            "SELECT COUNT(*) FROM api_tokens WHERE account_id = ?1",
            [account_id],
            |row| row.get(0),
        )?;
        if count as usize >= max {
            return Ok(false);
        }
        db.execute(
            "INSERT INTO api_tokens (id, account_id, name, token_hash, prefix, scopes, created_s, last_used_s)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL)",
            params![id, account_id, name, token_hash(token), prefix, scopes, now_s],
        )?;
        Ok(true)
    }

    /// The account's tokens, newest first, without their hashes or plaintext.
    pub fn tokens(&self, account_id: &str) -> Result<Vec<ApiToken>> {
        let db = self.db();
        let mut statement = db.prepare(
            "SELECT id, name, prefix, scopes, created_s, last_used_s
             FROM api_tokens WHERE account_id = ?1 ORDER BY created_s DESC, id",
        )?;
        let rows = statement.query_map([account_id], |row| {
            Ok(ApiToken {
                id: row.get(0)?,
                name: row.get(1)?,
                prefix: row.get(2)?,
                scopes: row.get(3)?,
                created_s: row.get(4)?,
                last_used_s: row.get(5)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Removes one of the account's tokens; false if it has no such token. Deleting a token
    /// that is already gone is not an error.
    pub fn revoke_token(&self, account_id: &str, id: &str) -> Result<bool> {
        Ok(self.db().execute(
            "DELETE FROM api_tokens WHERE account_id = ?1 AND id = ?2",
            params![account_id, id],
        )? > 0)
    }

    /// The account, scopes and id of a live token, updating `last_used_s` at most once per
    /// [`TOKEN_TOUCH_SECONDS`]. `None` for an unknown or revoked token.
    pub fn authenticate_token(&self, token: &str, now_s: i64) -> Result<Option<(Account, String, String)>> {
        let db = self.db();
        let hash = token_hash(token);
        let found = db
            .query_row(
                "SELECT a.id, a.email, a.created_s, t.scopes, t.id
                 FROM api_tokens t JOIN accounts a ON a.id = t.account_id
                 WHERE t.token_hash = ?1",
                [&hash],
                |row| {
                    Ok((
                        Account {
                            id: row.get(0)?,
                            email: row.get(1)?,
                            created_s: row.get(2)?,
                        },
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                    ))
                },
            )
            .optional()?;
        if found.is_some() {
            db.execute(
                "UPDATE api_tokens SET last_used_s = ?2
                 WHERE token_hash = ?1 AND (last_used_s IS NULL OR last_used_s <= ?2 - ?3)",
                params![&hash, now_s, TOKEN_TOUCH_SECONDS],
            )?;
        }
        Ok(found)
    }

    // --- passkeys ---

    pub fn add_passkey(&self, account_id: &str, credential: &Credential, name: &str, now_s: i64) -> Result<()> {
        self.db().execute(
            "INSERT INTO passkeys (credential_id, account_id, public_key, sign_count, name, created_s)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                credential.id,
                account_id,
                credential.public_key,
                credential.sign_count,
                name,
                now_s
            ],
        )?;
        Ok(())
    }

    /// A passkey and the account it signs in to.
    pub fn passkey(&self, credential_id: &str) -> Result<Option<(String, Credential)>> {
        Ok(self
            .db()
            .query_row(
                "SELECT account_id, credential_id, public_key, sign_count FROM passkeys WHERE credential_id = ?1",
                [credential_id],
                |row| {
                    Ok((
                        row.get(0)?,
                        Credential {
                            id: row.get(1)?,
                            public_key: row.get(2)?,
                            sign_count: row.get(3)?,
                        },
                    ))
                },
            )
            .optional()?)
    }

    pub fn set_sign_count(&self, credential_id: &str, sign_count: u32) -> Result<()> {
        self.db().execute(
            "UPDATE passkeys SET sign_count = ?2 WHERE credential_id = ?1",
            params![credential_id, sign_count],
        )?;
        Ok(())
    }

    pub fn passkeys(&self, account_id: &str) -> Result<Vec<PasskeyInfo>> {
        let db = self.db();
        let mut statement =
            db.prepare("SELECT credential_id, name, created_s FROM passkeys WHERE account_id = ?1 ORDER BY created_s")?;
        let rows = statement.query_map([account_id], |row| {
            Ok(PasskeyInfo {
                id: row.get(0)?,
                name: row.get(1)?,
                created_s: row.get(2)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Removes one of the account's passkeys; false if it has no such passkey.
    pub fn delete_passkey(&self, account_id: &str, credential_id: &str) -> Result<bool> {
        Ok(self.db().execute(
            "DELETE FROM passkeys WHERE account_id = ?1 AND credential_id = ?2",
            params![account_id, credential_id],
        )? > 0)
    }

    // --- riders and backups ---

    /// Links a rider key to the account. A key linked to another account moves here
    /// with its backups: whoever holds the key decides where it belongs.
    pub fn link_rider(&self, account_id: &str, rider_id: &str, public_key: &str, name: &str, now_s: i64) -> Result<()> {
        self.db().execute(
            "INSERT INTO riders (rider_id, account_id, public_key, name, linked_s) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT (rider_id) DO UPDATE SET account_id = ?2, name = ?4, linked_s = ?5",
            params![rider_id, account_id, public_key, name, now_s],
        )?;
        Ok(())
    }

    pub fn rider_belongs_to(&self, account_id: &str, rider_id: &str) -> Result<bool> {
        Ok(self
            .db()
            .query_row(
                "SELECT 1 FROM riders WHERE rider_id = ?1 AND account_id = ?2",
                params![rider_id, account_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some())
    }

    pub fn riders(&self, account_id: &str) -> Result<Vec<RiderInfo>> {
        let db = self.db();
        let mut statement = db.prepare(
            "SELECT r.rider_id, r.name, r.linked_s,
                    (SELECT COUNT(*) FROM rides WHERE rides.rider_id = r.rider_id),
                    (SELECT updated_s FROM snapshots WHERE snapshots.rider_id = r.rider_id),
                    r.heart_rate_s IS NOT NULL
             FROM riders r WHERE r.account_id = ?1 ORDER BY r.linked_s",
        )?;
        let rows = statement.query_map([account_id], |row| {
            Ok(RiderInfo {
                rider_id: row.get(0)?,
                name: row.get(1)?,
                linked_s: row.get(2)?,
                rides: row.get(3)?,
                snapshot_s: row.get(4)?,
                heart_rate: row.get(5)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn put_snapshot(&self, rider_id: &str, body: &str, now_s: i64) -> Result<()> {
        self.db().execute(
            "INSERT OR REPLACE INTO snapshots (rider_id, body, updated_s) VALUES (?1, ?2, ?3)",
            params![rider_id, body, now_s],
        )?;
        Ok(())
    }

    pub fn snapshot(&self, rider_id: &str) -> Result<Option<String>> {
        Ok(self
            .db()
            .query_row("SELECT body FROM snapshots WHERE rider_id = ?1", [rider_id], |row| {
                row.get(0)
            })
            .optional()?)
    }

    pub fn ride_ids(&self, rider_id: &str) -> Result<Vec<String>> {
        let db = self.db();
        let mut statement = db.prepare("SELECT ride_id FROM rides WHERE rider_id = ?1 ORDER BY ride_id")?;
        let rows = statement.query_map([rider_id], |row| row.get(0))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn ride_count(&self, rider_id: &str) -> Result<u32> {
        Ok(self
            .db()
            .query_row("SELECT COUNT(*) FROM rides WHERE rider_id = ?1", [rider_id], |row| {
                row.get(0)
            })?)
    }

    /// Bytes the account's backups take: every snapshot and ride of its riders.
    pub fn account_bytes(&self, account_id: &str) -> Result<u64> {
        account_bytes(&self.db(), account_id)
    }

    /// Bytes a rider's backups take (its snapshot and rides).
    pub fn rider_bytes(&self, rider_id: &str) -> Result<u64> {
        let bytes: i64 = self.db().query_row(
            "SELECT COALESCE((SELECT SUM(length(body)) FROM rides WHERE rider_id = ?1), 0)
                  + COALESCE((SELECT length(body) FROM snapshots WHERE rider_id = ?1), 0)",
            [rider_id],
            |row| row.get(0),
        )?;
        Ok(u64::try_from(bytes).unwrap_or(0))
    }

    /// Stores a ride unless the account would go over `quota` bytes; checked and written under
    /// one lock, so parallel uploads can't both slip under the limit. False when refused.
    pub fn put_ride_within(
        &self,
        account_id: &str,
        rider_id: &str,
        ride_id: &str,
        mut body: serde_json::Value,
        now_s: i64,
        quota: u64,
    ) -> Result<bool> {
        let db = self.db();
        // Check under the write lock so a concurrent withdrawal cannot finish between
        // checking consent and storing the ride. A concurrent delete also wins.
        let (consent, deleted): (bool, bool) = db.query_row(
            "SELECT heart_rate_s IS NOT NULL,
                    EXISTS(SELECT 1 FROM deleted_rides WHERE rider_id = ?1 AND ride_id = ?2)
             FROM riders WHERE rider_id = ?1 AND account_id = ?3",
            params![rider_id, ride_id, account_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        if deleted {
            return Ok(true);
        }
        // The opt-in covers only ride and split averages, never workout metrics.
        if let Some(record) = body.as_object_mut() {
            record.remove("hr");
        }
        if !consent {
            remove_heart_rate(&mut body);
        }
        let body = body.to_string();
        let replaced: i64 = db
            .query_row(
                "SELECT length(body) FROM rides WHERE rider_id = ?1 AND ride_id = ?2",
                params![rider_id, ride_id],
                |row| row.get(0),
            )
            .optional()?
            .unwrap_or(0);
        if account_bytes(&db, account_id)?.saturating_sub(replaced as u64) + body.len() as u64 > quota {
            return Ok(false);
        }
        db.execute(
            "INSERT OR REPLACE INTO rides (rider_id, ride_id, body, stored_s) VALUES (?1, ?2, ?3, ?4)",
            params![rider_id, ride_id, body, now_s],
        )?;
        Ok(true)
    }

    /// Replaces a snapshot unless the account would go over `quota` bytes (see [`Self::put_ride_within`]).
    pub fn put_snapshot_within(
        &self,
        account_id: &str,
        rider_id: &str,
        body: &str,
        now_s: i64,
        quota: u64,
    ) -> Result<bool> {
        let db = self.db();
        let replaced: i64 = db
            .query_row(
                "SELECT length(body) FROM snapshots WHERE rider_id = ?1",
                [rider_id],
                |row| row.get(0),
            )
            .optional()?
            .unwrap_or(0);
        if account_bytes(&db, account_id)?.saturating_sub(replaced as u64) + body.len() as u64 > quota {
            return Ok(false);
        }
        db.execute(
            "INSERT OR REPLACE INTO snapshots (rider_id, body, updated_s) VALUES (?1, ?2, ?3)",
            params![rider_id, body, now_s],
        )?;
        Ok(true)
    }

    pub fn put_ride(&self, rider_id: &str, ride_id: &str, body: &str, now_s: i64) -> Result<()> {
        self.db().execute(
            "INSERT OR REPLACE INTO rides (rider_id, ride_id, body, stored_s) VALUES (?1, ?2, ?3, ?4)",
            params![rider_id, ride_id, body, now_s],
        )?;
        Ok(())
    }

    /// Removes one ride; a ride that isn't there is no error.
    /// Deletes a ride and remembers that it was deleted, so the rider's other devices delete it
    /// too rather than send it back (ADR 0041).
    pub fn delete_ride(&self, rider_id: &str, ride_id: &str, now_s: i64) -> Result<()> {
        let mut db = self.db();
        let tx = db.transaction()?;
        tx.execute(
            "DELETE FROM rides WHERE rider_id = ?1 AND ride_id = ?2",
            params![rider_id, ride_id],
        )?;
        tx.execute(
            "INSERT OR IGNORE INTO deleted_rides (rider_id, ride_id, deleted_s) VALUES (?1, ?2, ?3)",
            params![rider_id, ride_id, now_s],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// The ids of the rider's deleted rides.
    pub fn deleted_ride_ids(&self, rider_id: &str) -> Result<Vec<String>> {
        let db = self.db();
        let mut statement = db.prepare("SELECT ride_id FROM deleted_rides WHERE rider_id = ?1 ORDER BY ride_id")?;
        let rows = statement.query_map([rider_id], |row| row.get(0))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Whether the rider's ride `ride_id` was deleted.
    pub fn ride_deleted(&self, rider_id: &str, ride_id: &str) -> Result<bool> {
        Ok(self
            .db()
            .query_row(
                "SELECT 1 FROM deleted_rides WHERE rider_id = ?1 AND ride_id = ?2",
                params![rider_id, ride_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some())
    }

    pub fn ride(&self, rider_id: &str, ride_id: &str) -> Result<Option<String>> {
        Ok(self
            .db()
            .query_row(
                "SELECT body FROM rides WHERE rider_id = ?1 AND ride_id = ?2",
                params![rider_id, ride_id],
                |row| row.get(0),
            )
            .optional()?)
    }

    /// Stores a workout entry unless the account is full or over `quota`; newer `at` wins,
    /// a tie or older date keeps the stored copy. Checked and written under one lock.
    pub fn put_workout_within(
        &self,
        account_id: &str,
        change: &WorkoutChange<'_>,
        quota: u64,
        max_workouts: usize,
    ) -> Result<WorkoutPut> {
        let db = self.db();
        let existing = workout_record(&db, account_id, change.id)?;
        if let Some(record) = existing {
            if change.at <= record.at {
                return Ok(WorkoutPut::Unchanged(record));
            }
            let replaced = Self::workout_xml_len(record.xml.as_deref());
            let new_len = Self::workout_xml_len(change.xml);
            if account_bytes(&db, account_id)?.saturating_sub(replaced) + new_len > quota {
                return Ok(WorkoutPut::Full("quota_exceeded"));
            }
        } else {
            let count: u32 = db.query_row(
                "SELECT COUNT(*) FROM workouts WHERE account_id = ?1",
                [account_id],
                |row| row.get(0),
            )?;
            if count as usize >= max_workouts {
                return Ok(WorkoutPut::Full("too_many_workouts"));
            }
            let new_len = Self::workout_xml_len(change.xml);
            if account_bytes(&db, account_id)?.saturating_add(new_len) > quota {
                return Ok(WorkoutPut::Full("quota_exceeded"));
            }
        }
        db.execute(
            "INSERT INTO workouts (account_id, workout_id, xml, at, updated_s, hash)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(account_id, workout_id) DO UPDATE SET
                 xml = excluded.xml, at = excluded.at, updated_s = excluded.updated_s, hash = excluded.hash",
            params![
                account_id,
                change.id,
                change.xml,
                change.at,
                change.updated_s,
                change.hash
            ],
        )?;
        Ok(WorkoutPut::Stored(WorkoutRecord {
            id: change.id.to_owned(),
            at: change.at,
            updated_s: change.updated_s,
            xml: change.xml.map(str::to_owned),
            hash: change.hash.map(<[u8]>::to_vec),
        }))
    }

    /// One workout entry of the account, tombstone included.
    pub fn workout(&self, account_id: &str, workout_id: &str) -> Result<Option<WorkoutRecord>> {
        workout_record(&self.db(), account_id, workout_id)
    }

    /// Every stored ride of the account's riders, for the account-wide read API.
    pub fn account_rides(&self, account_id: &str) -> Result<Vec<AccountRide>> {
        let db = self.db();
        let mut statement = db.prepare(
            "SELECT x.rider_id, x.ride_id, x.body, x.stored_s
             FROM rides x JOIN riders r ON r.rider_id = x.rider_id
             WHERE r.account_id = ?1 ORDER BY x.ride_id, x.rider_id",
        )?;
        let rows = statement.query_map([account_id], |row| {
            Ok(AccountRide {
                rider_id: row.get(0)?,
                ride_id: row.get(1)?,
                body: row.get(2)?,
                stored_s: row.get(3)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Copies of one ride held by the account's riders.
    pub fn account_ride_copies(&self, account_id: &str, ride_id: &str) -> Result<Vec<AccountRide>> {
        let db = self.db();
        let mut statement = db.prepare(
            "SELECT x.rider_id, x.ride_id, x.body, x.stored_s
             FROM rides x JOIN riders r ON r.rider_id = x.rider_id
             WHERE r.account_id = ?1 AND x.ride_id = ?2 ORDER BY x.rider_id",
        )?;
        let rows = statement.query_map(params![account_id, ride_id], |row| {
            Ok(AccountRide {
                rider_id: row.get(0)?,
                ride_id: row.get(1)?,
                body: row.get(2)?,
                stored_s: row.get(3)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Ride ids deleted at any of the account's riders.
    pub fn account_deleted_ride_ids(&self, account_id: &str) -> Result<Vec<String>> {
        let db = self.db();
        let mut statement = db.prepare(
            "SELECT DISTINCT d.ride_id FROM deleted_rides d JOIN riders r ON r.rider_id = d.rider_id
             WHERE r.account_id = ?1 ORDER BY d.ride_id",
        )?;
        let rows = statement.query_map([account_id], |row| row.get(0))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Metadata of every workout entry of the account, tombstones included.
    pub fn workouts(&self, account_id: &str) -> Result<Vec<WorkoutMeta>> {
        let db = self.db();
        let mut statement = db.prepare(
            "SELECT workout_id, at, updated_s, hash FROM workouts WHERE account_id = ?1 ORDER BY workout_id",
        )?;
        let rows = statement.query_map([account_id], |row| {
            Ok(WorkoutMeta {
                id: row.get(0)?,
                at: row.get(1)?,
                updated_s: row.get(2)?,
                hash: row.get(3)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn workout_count(&self, account_id: &str) -> Result<usize> {
        let count: u32 = self.db().query_row(
            "SELECT COUNT(*) FROM workouts WHERE account_id = ?1",
            [account_id],
            |row| row.get(0),
        )?;
        Ok(count as usize)
    }

    fn workout_xml_len(xml: Option<&str>) -> u64 {
        xml.map_or(0, |text| text.len() as u64)
    }
}

fn workout_record(db: &Connection, account_id: &str, workout_id: &str) -> Result<Option<WorkoutRecord>> {
    Ok(db
        .query_row(
            "SELECT workout_id, at, updated_s, xml, hash FROM workouts WHERE account_id = ?1 AND workout_id = ?2",
            params![account_id, workout_id],
            |row| {
                Ok(WorkoutRecord {
                    id: row.get(0)?,
                    at: row.get(1)?,
                    updated_s: row.get(2)?,
                    xml: row.get(3)?,
                    hash: row.get(4)?,
                })
            },
        )
        .optional()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rides_stored_with_heart_rate_lose_it_when_the_store_opens() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(SCHEMA).unwrap();
        db.execute_batch(
            r#"INSERT INTO accounts (id, email, created_s) VALUES ('a1', 'anna@example.org', 1);
               INSERT INTO riders (rider_id, account_id, public_key, name, linked_s) VALUES ('r1', 'a1', 'pk', 'Anna', 1);
               INSERT INTO rides (rider_id, ride_id, body, stored_s) VALUES
                 ('r1', '1', '{"avgPower":180,"avgHeartRate":142,"splits":[{"avgPower":170,"avgHeartRate":138}]}', 1);"#,
        )
        .unwrap();
        let store = Store::with(db).unwrap();
        let ride: serde_json::Value = serde_json::from_str(&store.ride("r1", "1").unwrap().unwrap()).unwrap();
        assert_eq!(
            ride,
            serde_json::json!({"avgPower": 180, "splits": [{"avgPower": 170}]})
        );
    }

    #[test]
    fn workout_heart_rate_is_removed_even_from_an_existing_consent_database() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 10).unwrap();
        store.allow_heart_rate("r1", "hr-1", 20).unwrap();
        store
            .put_ride("r1", "1", r#"{"kind":"workout","hr":{"avg":120,"max":160}}"#, 30)
            .unwrap();
        store.db().execute_batch("PRAGMA user_version = 2").unwrap();
        let reopened = Store::with(store.db.into_inner().unwrap()).unwrap();
        assert_eq!(reopened.ride("r1", "1").unwrap().unwrap(), r#"{"kind":"workout"}"#);
    }

    #[test]
    fn ride_consent_does_not_cover_workout_heart_rate() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 10).unwrap();
        store.allow_heart_rate("r1", "hr-1", 20).unwrap();
        let body = serde_json::json!({"kind":"workout","hr":{"avg":120,"max":160}});
        assert!(store.put_ride_within("a1", "r1", "1", body, 30, 1024).unwrap());
        assert_eq!(store.ride("r1", "1").unwrap().unwrap(), r#"{"kind":"workout"}"#);
    }

    #[test]
    fn consent_to_back_up_heart_rate_is_kept_with_its_time_and_wording() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 10).unwrap();
        assert_eq!(store.heart_rate_consent("r1").unwrap(), None);
        store.allow_heart_rate("r1", "hr-1", 20).unwrap();
        assert_eq!(store.heart_rate_consent("r1").unwrap(), Some((20, "hr-1".to_owned())));
        assert!(store.riders("a1").unwrap()[0].heart_rate);
        store.withdraw_heart_rate("r1").unwrap();
        assert_eq!(store.heart_rate_consent("r1").unwrap(), None);
    }

    #[test]
    fn a_file_from_before_consent_gains_it_on_opening() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(SCHEMA).unwrap();
        db.execute_batch("PRAGMA user_version = 1;").unwrap();
        let store = Store::with(db).unwrap();
        store.create_account("a1", "anna@example.org", 1).unwrap();
        store.link_rider("a1", "r1", "pk", "Anna", 1).unwrap();
        store.allow_heart_rate("r1", "hr-1", 2).unwrap();
        assert_eq!(store.heart_rate_consent("r1").unwrap(), Some((2, "hr-1".to_owned())));
    }

    fn change<'a>(
        id: &'a str,
        xml: Option<&'a str>,
        hash: Option<&'a [u8]>,
        at: i64,
        updated_s: i64,
    ) -> WorkoutChange<'a> {
        WorkoutChange {
            id,
            xml,
            hash,
            at,
            updated_s,
        }
    }

    fn store_with_anna() -> Store {
        let store = Store::in_memory().unwrap();
        store.create_account("a1", "anna@example.org", 10).unwrap();
        store
    }

    #[test]
    fn an_account_is_found_by_email_and_id() {
        let store = store_with_anna();
        assert_eq!(store.account_by_email("anna@example.org").unwrap().unwrap().id, "a1");
        assert_eq!(store.account("a1").unwrap().unwrap().email, "anna@example.org");
        assert_eq!(store.account_by_email("bert@example.org").unwrap(), None);
    }

    #[test]
    fn an_email_has_one_account() {
        let store = store_with_anna();
        assert!(store.create_account("a2", "anna@example.org", 11).is_err());
    }

    #[test]
    fn a_session_signs_in_until_it_expires() {
        let store = store_with_anna();
        store.create_session("s1", "a1", 100).unwrap();
        assert_eq!(store.session_account("s1", 99).unwrap().unwrap().id, "a1");
        assert_eq!(store.session_account("s1", 100).unwrap(), None);
        assert_eq!(store.session_account("s2", 0).unwrap(), None);
    }

    #[test]
    fn session_ids_are_stored_hashed() {
        let store = store_with_anna();
        store.create_session("s1", "a1", 100).unwrap();
        let stored: Vec<u8> = store
            .db()
            .query_row("SELECT id_hash FROM sessions", [], |row| row.get(0))
            .unwrap();
        assert_ne!(stored, b"s1".to_vec());
        assert_eq!(stored.len(), 32);
    }

    #[test]
    fn a_new_code_keeps_the_earlier_ones_up_to_five() {
        let store = Store::in_memory().unwrap();
        for i in 0..7u8 {
            store.put_code("anna@example.org", &[i], 50).unwrap();
        }
        let macs: Vec<Vec<u8>> = store
            .codes("anna@example.org")
            .unwrap()
            .into_iter()
            .map(|c| c.code_mac)
            .collect();
        assert_eq!(macs, vec![vec![2], vec![3], vec![4], vec![5], vec![6]]);
    }

    #[test]
    fn wrong_codes_count_against_every_code_and_spent_ones_go() {
        let store = Store::in_memory().unwrap();
        store.put_code("anna@example.org", b"m1", 50).unwrap();
        store.count_failed_code("anna@example.org", 2).unwrap();
        store.put_code("anna@example.org", b"m2", 60).unwrap();
        store.count_failed_code("anna@example.org", 2).unwrap();
        let codes = store.codes("anna@example.org").unwrap();
        assert_eq!(
            (codes.len(), codes[0].code_mac.clone(), codes[0].attempts),
            (1, b"m2".to_vec(), 1)
        );
    }

    #[test]
    fn a_ride_written_after_withdrawal_loses_heart_rate_even_if_prepared_before() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 10).unwrap();
        store.allow_heart_rate("r1", "hr-1", 20).unwrap();
        let body = serde_json::json!({"avgHeartRate":142,"id":"1"});
        store.withdraw_heart_rate("r1").unwrap();
        assert!(store.put_ride_within("a1", "r1", "1", body, 30, 1024).unwrap());
        assert_eq!(store.ride("r1", "1").unwrap().unwrap(), r#"{"id":"1"}"#);
    }

    #[test]
    fn a_ride_over_the_quota_is_not_written() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 20).unwrap();
        assert!(store
            .put_ride_within("a1", "r1", "1", serde_json::json!(12345), 1, 8)
            .unwrap());
        assert!(!store
            .put_ride_within("a1", "r1", "2", serde_json::json!(12345), 1, 8)
            .unwrap());
        assert!(store
            .put_ride_within("a1", "r1", "1", serde_json::json!(1234567), 1, 8)
            .unwrap());
        assert_eq!(store.ride_ids("r1").unwrap(), vec!["1".to_owned()]);
        assert_eq!(store.rider_bytes("r1").unwrap(), 7);
    }

    #[test]
    fn pruning_drops_expired_sessions_and_codes() {
        let store = store_with_anna();
        store.create_session("old", "a1", 5).unwrap();
        store.create_session("new", "a1", 500).unwrap();
        store.put_code("anna@example.org", b"m", 5).unwrap();
        store.prune(10).unwrap();
        assert_eq!(store.session_account("new", 10).unwrap().unwrap().id, "a1");
        assert!(store.codes("anna@example.org").unwrap().is_empty());
        let sessions: u32 = store
            .db()
            .query_row("SELECT COUNT(*) FROM sessions", [], |row| row.get(0))
            .unwrap();
        assert_eq!(sessions, 1);
    }

    #[test]
    fn a_rider_is_backed_up_and_listed() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 20).unwrap();
        store.put_snapshot("r1", "{}", 21).unwrap();
        store.put_ride("r1", "100", "{\"km\":1}", 22).unwrap();
        store.put_ride("r1", "100", "{\"km\":2}", 23).unwrap();
        assert_eq!(store.ride_ids("r1").unwrap(), vec!["100".to_owned()]);
        assert_eq!(store.ride("r1", "100").unwrap().as_deref(), Some("{\"km\":2}"));
        let riders = store.riders("a1").unwrap();
        assert_eq!((riders[0].rides, riders[0].snapshot_s), (1, Some(21)));
    }

    #[test]
    fn a_deleted_ride_is_gone_and_the_others_stay() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 20).unwrap();
        store.put_ride("r1", "100", "{}", 21).unwrap();
        store.put_ride("r1", "200", "{}", 22).unwrap();
        store.delete_ride("r1", "100", 23).unwrap();
        assert_eq!(store.ride_ids("r1").unwrap(), vec!["200".to_owned()]);
    }

    #[test]
    fn a_deleted_ride_is_remembered_as_deleted() {
        let store = store_with_anna();
        store.link_rider("a1", "r1", "pk", "Anna", 20).unwrap();
        store.put_ride("r1", "100", "{}", 21).unwrap();
        store.delete_ride("r1", "100", 22).unwrap();
        store.delete_ride("r1", "100", 23).unwrap();
        assert_eq!(store.deleted_ride_ids("r1").unwrap(), vec!["100".to_owned()]);
        assert!(store.ride_deleted("r1", "100").unwrap());
        assert!(!store.ride_deleted("r1", "200").unwrap());
    }

    #[test]
    fn a_rider_key_moves_to_the_account_that_links_it() {
        let store = store_with_anna();
        store.create_account("a2", "bert@example.org", 10).unwrap();
        store.link_rider("a1", "r1", "pk", "Anna", 20).unwrap();
        store.link_rider("a2", "r1", "pk", "Anna", 30).unwrap();
        assert!(!store.rider_belongs_to("a1", "r1").unwrap());
        assert!(store.rider_belongs_to("a2", "r1").unwrap());
    }

    #[test]
    fn an_accounts_bytes_add_up_over_its_riders_and_no_one_elses() {
        let store = store_with_anna();
        store.create_account("a2", "bert@example.org", 10).unwrap();
        store.link_rider("a1", "r1", "pk1", "Anna", 20).unwrap();
        store.link_rider("a1", "r2", "pk2", "Anna 2", 20).unwrap();
        store.link_rider("a2", "r3", "pk3", "Bert", 20).unwrap();
        store.put_snapshot("r1", "12345", 21).unwrap();
        store.put_ride("r1", "1", "123", 22).unwrap();
        store.put_ride("r2", "1", "12", 22).unwrap();
        store.put_ride("r3", "1", "1234567890", 22).unwrap();
        assert_eq!(store.account_bytes("a1").unwrap(), 10);
        assert_eq!(store.account_bytes("nobody").unwrap(), 0);
        assert_eq!(
            (store.rider_bytes("r1").unwrap(), store.rider_bytes("r2").unwrap()),
            (8, 2)
        );
    }

    #[test]
    fn deleting_an_account_deletes_everything_stored_for_it() {
        let store = store_with_anna();
        store.create_session("s1", "a1", 100).unwrap();
        store.link_rider("a1", "r1", "pk", "Anna", 20).unwrap();
        store.put_snapshot("r1", "{}", 21).unwrap();
        store.put_ride("r1", "100", "{}", 22).unwrap();
        store.delete_account("a1").unwrap();
        assert_eq!(store.session_account("s1", 0).unwrap(), None);
        assert_eq!(store.snapshot("r1").unwrap(), None);
        assert_eq!(store.ride_ids("r1").unwrap(), Vec::<String>::new());
    }

    #[test]
    fn a_passkey_is_found_by_its_id_and_deleted_only_by_its_account() {
        let store = store_with_anna();
        let credential = Credential {
            id: "c1".into(),
            public_key: vec![1, 2],
            sign_count: 0,
        };
        store.add_passkey("a1", &credential, "Laptop", 30).unwrap();
        assert_eq!(store.passkey("c1").unwrap(), Some(("a1".into(), credential)));
        store.set_sign_count("c1", 4).unwrap();
        assert_eq!(store.passkey("c1").unwrap().unwrap().1.sign_count, 4);
        assert!(!store.delete_passkey("other", "c1").unwrap());
        assert!(store.delete_passkey("a1", "c1").unwrap());
        assert!(store.passkeys("a1").unwrap().is_empty());
    }

    #[test]
    fn a_token_is_stored_hashed_listed_and_revoked_only_by_its_account() {
        let store = store_with_anna();
        store.create_account("a2", "bert@example.org", 10).unwrap();
        let plaintext = "orad_pat_example";
        assert!(store
            .create_token("t1", "a1", "Laptop", plaintext, "orad_pat_ex", "read", 30, 20)
            .unwrap());
        let stored: Vec<u8> = store
            .db()
            .query_row("SELECT token_hash FROM api_tokens WHERE id = 't1'", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_ne!(stored, plaintext.as_bytes().to_vec());
        assert_eq!(stored.len(), 32);
        let listed = store.tokens("a1").unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(
            (
                listed[0].name.as_str(),
                listed[0].prefix.as_str(),
                listed[0].scopes.as_str()
            ),
            ("Laptop", "orad_pat_ex", "read")
        );
        assert_eq!(listed[0].last_used_s, None);
        assert!(store.tokens("a2").unwrap().is_empty());
        assert!(!store.revoke_token("a2", "t1").unwrap());
        assert!(store.authenticate_token(plaintext, 40).unwrap().is_some());
        assert!(store.revoke_token("a1", "t1").unwrap());
        assert!(!store.revoke_token("a1", "t1").unwrap());
        assert!(store.authenticate_token(plaintext, 50).unwrap().is_none());
    }

    #[test]
    fn token_last_used_is_written_at_most_once_a_minute() {
        let store = store_with_anna();
        store
            .create_token("t1", "a1", "Laptop", "orad_pat_example", "orad_pat_ex", "read", 30, 20)
            .unwrap();
        store.authenticate_token("orad_pat_example", 100).unwrap();
        assert_eq!(store.tokens("a1").unwrap()[0].last_used_s, Some(100));
        store.authenticate_token("orad_pat_example", 130).unwrap();
        assert_eq!(store.tokens("a1").unwrap()[0].last_used_s, Some(100));
        store.authenticate_token("orad_pat_example", 160).unwrap();
        assert_eq!(store.tokens("a1").unwrap()[0].last_used_s, Some(160));
        store.authenticate_token("orad_pat_other", 500).unwrap();
        assert_eq!(store.tokens("a1").unwrap()[0].last_used_s, Some(160));
    }

    #[test]
    fn a_token_over_the_limit_is_not_created_and_revoking_frees_a_slot() {
        let store = store_with_anna();
        assert!(store
            .create_token("t1", "a1", "One", "orad_pat_one", "orad_pat_on", "read", 30, 1)
            .unwrap());
        assert!(!store
            .create_token("t2", "a1", "Two", "orad_pat_two", "orad_pat_tw", "read", 31, 1)
            .unwrap());
        store.revoke_token("a1", "t1").unwrap();
        assert!(store
            .create_token("t2", "a1", "Two", "orad_pat_two", "orad_pat_tw", "read", 32, 1)
            .unwrap());
    }

    #[test]
    fn deleting_an_account_deletes_its_tokens() {
        let store = store_with_anna();
        store
            .create_token("t1", "a1", "Laptop", "orad_pat_example", "orad_pat_ex", "read", 30, 20)
            .unwrap();
        store.delete_account("a1").unwrap();
        assert!(store.tokens("a1").unwrap().is_empty());
        assert!(store.authenticate_token("orad_pat_example", 40).unwrap().is_none());
    }

    #[test]
    fn a_file_from_before_api_tokens_gains_the_table_on_opening() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(SCHEMA).unwrap();
        db.execute_batch("PRAGMA user_version = 3;").unwrap();
        let store = Store::with(db).unwrap();
        store.create_account("a1", "anna@example.org", 1).unwrap();
        assert!(store
            .create_token("t1", "a1", "Laptop", "orad_pat_example", "orad_pat_ex", "read", 2, 20)
            .unwrap());
    }

    #[test]
    fn newer_workouts_win_and_a_tie_keeps_the_stored_copy() {
        let store = store_with_anna();
        let written = store
            .put_workout_within("a1", &change("w1", Some("<new/>"), Some(b"h1"), 200, 10), 1024, 10)
            .unwrap();
        assert!(matches!(written, WorkoutPut::Stored(_)));
        let older = store
            .put_workout_within("a1", &change("w1", Some("<old/>"), Some(b"h2"), 100, 11), 1024, 10)
            .unwrap();
        assert_eq!(
            older,
            WorkoutPut::Unchanged(WorkoutRecord {
                id: "w1".into(),
                at: 200,
                updated_s: 10,
                xml: Some("<new/>".into()),
                hash: Some(b"h1".to_vec()),
            })
        );
        let tie = store
            .put_workout_within("a1", &change("w1", Some("<tie/>"), Some(b"h3"), 200, 12), 1024, 10)
            .unwrap();
        assert!(matches!(tie, WorkoutPut::Unchanged(record) if record.xml.as_deref() == Some("<new/>")));
        let newer = store
            .put_workout_within("a1", &change("w1", None, None, 300, 13), 1024, 10)
            .unwrap();
        assert_eq!(
            newer,
            WorkoutPut::Stored(WorkoutRecord {
                id: "w1".into(),
                at: 300,
                updated_s: 13,
                xml: None,
                hash: None,
            })
        );
        assert_eq!(store.workout("a1", "w1").unwrap().unwrap().xml, None);
    }

    #[test]
    fn workouts_count_against_the_quota_and_the_entry_limit() {
        let store = store_with_anna();
        assert_eq!(
            store
                .put_workout_within("a1", &change("w1", Some("1234567890"), Some(b"h"), 1, 1), 10, 10)
                .unwrap(),
            WorkoutPut::Stored(WorkoutRecord {
                id: "w1".into(),
                at: 1,
                updated_s: 1,
                xml: Some("1234567890".into()),
                hash: Some(b"h".to_vec()),
            })
        );
        assert_eq!(
            store
                .put_workout_within("a1", &change("w2", Some("x"), Some(b"h"), 1, 1), 10, 10)
                .unwrap(),
            WorkoutPut::Full("quota_exceeded")
        );
        // Replacing the same entry with shorter or equal content fits, longer does not.
        assert!(matches!(
            store
                .put_workout_within("a1", &change("w1", Some("12345"), Some(b"h"), 2, 2), 10, 10)
                .unwrap(),
            WorkoutPut::Stored(_)
        ));
        assert_eq!(
            store
                .put_workout_within("a1", &change("w1", Some("12345678901"), Some(b"h"), 3, 3), 10, 10)
                .unwrap(),
            WorkoutPut::Full("quota_exceeded")
        );
        assert!(matches!(
            store
                .put_workout_within("a1", &change("w2", Some("12345"), Some(b"h"), 1, 1), 10, 2)
                .unwrap(),
            WorkoutPut::Stored(_)
        ));
        assert_eq!(
            store
                .put_workout_within("a1", &change("w3", None, None, 1, 1), 1024, 2)
                .unwrap(),
            WorkoutPut::Full("too_many_workouts")
        );
        assert_eq!(store.workout_count("a1").unwrap(), 2);
        assert_eq!(
            store
                .workouts("a1")
                .unwrap()
                .iter()
                .map(|w| w.id.as_str())
                .collect::<Vec<_>>(),
            ["w1", "w2"]
        );
    }

    #[test]
    fn deleting_an_account_deletes_its_workouts() {
        let store = store_with_anna();
        store
            .put_workout_within("a1", &change("w1", Some("<workout/>"), Some(b"h"), 1, 1), 1024, 10)
            .unwrap();
        store.delete_account("a1").unwrap();
        assert!(store.workouts("a1").unwrap().is_empty());
    }

    #[test]
    fn a_file_from_before_workouts_gains_the_table_on_opening() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(SCHEMA).unwrap();
        db.execute_batch("PRAGMA user_version = 3;").unwrap();
        let store = Store::with(db).unwrap();
        store.create_account("a1", "anna@example.org", 1).unwrap();
        assert!(matches!(
            store
                .put_workout_within("a1", &change("w1", Some("<workout/>"), Some(b"h"), 1, 2), 1024, 10)
                .unwrap(),
            WorkoutPut::Stored(_)
        ));
        let version: i64 = store
            .db()
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 4);
    }
}
