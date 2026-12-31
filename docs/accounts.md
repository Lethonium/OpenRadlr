# Accounts

Riders can keep their progress in an account: they sign in with an emailed
code or a passkey, and each rider they save is backed up there (profile,
goals, progress, settings, best laps and rides; heart rate only if they allow it).
Why and how:
[ADR 0032](adr/0032-accounts-with-signed-rider-keys.md) and the
[design spec](superpowers/specs/2026-11-24-account-and-backup-design.md).

Rides sync across all riders of an account (one per device or browser): each
lists every ride the account holds, and a ride deleted on one goes on all of
them ([ADR 0041](adr/0041-account-ride-sync.md),
[spec](superpowers/specs/2026-12-10-account-ride-sync-design.md)).
The profile, look, goals and progress sync too: the newest change of a field
wins. Summits, achievements, lemons and café stamps add up (a café card stops
at five). Each lap, climb and sprint keeps its fastest time. Two devices on the
same training plan keep the sessions finished on either
([ADR 0042](adr/0042-account-profile-sync.md),
[spec](superpowers/specs/2026-12-10-account-profile-sync-design.md)).

Saved custom workouts sync separately by workout. Deleting one in the
editor removes it on other devices at their next sync. Resetting settings
clears only the local copy ([ADR 0044](adr/0044-workout-library.md)).

## API tokens

Riders signed in to an account can create personal access tokens under
Profile → Account for scripts, training-log tools, the REST API v1
([docs/api.md](api.md), [ADR 0059](adr/0059-api-tokens.md)) and future MCP
endpoint. A token is `orad_pat_` followed
by 43 base64url characters from 32 random bytes. The plaintext is shown once at
creation and the server keeps only its SHA-256 hash and a short display prefix.
Tokens have names (1–60 printable characters) and one or more scopes:

- `read`: profiles, rides, workout list and detail, including stored heart-rate
  averages when the rider consented to heart-rate backup.
- `workouts:write`: create workouts; does not imply `read`.

Each account may have at most 20 tokens. Revoking one takes effect immediately.
Signing out of the browser does not end tokens; deleting the account removes
them. The bearer helper reads only `Authorization: Bearer …` (never cookies or
query parameters) and is used by `/api/v1` ([docs/api.md](api.md)) and future
`/mcp` endpoints, not for the cookie-protected `/id` management endpoints.
Tokens have no expiry yet; revoking and creating a new one is the way to rotate
them.

Accounts are meant for the official server (`app.openradlr.com`). A server
without them behaves as before: riders' progress stays on their devices.

## Trying it locally

```bash
make dev-id
```

starts the server with accounts on http://localhost:8090. Its data and a
generated key stay in `.data/id` (ignored by git), so you stay signed in
across restarts. With the `OPENRADLR_SMTP_*` settings in your `.env`, sign-in
codes are mailed for real; without them they appear in the server's log.
Passkeys work on `localhost` in Chrome, Edge and Safari.

To look at the mails without sending any:

```bash
cd server && cargo run -p openradlr-id --example mail_preview -- /tmp/openradlr-mails
```

## Running it

| Setting | |
| --- | --- |
| `OPENRADLR_ID=on` | Turns accounts on at `/id` |
| `OPENRADLR_PUBLIC_URL` | Required. Passkeys are bound to its host: changing it later makes existing passkeys stop working (codes still work) |
| `OPENRADLR_DATA_DIR` | Required. Accounts and backups go to `id.sqlite` there: back this file up |
| `OPENRADLR_SECRET_KEY` | Required. Keys the sign-in codes; changing it only voids codes sent in the last 10 minutes |
| `OPENRADLR_SMTP_HOST`, `_USERNAME`, `_PASSWORD`, `_FROM` | How codes and notices are mailed |
| `OPENRADLR_SMTP_TLS` | `starttls` (default, port 587) or `tls` (port 465); `OPENRADLR_SMTP_PORT` overrides the port |
| `OPENRADLR_TRUST_PROXY=true` | Behind a reverse proxy, so the rate limits see riders' addresses, not the proxy's |

