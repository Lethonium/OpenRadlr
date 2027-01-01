# Protocol (version 2)

JSON text frames over a WebSocket at `/ws`. Every message has a `type`.
On a server that requires Strava, `/ws?rider=<id>` names which rider of a shared
browser joins; without it, it is the first one
([ADR 53](adr/0053-strava-session-per-rider.md)).
Distances are metres, speeds m/s, power watts, times seconds, grades percent.

## Handshake

```text
client                                server
  │ hello {protocol_version: 2}        │
  │ ─────────────────────────────────► │
  │ ◄───────────────────────────────── │ welcome {server_name, route_id, …}
  │ join {name, weight_kg, route_id?}  │
  │ ─────────────────────────────────► │
  │ ◄───────────────────────────────── │ joined {rider_id, resume_token}
  │ ◄───────────────────────────────── │ state, resistance, event, …
```

A wrong protocol version is answered with `error {code: "protocol_mismatch"}`
and the connection is closed. A server hosts one world per map: the routes of
a map share its roads and one simulation, a route without a map is a world of
its own ([ADR 10](adr/0010-one-connected-world.md)). `route_id` picks the
route to ride (see `GET /api/info`), without it the rider joins the default
route named in `welcome`. `route_id: "spin-studio"` joins the spin studio
([ADR 11](adr/0011-spin-studio.md)) instead: the rider gets `studio_state`
instead of `state` and no `resistance` (targets come from the class plan).

A connection must send `hello` and `join` within 15 s, and a joined
connection that sends nothing for 120 s is closed (`handshake_timeout`,
`idle_timeout`). A riding client sends telemetry about 4 times per second, so
this only catches dead connections. A workout client sends no telemetry:
it repeats its current `workout` message every 30 s as a keepalive.

A rider who sends only 0 W telemetry for `OPENRADLR_AFK_TIMEOUT_S` seconds
(default 1800; 0 turns this off) is warned with `afk_warning`. Each warning
allows 120 s to answer: `stay` restarts the clock with `OPENRADLR_AFK_REMINDER_S`
(default 600) until the next warning; `leave` ends the ride at once. Three
warnings can be stayed, the fourth only allows leaving. An unanswered warning
ends the connection with `afk_timeout` and removes the rider as `leave` does,
without a grace period. Any telemetry with power above 0 resets everything.
Workout riders are exempt.

## Client → server

