# Advent calendar: a ride a day in December

## Why

Zwift started "24 Days of Zwiftmas" on 1 Dec 2026: one featured route a day, a small
reward for riding it, and missed days can be caught up. It is a cheap, friendly reason
to get on the bike every day. We want our own version, live today, 1 December.

## What riders get

- In the start menu, from 1 Dec to 1 Jan (local time), an **advent calendar strip**
  above the route stage: "Advent calendar · Day 1 · Rolling Hills, 8 km · 0/24 done",
  with a button that picks today's route. It opens to 24 doors.
- **Doors**: days up to today are open and show their route and distance; done ones
  have a tick; later days stay shut with their number only. Clicking an open door
  picks its route on the Ride tab, ready to ride.
- **A door is done** by a kept ride on that door's route of at least its distance,
  started on or after that door's date and before 2 Jan. So missed days can be caught
  up until New Year; one ride counts for one door only (the earliest open one it fits).
- **All 24 done** earns a new achievement pin, "Advent" (secret until earned is not
  needed: it is listed like the others).

## Decisions

- Placement: start menu (owner's call). Catch-up until New Year (owner's call).
- Client only: computed from the kept ride records (`routeId`, `startedAt`,
  `distanceM`), like the achievements. No server, protocol or storage change.
- A fixed table of 24 days in one module: route id and distance per day. Uses only
  bundled routes; mostly short ones (20–40 min), weekends longer, Day 24 the Island
  Tour. A door whose route this server doesn't offer is shown but can't be picked.
- The year is part of the table (2026); next year needs a new table.

## Non-goals

- No in-ride banner per door, no XP or currency, no unlockable kit, no leaderboard.
  (A banner is a nice follow-up.)

## Approaches considered

1. **Client-side table + records (chosen)**: ships today, works offline and per rider.
2. Server-side daily challenge in `/api/info`: lets the operator change days, but
   needs a server release and protocol docs; too slow for today.
3. Reuse season goals: goals are weekly and user-made; forcing a daily fixed route
   into them muddles both.

## Left to the builder

The exact day table, the strip's look (match the existing cards), German texts.