The reverse proxy must pass `/id/*` to the server like everything else.

With Docker Compose (`make up`, `make update`), put these in `.env`:
`docker-compose.yml` hands them to the server, and the data dir is the `data`
volume. Behind the bundled Caddy also set `OPENRADLR_TRUST_PROXY=true`. After
`make update`, `/api/info` says `"account": true` and the log shows
`accounts enabled at /id`; without SMTP settings it warns that codes only go to
the log.

**Mail delivery.** Send from an address of a domain you control (e.g.
`OpenRadlr <noreply@openradlr.com>`) and set up SPF, DKIM and DMARC for it at
your mail provider; without them codes land in spam or are rejected. Then
sign in once with a Gmail and an Outlook address to check.

**Limits.** A code works for 10 minutes and 5 tries; 5 codes per address and
20 per client address an hour. An account's backups take at most 50 MB (a
ride is a few KB) and a single ride at most 256 KB. An account holds at most
500 workout entries (tombs included) and one workout's canonical ZWO is at
most 64 KB.

## What the server stores

| | Kept | Deleted |
| --- | --- | --- |
| Email address | while the account exists | with the account |
| Sign-in codes | as an HMAC, 10 minutes | when used, replaced or expired |
| Sessions | as a hash, 180 days | on signing out, expiry or with the account |
| Passkeys | their public key and name | when removed or with the account |
| Saved riders | public key, name, backups (profile, goals, progress, settings, best laps, rides) | with the account |
| Heart-rate consent | per rider: when it was given and the wording's version | when withdrawn or with the account |
| Saved rides | each ride's summary, splits and power curve | when deleted on a device, or with the account |
| Deleted rides | the ride's id, so other devices delete it too | with the rider or the account |
| Custom workouts | account-level library entries: canonical ZWO, change date, update time and a SHA-256 hash; a deleted workout keeps only a tombstone id and date | with the account |
| API tokens | name, display prefix, scopes, creation time, last-used time and a SHA-256 hash of the token | when revoked, or with the account |

Rider keys' private halves never leave the device.

## Heart rate

Heart rate is health data (Art. 9 GDPR), so it is backed up only with the
rider's explicit consent: the tick *Back up my heart rate too* under Profile →
Account, off by default and offered only for a saved rider.

- `PUT /id/v1/riders/{rider}/heart-rate {terms}` records the consent with the
  version of the wording it was given to (`HEART_RATE_TERMS` in
  `profile/accountFlow.js`; bump it whenever `account.heartRate` or its detail
  changes). The client then resends this rider's local rides with heart rate.
  Rides held only by another rider stay with that rider.
- `DELETE /id/v1/riders/{rider}/heart-rate` withdraws it and, in the same
  transaction, deletes the heart rate from every ride stored for that rider. The
  client stops sending it before asking.
- `GET /id/v1/me` says per rider whether it consented (`heart_rate`); each
  device mirrors that, so a choice made on one device applies on all.
- Without consent the client leaves `avgHeartRate` (of a ride and of its splits)
  out, and the server removes any it is sent anyway. Rides stored before
  consent existed lost theirs once when the store was opened (`user_version` 1).
- Workout averages and maxima (`hr`) stay on the device even with ride consent.
  Opening the database removes them from older backups (`user_version` 3).

## Custom workouts

Custom workouts are an account-level library shared by every linked rider
([ADR 0060](adr/0060-account-workout-library.md)). Each entry has a client-set
change date; the newest edit wins and a tie keeps the server's copy, so two
devices editing different workouts do not erase each other. A deleted workout
keeps a tombstone (id and date) that older copies cannot overwrite. The client
syncs the library when its snapshot backup runs and no longer puts workouts
into its snapshot; entries still found in older riders' snapshots are imported
into the library on sync. Custom workouts created through a token with the
`workouts:write` scope use the same storage and appear on devices at their next
sync.

