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
- Server-side tombstones or a change feed. The server stays a store of ride bodies by id.

## Design

### Server

`DELETE /id/v1/riders/{rider}/rides/{ride}` (204): deletes one ride of a rider that belongs to the
signed-in account. Deleting a ride that isn't there is no error, so a client can retry a delete
it is unsure went through. Another account's rider is `404`, as for every rider route.

### Client

`net/account.js` gains `ride(rider, id)` (GET) and `deleteRide(rider, id)` (DELETE).

`profile/backup.js` turns the backup run into a sync. Rider-scoped storage keeps:

| Key | Holds |
| --- | --- |
| `openradlr.account.rides` | ride ids the account held after the last complete run (all riders) |
| `openradlr.account.deletedRides` | ride ids deleted here whose delete at the account is still to go |

A run:

1. Sends the snapshot, as before.
2. Lists every rider of the account (`GET /me`) and the rides each holds: a map from ride id to
   the riders holding it, this rider first. Signed out is `signed_out` and ends the run.
3. Deletes every ride in `deletedRides` at every rider holding it. A delete that fails stays for
   the next run; those rides are neither fetched nor sent meanwhile.
4. For each ride here that the account doesn't hold:
   - held after the last run, so another device deleted it: delete it here (with its stream),
     unless the account now holds no rides at all, which looks like a lost backup, not a delete;
   - otherwise send it to this rider.
5. Fetches each ride the account holds that isn't here into the history, if the body is a ride
   record with that id and a `startedAt`.
6. Remembers the ids the account holds now, which also mark the list's cloud icons.

A run that fetched or deleted rides calls `onRides`; the app then reloads the open profile or
reconciles achievements and the advent calendar.

Deleting a ride (or all rides) on a linked rider adds the ids to `deletedRides` and starts a run.
"Delete everything on this device" stays a device-only delete: it unlinks the rider, and the
account keeps its rides.

## Edge cases

- **Two devices, same ride id:** a ride id is its start in ms; a ride held by two riders (a ride
  this device fetched and another uploaded again) is fetched from the first and deleted at both.
- **Fetched rides are never sent back:** they are held, so step 4 skips them; the account keeps
  one copy under the rider that recorded it.
- **Delete while offline:** the id waits in `deletedRides`; until it goes, the ride is neither
  fetched back nor sent.
- **A ride recorded here and never sent** is not in the remembered set, so it is sent, never
  deleted.
- **Signing out** forgets the link, the remembered ids and the deletes still to go.

## Testing

- Rust: store, service and router tests for the delete (gone, idempotent, other account `404`).
- JS: `account.js` with a fake fetch; `backup.js` with a fake multi-rider account and an
  in-memory history: fetching from other riders and from its own, invalid bodies, deletes at every
  holder, failed and concurrent deletes, deletes from other devices, an emptied account,
  signed out, the `onRides` hook; `deleteConfirm` texts with and without an account.
