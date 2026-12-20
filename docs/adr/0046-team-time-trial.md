# 46. Score team time trials on a shared clock

Date: 2026-12-16 · Status: proposed · Extends [ADR 13](0013-scheduled-events.md)

## Context

In a team time trial (#216) friends need to start together, share a
slipstream and get one result. Riders from other routes can pass them on
shared roads. Those riders must still occupy their lanes.

## Decision

Use the scheduled event lobby and a team code scoped to one occurrence.
Line up all qualifying teams at once. Reuse the event distance tally,
which accepts laps and exact distances and records each crossing on the
same clock. The host sets one scoring position for every team. Preserve
completed crossings even when a rider leaves.

Assign each team a distinct drafting group for the trial. Use the same
group identifier throughout the world, including roads shared by routes.
Apply the restriction to drag reduction after finding the nearest rider.
The normal spacing and passing rules therefore still apply.

## Consequences

No club membership or account is needed. Codes are public in the results
and anyone with the code can join before the start. Fewer than the required
number at the start means no entry. Losing too many riders during the event
means a DNF. The built-in timetable stays unchanged.
