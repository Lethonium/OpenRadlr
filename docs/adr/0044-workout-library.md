# 44. Sync custom workouts individually in the rider snapshot

Date: 2026-12-16 · Builds on [ADR 0042](0042-account-profile-sync.md)

## Context

Riders can create workouts without signing in (#207). Two devices may edit
different workouts before their next backup. Sending a single dated setting
for the whole library would let one change erase the other.

## Decision

Store the library under the rider setting `openradlr.workouts`. Each entry
holds a random id, a change date from the account client's clock and the same
bike `.zwo` that the rider can export. Deleting replaces the file with null.
The usual snapshot already carries this setting. When adopting snapshots,
take a newer valid entry for each id. A tie keeps the local entry.

## Consequences

Different workouts can have the same name. Another device's older snapshot
cannot bring back a deleted workout. Delete markers stay in the library.
The settings export includes the library and a settings reset clears its
local copy. A linked account can restore it on a later sync. The server
continues to store opaque snapshots.
