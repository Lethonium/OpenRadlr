# Architecture

OpenRadlr follows the model of games like Minecraft: the same server software
runs on a laptop, a home server or a public VPS. Clients connect to whichever
server they like. Central services (accounts, server directory) are optional
and come after the proof of concept.

```text
 Trainer / HR strap / Click
          │ Bluetooth LE
          ▼
 ┌──────────────────────┐   WebSocket (JSON)   ┌───────────────────────────────┐
 │ Browser client       │ ───────────────────► │ openradlr-server               │
 │ devices · 2D views   │ ◄─────────────────── │ http · connection · runtime   │
 └──────────────────────┘                      │ game core                     │
                                               │ ┌───────────────────────────┐ │
                                               │ │ openradlr-sim (pure Rust)  │ │
                                               │ │ world · physics · bots    │ │
                                               │ └───────────────────────────┘ │
                                               └───────────────────────────────┘
```

## Server layers

From the outside in. Each layer only depends on the ones below it.

| Layer | Module | Responsibility |
| --- | --- | --- |
| HTTP | `http.rs` | Routes `/healthz`, `/api/info`, `/api/route`, `/api/map`, `/api/studio`, `/ws`, static client; origin, per-IP and Strava checks before the WebSocket upgrade |
| Accounts | `auth.rs`, `strava.rs`, `strava_api.rs` | Optional "Connect with Strava": OAuth, in-memory sessions, ride uploads |
| Protection | `guard.rs` | Token buckets, counted slots (player cap, per IP, per athlete), client IP behind a proxy |
| Connection | `connection.rs`, `session.rs` | Per-socket state machine `AwaitingHello → AwaitingJoin → Joined`, message and chat rate limits, timeouts |
| Worlds | `worlds.rs` | One game per map (shared by its routes; a route without a map is its own) plus the spin studio; a join picks a route by `route_id` |
| Runtime | `runtime.rs` | One Tokio task owns the game (anything implementing `Game`); timer ticks and a command channel drive it |
| Game core | `game.rs`, `studio.rs` | Connected clients, state culled per client to the riders in view, events per route, resistance updates, input validation; `studio.rs` does the same per studio room |
| Protocol | `protocol.rs` | Message types and mapping from simulation state |
| OpenBikeNet | `obn/` | Optional link to an OpenBikeNet server (`OPENRADLR_OBN_URL`): wire format, outbox, remote riders and the reconnecting link; remote riders live in the game core, not the sim |
| Vehicles | `vehicle_codes.rs` | Boarding codes of all worlds, so a code finds its world |
| Reconnecting | `resume.rs` | Resume tokens of all worlds, so a token finds its rider's world; per game the detached riders and their grace period |
| Simulation | `crates/sim` | Route, physics, drafting, lanes, bots, races, shared vehicles, the studio's timetable and rooms — deterministic, no I/O |

Each map's game is owned by a single task, so there are no locks around game
state. Worlds are independent; only the player caps (`OPENRADLR_MAX_PLAYERS` for trainers,
`OPENRADLR_MAX_PADDLE_PLAYERS` for phone paddles) are shared, as one seat per
joined connection.
Connections send commands through a channel and receive messages through
their own bounded channel; a slow client loses state updates rather than
slowing everyone down.

