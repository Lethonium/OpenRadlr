# Scheduled events

Events run on a timetable, so riders meet at a known time. There are three kinds:

- **Group ride** — everybody rides together at a pace the group keeps by
  sharing power. About 45 minutes, 18 km.
- **Race** — a few laps (about 12 km), first across the line wins. About
  25 minutes.
- **Team time trial** (custom timetable) — teams of two to six race on a
  shared clock. The host picks which finisher sets the team time.

Events are opt-in: you only take part if you join, and everybody else keeps
riding where they are.

## Taking part

The start menu lists the coming events with their start time and how many
have entered. Each event has a **lobby** that opens 10 minutes before the
start (`OPENRADLR_EVENT_LOBBY_S`). Join from the menu, or press <kbd>J</kbd>
while the banner `Group ride starts in 9:12 · J to join` is shown. In the
lobby you ride around as usual; at the start the entrants are lined up in
rows behind the line (distances count from the line for every row). A
group ride can also be joined while it runs (you start behind the last
rider). Races and team trials close at the start. Turns are locked while you are in an
event.

**I'm in** on an event whose lobby is still closed signs you up. The list shows
how many riders are coming, never who: you need no account, and the server gets
a random number your device makes for that one start, not your name. It keeps
the count until an hour after the start (`event-signups.json` in the data
folder). Press the button again to take it back. Signing up reserves nothing:
you still join when the lobby opens, and so can everybody else.

**Calendar**, next to it once you're in, downloads a calendar file (`.ics`):
open it and your calendar reminds you when the lobby opens. Taking back your
sign-up doesn't remove the entry from your calendar.

