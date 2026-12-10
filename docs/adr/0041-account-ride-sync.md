# 41. Account ride sync across riders

Date: 2026-12-10 · Status: accepted · Builds on [ADR 0032](0032-accounts-with-signed-rider-keys.md)

## Context

ADR 0032 links a rider key to an account and backs it up one way. Every device or browser has a
key of its own, so one person with a phone and a tablet is two riders at the account. Rides saved
from one never show on the other, and a cleared browser doesn't get its rides back.

## Decision

- **An account is one person.** A linked rider syncs its rides with every rider of the account,
  not only with its own: it fetches the rides it doesn't have and sends the ones the account
  doesn't hold, to its own rider. A fetched ride is never sent again.
- **Deletes go everywhere.** A ride deleted on a linked rider is deleted at every rider of the
  account (`DELETE /id/v1/riders/{rider}/rides/{ride}`, idempotent). Deletes wait locally until
  they went through.
- **The server remembers deleted rides (tombstones).** A delete keeps the ride id in
  `deleted_rides`; `GET /id/v1/riders/{rider}/rides` lists them as `deleted` next to `ids`. A ride
  deleted at any rider of the account is deleted on every device, also when it was the account's
  last one, and is refused from then on (a `PUT` of it is a no-op), so a device that missed the
  delete, or an older client that only uploads, can't bring it back. A first version inferred
  deletes from the ids a device remembered; an emptied account could not be told from a lost one,
  so "delete all rides" came back.
- A rider that can't be listed in a run is skipped: its rides are neither fetched nor taken for
  deleted, and the run reports the failure.
- Only rides sync in this step; the snapshot is still only uploaded.

## Consequences

- The Rides page, totals, FTP estimate, achievements and advent calendar include rides from the
  rider's other devices.
- Two people sharing an account see each other's rides. Each person needs their own account.
- A ride the server loses without a delete is sent again by the devices that have it.
- Rides from other devices have no per-second stream: no file downloads, the coarser power curve.
- Tombstones are ride ids, a few bytes each, and go with the rider or the account. A deleted ride
  id never comes back; ride ids are start times in ms, so a new ride never reuses one.