A connection that ends without `leave` detaches its rider instead of removing
them (#73): the game swaps their message sink for a null sink, sets their power
to 0 and removes them through the usual `leave` only after `grace_s`. Every
attach has an epoch, and `Leave`/`Detach` commands carry it, so a connection
that died after its rider was taken over by a new one can't touch the rider.

The spin studio and the valley world share a `StudioMirror` (`studio_mirror.rs`),
a small registry like `DistanceStats`, so the two game cores never call each other.
The studio publishes its seats on every broadcast with a generation counter; the
valley core shows them to road clients that asked for `studio_riders`, and treats
them as gone when the generation stops changing for one second on its own clock.
In the other direction the valley core publishes the riders near the café node,
and the studio hands them, with the other rooms' seats, to its clients as
`studio_state.road_riders`. Only the valley world (the map with the `valley-cafe`
node) takes part.

## One tick (20 Hz)

1. The race advances its countdown or clock. Races are opt-in: the rider who
   starts one, riders who join during the countdown and about 60 % of the
   bots line up at the start, in rows of one rider per lane 2.5 m apart (the
   race counts from the line for every row); everyone else keeps riding and is
   never moved.
2. Every rider gets power: humans from their latest telemetry (zero after 3 s
   without data), bots from their brain.
3. Drafting: the nearest rider up to 6.5 m ahead in the same lane reduces CdA by up to 30 %,
   most from 2 m (a bike length, middle to middle) in
   (on your route, or on the same road in the same direction on another route).
4. Physics integrates speed; position advances and wraps around the loop.
   Nobody rides through the wheel ahead: closing in, a rider slows to sit on
   it 2 m behind, and pulls out into a free neighbouring lane to pass when it
   would be faster than that rider even in clear air (humans too: the server
   steers them out). "Faster" compares its clear-air acceleration with what
   the rider ahead really does, averaged over about 5 s: riders speeding up
   together at equal power stay in the draft, a trainer's jittery power or a
   short surge doesn't pull anyone out, and about 8 W of lasting surplus (at
   30 km/h) is enough to go past. With every neighbouring lane taken it
   waits, and after 3 s slips through. A lane someone is moving into counts
   as taken, and a rider pulling out whose rider ahead moves into the same
   lane turns back into the lane just left. Holding back never brakes harder than
   2 m/s² (easing off the pedals), and a rider that finds itself too close
   drops back at most 0.5 m/s slower than the wheel ahead: no jolts on
   screen, and a rider ridden through keeps its speed. Riders going the other way on a shared road are not
   part of this (nor of drafting).
   Seated riders are skipped: each shared vehicle ([ADR 14](adr/0014-shared-vehicles-as-linked-riders.md))
   takes one step with the summed power and mass of its seats along the
   captain's road, then copies speed, position and lane to every seat.