A rider using power estimated from heart rate (#214) sends `"device":"hr"` in
`join`, including on reconnect. This optional device value extends protocol 2
like `workout`. Deploy the server before offering the mode, since older
servers reject the new value. The client estimates watts locally and sends
ordinary `telemetry` without cadence. Neither beats per minute nor the
calibration points appear in game telemetry.

The server echoes `hr` in `riders[].device` so peers can label estimates.
These riders can enter group rides. Starting a race, joining a countdown
or entering a scheduled race returns `race_rejected`. Switching to `hr` when
resuming withdraws the rider from their previous event and race.

| `type` | Fields | When |
| --- | --- | --- |
| `hello` | `protocol_version`, `client_version` | first message |
| `join` | `name` (1–24 chars), `weight_kg` (30–200), `route_id`?, `ftp_w`?, `level_w`?, `device`?, `vehicle_code`?, `invite_code`?, `public_key`?, `signature`?, `features`?, `share_effort`? | after `welcome`; `ftp_w` sets the studio's targets (default 2.5 W/kg); `level_w` is the riding level the event bots are matched to; `device` is `trainer` (default), `sim`, `paddle` (phone paddles) or `workout` (no bike: a parked bodyweight workout at the route start; the studio refuses it with `unknown_route`, and `vehicle_code` and `resume` are ignored); `vehicle_code` boards that vehicle on joining (the server picks the world from it, `route_id` is ignored); `resume_token` and `resume` (`route_id`, `distance_m`) come back after a dropped connection, see [Reconnecting](#reconnecting); `features` is a list of optional extras, and `"studio_riders"` adds the spin studio's riders to `riders[]` on a world with the studio building (unknown entries are ignored), `"walkers"` sends the rider the world's [people on foot](#people-on-foot), `"ferry"` lets them take [the ferry](#the-ferry); `screen_key`? (the tablet's second-screen key, 32 lowercase hex characters: the connection becomes the host of that screen, see [Second screens](#second-screens)) |
| `telemetry` | `power`, `cadence`? | about 4 Hz |
| `input` | `action`: `lane_left` \| `lane_right` | on key or button press |
| `start_race` | `laps` (1–`OPENRADLR_MAX_RACE_LAPS`) | a rider on a route when no race is running there, except with estimated power |
| `join_race` / `leave_race` | – | enter or leave the race whose countdown runs |
| `join_event` | `event_id`, `team`?, `category`? | enter an event whose lobby is open (a running group ride too). A team code is required for `ttt`. `category` (`A` to `D`) races up in a stronger category than your level's; a weaker or unknown one is ignored |
| `leave_event` | – | withdraw from the event |
| `turn` | `edge` (a road leaving the junction ahead) or `null` | before a junction: the road to take there; `null` stays on the route (straight on off it) |
| `invite` | `blocked`? (names, default none) | asks for the code of my [invite link](#invite-links), answered with `invite`; `blocked` replaces the names that can't use it. Refused with `in_workout` during a workout; the spin studio ignores it |
| `create_vehicle` | `kind` (`tandem` \| `beer_bike`), `seats` (beer bike: 5, 7 or 9; a tandem ignores it), `bots` (default true: seat bots fill free seats) | start a [shared vehicle](vehicles.md); the sender becomes captain |
| `board_vehicle` | `code` | board the vehicle with this code (case and spaces ignored) |
| `leave_vehicle` | – | get off; you ride on solo |
| `pause` | `rest`? | pull over for a pause: the rider brakes to a stop (even downhill), ignores power and moves onto the shoulder; `riders[].parked` is then true. With `rest` (the id of a rest spot, 1–24 of `a-z`, `0-9` and `-`; anything else counts as left out) the break is taken at that spot, on the lowest seat nobody has there, and `riders[].rest` says so; asking again keeps the seat. A `pause` without `rest` gets a resting rider up: still parked, on the way back to the bike. Refused with `pause_rejected` in a race, an event or a vehicle; the spin studio ignores it |
| `resume` | – | ride on after a pause |
| `workout` | `exercise`: `squats` \| `situps` \| `pushups` \| `jumping_jacks` \| `plank` \| `burpees` \| `sun_salutation` \| `forward_fold` \| `downward_dog` \| `cobra` \| `child_pose` \| `low_lunge` \| `pigeon` \| `null`, `side`?: `right` \| `left` | the exercise being done now, or `null` for rest; `side` applies to the sided poses `low_lunge` and `pigeon` only (default `right`; dropped for any other exercise or rest; an unknown one gets `unknown_side`); only for a `workout` rider (others get `not_in_workout`, an unknown id `unknown_exercise`). A workout rider gets `in_workout` for `input`, `start_race`, `join_race`, `join_event`, `turn`, `create_vehicle`, `board_vehicle`, `pause` and `resume`; `telemetry` is ignored |
| `chat` | `text` (≤ 200 chars) | at most 5 in a row, then one every 2 s. Offensive words are masked with `*` (as in rider names), see [Moderation](#moderation) |
| `cheer` | `rider_id` | a friendly "nice ride" for one other human rider on the same map, or in the same studio room (#260); no reply. 5 in a row, then one every 10 s (`cheer_rate_limited`). Cheers for oneself, bots, riders of other apps and unknown riders are dropped. People on foot send it too, with the same limit |
| `report` | `rider_id`, `reason`: `chat` \| `name` \| `other` | reports another human rider to the operator; no reply. 3 in a row, then one every 20 s (`report_rate_limited`). See [Moderation](#moderation) |
| `report_walker` | `walker_id`, `reason` as in `report` | reports somebody on foot (`walkers[].id`, counted apart from the riders' ids); only from a rider, no reply, and it shares the limit of `report` |
| `leave` | – | leaving on purpose: the rider is removed at once and the server closes the connection |
| `stay` | – | answer to an `afk_warning` that has `can_stay`; ignored when no warning is open or it is the final one. Leave now in that warning sends `leave` |
| `roam_join` | `name`, `route_id`, `look`? | instead of `join`: enters the world of `route_id` on foot, see [People on foot](#people-on-foot) |
| `roam` | `x`, `y`, `z`, `yaw`, `mode`, `speed` | where a walker is, at most 15 per second; no reply |
| `look` | `look`: 1–48 characters of `0-9a-z` | the rider's look (#25), a code the clients define (`client/public/js/profile/riderLook.js`); the server keeps it and passes it on unread as `riders[].look`. Send it after `joined` and again on a change; a malformed code gets `invalid_look` |
| `pair_offer` | `key` (32 lowercase hex characters), `name` | a tablet offers a pairing code for its screen key; no `join` needed, after `hello`. See [Second screens](#second-screens) |
| `pair_claim` | `code` | a phone claims a pairing code; no `join` needed, after `hello` |
| `watch` | `key`, `view`?: `data` (default) \| `world` | a phone watches the screen `key` instead of joining; takes no seat. See [Second screens](#second-screens) |
| `display` | `data`: a JSON object, at most 2048 bytes serialised | a joined host sends opaque data for its paired screens, at most 2 per second. Bigger or faster messages are dropped without a reply |

The optional `join.tan` (#92) is the rider’s cycling tan, an integer from 1 to 4.
The client derives it from recent rides and sends only the step, independently of
the `look` code. The server keeps it for the ride, including reattachments, and
passes it on as `riders[].tan` in road and studio states, including riders visible
through the studio windows. Zero or absent means the original skin tone and is
omitted from state. Clients derive a bot’s tan from its `style`.

## Server → client

| `type` | Fields |
| --- | --- |
| `welcome` | `protocol_version`, `server_name`, `server_version`, `auth_mode`, `route_id`, `grace_s` (how long a dropped rider is kept), `challenge` (random per connection, see [Signed join](#signed-join)) |
| `joined` | `rider_id`, `resume_token` (send it back in `join` after a dropped connection), `physics` (`mass_kg` rider plus bike, `cda_m2`, `crr`, `air_density`: what the server rides you with on a solo bike), `beside`? (the rider an `invite_code` put you next to) |
| `invite` | `code` | the code of my invite link, the same for the whole ride |
| `state` | `tick`, `riders[]` (the riders around you), `race` (your route's, see below), `route_riders` (`humans`, `bots`, `remote`?: everyone on your route; `remote` counts riders of other apps, see below, and is left out when 0), `event`? (your route's scheduled event, see below), `vehicle`? (your own vehicle, see below), `ferry`? (on a map with a [ferry](#the-ferry): seconds into its round) — about 4 Hz |
| `studio_state` | spin studio only, for the rider's room: `tick`, `room` (0-based), `rooms`, `class` (`id`, `name`, `starts_at_s` Unix time, `elapsed_s` — negative in the lobby), `riders[]`, `road_riders[]`? (what the room's windows show, in the shape of `state`'s `riders[]`: the riders on the road outside the studio building and the riders of the other rooms, the latter with `studio`; left out when empty and on servers without the valley map) — about 4 Hz |
| `resistance` | `grade_percent` — when the grade under the rider changes |
| `event` | `event` with a `kind` (see below) |
| `roaming` | `walker_id`: the answer to `roam_join` |
| `walkers` | `walkers[]` (`id`, `name`, `look`?, `x`, `y`, `z`, `yaw`, `mode`, `speed`): the people on foot in your world, without yourself, all of them (at most 50; to walkers the nearest first) — about 10 times a second while there are any, and one empty list after the last has gone. To walkers, and to riders who asked for it with the `walkers` feature |
| `afk_warning` | `leave_in_s` (the answer window), `can_stay` (false on the final warning) — see the paragraph on timeouts above |
| `chat` | `rider_id`, `name`, `text` |
| `cheer` | `rider_id` or `walker_id` (one of the two), `name`: this rider, or somebody on foot, cheers for you; sent to you alone. The client shows nothing from blocked riders, or at all when the rider turned cheers off |
| `error` | `code`, `message` |
| `pair_code` | `code` (6 characters), `expires_in_s` (300): the code for the screen the connection offered; a new `pair_offer` replaces it |
| `paired` | `key`, `name` (the name the tablet offered): the screen the phone is now paired with |
| `pair_claimed` | – : sent to the offering connection when its code is claimed |
| `watch_status` | `live` (the screen's tablet is riding), `name`: sent when the watch starts and whenever the host arrives or leaves |
| `display` | `data`: the host's opaque display data, as sent |

`riders[]` holds the riders on the server, whatever their route or distance, up
to `OPENRADLR_MAX_VISIBLE_RIDERS` (default 200). You, your vehicle's seats and
everyone entered in your route's race are always in; the rest fill up with
humans first and then bots, nearest first. Entries: `id`,
`name`, `is_bot`, `route` (the route's id; on a map where bots roam (ADR 0063) everybody on a road of the receiver's route is on that route, people too unless they are in a race, an event or a workout; an app without the `ferry` feature is told another route instead of one with a ferry in it; `null` off every route after a
turn), `distance` (position on the lap of *their* route; off every route the
metres since leaving it), `road` (on a road network: `edge`, `dir` 1 along the
road's points or −1 back, `offset` metres along it from where the rider
entered it, optional `odometer` in metres ridden since joining (only for the
viewer, continuous across turns and laps), `next` the road they take at the next junction: their pick, else
their route's, straight on off every route, and `bound`, only for the viewer: the route their way leads back to while
they are off it between the two sides of its ferry, see [The ferry](#the-ferry)),
`lap` (in a race, else `null`), `lane` (continuous, 0 = leftmost in riding
direction), `speed`, `power`, and `device` (`sim`, `paddle`, `hr` or `workout`; left out for
trainers and bots, so clients can mark phone paddlers and workouts), `vehicle`? (`id`, `kind`, `seat`, `seats`, `captain`: true for the current captain's seat) and `cadence` (only for seated riders, so each seat pedals at its own rate) and `parked` (true while pulled over for a pause, left out otherwise; always true for a workout rider) and `rest` (`spot`, `seat` from 0: the rest spot where a parked rider takes a break, left out otherwise; the clients know the spots and their seats, the server only hands the seats out, and with more riders than seats the later ones stand, or stay at their bike when there is no room left) and `ferry` (`place`, `boat`?, `ashore`?: waiting for the ferry, on board or just landed, see [The ferry](#the-ferry); left out otherwise) and `exercise` (the exercise a workout rider does now, left out at rest) and `side` (`right` or `left`, only for a sided pose, so the view can mirror the left side) and `app` (the id of the other app, for example `incyclist`, on a rider shared through OpenBikeNet; left out for riders of this server) and `look` (the rider's look code as they sent it with `look`, #25; left out when they sent none). Bots also carry `team` (their kit: `zitrone`, `moos`, `kirsche`, `lavendel`, `kreide`, `schiefer`, `petrol` or `rose`), `style` (their riding type: `rouleur`, `climber`, `sprinter`, `attacker` or `tourer`) and `move` (what they are doing: `pull`, `attack`, `answer` or `sprint`; left out while they just ride), see [bots](superpowers/specs/2026-11-10-bots-design.md) (#64); humans never have these fields. Such a remote rider has `is_bot: false`, an `id` from `0xF000_0000` upwards (each shared route its own range of `0x0100_0000`; never reused while the server runs), no physics, no drafting and no `vehicle`; clients show the name as text and mark the app. They ride only on shared routes, and every rider of that world gets them, nearest first, with their `route` (ADR 0020, 0027). A studio rider shown on the road (only to clients who asked with `features`) has `route: null`, `studio` (`room`, `seat`), an `id` from `0xE000_0000` upwards, no `vehicle`, and counts neither in `route_riders` nor against the player limit. Riders of different routes draft each other
where they ride the same road the same way.

When a turn leaves the planned route, the server first tries the rider's last
named route, then the routes in `/api/info` order. The first route using the
chosen road in that direction wins. If none does, the rider goes off route.

Studio `riders[]` entries: `id`, `name`, `is_bot`, `seat` (0–7 front row,
8–15 back row), `power`, `cadence`, `speed` and `distance` (flat-road physics,
for the ride record), `on_target_pct` (share of the class within 10 % of the
target, `null` before the class), `class_kj` and `look` (as on the road, #25;
left out when the rider sent none). A studio rider shown on the road carries
their `look` too. Events and chat stay in the room.

`race` has a `phase`:

```json
{ "phase": "idle" }
{ "phase": "countdown", "laps": 2, "remaining_s": 7.5 }
{ "phase": "running", "laps": 2, "elapsed_s": 312.4, "results": [ … ] }
{ "phase": "finished", "laps": 2, "results": [ { "rider_id": 3, "name": "Swift Fox", "is_bot": true, "time_s": 601.2 } ] }
```

Event kinds: `rider_joined`, `rider_left`, `race_countdown`, `race_started`,
`rider_finished` (`position`, `time_s`), `race_finished`. Events go to the
riders of the route they happen on; chat goes to everyone on the map.

### Riding buddy

On a free ride a client can add this optional field to `join` (#96).

```json
{ "buddy": { "name": "Gus Tailwind", "days_away": 14, "recent_load": 33 } }
```

The cast is `Gus Tailwind`, `Penny Farthing` and `Sally Sprocket`. Other
names are ignored. Both numbers are unsigned 16-bit integers. `days_away`
is the difference in local calendar days since the last ride started
(`null` or omitted without history). `recent_load` is that ride's load
rounded to whole points (default 0). The server uses these to choose a pace
and never echoes them. A successful reattach keeps the existing buddy.

When a bot is available the server adds `is_buddy: true` to that bot in the
requesting rider's `state.riders[]`. Other riders see an ordinary bot. Wait
for the flag before greeting the rider. It can arrive after the initial
snapshot and two bots can share a name. Both changes are additive in v2.

### Scheduled events

`state.event` is present while a scheduled event of your route is in its lobby
or running ([events](events.md), [ADR 13](adr/0013-scheduled-events.md)):

```json
{ "id": "group-ride-rolling-hills", "name": "Group ride · Rolling Hills",
  "kind": "group_ride", "phase": "lobby", "starts_in_s": 552.0,
  "laps": null, "distance_m": 18000, "entered": true,
  "entrants": [ { "rider_id": 4, "name": "Anna" } ],
  "sharing": { "gap_s": 22.0, "given_w": 50, "to": ["Anna", "Ben"],
               "received_w": 0, "from": [] } }
```

`kind` is `race`, `group_ride` or `ttt`, `phase` `lobby` or `running`; `starts_in_s`
turns negative once running (relative times, so client clocks don't matter).
Exactly one of `laps` and `distance_m` is set. `sharing` is the power given
and received in a group ride, or `null`.

Game events (`event` message): `event_lobby` (`event_id`, `name`,
`event_kind`, `starts_in_s`), `event_started` (`event_id`, `event_kind`) and
`event_finished` (`event_id`, `event_kind`, `results[]`). Results have
`rider_id`, `name`, `is_bot`, `place`? and `time_s`? (races), `distance_m`,
`avg_wkg`, `given_kj` and `received_kj`. Event payloads use `event_kind`
because `kind` names the event type.

#### Team time trials (#216)

A scheduled `race` starts in waves by riding level (see [events.md](events.md#race-categories)).
`state.event` then carries `waves` (strongest first: `category`, `riders` — humans in it — and
`starts_in_s`, negative once it rides) and `category`, the viewer's wave, or their level's category
before they enter. In the lobby these are the waves as they would start now. While the race runs,
`riders[].category` is set for its riders, and `category` in `rider_finished`, `race.results[]` and
the `event_finished` results says in which wave `position`, `place` and `time_s` count. All of these
are left out for other races and events.

For `ttt`, `events[]` in `/api/info` and `state.event` carry `nth` (2–6).
Join during the lobby with a shared code, for example
`{"type":"join_event","event_id":"club-tt","team":"RED"}`.
The server trims whitespace and uppercases 2–8 ASCII letters or digits.
A missing or malformed code gets `invalid_team`, a seventh rider gets
`team_full` and late entry gets `event_closed`.

An entrant's `state.event.team` includes the code and rider IDs. During
the trial, `pull` identifies the front rider still on course and `gap_m`
is the distance behind the leader, measured on each team's Nth rider.
A team that can no longer finish has neither field. A timed team instead
has `time_s` and `place`.

```json
{ "code": "RED", "riders": [4, 7, 10, 12], "pull": 7, "gap_m": 15.4 }
```

While running, `riders[].draft_team` is an opaque number. The closest
rider ahead gives shelter only if both riders have the same value or both
omit it. This field is separate from a bot's kit (`team`).

`event_finished` keeps individual crossings in `results[]` and adds
`teams[]` in finishing order. Each entry has `code`, `riders`, and for
finishers `place` and `time_s`. A DNF omits both. These optional fields
and the new event kind keep protocol version 2.

### Shared vehicles

`state.vehicle` is present while you sit in a vehicle ([vehicles](vehicles.md),
[ADR 14](adr/0014-shared-vehicles-as-linked-riders.md)):

```json
{ "id": 2, "code": "K7Q3MD", "kind": "beer_bike", "captain": 5, "bots": true,
  "seats": [ { "rider_id": 5, "name": "Anna", "is_bot": false, "power": 180.0, "share": 0.21 },
             null ] }
```

`kind` is `tandem` or `beer_bike`; `seats` lists every seat in order, `null`
for an empty one; `share` is the part of the vehicle's total power, rounded to
0.01. Seated riders share one speed, position and lane, and `riders[]` sends
every seat of a vehicle as soon as one is in view. Game events: `vehicle_boarded`,
`vehicle_left`, `captain_changed` (each with `vehicle_id`, `rider_id`, `name`).
Lane and turn input from anyone but the captain is dropped.

Races are per route: `start_race` starts one on your route, only its riders
can join, and laps and results count along that route.

Error codes: `bad_message`, `protocol_mismatch`, `hello_required`,
`join_required`, `already_joined`, `invalid_name`, `invalid_weight`,
`server_full`, `unknown_route`, `race_rejected`, `pause_rejected` (no pause in a race, event or vehicle), `unknown_event`, `event_not_open` (the lobby is not open yet), `event_closed` (a race has started), `not_on_route` (the event is on another route), `turn_rejected` (no such road
at the junction ahead, or entered in a race), `device_not_allowed` (the
server turned the simulated trainer or phone paddles off), `chat_rate_limited`, `cheer_rate_limited`, `report_rate_limited`,
`unknown_vehicle` (no vehicle has this code), `vehicle_full`, `vehicle_elsewhere` (the code
belongs to another world; `message` is `route:<id>` to rejoin with), `not_captain`, `in_event` (seated riders can't join events or races and the other way round),
`invalid_vehicle` (unsupported kind or seat count), `vehicle_rate_limited` (`create_vehicle` and `board_vehicle` share a slow per-connection limit: 3 at once, then one every 2 s), `already_aboard`, `in_vehicle` (joining an event while seated),
`in_workout` (a riding message from a workout rider), `not_in_workout` (`workout` from a rider who did not join as one), `unknown_exercise`, `unknown_side`, `invalid_look`,
`afk_timeout` (no answer to an `afk_warning`; connection closed, rider removed without grace), `rate_limited` (connection closed), `handshake_timeout`, `idle_timeout`.
Second screens: `bad_screen_key` (a `screen_key`, `key` or pairing key that is not 32 lowercase hex characters), `pair_code_invalid` (unknown or expired code), `pair_code_expired` (an offering connection's code ran out; connection closed), `too_many_screens` (a fifth watcher; connection closed).

### People on foot

A walker explores a world without a trainer. `roam_join` takes the place of `join`; the answer is
`roaming`, or an `error` (`unknown_route`, `server_full` at 50 walkers per world, `invalid_name`, `invalid_look`). Names are
cleaned and masked as in `join`. A walker takes no rider's seat, is in no race and never in `riders[]`; from
then on it gets `walkers` and `state`, with the world's riders in it as in a rider's `state`, but without `event` and `vehicle`. Of more riders than
one `state` holds, a walker gets the humans first, then the bots nearest the world's origin.

Walkers place themselves: the server checks a `roam` message and passes it on, and simulates nothing. `x`, `y`
and `z` are metres in the client's world (each at most 20,000 from 0), `yaw` radians (passed on without its whole turns), `mode` 1–16 characters
of `a-z_`, `speed` metres per second, cut to 0–30. A message outside these limits is dropped without a reply.
Our client sends one when something changed, at most ten a second, and one a second as a sign of life; its modes
are `stand`, `walk`, `run`, `jump`, `swim`, `tread`, `sit`, `ride` (one of the bay's bicycles), `paddle` (the kayak;
`speed` 1 while paddling), `sail` (the catamaran; `speed` is how much sail stands, 0–1), and the gestures `wave`, `clap` and `cheer`,
made standing. Clients show an unknown mode as standing. A gesture near a rider also sends that rider a `cheer`. `leave` or a closed connection takes the walker out at once.
Whoever stays in one place (within a metre, so bobbing in the water counts too) with the same `mode`, looking the same way (`yaw` within 0.1), for as long as a rider may go without pedalling (`OPENRADLR_AFK_TIMEOUT_S`) gets the error `afk_timeout`, without a warning
before it, and the connection is closed: an open page in the background would hold one of the 50 places otherwise. Our client joins again with the next step.

### The ferry

A map file can have `ferries` (#337): two piers, and the boats' way between them. On such a map two boats go to and
fro by the time of day alone, so nobody has to send where they are. `state.ferry` is the server's clock as seconds
into the round (0 to 600, one decimal), and the rest is fixed: a round is 600 s, both sides have a departure at 0 and at
300 s, a crossing takes 200 s (the first and last 30 s of it slower, evenly up and down) and a boat lies in harbour for 100 s. At 0 boat 0 leaves side 0 (the first of the file's
`ends`) and boat 1 leaves side 1; at 300 s it is the other way round.

A pier is a road that only starts where the riders' `turn` says so: `turn` with the edge `<ferry id>:<place>` (for example
`beach-ferry:bay-jetty`). It is refused with `turn_rejected` unless the app asked for the `ferry` feature in
`join`, and in races, events and shared vehicles. At the end of the pier the server stops the rider, whatever the power, and from
then on `riders[].ferry` tells how it goes on:

- `{place}`: waiting on the pier, `road` is the pier. `place` counts from 0, everybody has their own. `resume` turns
  the rider round, off the pier again.
- `{place, boat}`: on board from the next departure on, with `route: null` and without `road`: the position is the
  boat's. `resume` gets `pause_rejected`.
- `{place, ashore: true}`: landed, `road` is the pier on the other side, and the rider stands. Pedalling for 2 s (30 W
  or more), or `resume`, rides off.

`distance`, `odometer` and `speed` stand still all the while. Who loses the connection crosses all the same and can
come back on board within the [grace period](#reconnecting). `riders[].parked` is true all the while.

A route can have a ferry in it ([ADR 0064](adr/0064-routes-from-recipes.md)): its file has `gaps`
([routes.md](routes.md#road-networks)). There `road.next` is the pier without any pick, and after landing the route goes on.
Who picks the first road of the gap's `around` instead is led along those roads to the same place. On either way `route` is another route or `null`,
and the viewer's `road.bound` is the id of the one they come back to; it is gone when they turn off elsewhere. Such a
route is not in `routes[]` of `/api/info` but in `crossing_routes`, and `join` and `resume` on it without the `ferry` feature get
`unknown_route`. Nor can such an app board a vehicle there (`invalid_vehicle`) or start beside a friend on it (it starts as usual).
The route has no races, scheduled events or pace partners, and a vehicle on it goes round by road.

### Pace partners

A route with pace partners lists their flat-road targets in `pacers_wkg` in
`GET /api/info`, for example `[1.5, 2.2, 3.0, 4.0]`. To start in a partner's
draft, send its `route_id` and one listed number as `pacer_wkg` on `join`.
An unavailable pace on that route gives `unknown_pacer`. The studio and
workouts ignore this field. Boarding a vehicle and resuming a ride take
precedence.

The first state already places the rider at the group's speed. A pacer is
a regular bot with its target in its name (for example `Kai 2.2 W/kg`).
No client needs to calculate its position. Both fields are optional in
protocol version 2.

### Reconnecting

A connection that drops without `leave` (closed socket, network gone,
`idle_timeout`) doesn't end the ride straight away. The server keeps the rider
for `grace_s` seconds (`OPENRADLR_GRACE_S`, default 60): they coast at 0 W and
keep their place, race or event entry and vehicle seat. A dropped rider holds
no place under the player cap. After the grace period they leave as if they
had sent `leave`.

A `join` with the `resume_token` from `joined` gets that rider back: `joined`
answers with the **same** `rider_id` and token, followed by a fresh `state`
and `resistance`. This also works while the old connection is still open (a
second tab takes over); the old connection's late close is ignored. A
different `rider_id` means a fresh join: the token was unknown or expired, or
the server restarted.

When the token no longer works, `resume` (`route_id`, `distance_m`) starts
the new rider at that spot on that route, at 0 m/s in the default lane.
`distance_m` is clamped to the route. It only applies to a free join: with a
`vehicle_code` it is ignored, the spin studio ignores it, and it never enters a
race, event or vehicle. The browser keeps its ride in IndexedDB and only offers
to continue for 12 hours.

### Invite links

A rider asks for a code with `invite` and shares a link with it. The browser
app's link is `https://<server>/?ride=<route_id>&invite=<code>`. A `join` with
that `invite_code` starts beside the rider who made it: on the route they ride
now, at their speed, in the next lane (on their wheel on a one-lane road), or
behind whoever is already there. `joined.beside` is then their rider id.

The code works while that rider is in the world, on the routes of that map.
An unknown or expired code, one of another map, a rider who is off-route just
then and a name in the rider's `blocked` list all get an ordinary join without
`beside`, so nobody learns which it was. `vehicle_code`, `resume_token` and
`resume` come before `invite_code`, and `pacer_wkg` after it. The spin studio and workouts ignore it.
Codes and blocked names are kept in memory only, until the rider leaves.

### Second screens

A tablet can show its ride on a second screen, such as a phone running the
cockpit ([ADR 26](adr/0026-second-screens-through-a-server-relay.md)). The
server relays the tablet's messages to its screens. It stores nothing: keys
and codes live in memory and are lost on restart. Both devices keep the same
key and meet again on the next ride.

**Pairing** needs no `join`:

- The tablet makes a random key of 128 bits (32 lowercase hex characters)
  once and keeps it. It sends `pair_offer { key, name }` and gets
  `pair_code { code, expires_in_s: 300 }`. A code has 6 characters from
  `ABCDEFGHJKMNPQRSTUVWXYZ23456789` and works once. Offering again on the same
  connection withdraws its earlier code.
- The offering connection stays open until its code expires, then gets
  `error { code: "pair_code_expired" }` and is closed. It does not hit the
  15 s handshake timeout while it waits.
- The phone sends `pair_claim { code }`. It gets `paired { key, name }`, and
  the tablet gets `pair_claimed`. An unknown or expired code gets
  `error { code: "pair_code_invalid" }`.

**The relay:**

- A `join` with `screen_key` makes that connection the host of the key. A
  newer host replaces the older one. The host's `join` is otherwise as usual.
- Every message the host's connection sends is copied to the key's watchers,
  except `welcome`, `joined` and `error`.
- The host's `display` messages go to the watchers too. The server does not
  read them.
- A phone sends `watch { key, view? }` instead of `join`. Its `view` is `data`
  (the default) or `world`. It gets `watch_status { live, name }` at once and
  again whenever a host starts or stops, then the copies above.
- `data` cuts `state.riders` and `studio_state.riders` to the host's own rider
  or seat and leaves out `studio_state.road_riders`. `world` passes everything
  through.
- A watcher can send `leave`. Other messages are ignored. It takes no seat,
  is not counted in `players`, and the AFK timeout does not apply to it.
- A key has at most 4 watchers. A fifth gets `error { code: "too_many_screens" }`
  and is closed.
- A host's `display` is at most 2048 bytes serialised and at most 2 per second
  (a burst of 2). Bigger or faster messages are dropped without a reply.

Heart rate reaches the server only this way, in the tablet's `display` data
(see [ADR 26](adr/0026-second-screens-through-a-server-relay.md)). It is sent
to that rider's paired screens only, and it is not stored or logged.

## Limits

Messages beyond the per-connection rate (`OPENRADLR_MESSAGES_PER_SECOND`,
default 20 per second with a burst of twice that) are dropped; after 200
dropped messages the connection is closed with `rate_limited`. Frames are
at most 16 KiB. The WebSocket upgrade itself is refused with HTTP 429 when an
IP address already has `OPENRADLR_MAX_CONNECTIONS_PER_IP` connections, with 403
when `OPENRADLR_ALLOWED_ORIGINS` is set and the page's origin isn't listed, and
— on servers that require Strava — with 401 without a connected account or
409 when that account is already riding.

## HTTP

| Route | Response |
| --- | --- |
| `GET /healthz` | `ok` |
| `GET /api/info` | name, version, protocol version, auth mode, `players` (all routes, phone riders included), `phone_players` (of those, on phone paddles), `walkers` ([people on foot](#people-on-foot) in all worlds; they take no seat and are not among `players`), `max_players` (seats for the others) and `max_phone_players` (seats for phone riders, counted apart), `routes[]` (`id`, `name`, `description`, `length_m`, `elevation_gain_m`, `players` riding it and `phone_players` among them, `walkers` who joined on it, `shared`: true on a route shared with other apps through OpenBikeNet, left out otherwise; default first), `crossing_routes[]` (the same for routes with [a ferry](#the-ferry) in them, which only apps with the `ferry` feature can ride; left out when there are none), `route` (the default, for older clients), `studio` (`id`, `name`, `players`, `rooms` (open rooms, at least 1), `class` and `next` with `class_id`, `name`, `starts_at_s`; missing when closed), `strava` (`enabled`, `required`), `privacy_url` (the operator's privacy policy; missing unless `OPENRADLR_PRIVACY_URL` is set), `discord_url` (the operator's community invite; missing unless `OPENRADLR_DISCORD_URL` is set), `analytics` (`domain`, `script`: the page analytics the client loads, #12; missing unless the operator set `OPENRADLR_ANALYTICS_DOMAIN`), `distance_m` (`trainer`, `paddle`: metres ridden on this server in total, `walker`: metres without a trainer, see below), `screens` (`true`: this server relays to [second screens](#second-screens)), `videos` (`menu`: whether `/video/menu/island.mp4` exists; `routes`: `{id, qualities}` of routes with `/video/routes/<id>/track.json` and `video-<height>.mp4` in at least one of 720, 1080, 2160 (`qualities`: those heights, ascending, the same frames); `{"menu": false, "routes": []}` unless `OPENRADLR_VIDEO_DIR` is set, #174), `now_s` (the server clock, Unix time) and `events[]` (soonest first: `id`, `name`, `kind`, `route_id`, `lobby_opens_at_s`, `starts_at_s`, `phase` `upcoming` \| `lobby` \| `running`, `entrants`) |
| `GET /api/route?id=…` | a route file (see [routes](routes.md)); the default route without `id`, 404 for unknown ids |
| `GET /api/map?id=…` | a shared map's road network file, unchanged (see [routes](routes.md#road-networks)); 404 for maps without one |
| `GET /video/…` | recorded videos and camera tracks from `OPENRADLR_VIDEO_DIR` (#174), with range requests; never compressed but for `track.json`; 404 without the setting |
| `GET /api/studio` | the spin studio: `slot_s` (1800), `lobby_s` (300), `seats_per_room`, `classes[]` (`id`, `name`, `description`, `duration_s`, `segments[]` with `duration_s`, `from`/`to` as a fraction of FTP, `cadence` `[lo, hi]`, `cue`), `schedule[]` (the current slot and the next five: `class_id`, `name`, `starts_at_s`); 404 when the studio is closed |
| `GET /auth/strava` | starts "Connect with Strava" (redirect) |
| `GET /auth/strava/callback` | Strava sends the rider back here; sets the `openradlr_session` cookie |
| `POST /auth/strava/app` | the app starts a login in the system sign-in sheet: `{url}` to open, its secret as a cookie ([app](app.md#strava-sign-in)) |
| `POST /auth/strava/app/claim` | `{ticket}` from the `openradlr://strava` URL; sets `openradlr_session` in the app's web view |
| `POST /auth/logout` | forgets the session |
| `GET /api/me` | `athlete_id`, `name`, `can_upload` — or 401 |
| `POST /api/strava/upload?name=…` | body: a FIT file (the client marks it a virtual ride) or a TCX file; uploads it, answers Strava's upload status (`id`, `status`, `error`, `activity_id`) |
| `GET /api/strava/upload/{id}` | the current upload status; once it has an `activity_id`, the server marks the activity as a *Virtual Ride* |

`distance_m` is a community counter (#65): every tick the server adds what each
human rider covers to the total of their `device`, `trainer` or `paddle`. The
simulated trainer (`sim`), estimated power (`hr`) and bots count toward neither. Spin studio rides count
like any other. `distance_m.walker` is what people without a trainer covered on
foot, swimming, by boat and on a bike: the steps between their `roam` messages,
without jumps such as a new start place. Only metres are kept, no rider names, ids or keys. The device is
the client's own claim and the server can't check it, so treat the numbers as a
vanity counter. Each server counts its own; the totals are saved in
`OPENRADLR_STATS_FILE` (default `stats.json` in `OPENRADLR_DATA_DIR`) every
minute and on shutdown, and start from zero when neither is set.

The Strava routes answer 404 (`strava_disabled`) when the server has no Strava
app configured.

## Compatibility

Additive changes (new optional fields, new message types that old peers can
ignore) keep the version. Anything else bumps `PROTOCOL_VERSION` on both sides.

OpenBikeNet effort sharing (#36) added the optional boolean `join.share_effort` within version 2.
It defaults to `true`. With `false`, the server omits `power` and `cadence` from that rider's
OpenBikeNet `join` and `update` messages. Other apps still receive the name, lap, distance
and speed. Local telemetry is unchanged. Send the choice on every join, including reconnects.

Shared vehicles (#55) added `create_vehicle`, `board_vehicle`, `leave_vehicle`,
`vehicle_code` in `join`, `state.vehicle`, `riders[].vehicle` and `cadence`, the
three vehicle game events and the vehicle error codes within version 2.
Invite links (#259) added the `invite` messages, `invite_code` in `join` and `beside` in `joined` within version 2.
Pausing (#89) added `pause`, `resume`, `riders[].parked` and `pause_rejected` within version 2.
Rest spots (#335) added the optional `pause.rest` and `riders[].rest` within version 2.
The ferry (#337) added `state.ferry`, `riders[].ferry` and the `ferry` feature of `join` within version 2.
Routes with a ferry in them added `crossing_routes` in `/api/info` and `riders[].road.bound` within version 2.
Second screens (#87) added `pair_offer`, `pair_code`, `pair_claim`, `paired`, `pair_claimed`, `watch`, `watch_status`, `display`, `join.screen_key`, `screens` in `/api/info` and the `bad_screen_key`, `pair_code_invalid`, `pair_code_expired` and `too_many_screens` errors within version 2.
Workouts (#77) added `device: "workout"`, the `workout` message, `riders[].exercise` and the `in_workout`, `not_in_workout` and `unknown_exercise` errors within version 2. The yoga poses (`sun_salutation`, `forward_fold`, `downward_dog`, `cobra`, `child_pose`, `low_lunge`, `pigeon`), `workout.side`, `riders[].side` and the `unknown_side` error were added to it too.
Security hardening added the `vehicle_rate_limited` error within version 2.
Tan lines (#92) added optional `join.tan` and `riders[].tan` within version 2.
Rider looks (#25) added the `look` message, `riders[].look` and the `invalid_look` error within version 2.
An optional community invite (#110) added `discord_url` to `/api/info` within version 2.
A privacy link (#12) added `privacy_url` to `/api/info` within version 2.
Opt-in analytics (#12) added `analytics` to `/api/info` within version 2.
Community distance counters (#65) added `distance_m` to `/api/info` within version 2.
Physics calibration (#22) added `physics` to `joined` within version 2.
AFK warnings added `afk_warning`, `stay` and `afk_timeout` within version 2.
Reconnecting (#73) added `leave`, `resume_token` and `resume` in `join`,
`resume_token` in `joined` and `grace_s` in `welcome` within version 2. An
older client that never sends `leave` is kept for `grace_s` after it leaves.
People on foot added `roam_join`, `roam`, `roaming`, `walkers`, `report_walker`, `cheer.walker_id` and the `walkers` feature of `join` within version 2.
Their numbers (`walkers`, `routes[].walkers` and `distance_m.walker` in `/api/info`) were added within version 2.
The spin studio's road view (`join.features` with `studio_riders`, `riders[].studio`, `studio_state.road_riders` and `studio.rooms` in `/api/info`) was added within version 2.
Race waves (#205) added `category` to `join_event`, riders, results and `rider_finished`, and
`waves` and `category` to `state.event`; older clients ignore them.

Scheduled events (#46) added `join_event`, `leave_event`, `state.event`, the
`event_*` game events, `level_w` in `join` and `now_s` and `events` in
`/api/info` within version 2. Turning (#15) added the `turn` message, `road.next` and `route: null`
within version 2. Version 2 (#14): one world per map. `riders[]` entries gained `route` and
`road`, `state` is culled to the riders around you and gained
`route_riders`, and events stay on their route. Version 1 clients are
refused with `protocol_mismatch`.

## Signed join

`welcome` carries `challenge`, 64 hex characters, fresh for every connection. A client
that has a rider key (ADR 0003) signs the UTF-8 bytes of `openradlr-join\n<challenge>`
with ECDSA P-256 and SHA-256 and sends the signature in `join` as `signature` (base64
of the raw 64-byte `r‖s`, what WebCrypto's `sign` returns), next to `public_key`
(base64 SPKI). The server checks it ([ADR 0032](adr/0032-accounts-with-signed-rider-keys.md)):

- a valid signature: the key is the rider's, verified;
- an invalid signature, or a `signature` without `public_key`: `error` `bad_signature`,
  and the connection stays waiting for `join`;
- `public_key` without `signature` (a client before 0032): accepted, the key unverified.

Both fields are additive within protocol version 2.

## Moderation

What App Store guideline 1.2 asks of an app with chat: a filter, a way to report and a way to block.

- **Filter**: the server masks offensive words (a built-in list in English, German, French and Spanish, in
  `server/crates/server/src/moderation.rs`) in chat and in rider names, one `*` per character. Case, accents, digits
  for letters (`sh1t`) and stretched letters (`fuuuck`) don't hide a word; words that only contain one
  (`Scunthorpe`, `assessment`) stay.
- **Report**: `report` names another human rider and a reason. The server writes it to its log with both riders'
  names and the reported rider's last 5 chat lines as the server saw them (not text from the reporter), at `WARN`
  level under the target `openradlr::report`. A rider who left can still be reported for 5 minutes, with what they
  said. Reports about oneself, bots and unknown riders are dropped.
  `report_walker` does the same for somebody on foot, who has a name but no chat; the line then says `on_foot=true`. See [Deployment](deploy.md#reports).
- **Block**: on the device. The client keeps blocked names (`openradlr.blocked`) and hides their chat and cheers; nothing goes
  to the server.
