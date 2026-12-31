# 60. Account-level workout library

Date: 2026-12-31 · Status: accepted · Builds on [ADR 0041](0041-account-ride-sync.md), [ADR 0044](0044-workout-library.md)

## Context

Custom workouts currently sync as the rider setting `openradlr.workouts` inside the
snapshot (ADR 0044). Every device uploads its snapshot whole, so a workout created through
the account API would be overwritten by the next snapshot upload from a device that never
saw it, and could never reach that device reliably.

## Decision

- **The workout library belongs to the account**, not to a snapshot. A `workouts` table
  keyed by `(account_id, workout_id)` holds the canonical ZWO (validated and re-serialised
  by `openradlr-id::workout`), its client-set change date `at` in milliseconds, the
  server's `updated_s`, and a SHA-256 `hash` of the XML. `xml NULL` is a tombstone.
  Entries, including tombstones, count against the account's byte quota and a limit of
  500 entries per account; canonical XML is at most 64 KB. Account deletion cascades.
- **Newest change wins, a tie keeps the server's copy.** Clients sync when their
  snapshot backup runs (app start, after a ride, after sign-in). Sync endpoints under
  `/id/v1/workouts` use the cookie session and the usual same-origin JSON protection:
  `GET /id/v1/workouts` lists metadata `{id, at, updated_s, hash, deleted}`;
  `GET /id/v1/workouts/{id}` returns `{id, at, updated_s, xml}`;
  `PUT /id/v1/workouts/{id}` takes `{at, xml}` (`xml: null` deletes) and returns the
  stored entry. A client PUTs local entries newer than the server's copy, pulls newer or
  content-different equal-dated copies, and stores what the PUT returns so both sides
  converge on canonical XML and tie winners. A `hash` in the metadata lets an unchanged
  equal-dated entry be skipped without transferring its XML.
- **Workouts leave the snapshot.** New clients no longer put `openradlr.workouts` into
  their snapshot. They still read entries from other riders' legacy snapshots (newest
  wins, tombstones always win older copies) and push them into the account library, so an
  account that had a library before this change imports it on the first sync of an updated
  device. Old clients keep their local library and keep contributing snapshot entries,
  but do not see account library changes (including API-created workouts) until updated.
- **Client and server share one model.** The editor block model, its limits and canonical
  ZWO serialisation are implemented in `openradlr-id::workout` and tested against the same
  golden fixtures as the client (`client/test/fixtures/workouts.json`), so validation and
  formatting cannot drift.

## Consequences

- A workout created via the API is stored once for the account and appears on every
  linked device at its next sync, independent of snapshot overwrites.
- Deleting a workout is a tombstone that older copies cannot overwrite; deleting via the
  public API is out of scope for v1.
- Entries synced by the client and entries created server-side share the same storage;
  `at` for a server-created workout comes from the account service clock in milliseconds
  (`now_s * 1000`).
- Settings export still includes the local library, and a settings reset clears the local
  copy; the next sync restores it from the account library. Snapshot backups no longer
  carry workouts, which also frees snapshot quota.
- Old clients that only adopt snapshot workouts are one-way until updated; their
  snapshot uploads remain a legacy source for the account library.
