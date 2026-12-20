# Personal bests on climbs and sprints

The first step of #202 gives a rider a result at the end of a complete
effort. The existing lap ghost and split settings stay independent.

## Timing

Use each climb or sprint marker's distance and length. The route id, type,
start and length form the key, so changing a name or inserting a marker
keeps the record. A changed timed stretch earns a separate record.

Watch the rider's server positions on one connection. Interpolate the
elapsed ride clock at each boundary and round the difference to tenths of
a second. The ride clock excludes pauses. A marker can span the lap line
(Rolling Hills) and two can be active together (Haría on Lanzarote).

Only a full crossing counts. Joining midway, switching routes, going
off route, reconnecting or jumping past a boundary cannot earn a best.
Use the ghost lap's 60 m limit for a single forward step.

## Result and storage

The ticker shows a name or the kind and start distance, the time, and
whether it beats or matches the previous best or how far behind it was.
Only rides with measured power can set a best. The simulator and phone
paddles show the time as unsaved, just as for a failed write.

Keep one time per segment under the rider's `openradlr.segmentBests` key.
Account snapshots carry the same map in `segmentBests`. Apply the fastest
time per id as for laps in [ADR 0042](../../adr/0042-account-profile-sync.md).
A missing field contributes nothing. The server already stores opaque
snapshots. Your data counts, exports and deletes these times separately.

A history of attempts, trends and public rankings belong to later steps.
