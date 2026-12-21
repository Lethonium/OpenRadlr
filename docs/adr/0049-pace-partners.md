# 49. Pace partners share a loop

Date: 2026-12-16 · Status: proposed

## Context

The free-ride bots of [ADR 0022](0022-bots-as-characters-with-tactics.md)
move around to keep people company. A rider looking for a steady effort
needs a wheel that stays on the road even when nobody is nearby (#210).

## Decision

The first route that allows bots hosts a small permanent cast. These bots
count towards the existing population target and keep their pace instead
of attacking or entering races. Ordinary physics and lane changes still apply.

Advertise the available W/kg values for that loop. Resolve a rider's chosen
pace inside the game loop at join time, after the client has loaded the
world. The first snapshot shows the rider in the draft.

## Consequences

Riders at the same pace can meet. The client never has to chase a cached
position. Small servers offer fewer paces to leave a slot for a human.
On a busy loop the permanent bots remain when ordinary bots make room.