5. Lanes move towards their target lane (one lane per second).
6. Finishers are recorded; the race completes when every participant finished.
7. Bots are spawned or removed to keep `OPENRADLR_TARGET_RIDERS` riders on every route. Each human keeps a few of them around: far bots make room, and groups spawn out of sight, ahead to chase or behind to come by (#64, ADR 0022).
8. The game core sends events to their route, every fifth tick each client the
   state of the riders around them, and new resistance
   whenever a rider's grade changed by at least 0.1 %.

## Accounts and protection

Local profiles stay the default. A server can add "Connect with Strava":
the server does the OAuth exchange, keeps tokens in memory and gives the
browser only an HttpOnly session cookie, one per rider of a shared device
([ADR 0053](adr/0053-strava-session-per-rider.md)). With `OPENRADLR_REQUIRE_STRAVA` the
WebSocket upgrade needs that cookie and one athlete can hold one connection —
the account is the bot hurdle. Uploading a ride stays the rider's choice after
each ride (the client builds a TCX file; the server forwards it). See
[ADR 0008](adr/0008-strava-as-optional-account.md) and [deploying](deploy.md).

## Server authority

Clients only send raw measurements (power, cadence) and inputs. The server
computes speed and position. Trainer data is trusted in the POC, but this
split keeps the door open for plausibility checks later. Heart rate never
leaves the client.

## Identity

Each client generates an ECDSA key pair on first start and sends the public key
with `join`. In `open` mode (the only mode in the POC) servers ignore it. A later
auth server can sign these keys so that servers in `verified` mode can check
riders offline. See [ADR 0003](adr/0003-key-based-identity.md).

## Client

Plain ES modules without a build step. `main.js` is the composition root; all
logic lives in small modules with injected dependencies and unit tests:
BLE codecs (`ble/`), the connection (`net/`), ride logic (`ride/`), route maths
(`route/`) and views (`view/`). The client renders at 60 fps by dead-reckoning
riders between 4 Hz server snapshots and blending out corrections.

### Training (ERG and workouts)

`ride/trainingControl.js` decides how the trainer is driven: *Road (sim)* sends
the grade (difficulty, virtual shifting), *ERG* sends a target power, set by hand
or by a running workout. `ride/workout.js` holds the workout model (steady blocks,
ramps, intervals as fractions of FTP), the player (pauses when the rider stops
pedalling) and a parser for the `.zwo` format; `ride/ergFile.js` adds `.erg` and `.mrc`. Like gears, ERG is purely a client
concern: power still drives the in-game speed, so riders in ERG ride together with
everyone else.

### 3D view

`view3d/` renders the ride with a small WebGL 2 renderer and no third-party
dependencies (see [ADR 0005](adr/0005-own-webgl-renderer.md)):

| Module | Role |
| --- | --- |
| `world.js` | Roads with verge, markings and roadside posts; terrain blended to every road of the map (fine near the roads, coarse to the horizon) with farmland patches; firs, leafy trees, bushes and rocks in small woods; arches; the sea with far-off islands, clouds and baked tree shadows — all from the route files and their seeds. Routes on one map ([ADR 0010](adr/0010-one-connected-world.md)) are drawn together: shared terrain from the map seed, every road and every route's scenery; markers, arches and spectators only for the ridden route |
| `island.js` | The map as an island: coast a seeded margin beyond the outermost roads, beaches, cliffs, sea floor |
| `menuCamera.js`, `highlight.js` | Start menu: drone orbit over the island, glide down to the picked route and follow it (cuts with reduced motion); glowing band on the picked route with climbs, sprints and a start beacon |
| `worldScene.js`, `worldWorker.js` | Build the world in a module worker and hand the meshes over without copying (falls back to building in place) |
| `riderGeometry.js` | The rider's measures and joints in the bike frame (`RIDER_GEOMETRY`, `BODY_JOINTS`, `BODY_PARENTS`, `BODY_ATTITUDE`), shared by the rigged rider, the pose code and the clips |
| `zones.js` | Scenery zones from the route file, or seeded defaults (village, river, forest) |
| `features.js` | River carving and water, stone bridge, village (houses, church, pavements, lamps, signs), farms with animals, wind turbines, spectators (at the finish, climbs and sprints, lining the last 600 m of each climb), guard rails, warning signs, flamme rouge |
| `lemonModel.js` | The golden lemon floating over the road (lemons are placed by `ride/lemons.js`) |
| `banners.js`, `pixelFont.js` | Names on the arches and banners over the road (1 km and 500 m to a climb's top, halfway), in a 5 × 7 pixel font made of geometry |
| `structures.js` | Low-poly models placed by `features.js` (houses, church, barn, silo, bales, lamps, signs, turbines, cows, sheep, spectators, flags) |
| `crowd.js` | How much of the crowd is out for the riders online, and how each spectator cheers a rider coming by |
| `chunks.js` | Splits the static world into 300 m tiles; only tiles in view are drawn and only tiles near the rider cast shadows |
| `chaseCamera.js` | Road-anchored cameras: chase, close, drone, TV side and first person ("My view": eye over my rig's head, my bike and only my hands drawn, wheel gaps on the backs ahead from `wheelGaps.js`), with blended switching |
| `renderer.js` | Shadow-map pass (depth from the sun), sky pass (gradient + sun glow), lit pass (PCF-filtered sun shadows, hemisphere light, rim light, distance and height fog, tone mapping), blended pass (water, contact shadows) |
| `view3d.js` | Puts it together per frame; HTML name labels over the canvas |

The 3D view consumes exactly the same smoothed rider list as the 2D views, so
no server or protocol change was needed. The world is built right after
joining, in a worker (a few seconds for the bundled map of three routes), while
the ride already shows the 2D view. <kbd>V</kbd> cycles 3D, Map and Side, <kbd>C</kbd>
cycles cameras, <kbd>T</kbd> cycles the time of day; *Graphics: Low* turns off the
shadow map and grass for weaker GPUs. Devices without WebGL 2 fall back to 2D.

### The Bay Islands

A second world beside the island, with an engine and a Three.js of its own
([ADR 0057](adr/0057-the-bay.md), [ADR 0058](adr/0058-the-bay-as-one-area-of-an-island.md)). It loads with the first ride or walk there.

| Where | Role |
| --- | --- |
| `client/public/bay/src/` | The engine: ground, sea, plants, buildings, boats and people (`worlds/`), the map of islands in squares that load around you (`island/`), drawing for computers (`core/pipeline.js`) and for phones and tablets (`core/lean.js`). It came as finished code in a style of its own, is not linted and never imports from `js/` |
| `client/public/bay/ground/` | Computed ground files. `tools/bay-*.mjs` make them and the routes from the ways in `island/` (`make bay-ground`, `make bay-routes`); tests fail when they are out of date |
| `client/public/js/bay/` | Ours, and the only way in (checked by `client/layering.mjs`). `bayView.js` stands in for `View3D` during a ride; `walk.js` is the walk without a trainer, with `walkLink.js` as its line to the server; `people.js` shows everybody else; `ways.js` knows each route's way |

On the server a walker is no rider: the game core (`game.rs`) keeps walkers beside the simulation and passes on where they say they are
([protocol](protocol.md#people-on-foot)).

### 2D views

`view2d/` draws two 2D views from the same scene the 3D world is built from, with
sprites rendered on the device from the real 3D assets
([ADR 0037](adr/0037-2d-views-from-baked-sprites.md)):

| Module | Role |
| --- | --- |
| `sprites/catalog.js` | What is baked (plants, houses at 7 turns side / 12 yaws top, buildings, creatures, riders as 12 pedalling frames, arches, lemons, vehicles); the baker is `view3d/bake/spriteBake.js`, shared with the far trees' impostors (ADR 0036), so `view2d/` itself uses no Three.js |
| `sprites/spriteStore.js`, `drawSprite.js` | Bakes in a per-frame budget, nearest first, with night variants, a default-look rider fallback and a 40 MB cap |
| `worldIndex.js`, `routeProjector.js` | Everything placed, in 48 m buckets; scenery projected to (distance along, lateral offset) for the side view |
| `look2d.js`, `groundSampler.js`, `overlays.js` | Season, time of day and weather from `world/daylight.js` and `world/weather.js`; ground colours with land-use paint and hill shading; night tint, glows, rain and snow |
| `mapTiles.js`, `mapView.js` | **Map**: heading-up, 95 m tall; 64 m ground tiles kept in an LRU, sprites unrotated so the sun stays put, riders at 2.4×, lemons, draft gap and ghost |
| `sideCamera.js`, `sideBands.js`, `sideView.js`, `profileStrip.js` | **Side**: a low camera 110 m to the right of the road, grades exaggerated 1.6×, a far band and middle terrain bands cached, scenery at its depth, pedalling riders tilted with the grade, the whole route's profile at the bottom |
| `view2d.js`, `viewMode.js` | `View2D`, the controller `main.js` talks to next to `View3D`; the view choice `3d` / `map` / `side` (a stored `2d` reads as `map`) |

On the Bay Islands the map is made of pictures ([ADR 0059](adr/0059-bay-map-from-pictures.md)): `pictureTiles.js`
loads squares of the islands photographed from above (`bay/aboveTiles.js`, taken with `make bay-photos`) in place of
`mapTiles.js`, and `View2D` gets them as `pictures` instead of a scene. There is no side view there, and the map needs
no WebGL 2: without it the riders are dots.

`sprite-probe.html` times the bake on a device; `view2d.html` shows either view
for a season, time and weather without a server ride.

A ride in 2D builds the world's plan and the 2D views only, never a `View3D`
(`ride/rideLoader.js`, `wants2d`): a small device has no memory for both. The
3D world is loaded when the rider switches to 3D. Devices without WebGL 2
cannot bake sprites and get no ride view (the old canvas map is gone); the
`view2d/roadMarks.js` helpers (lanes, lemons, the draft band) are what is left
of it.

### Ride screen

The 3D (or 2D) view fills the window and the HUD is an overlay. `#ride` carries
`data-layout`, and CSS shows the matching layout block:

| Layout | When (auto) | Shows |
| --- | --- | --- |
| `cockpit` | free ride | power gauge with W/kg, zone and ERG target; speed, cadence, grade, heart rate; road ahead |
| `broadcast` | only when chosen | metric bar, nearby riders, minimap, lap elevation strip with all riders |
| `training` | a workout is running | workout chart, target vs. power, block and workout time, average power; the 3D view shrinks to the upper part |
| `race` | a race I take part in is counting down or running | position, lap, race timeline, groups and time gaps, riders around me, sprint/KOM banner |

`js/view/hud.js` holds the pure logic: `chooseLayout` (a fixed choice wins;
auto prefers race over workout over free ride), `raceStanding` (positions,
groups split at 15 m gaps, time gaps from my speed), `nextMarker` and the
gauge maths. Each layout has its own copy of a metric; elements are marked
`data-m="power"` and `MetricBinder` writes all copies, skipping unchanged
values. Only the canvases of the visible layout are drawn each frame.
Controls that aren't needed while riding live off the HUD. The mini map belongs
to no layout: View > Mini map switches it on for all of them (until somebody
chooses, only `broadcast` on a wide screen has it), never over the map view.
It has no fixed place: `view/mapSpot.js` finds the free spot nearest the top right
corner from where the panels and touch controls are, with a smaller map where
room is short, so a new panel or button needs no position for the map. List the
new part in `MINIMAP_CLEAR_OF` (`main.js`).

The season goals show as one line in the info card (`.hud-goal`): this week's
open goals one at a time, the most relevant first (`view/goalsView.js`
`hudGoalLines`, `rotatingGoal`, 8 s each), none in a race or event. Training
puts the line in its workout chip (not on an upright phone); a phone keeps the
info card for that line alone. The menu (M) is a
dialog over the dimmed ride: a page list (Overview with live ride stats, View,
Vehicle, Race, Events, Training, Goals, Settings) next to the open page, full
screen with the list first on a phone; `view/menuPages.js` models the pages and
`view/menuDialog.js` handles opening, focus and the Finish-ride confirm step.
The top bar's View popover holds the quick view switches. Riders and chat stay
in the left drawer.

### Start menu, ride export and app install

The start screen polls `/api/info` every 5 s: server name, riders online and
room left, the routes with their riders, and whether Strava is offered or
required. The chosen route is remembered and sent as `route_id` in `join`.

Behind the menu the 3D island is seen from a drone (`view/menuStage.js`). The
route list, a 2D map of the island (`view/mapPreview.js`) and the picked
route's profile show at once; the world is built in the worker and fades in.
Picking a route flies the camera down to it and highlights it; the world is
rebuilt for that route once the pick settles. The ride's own 3D canvas sits in
the menu's background until joining, so the built view carries straight into
the ride. Without WebGL 2, with *Graphics: Low* or with *Data saver* on, the
menu shows the 2D map instead and builds nothing up front.

While riding, `ride/rideAutosave.js` writes the recorder (with its pauses),
the ride's route and the resume token to IndexedDB every 10 s and when the
page is hidden; photos go in as they are taken. After a crash the start menu
offers *Continue*, *Save* or *Discard*; Continue marks the gap as a pause, so
FIT, TCX and GPX stay valid. When the socket closes mid-ride the ride session
keeps running and `net/reconnector.js` rejoins with the resume token (1, 2, 4,
8 s, then every 15 s, for up to 3 minutes) before offering *Finish and save*.

`ride/rideRecorder.js` samples the ride once per second (distance, power,
cadence, heart rate, speed, elevation, and latitude/longitude from
`route/geo.js`). *Finish ride* shows a summary and offers `.tcx` and `.gpx`
downloads and, with a connected Strava account, an upload (`net/strava.js`).

The client is an installable PWA: `manifest.webmanifest`, icons and `sw.js`.
The service worker is network-first so `make update` reaches riders right
away; it only falls back to its cache offline, and never caches `/api`,
`/auth` or `/ws`.

Trainers without a control point (power meters, some basic trainers) are
"power only": the ride works the same, but ERG and virtual shifting are off,
and workouts run *guided* (targets shown, resistance unchanged).

### Strava upload state

The finish and recovery screens share `view/stravaUploadView.js`, backed by the
injected `net/stravaUpload.js` controller. Submission, processing, delayed or
interrupted checks, uncertain submission and confirmed activity creation are
separate states. Accepted upload IDs survive reloads in account/ride-scoped
localStorage receipts; retrying them checks status instead of posting again.
Unsaved finished rides stay in browser recovery on return to the menu. Only an
activity ID confirms success; no automatic upload happens on reload. See
[ADR 0023](adr/0023-strava-upload-receipts.md).
