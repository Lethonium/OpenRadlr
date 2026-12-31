# 56. Few events at fixed times, and sign-ups without an account

## Context

The built-in timetable (ADR 13) had a group ride every hour and a race every
two. That is more than 30 events a day for a small community, so most ran with
bots only. A rider who looked at the list also could not see whether anybody
else would come, and so had no reason to come back for it (#261).

## Decision

- **One event a day by default.** We don't know where riders live, so the time
  takes turns between the evenings of Europe, the Americas, and Asia and
  Australia. Each has a group ride and a race every week, and a longer ride on
  Sunday suits both Europe and the Americas. `OPENRADLR_EVENTS=hourly` keeps
  the old timetable.
- **Times follow a clock, not the epoch.** An entry can start `at` a time of
  day in `utc` or `central_europe`. The summer-time rule of the EU is a few
  lines in `openradlr-sim`; a time zone database would be a large dependency
  for one zone.
- **Sign-ups count riders and nothing else.** The device makes a random token
  for each start and sends it with `POST /api/events/sign-up`. The server
  publishes only the number. No account is needed, and tokens of different
  starts can't be linked to each other.
- **The phone reminds, not a server.** The apps schedule a local notification
  for each sign-up; a browser can't, so it offers a calendar file. Push messages
  would need stored addresses and a push service for every host. On Android the
  notification may be up to an hour late, so it is set 75 minutes before the
  start instead of asking for the exact alarms riders must allow in the settings.
- **A sign-up is not a seat.** Riders join in the lobby as before, signed up or
  not.

## Consequences

- Anybody can raise a number by sending more tokens. At most 8 per network
  address and start keeps this small. Addresses stay in memory and are never
  written to the disk, so the limit starts again after a restart.
- A rider who clears the browser's data can't take back a sign-up.
- Everybody has two or three events a week at a good time, not one a day. Hosts
  with riders in one place set their own times with an events file.
- Elsewhere the times move by an hour with Europe's summer time.
- Older clients show the new timetable without the sign-up; newer clients on an
  older server keep the mark on the device only.