## Privacy policy

Your privacy policy has to cover accounts. A starting point to adapt (not
legal advice):

> **Accounts (optional).** If you save your progress in an account, we store
> your email address and, for each rider you save, their profile (name,
> weight, FTP and settings), goals, progress, best laps and rides, and the
> custom workouts in your account library. Your heart
> rate is health data: we store it, as the average per ride and split, only if
> you tick *Back up my heart rate too* (your explicit consent, Art. 9(2)(a)
> GDPR). Untick it to withdraw your consent: we then delete it at once. We use your
> email address only to send you sign-in codes and notices about your account
> (a new passkey, the account's deletion). Legal basis: performance of the
> contract you enter by creating the account (Art. 6(1)(b) GDPR). Mails are
> sent through [provider], who processes your address on our behalf
> (Art. 28 GDPR). If you add a passkey, we store its public key; your
> fingerprint or face never leave your device. You can delete your account at
> any time under Profile → Account; this deletes everything stored for it.
> Rides on your devices stay there. If you create an API token under Profile →
> Account, we store its name, a short display prefix, its permissions, when you
> created it, when it was last used and a hash of the token (never the token
> itself). A token can read the data stored in your account — including stored
> heart-rate averages if you consented to heart-rate backup — or create
> workouts, depending on the permissions you chose. You can revoke a token at
> any time; signing out of the browser does not revoke tokens, but deleting
> your account does.

> **Konten (optional).** Wenn du deinen Fortschritt in einem Konto sicherst,
> speichern wir deine E-Mail-Adresse und, für jeden gesicherten Fahrer, sein
> Profil (Name, Gewicht, FTP und Einstellungen), Ziele, Fortschritt,
> Bestrunden und Fahrten sowie die eigenen Workouts in deiner Konto-Bibliothek.
> Deine Herzfrequenz gehört zu den Gesundheitsdaten:
> Wir speichern sie, als Durchschnitt je Fahrt und Zwischenzeit, nur wenn du
> *Meine Herzfrequenz mitsichern* anhakst (deine ausdrückliche Einwilligung,
> Art. 9 Abs. 2 lit. a DSGVO). Entfernst du den Haken, widerrufst du sie, und
> wir löschen sie sofort. Deine E-Mail-Adresse nutzen wir nur für
> Anmeldecodes und Hinweise zu deinem Konto (ein neuer Passkey, die Löschung
> des Kontos). Rechtsgrundlage: die Erfüllung des Vertrags, den du mit dem
> Anlegen des Kontos eingehst (Art. 6 Abs. 1 lit. b DSGVO). Die Mails
> verschickt [Anbieter] in unserem Auftrag (Art. 28 DSGVO). Fügst du einen
> Passkey hinzu, speichern wir seinen öffentlichen Schlüssel; Fingerabdruck
> oder Gesicht verlassen nie dein Gerät. Du kannst dein Konto jederzeit unter
> Profil → Konto löschen; damit wird alles dazu Gespeicherte gelöscht.
> Fahrten auf deinen Geräten bleiben dort. Wenn du unter Profil → Konto ein
> API-Token erstellst, speichern wir seinen Namen, ein kurzes Anzeigepräfix,
> seine Berechtigungen, wann du es erstellt hast, wann es zuletzt verwendet
> wurde und einen Hash des Tokens (nie das Token selbst). Ein Token kann je nach
> gewählter Berechtigung die in deinem Konto gespeicherten Daten lesen —
> einschließlich gespeicherter Herzfrequenz-Mittelwerte, wenn du in die
> Sicherung deiner Herzfrequenz eingewilligt hast — oder Workouts erstellen. Du
> kannst ein Token jederzeit widerrufen; eine Abmeldung im Browser widerruft
> Tokens nicht, das Löschen deines Kontos schon.