In the Android and iOS apps the phone reminds you itself, about half an hour
before the start (Android: between 75 and 15 minutes). The app asks for the
notification permission the first time you sign up, never before. In a browser
OpenRadlr asks for no notification permission. How it works:
[Event reminders](app.md#event-reminders).

The list shows the next four events and those you signed up for; **Show all
events** opens the rest of the week.

Events you finish appear in the ride name (`OpenRadlr group ride · <route>`)
and the summary shows the results: place and time for a race, distance and
average W/kg for a group ride, plus the energy you gave and received.

### Timetable

Built in is one event a day, so riders meet instead of spreading over the day.
The time takes turns between the evenings of three parts of the world, and each
of them has a group ride and a race every week. The list shows the times in
your own time zone.

| Central Europe | What | Good for |
| --- | --- | --- |
| Monday 19:30 | group ride | Europe |
| Wednesday 02:30 | group ride | the Americas: Tuesday 20:30 in New York, 17:30 in Los Angeles |
| Wednesday 12:00 | group ride | Asia and Australia: 20:00 in Tokyo, 22:00 in Sydney |
| Thursday 19:30 | race | Europe |
| Saturday 02:30 | race | the Americas: Friday 20:30 in New York, 17:30 in Los Angeles |
| Saturday 12:00 | race | Asia and Australia, and midday in Europe |
| Sunday 16:00 | longer group ride, 40 km | Europe, and the morning in the Americas |

The times follow Central Europe's clock with its summer time, so elsewhere they
can move by an hour: in the northern summer Tokyo rides at 19:00 and Sydney at
20:00.

Every event of the week has its own route, the same each week. Tracks shorter
than 2 km and routes longer than 50 km are left out, and races stay on routes
up to 16 km. Race laps are chosen to come close to 12 km.

`OPENRADLR_EVENTS=hourly` brings back the busy timetable: a group ride every
hour at :00 with the routes taking turns, and a race every two hours at :20.
With a single route the race replaces that hour's group ride. With an even
number of routes only those at odd positions (counting from 0) get races.

An event that is already running when the server boots is skipped: it restarts
as upcoming for its next slot.

## Team time trials

Agree on a code with your teammates, then enter it in **Events** and press
**Join**. Use 2–8 letters (A–Z) or digits. Case does not matter. The code is
your team name in the results, so use a public name. On the road, **J**
opens Events for a team trial. To switch teams, leave and rejoin in the lobby.

All teams start together. A team needs at least the number of riders shown
in the lobby and can have up to six. Short teams stay on their regular ride.
There are no event bots or shared watts. You only get a draft behind a
teammate. Other riders still take up space on the road.

**Pull** names your front rider. The gap compares the scoring riders of
your team and the leading team. For example, with `nth` set to 3, a team
of four sees how far its third rider trails the leading team's third rider.
Once that rider crosses, the team's time is fixed. A fourth rider can stop
without costing the team its result. Completed crossings still count if a
rider disconnects. Equal times share a place.

The results open when all teams have a time or cannot finish, or when the
time limit expires. Teams with too few finishers appear as DNF.

## Power sharing

In a group ride the strong help the weak, so nobody rides alone:

- Each second the server compares everybody's position with the group's
  *lower median*. Riders more than 15 seconds ahead of it give power to the
  riders behind; the share grows over 30 seconds of gap up to 40 % of their
  power, and changes ease in over about 3 seconds.
- What is given is exactly what is received. A receiver gets at most +100 %
  of their own power.
- It only changes the simulated physics. Your trainer's resistance, the
  power shown, and the FIT/TCX file and Strava upload keep your real power.
- It needs at least 3 riders in the group. Event bots always fill up the
  group, so it works on a quiet server too.

The ride screen shows it as `−50 W → Anna, Ben` (you give) or
`+30 W from Chris` (you receive).

## Race categories

Scheduled races start in waves, so you race people of about your own level. Your
[riding level](#riding-level) gives the category:

| Category | Riding level |
| --- | --- |
| A | over 4.0 W/kg |
| B | 3.2 to 4.0 W/kg |
| C | 2.5 up to 3.2 W/kg |
| D | under 2.5 W/kg |

- The event list and the lobby banner show your category. Name tags and the results show
  the letter too.
- You can **race up** in a stronger category when you join, never down.
- The strongest wave starts first, the next ones 15 seconds apart. A later wave waits on the
  line and sees its own countdown. Its clock and its places start with it.
- If you would be the only human in your wave, you ride with the next one: the stronger one if
  there is somebody in it, else the weaker one. With nobody in either you race the bots of your
  own category.
- Nobody is stopped from riding above their category's level.

The letters are the same in the game and in `client/public/js/ride/raceCategory.js`; the rules
are in `server/crates/sim/src/category.rs`. Races started from the menu, group rides and team
trials have no categories.

## Bots in events

For races and group rides, event bots are drawn once, when the event starts, from the entrants' W/kg:
for each human 4 bots, up to 24 (a bots-only event has 12).

- 70 % are pack bots at 0.95–1.10 × a human's W/kg.
- 30 % are spread from 2.0 to 4.5 W/kg, widened to cover the humans.

In a race each wave gets its own bots: 4 for each human in it, sharing the 24 between the
waves. There the 30 % are spread over the category's range instead (A up to 4.8, D from 1.8 W/kg).

They never change strength during the event. Bots are marked as bots in the
lists and results.

## Riding level

Events need a W/kg for each rider. The client estimates a **riding level**
and sends it when joining; it falls back to your FTP, then to 2.8 W/kg.

- Rides of 20 minutes or more can only raise it: best 20 minutes × 0.95, by
  at most 5 % per ride.
- Finished races move it by at most 5 % either way toward your race average.
- Changing your FTP resets it.

The start screen shows it as `Riding level 3.1 W/kg (from your rides)`.

## Hosting

| Variable | Default | |
| --- | --- | --- |
| `OPENRADLR_EVENTS` | `default` | `default` (the built-in event a day), `hourly` (a group ride every hour, a race every two), `off` (no events) or the path of an events file |
| `OPENRADLR_EVENT_LOBBY_S` | `600` | Seconds the lobby opens before the start (0–3600) |

With a lobby above about 900 seconds events of the built-in timetables can
overlap. The server refuses to start then, naming the two events.

### Events file

A JSON array replacing the built-in timetable. An entry either starts `at` a
time of day, on every day or on the `days` you name, or repeats every `every_s`
seconds, starting `offset_s` after the Unix epoch (so the hour boundaries are `0`).

| Field | | |
| --- | --- | --- |
| `id` | required | unique |
| `name` | required | shown in menus |
| `kind` | required | `race`, `group_ride` or `ttt` |
| `nth` | optional, 2 | scoring finisher (2–6), only for `ttt` |
| `route_id` | required | a route id from `routes/` |
| `laps` or `distance_m` | exactly one | the length |
| `at` or `every_s` | exactly one | time of day such as `"18:30"`, or the repeat interval in seconds |
| `days` | optional, every day | only with `at`: some of `"mon"` … `"sun"` |
| `zone` | optional, `utc` | only with `at`: `utc` or `central_europe` (follows summer time) |
| `offset_s` | optional, 0 | only with `every_s` |
| `lobby_s` | optional | default `OPENRADLR_EVENT_LOBBY_S` |
| `duration_s` | required | time limit, after which the event ends |

A race or team trial needs a lobby above zero (`lobby_s`, or `OPENRADLR_EVENT_LOBBY_S` when
the entry has none), because it cannot be joined once it runs; a group ride may
have none. Unknown fields are rejected. Events on the same route must not overlap
(lobby included); unknown routes, duplicate ids and zero lengths stop the
server at startup.

```json
[
  {
    "id": "evening-flats",
    "name": "Evening ride · Riverside Flats",
    "kind": "group_ride",
    "route_id": "riverside-flats",
    "distance_m": 15000,
    "at": "18:00",
    "days": ["tue", "thu"],
    "zone": "central_europe",
    "duration_s": 2400
  },
  {
    "id": "col-race",
    "name": "Col race",
    "kind": "race",
    "route_id": "col-de-la-forge",
    "laps": 1,
    "every_s": 7200,
    "offset_s": 1200,
    "lobby_s": 300,
    "duration_s": 1800
  }
]
```

The first runs on Tuesdays and Thursdays at 18:00 in Central Europe, the second every two hours at :20.
For a daily team time trial at 18:00 UTC, use this events file:

```json
[
  {
    "id": "club-tt",
    "name": "Club time trial",
    "kind": "ttt",
    "nth": 3,
    "route_id": "rolling-hills",
    "distance_m": 12000,
    "every_s": 86400,
    "offset_s": 64800,
    "duration_s": 2400
  }
]
```

See the [protocol](protocol.md#scheduled-events) for the wire format.
