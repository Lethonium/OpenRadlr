# 52. Race waves are held riders in one race

2026-12-23 · Proposed for #205

## Context

A scheduled race put everyone on one start line, from beginners to very strong riders. Races
should start in waves by riding level, each with its own start, bots and results. The world
runs one race per route: one state machine, one clock, one list of finishers.

## Decision

Keep one race per route. Each rider in it can carry a wave: a category and how long after the
race it starts. The world holds the rider on the line until then, and subtracts it from their
time. Places count the finishers of the same category. The events code assigns the waves when
the race starts; `category.rs` holds the bands and the rule for riders who would be alone.

## Consequences

Manual races, laps, the grace period and reconnecting work as before, and old clients still see
one race. The waves share the road, so a fast rider of a later wave can catch and draft an
earlier one. The race ends when the last wave has finished. Separate races per category would
have needed several clocks and result lists per route in the world and in the protocol.
