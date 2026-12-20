# 48. Ride imported GPX tracks on this device

Date: 2026-12-16 · Status: proposed · Builds on [ADR 0001](0001-dependency-free-simulation-core.md) and [ADR 0041](0041-account-ride-sync.md)

## Context

A rider wants to train on a familiar road (#201). A track may start at home. The server
knows only its configured routes, and an account may be shared across devices. Riding a
private route should work without publishing it or adding a route service.

## Decision

- Convert the file in the browser. Store a route and its card under a random id in the
  active rider's IndexedDB. Discard the source XML. Use the track's own elevation and
  the existing standalone world generator.
- For this route, `SoloRide` takes the place of the game connection. Advance a single
  bike from trainer readings in steps of at most 50 ms. Feed state and road grade into
  the same views, resistance control and recorder that handle server rides. An open
  road ends at its last point. A loop keeps going.
- Generate the browser's speed step and rider parameters from the simulation crate's
  `physics.rs`. Commit the small ES module so serving the client requires no compiler.
  A test checks the source hash. After changing the physics or its scalar adapter,
  run `tools/solo-physics.sh` with the toolchain listed there.

## Consequences

- The game protocol stays unchanged. Solo rides have no game socket, races, vehicles,
  chat, second-screen relay or native background session.
- The imported route and per-second GPS stream stay on this device. Linked accounts
  still sync ride summaries and progress, which can reference the opaque route id.
  Deleting a route leaves its recorded rides in history.
- The finish and recovery screens omit Strava upload for these rides. Downloaded
  activity files can reveal the real location. Sharing routes or syncing them between
  devices would need a separate decision about consent and deletion.
