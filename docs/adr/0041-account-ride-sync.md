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
  account that holds it (`DELETE /id/v1/riders/{rider}/rides/{ride}`, idempotent). Deletes wait
  locally until they went through.
- **Deletes from other devices are inferred, not stored.** The client remembers which ride ids
  the account held after its last run; a ride held then and gone now was deleted elsewhere and
  goes here too. An account that holds no rides at all deletes nothing here. The server keeps no
  tombstones.
- Only rides sync in this step; the snapshot is still only uploaded.

## Consequences

- The Rides page, totals, FTP estimate, achievements and advent calendar include rides from the
  rider's other devices.
- Two people sharing an account see each other's rides. Each person needs their own account.
- A ride the server loses while others remain is deleted on devices that saw it before. Only a
  completely empty account is treated as lost and refilled from the devices.
- Rides from other devices have no per-second stream: no file downloads, the coarser power curve.
- Without tombstones a device that recorded a ride, sent it and lost its list of held ids before
  a delete elsewhere sends the ride again. That window is narrow and costs one ride coming back.
