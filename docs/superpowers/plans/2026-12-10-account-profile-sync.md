# Account profile sync Implementation Plan

**Goal:** The profile, look, goals and progress of a rider follow them to every device of their account.

**Spec:** `docs/superpowers/specs/2026-12-10-account-profile-sync-design.md`. Decision: ADR 0042. Stacked on the ride sync (#188).

## Tasks

- [x] **1. `profile/snapshotSync.js`.** Tests first (`snapshotSync.test.js`) for every rule in the spec's table, then `adoptSnapshots` and `syncSection`.
- [x] **2. Account client.** `snapshot(rider)`, null on 404 (`account.test.js`).
- [x] **3. Backup run.** `adopt` and `onSnapshots` deps; riders listed once; snapshots adopted before the own one is sent (`backup.test.js`).
- [x] **4. Snapshot.** `backupSnapshot` carries `sync`; the sync keys stay out of its settings and are rider keys (`localData.test.js`, `storageKeys.test.js`).
- [x] **5. Wiring.** `makeBackup` adopts into the rider's storage and best laps; `snapshotsAdopted` reloads what `main.js` keeps in memory. `npm run preload` for the new module.
- [x] **6. Docs.** Spec, ADR 0042, `docs/accounts.md`.
- [x] **7. Verify.** `make check`; two browsers on one account (screenshots in the PR).
