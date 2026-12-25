# Bay Island, Step 5: Forest Island, its Bridge and Forest Round — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ride from the bay over a long timber bridge to an island of closed wood, and round it: along the coast, through a gorge, past a pebble cove and a charcoal burners' clearing.

**Architecture:** `island/roads.js` gets two more ways, the lane with the timber bridge and the round, next to climb and crossing; land, pictures, plants, colliders and routes keep reading that one module. The gorge is a shape cut into the land (`island/gorge.js`) before the ways are. The areas `bay-south` and `forest` become finished areas with layouts of their own.

**Tech Stack:** Plain ES modules without a build step, Three 0.180 in `client/public/bay/lib/`, module worker, `node --test`; Rust only for the test of the route files.

**Spec:** `docs/superpowers/specs/2026-12-24-bay-island-design.md` (step 5 of its order)

The owner asked on 2026-12-25 to go on with Forest Island once the open points of step 4 were mended, and to go on without waiting for tests.

## Where things are

Found with trial lines on the island's real heights, not taken from the map.

| Place | x, z | Height |
|---|---|---|
| Lane leaves The Bay's south path | 48, 244 | 14 m |
| Highest point of that lane | about -100, 700 | 48 m |
| Bay Island's southern head, where the bridge begins | -236, 1050 | about 16 m |
| Forest Island's northern tongue, where it lands | about -236, 1405 | about 15 m |
| Gorge, north mouth | 66, 1555 | 12 m |
| Gorge, highest point of its floor; the ridge beside it is 112 m | 15, 1775 | 34 m |
| Gorge, south mouth with the pebble cove | 108, 2240 | 3 m |
| Pass over the western neck | about -540, 1760 | 43 m |

- The lane over the ridge is about 1,230 m long, the bridge about 350 m.
- The round is about 3.1 km with about 100 m of climbing. The spec's target of 2.3 km and 60 m came from before this land existed; a round that short would leave out the gorge or both coasts. It is one loop without a turn on the spot.
- The gorge follows the valleys that the land already has on both sides of the ridge.
- Everything lies in the squares `bay`, `bay-south` and `forest`. The eastern tail of the island (x > 640) stays plain ground until step 6 finishes `harbour`.
- On the lane down to the bridge `bay`, `village`, `terraces` and `bay-south` are within reach at once for whoever came over the high bridge: that is where memory decides.

## Global Constraints

- The bay's heights change only within 8 m of a lane; `client/test/bay/bayHeights.json` stays as it is, and its test leaves out only those strips. No plant, stone or house of the bay moves; what stands in a lane's way is left out after all lots are drawn.
- The climb's and the crossing's lines, heights, walls and route files stay byte for byte as they are.
- Ways 2.5 m wide in all of this step, of packed earth, gravel and stone paving. No grade above 10 %, no bend tighter than 9 m, no turn on the spot. No straight edges, no even channel: natural forms.
- No new texture sampler in the water shader. The number of lights never changes during a ride.
- Budgets of the spec against the bay alone: frame time +10 %, no stutter over 50 ms, memory 1.5 times (touch 939 MB, High 2,086 MB), ready 1.2 times, 12 MB before the first ride.
- New routes stay in `routes/drafts/`. The CSP stays `'self'`. Texts in en, de, fr and es.
- Every picture is judged at High and in the drawing for touch devices.

## Review Focus

1. Whoever rides from the port over both bridges has four areas in memory at once and must not run out of it. (Task 8)
2. A walker in the gorge, in the cove or under a bank gets out again without swimming. (Tasks 1, 6)
3. A tall sail, a kayak and a swimmer pass under the timber bridge between its posts, and nobody falls through its deck. (Task 2)
4. Riders of The Bay, Forest Round and Island Hopping on the same way are at the same place and side, also where the loop closes on itself. (Task 4)
5. A rider who starts on Forest Island gets there with the bay as the only area made in full so far; the ground must be there and must not jump. (Tasks 1, 4)

## Tasks

### Task 1: The land and the lines

