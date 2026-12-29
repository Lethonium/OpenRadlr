# Bay Island, Step 4: High Bridge, Port, Terraces and the Lane into the Bay — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ride from the fishing port past olive terraces over a high stone bridge into the bay and round its outer point, on one route without a turn on the spot.

**Architecture:** `island/roads.js` holds a list of roads instead of only the climb. The second one, the crossing, is traced by a tool on the island's real heights and has three stretches: asphalt road, bridge, unpaved lane. Land, pictures, colliders, route files and riders keep reading that one module. The bridge, the port and the terraces are sites of the finished areas `village` and `terraces`.

**Tech Stack:** Plain ES modules without a build step, Three 0.180 in `client/public/bay/lib/`, module worker, `node --test`; Rust only for the test of the route files.

**Spec:** `docs/superpowers/specs/2026-12-24-bay-island-design.md` (step 4 of its order)

The owner asked on 2026-12-25 to go on without waiting for their test of step 3 ("Just continue for now. I will test the whole package later on").

## Where things are

Measured on the island as built, with its mountain of 300 m; not taken from the map that was drawn when the mountain was to have 1,000 m.

| Place | x, z | Height |
|---|---|---|
| Fork: the climb's bend below the village, 496 m from the port | -1348, 479 | 33 m |
| Village square | -1391, 409 | 36 m |
| Mountain Island's shore under the bridge | about -1075, 460 | 0 |
| Bay Island's shore under the bridge | about -790, 450 | 0 |
| Bridge head on Bay Island | -752, 448 | 42 m |
| Highest point of the lane | about -536, 416 | 62 m |
| Where the lane meets the coast path | about -227, 121 | 5 m |

- The sea between the shores is about 280 m wide there; the bridge is longer, because Mountain Island's shore is low: it starts where the land falls away from the road.
- A ridge of 60 to 75 m lies between the bridge and the bay, which the old map did not show. A trial line crosses it in 1,060 m, at most 9 %, never more than 5 m above or below the ground.
- The whole bridge and the first 110 m of the lane lie in the area `village`, the rest of the lane in the bay's square. The port lies in `terraces`; the slope between port and village lies in both.

## Global Constraints

- The bay's heights change only within 8 m of the lane; `client/test/bay/bayHeights.json` stays as it is, and its test leaves out only that strip.
- No plant, stone or house of the bay moves. What stands in the lane's way is left out after all lots are drawn.
- Road on Mountain Island: asphalt, 4 m. Lane into the bay: unpaved, 2.5 m. No grade above 10 %. No turn on the spot.
- No new texture sampler in the water shader. The number of lights never changes during a ride.
- Budgets of the spec against the bay alone: frame time +10 %, no stutter over 50 ms, memory 1.5 times, ready 1.2 times, 12 MB before the first ride.
- New routes stay in `routes/drafts/`. The CSP stays `'self'`. Texts in en, de, fr and es.
- Every picture is judged at High and in the drawing for touch devices.

## Review Focus

1. Two riders of different routes on the same road must be seen at the same place, on the same side. (Task 4)
2. A boat, a swimmer or a kayak under the bridge passes between its piers and never hits the deck; a walker on the deck never falls through. (Task 2)
3. A walker leaves the lane anywhere, also beside a cutting or a wall, and gets back up. (Task 3)
4. A rider starts at the port while only the port's area is loaded, and reaches the bay without the ground jumping under the wheels at the border x = -640. (Tasks 1, 3)
5. The climb's own line, length and route file stay byte for byte as they are. (Task 1)

## Tasks

### Task 1: The crossing's line, and the land made to fit it

**Files:** Create `tools/bay-crossing.mjs`, `client/public/bay/src/island/crossingLine.js` (made by it), `client/test/bay/crossing.test.js`. Modify `island/roads.js`, `island/shape.js`, `island/sketch.js`, `worlds/bay/ground.js`, `Makefile`, ground files.

**Interfaces — Produces:**
- `CROSSING: {points: {x, z, y, s}[], length, bridge: {from, to}, lane: {from, to}}`; `s` in metres from the fork. Before `bridge.from` it is asphalt.
- `ROADS: {id: "climb" | "crossing", points, length, half(s): number, kind(s): "asphalt" | "bridge" | "lane"}[]`.
- `nearRoad(x, z, reach)` also gives `road` (its id) and `half`; `d` stays metres to the middle. On the bridge it finds nothing: that is not ground.
- `CLIMB` and `TURNS` as before.

- [ ] Tests that fail first: the crossing starts on the climb within 0.1 m and at its height; it ends within 1 m of the bay's coast path and at its height; no grade above 10 %, no bend tighter than 9 m; the ground under asphalt and lane is within 0.1 m of the road's height; the bay's heights further than 8 m from the lane equal `openShape`; the climb's points hash to today's value; heights on both sides of x = -640 are equal.
- [ ] Tool: the search of the trial, from the fork over a straight bridge to the coast path; rounded, evened to 2 m, height smoothed; written as decimetre steps like `climbLine.js`.
- [ ] Land: a bank of 1 : 1 beside the asphalt as for the climb; beside the lane everything is over within 8 m, where needed with a wall.
- [ ] `make bay-crossing bay-ground`, tests green, commit.

### Task 2: The high bridge

