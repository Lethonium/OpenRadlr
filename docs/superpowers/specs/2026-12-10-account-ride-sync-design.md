# Account ride sync: cloud rides on every device

Phase 2 of the account concept (ADR 0032, [phase 0 and 1 spec](2026-11-24-account-and-backup-design.md)),
first part: rides. Decision record: [ADR 0041](../../adr/0041-account-ride-sync.md).

## Intent

Phase 1 only uploads. The profile's Rides page lists the rides kept on this device and marks the
ones the account holds, so a rider who rides on a tablet and opens the profile on a phone sees
none of the tablet's rides. Clearing the browser loses the list, even though the account still
has every ride. Riders expect the rides they saved to an account to show up wherever they are
signed in.

## Goals

- A linked rider's Rides page lists every ride the account holds: its own and those of the
  account's other riders (other devices or browsers). Totals, the FTP estimate, achievements and
  the advent calendar count them too, because they read the same history.
- Deleting one ride, or all rides, on a linked rider deletes them at the account too, so they go
  on every device. The confirmation says so.
- A ride deleted on another device goes here too on the next sync.
- Syncing never blocks a ride and never throws; it runs where the backup already runs (on start,
  after signing in, after a saved ride, "Back up now") and after a delete.

## Non-goals

- Restoring the snapshot (profile, goals, progress, settings, best laps) on another device. That
  needs merge rules per item and comes in a later part of phase 2.
- Per-second streams of rides from other devices. They are not backed up; such a ride shows its
  summary, splits and power curve, but offers no FIT/TCX/GPX download.
- Accounts shared by several people. An account is one person; two riders sharing one account see
  each other's rides. Each person should sign in with their own email.
- A change feed. The server stays a store of ride bodies by id, plus the ids of deleted rides.

## Design

### Server

`DELETE /id/v1/riders/{rider}/rides/{ride}` (204): deletes one ride of a rider that belongs to the
signed-in account and remembers its id in `deleted_rides` (a tombstone). Deleting a ride that
isn't there is no error, so a client can retry a delete it is unsure went through. Another
account's rider is `404`, as for every rider route.

`GET /id/v1/riders/{rider}/rides` answers `{"ids": [...], "deleted": [...]}`. A `PUT` of a deleted
ride is a `204` that stores nothing: it stays deleted.

### Client

`net/account.js` gains `ride(rider, id)` (GET) and `deleteRide(rider, id)` (DELETE); `rides(rider)`
returns `{ids, deleted}` (no `deleted` from an older server is none).

`profile/backup.js` turns the backup run into a sync. Rider-scoped storage keeps:

| Key | Holds |
| --- | --- |
| `openradlr.account.rides` | ride ids the account held after the last run (all riders): the cloud marks |
| `openradlr.account.deletedRides` | ride ids deleted here whose delete at the account is still to go |

A run:

1. Sends the snapshot, as before.
2. Lists every rider of the account (`GET /me`) and the rides each holds and deleted: a map from
   ride id to the riders holding it, this rider first, and the set of deleted ids. Signed out is
   `signed_out` and ends the run. A rider that can't be listed is skipped and fails the run; the
   rides it held at the last run are neither sent nor deleted.
3. Deletes every ride in `deletedRides` at every rider of the account, so each keeps it as
   deleted. A delete that fails stays for the next run; those rides are neither fetched nor sent
   meanwhile. A deleted ride that a rider still holds (an older client sent it again) is deleted
   there.
4. For each ride here that the account doesn't hold:
   - deleted at the account: delete it here (with its stream); if that fails, the next run tries
     again;
   - otherwise send it to this rider, also one the account lost without a delete.
5. Fetches each ride the account holds that isn't here into the history, if the body is a ride
   record with that id and a `startedAt`, and it wasn't deleted here while on its way. A ride the
   history refuses doesn't count.
6. Remembers the ids the account holds now, which also mark the list's cloud icons.

A run that fetched or deleted rides calls `onRides`; the app then reloads the open profile or
reconciles achievements and the advent calendar. The open profile keeps its page, the opened
ride and focus; the goal form is left alone.

Deleting a ride (or all rides, read from the history at that moment) on a linked rider adds the
ids to `deletedRides` and starts a run. The confirmation says the account deletes them too only
while signed in.
"Delete everything on this device" stays a device-only delete: it unlinks the rider, and the
account keeps its rides.

## Edge cases

- **Two devices, same ride id:** a ride id is its start in ms; a ride held by two riders (a ride
  this device fetched and another uploaded again) is fetched from the first and deleted at both.
- **Fetched rides are never sent back:** they are held, so step 4 skips them; the account keeps
  one copy under the rider that recorded it.
- **Delete while offline:** the id waits in `deletedRides`; until it goes, the ride is neither
  fetched back nor sent.
- **A ride recorded here and never sent** has no tombstone, so it is sent, never deleted.
- **Deleting every ride** leaves the account empty with every id deleted: the other devices
  delete them too.
- **Signing out** keeps the link and the deletes still to go: they reach the account at the next
  sign-in. Deleting the account forgets them; linking the rider to another account forgets them
  and the remembered ids.

## Testing

- Rust: store, service and router tests for the delete (gone, idempotent, remembered as deleted,
  not stored again, other account `404`).
- JS: `account.js` with a fake fetch; `backup.js` with a fake multi-rider account and an
  in-memory history: fetching from other riders and from its own, invalid bodies, deletes at every
  rider, failed and concurrent deletes, deletes from other devices (also of every ride), a lost
  account, a deleted ride sent again, a failed local delete, a delete during a fetch, a refused
  save, a rider that can't be listed, linking to another account, signed out, the `onRides` hook; `deleteConfirm` texts with and without an account.