**Files:** Create `tools/bay-lines.mjs` (search, evening and grading taken out of `bay-crossing.mjs`), `tools/bay-forest.mjs`, `client/public/bay/src/island/gorge.js`, `client/public/bay/src/island/forestLines.js` (made), `client/test/bay/forest.test.js`. Modify `tools/bay-crossing.mjs`, `island/roads.js`, `island/shape.js`, `island/grid.js` (`forest` gets a file), `island/bayLand.js`, `Makefile`, ground files.

**Interfaces — Produces:**
- `FOREST_LANE: {points: {x, z, y, s}[], length, bridge: {from, to}}`, from The Bay's path (s = 0) to the landing.
- `FOREST_ROUND: {points, length}`, closed: first point = last point = the landing; it runs clockwise, coast first, then the gorge.
- `nearRoad(x, z, reach, only)` knows the ids `'forest-lane'` and `'forest-round'`; `isPath(road, s): boolean` says whether a way is unpaved there. `LANES`: the list of all unpaved stretches `{road, points, from, to}`.
- `gorge.js`: `gorgeCut(x, z, h): number`, `GORGE: {points: {x, z, y, wide}[]}`, `inGorge(x, z): number` 0...1.

- [ ] Tests that fail first: the lane begins on The Bay's path within 0.1 m and at its height; lane and round meet at the landing within 0.1 m; no grade above 10 %, no bend tighter than 9 m; the ground on both ways is within 0.1 m of their height; the round is closed and 2.8 to 3.4 km long; the gorge's floor is nowhere above 36 m, its walls stand at least 20 m above it over 250 m of its length and its width varies by at least a factor of 2; heights are equal on both sides of z = 640 and z = 1920; hashes of the climb's and the crossing's points are today's; `make bay-crossing` writes the same file as before.
- [ ] Gorge: a winding line through the two valleys, floor 5 to 18 m wide, walls in beds with ledges, steepest in the middle, running out at both mouths; from its floor a walker leaves at both ends and at one stair of ledges.
- [ ] Land beside the ways as for the lane over the strait: a bank that is over within 8 m, a shoulder where the ground falls away.
- [ ] `make bay-forest bay-ground`, tests green, commit.

### Task 2: The timber bridge

**Files:** Create `client/public/bay/src/worlds/crossing/timber.js`, `client/test/bay/timberBridge.test.js`. Modify `worlds/bay/sail.js`, `player.js` and `js/bay/` only where the high bridge is asked for by name, `island/farThings.js`.

**Interfaces — Produces:** `TIMBER_SITES`, `TIMBER_FREE`, `timberDeckAt(x, z): number | null`, `timberAir(x, z): number`, `timberForm()`; one module `worlds/crossing/bridges.js` with `deckAt` and `airUnder` over both bridges, which all users import.