**Files:** Create `client/public/bay/src/worlds/crossing/bridge.js`, `client/test/bay/highBridge.test.js`. Modify `worlds/village/layout.js`, `island/farThings.js` (its shape from afar), `player.js` only if the deck needs it.

**Interfaces — Produces:** `BRIDGE_SITES` for the layout; `spans: {from, to, crown}[]`, `piers: {s, x, z, foot}[]`, `deckAt(x, z): number | null`.

- [ ] Tests: arches between piers of 24 to 30 m; at least 20 m of free height over the water in the middle; piers stand on the ground or the sea bed; parapets of 0.9 m on both sides without a gap; free width between them at least 4 m; a collider under every metre of the deck; nothing collides in the middle of an opening at sea level.
- [ ] Build it from the kit of the bay's stone bridge: tall slender piers, round arches, parapet with coping, no straight copy of a motorway viaduct. A small shrine or a bench where it leaves the island.
- [ ] Shape from afar for the bay, the summit and the boats. Pictures from the deck, from a kayak, from the village and the bay's hill. Commit.

### Task 3: The road to the bridge and the lane over the ridge, drawn and planted

**Files:** Modify `worlds/road/make.js`, `worlds/road/index.js`, `island/areaMaker.js`, `island/areaLayout.js`, `worlds/bay/layout.js` (the lane as a path that comes after `OLD_PATHS`), the filters in `worlds/bay/vegetation*.js` and `terrain-rocks.js`. Test `client/test/bay/lane.test.js`, `crossing.test.js`.

**Interfaces — Consumes:** `ROADS`, `nearRoad().half`. **Produces:** `makeLane`, `laneLines`, `laneMap` for all roads inside a square, same shapes as today.

- [ ] Tests: `makeLane` for the climb gives what it gave before; the fork has no gap and no asphalt over the climb's; no tree, rock or shrub within the lane's half width + 0.6 m; the number and places of the bay's plants further than 8 m from the lane are unchanged; from every 20 m of the lane a walker can step off and back.
- [ ] Lane: packed earth with stones and grass in the middle, dry-stone walls at cuttings, a signpost at the junctions; one composed place at the top with a view of both islands.
- [ ] Pictures every 60 m both ways. Commit.

### Task 4: The route over the bridge

**Files:** Create `client/public/js/bay/crossingLoop.js`, `routes/drafts/over-the-bridge.json`, `client/test/bay/crossingLoop.test.js`. Modify `js/bay/ways.js`, `tools/bay-routes.mjs`, `routes/maps/bay-island.json`, `js/bay/people.js`, start-menu picture, i18n if a text needs it.

**Interfaces — Produces:** `CROSSING_LOOP: {length, points, stretches}`, `crossingPlaceAt(s)`, `crossingHeightAt(s)`, way id `over-the-bridge`. Later it becomes part of Island Hopping.

- [ ] Way: round the port, up to the fork, bridge, lane, along the beach and past the jetty, round the outer point, and home on the other side of the same road.
- [ ] Tests: closed; no bend tighter than the port's circle except on The Bay's own line; on shared stretches its line is The Climb's and The Bay's within 0.05 m, with the same side; the map gains the nodes `fork` and `bay-beach`, and both old routes keep length and points; the server reads all files and offers the turns at both junctions.
- [ ] Ride it in the real app with two riders on two routes on a shared stretch. Commit.

### Task 5: The fishing port

**Files:** Create `client/public/bay/src/worlds/port/` (`plan.js`, `layout.js`, `quay.js`, `houses.js`, `life.js`), `client/test/bay/port.test.js`. Modify `island/layouts.js`, `island/pads.js`, `js/bay/startPlace`-users.

- [ ] A quay around the inlet beside the turning circle, boathouses with doors to the water, about eight houses from the village's kit, nets, crates, painted boats at moorings, a slipway, a small light at the mole's end, a bar under a reed roof; bicycles and kayaks to take.
- [ ] Tests: nothing stands on the road or the circle; every house on its own ground, no floating corner; the quay is 0.6 to 1.2 m over the water; from the water one gets ashore; every place on foot can be left again.
- [ ] Pictures by day, at dusk and from a boat. Commit.

### Task 6: The olive terraces

**Files:** Create `client/public/bay/src/worlds/terraces/` (`layout.js`, `walls.js`), `client/test/bay/terraces.test.js`. Modify `island/shape.js` (level strips), layouts of `village` and `terraces`.

- [ ] Strips that follow the slope between port and village on both sides of the road, dry-stone walls 1.2 to 2 m, old olives in uneven rows, some almonds, a stone hut, steps in the walls, two strips gone wild.
- [ ] Tests: the road's own height is unchanged; the same strip has the same height on both sides of the border z = 640; from every strip one gets to the next; no olive in a wall or on the road.
- [ ] Pictures from the road, the port and the bridge. Commit.

### Task 7: The whole step

- [ ] Every 120 m of the route both ways, High and touch, looked at. Bay before and after compared.
- [ ] Budgets measured against `/bay-before`: ready, download, memory on High and touch at port, bridge and ridge.
- [ ] `docs/bay.md`, `docs/routes.md`, ADR 0058, spec (numbers, order), the islands' map with bridge and lane as built, PR text.
- [ ] Full client suite, lint, Rust tests once. One fresh reviewer, one round of fixes. Push, publish on the test address.
