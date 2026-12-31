//! "I'm in" for a scheduled event that hasn't opened yet (#261): how many riders want to come.
//!
//! Only a number leaves this module. A sign-up is a random token the rider's device made for this one
//! start, so it says nothing about who it is and can't be tied to their other sign-ups. The address it
//! came from limits how often one place can sign up; it stays in memory.

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

/// Sign-ups from one address for one start: a household or a small club room.
const PER_ADDRESS: usize = 8;
/// Sign-ups for one start, far beyond what a server seats.
const PER_START: usize = 2000;
/// A start's sign-ups are kept this long after it.
const KEEP_S: f64 = 3600.0;
const TOKEN_CHARS: std::ops::RangeInclusive<usize> = 16..=64;

/// One start of an event: they come back under the same id.
type StartKey = String;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
struct Start {
    starts_at_s: f64,
    tokens: Vec<String>,
}

#[derive(Debug, Default)]
struct Book {
    starts: BTreeMap<StartKey, Start>,
    /// Who signed up from where, by start and token.
    addresses: HashMap<(StartKey, String), Option<IpAddr>>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct SignUpRequest {
    pub id: String,
    pub starts_at_s: f64,
    /// Made by the device for this start only.
    pub token: String,
    /// False takes the sign-up back.
    pub coming: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SignUpError {
    Invalid,
    TooMany,
}

#[derive(Debug, Default)]
pub struct SignUps {
    file: Option<PathBuf>,
    book: Mutex<Book>,
}

fn key(id: &str, starts_at_s: f64) -> StartKey {
    format!("{id}@{}", starts_at_s.round())
}

impl SignUps {
    /// The sign-ups kept in `file`; without one they are gone after a restart.
    pub fn new(file: Option<PathBuf>) -> Self {
        let starts = match file.as_deref().map(std::fs::read_to_string) {
            Some(Ok(text)) => serde_json::from_str(&text).unwrap_or_else(|e| {
                tracing::warn!(error = %e, "event sign-ups unreadable, starting without them");
                BTreeMap::new()
            }),
            Some(Err(e)) if e.kind() != std::io::ErrorKind::NotFound => {
                tracing::warn!(error = %e, "event sign-ups unreadable, starting without them");
                BTreeMap::new()
            }
            _ => BTreeMap::new(),
        };
        let addresses = HashMap::new();
        Self {
            file,
            book: Mutex::new(Book { starts, addresses }),
        }
    }

    /// How many riders signed up for this start.
    pub fn count(&self, id: &str, starts_at_s: f64) -> usize {
        self.lock()
            .starts
            .get(&key(id, starts_at_s))
            .map_or(0, |start| start.tokens.len())
    }

    /// Signs up for a start or takes it back; saying it twice changes nothing. The caller checks that
    /// the event really starts then. Returns the new count.
    pub fn set(&self, request: &SignUpRequest, from: Option<IpAddr>, now_s: f64) -> Result<usize, SignUpError> {
        let token = &request.token;
        if !TOKEN_CHARS.contains(&token.len()) || !token.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err(SignUpError::Invalid);
        }
        let start_key = key(&request.id, request.starts_at_s);
        let mut guard = self.lock();
        let book = &mut *guard;
        book.starts.retain(|_, start| start.starts_at_s + KEEP_S > now_s);
        let starts = &book.starts;
        book.addresses.retain(|(start, _), _| starts.contains_key(start));

        let start = book.starts.entry(start_key.clone()).or_insert_with(|| Start {
            starts_at_s: request.starts_at_s,
            tokens: Vec::new(),
        });
        let known = start.tokens.iter().position(|t| t == token);
        match (request.coming, known) {
            (true, Some(_)) | (false, None) => return Ok(start.tokens.len()),
            (true, None) => {
                let from_here = book
                    .addresses
                    .iter()
                    .filter(|((start, _), address)| *start == start_key && from.is_some() && **address == from)
                    .count();
                if start.tokens.len() >= PER_START || from_here >= PER_ADDRESS {
                    return Err(SignUpError::TooMany);
                }
                start.tokens.push(token.clone());
                book.addresses.insert((start_key, token.clone()), from);
            }
            (false, Some(i)) => {
                start.tokens.remove(i);
                book.addresses.remove(&(start_key, token.clone()));
            }
        }
        let count = start.tokens.len();
        self.save(&book.starts);
        Ok(count)
    }

    fn lock(&self) -> MutexGuard<'_, Book> {
        self.book.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn save(&self, starts: &BTreeMap<StartKey, Start>) {
        let Some(path) = &self.file else { return };
        let write = || -> std::io::Result<()> {
            if let Some(dir) = path.parent().filter(|d| !d.as_os_str().is_empty()) {
                std::fs::create_dir_all(dir)?;
            }
            let tmp = path.with_extension("json.tmp");
            std::fs::write(&tmp, serde_json::to_string(starts).map_err(std::io::Error::other)?)?;
            std::fs::rename(&tmp, path)
        };
        if let Err(e) = write() {
            tracing::warn!(error = %e, path = %path.display(), "event sign-ups not saved");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const START: f64 = 10_000.0;

    fn request(token: &str, coming: bool) -> SignUpRequest {
        SignUpRequest {
            id: "race".into(),
            starts_at_s: START,
            token: format!("{token:0>16}"),
            coming,
        }
    }

    fn address(last: u8) -> Option<IpAddr> {
        Some(IpAddr::from([10, 0, 0, last]))
    }

    #[test]
    fn riders_are_counted_once_and_can_take_it_back() {
        let ups = SignUps::default();
        assert_eq!(ups.set(&request("a", true), address(1), 0.0), Ok(1));
        assert_eq!(ups.set(&request("a", true), address(1), 0.0), Ok(1));
        assert_eq!(ups.set(&request("b", true), address(2), 0.0), Ok(2));
        assert_eq!(ups.set(&request("a", false), address(1), 0.0), Ok(1));
        assert_eq!(ups.count("race", START), 1);
    }

    #[test]
    fn each_start_has_its_own_riders() {
        let ups = SignUps::default();
        ups.set(&request("a", true), None, 0.0).unwrap();
        assert_eq!(ups.count("race", START + 86_400.0), 0);
        assert_eq!(ups.count("other", START), 0);
    }

    #[test]
    fn one_address_cannot_fill_the_list() {
        let ups = SignUps::default();
        for i in 0..PER_ADDRESS {
            ups.set(&request(&i.to_string(), true), address(1), 0.0).unwrap();
        }
        assert_eq!(
            ups.set(&request("more", true), address(1), 0.0),
            Err(SignUpError::TooMany)
        );
        assert!(ups.set(&request("more", true), address(2), 0.0).is_ok());
        // Taking one back makes room again.
        ups.set(&request("0", false), address(1), 0.0).unwrap();
        assert!(ups.set(&request("again", true), address(1), 0.0).is_ok());
    }

    #[test]
    fn a_token_that_is_too_short_or_no_token_is_refused() {
        let ups = SignUps::default();
        for token in ["short", "has space has space", "0123456789<script>"] {
            let request = SignUpRequest {
                token: token.into(),
                ..request("a", true)
            };
            assert_eq!(ups.set(&request, None, 0.0), Err(SignUpError::Invalid), "{token}");
        }
    }

    #[test]
    fn sign_ups_survive_a_restart_and_go_after_the_event() {
        let file = std::env::temp_dir().join(format!("openradlr-signups-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&file);
        SignUps::new(Some(file.clone()))
            .set(&request("a", true), address(1), 0.0)
            .unwrap();
        let ups = SignUps::new(Some(file.clone()));
        assert_eq!(ups.count("race", START), 1);
        let next = SignUpRequest {
            starts_at_s: START + 86_400.0,
            ..request("a", true)
        };
        ups.set(&next, None, START + KEEP_S).unwrap();
        assert_eq!(ups.count("race", START), 0);
        assert!(!std::fs::read_to_string(&file).unwrap().contains("10.0.0.1"));
        std::fs::remove_file(&file).unwrap();
    }
}