- [ ] Tests: posts stand on the sea bed; openings of 8 to 12 m, one of at least 18 m over the deepest water with at least 13 m of free height (the catamaran's mast); railings of 1 m on both sides without a gap; at least 2.6 m of free width; a collider under every metre of the deck; nothing collides in an opening at sea level.
- [ ] A long trestle of dark, weathered timber on stone footings, with a slight rise to the middle, where a trussed span crosses the channel; boards that sound under the wheels as the boardwalks do; a roofed bench at the middle.
- [ ] Its shape from afar. Pictures from the deck, from a kayak and from both shores. Commit.

### Task 3: The ways, drawn and planted

**Files:** Modify `worlds/road/make.js`, `worlds/bay/terrain-maps.js`, `worlds/bay/vegetation-sow.js`, `island/areaMaker.js`, `worlds/crossing/wayside.js`, `tools/bay-lane.mjs`, `client/test/bay/wayBack.js`. Test `client/test/bay/forestWays.test.js`.

- [ ] Tests: walls, stones and pictures of climb and crossing are what they were (hash); no tree, rock or bush within 0.6 m of a way's edge; the bay's plants further than 8 m from a lane are unchanged; whoever steps off a way anywhere is back on it within 35 m.
- [ ] The way's face by stretch: earth with needles in the wood, gravel in the gorge, worn paving with low walls at the landing and the cove. Signposts at both junctions and at the landing.
- [ ] Pictures every 60 m. Commit.

### Task 4: Forest Round and Island Hopping

**Files:** Create `client/public/js/bay/forestLoop.js`, `client/public/js/bay/hoppingLoop.js`, `routes/drafts/forest-round.json`, `routes/drafts/island-hopping.json`, tests beside `crossingLoop.test.js`. Modify `js/bay/ways.js`, `tools/bay-routes.mjs`, `routes/maps/bay-island.json`, `js/view/bayPreview.js`, `js/bench/benchPlan.js`.

- [ ] Forest Round: starts at the landing, once round, about 3.1 km. Island Hopping for now over the three islands that stand: port, high bridge, the bay's beach and south path, lane, timber bridge, the round, and home on the other side of the same roads; about 10 km. Step 6 leads it over Beach Island.
- [ ] Tests: closed; on shared stretches within 0.05 m of the other routes, same side; The Bay, The Climb and Over the Bridge keep length and points; The Bay's walk gains the junction at the lane; the server reads all files and offers the turns at the new junctions.
- [ ] Start menu pictures for both. Ride both in the real app. Commit.

### Task 5: The wood

**Files:** Create `client/public/bay/src/worlds/forest/` (`wood.js`, `layout.js`, `south.js`), `client/test/bay/forestWood.test.js`. Modify `island/layouts.js`, `island/grid.js` (`finished`), `island/sow.js` if holm oaks need another share.

- [ ] Closed wood of pines and holm oaks on Forest Island, tall in the hollows, low and leaning at the coast, with brown needle ground, young trees, stumps and fallen trunks; glades where light falls in; the way runs under crowns that nearly close above it. Bay Island's south keeps the bay's open pines and scrub.
- [ ] Tests: at least 70 % of the round has crowns within 8 m of the way on both sides; no crown lower than 3.2 m over it; never more than 5,000 trees in a square; the same place has the same wood on both sides of z = 1920.
- [ ] Pictures at noon, at dusk and against the light. Commit.

### Task 6: The gorge

**Files:** Create `client/public/bay/src/worlds/forest/gorge.js`. Test in `forest.test.js`.

- [ ] Walls dressed with crags and ledges, boulders on the floor, ferns, ivy and oleander where it is damp, a pool under a dripping overhang, fallen trunks wedged above, a narrow place of 5 m; an old stone arch high above from rim to rim that a footpath crosses.
- [ ] Tests: nothing stands on the way; a walker gets from the arch's path down to the floor and back; every place of the floor can be left on foot.
- [ ] Pictures both ways, noon and evening. Commit.

### Task 7: The places

**Files:** Create `client/public/bay/src/worlds/forest/` (`clearing.js`, `cove.js`, `landing.js`, `life.js`), `client/test/bay/forestPlaces.test.js`.

- [ ] **Charcoal clearing** on the western neck: a round kiln half built and one that smokes, stacked wood, a hut of branches on a stone ring, black ground. **Lime kiln** by the way on the south coast. **Pebble cove** at the gorge's mouth: boathouse, hauled-out boats, kayaks to take, nets. **Landing**: a stone bench under a great pine, bicycles to take. **Lookout** on the western point with a view of the mountain and its high bridge. A hollow oak with a spring.
- [ ] Tests: nothing on the way; every building on its own ground; from the water one gets ashore at the cove; every place can be left on foot.
- [ ] Pictures by day, at dusk and from a boat. Commit.

### Task 8: The whole step

- [ ] Every 120 m of Island Hopping's new part both ways, High and touch, looked at. The bay before and after compared.
- [ ] Budgets against `/bay-before`: ready, download, memory on High and touch at landing, bridge, gorge, cove and clearing, once from the start on the island and once coming from the port. If four areas are too much for touch, the furthest one is let go earlier there (`DROP_M`).
- [ ] `docs/bay.md`, `docs/routes.md`, ADR 0058, spec (numbers, map, order), PR text.
- [ ] Full client suite, lint, Rust tests once. One fresh reviewer, one round of fixes. Push, publish on the test address.
