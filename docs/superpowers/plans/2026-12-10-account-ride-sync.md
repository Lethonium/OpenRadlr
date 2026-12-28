# Account ride sync Implementation Plan

**Goal:** A linked rider's Rides page shows every ride the account holds, from all of its riders,
and a ride deleted on one device goes on all of them.

**Spec:** `docs/superpowers/specs/2026-12-10-account-ride-sync-design.md`. Decision: ADR 0041.

**Tech stack:** Rust (`openradlr-id`, axum, rusqlite), plain ES modules with `node:test` fakes.

## Tasks

- [x] **1. Server: delete a ride.** Tests first: `store.rs` (a deleted ride is gone, the others
  stay), `service.rs` (deleted and deleted again is fine; another account's rider is `NotFound`),
  `http.rs` (`DELETE /v1/riders/{rider}/rides/{ride}` of a rider not on the account is `404`).
  Then `Store::delete_ride`, `IdService::delete_ride`, the `delete` handler on the ride route.
- [x] **2. Client: account client.** Tests: `ride()` GETs one ride, `deleteRide()` DELETEs it. Then
  both methods in `net/account.js`.
- [x] **3. Client: sync in `profile/backup.js`.** The fake account in `backup.test.js` holds rides
  per rider and lists them in `me`; the fake history saves and deletes. Tests for every rule in
  the spec's run, then `#held`, `#deleteAtAccount`, the fetch and remove steps, `forgetRides`,
  `deletedRides`, `onRides`. Existing results gain `pulled` and `removed`.
- [x] **4. Keys.** `openradlr.account.deletedRides` is a rider key (`storageKeys.test.js`) and
  stays out of the snapshot (`localData.js` `ACCOUNT_KEYS`, `localData.test.js`).
- [x] **5. Delete dialogs.** `deleteTexts("ride" | "rides", {account: true})` adds a line that the
  account deletes them too (`deleteConfirm.test.js`); English and German strings.
- [x] **6. Wiring in `main.js`.** The backup's history deletes a ride's stream with it; `onRides`
  reloads the open profile or reconciles achievements; deleting a ride or all rides calls
  `forgetRides` and starts a run; the dialogs get `account`.
- [x] **7. Docs.** Spec, ADR 0041, `docs/accounts.md`.
- [ ] **8. Verify.** `make check`; by hand with `make dev-id`: two browsers signed in to one
  account show each other's rides; a delete in one goes in the other after its next run.
