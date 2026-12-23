# 55. Routes ridden one way

Date: 2026-12-23 · Status: proposed

## Context

Every server route was a loop. A famous climb (#211) has a bottom and a top; closing it with a
straight line back would be a ride through the air. [ADR 0048](0048-local-gpx-rides.md) already ends
an imported track at its last point, but alone and on the device.

## Decision

A route file with `"loop": false` is ridden once. The simulation adds no closing segment, keeps
positions between the first and the last point, and holds a rider who reaches the end there. The client
finishes the ride when its rider is at the end. Bots that arrive leave, and new ones start further
down.

Gaps on a loop wrap around: more than half a lap ahead means behind. On a one-way route they wrap at
twice its length, so the same rule holds for every pair of riders and the code that asks for gaps
stays as it is.

There are no races and no scheduled events on a one-way route: both count laps and line riders up
behind the start line.

## Consequences

Climbs are shared worlds like any other route: drafting, bots and chat work as they do on a loop.
A one-way route must not have a `map` with a road network yet: turning off and joining
assume loops. A race to the top would need a finish by distance and a grid on the first metres.
