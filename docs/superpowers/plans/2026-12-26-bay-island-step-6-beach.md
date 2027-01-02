# Bay Island, Step 6: Beach Island, Bridge Island and the whole of Island Hopping — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ride from Forest Island over two old stone bridges to an island of sand: past a harbour, through dunes behind a long beach, round a lighthouse, between salt pans and over a pine ridge, 7 km around; Island Hopping then leads over all four islands.

**Architecture:** As in step 5. `island/beachLand.js` shapes the land from a few beach lines and flats, `tools/bay-beach.mjs` looks for the ways on it, `island/roads.js` carries them, and land, pictures, plants, colliders and routes read that module. The squares `harbour`, `inner-sea`, `beach`, `beach-north` and `forest-east` become finished areas with layouts of their own.

**Tech Stack:** Plain ES modules without a build step, Three 0.180 in `client/public/bay/lib/`, module worker, `node --test`; Rust only for the test of the route files.

**Spec:** `docs/superpowers/specs/2026-12-24-bay-island-design.md` (step 6 of its order)

The owner asked on 2026-12-25 to go on without waiting for tests, on 2026-12-26 to go on with this step. What was learnt from step 5 is built in from the start: ways that wind and lie on the land, the whole island used, a ride of 7 km.

## Where things are

Found with trial lines on the island's real heights.

| Place | x, z | Height |
|---|---|---|
| Lane leaves Forest Island's eastern way, 530 m behind the gorge's mouth | 541, 1578 | 17 m |
| First stone bridge, from Forest Island's north-eastern head to Bridge Island, 148 m | 868, 1536 to 990, 1452 | 7 to 8 m |
| Second stone bridge, to Beach Island, 88 m | 1124, 1414 to 1212, 1408 | 5 to 3 m |
| Lane meets the round | 1266, 1382 | 4 m |
| Harbour: quay road, start of the round | 1440, 1112 | 1.5 m |
| Long beach, waterline from north to south, about 760 m, and a smaller one of 310 m north of it | 1652, 366 to 1562, 1012 | 0 |
| Lighthouse on the northern cape | about 1520, -385 | 5 m |
| Salt pans on the eastern flat | 2105, 478 | 1.5 m |
| Farm on the south-eastern plain | 2262, 770 | 7.5 m |
| South-eastern cove | 2240, 965 | 0 |
| Highest place of the round, on the ridge above the beach | about 1890, 890 | 44 m |

- The lane is 835 m with both bridges, the round 7.1 km with 68 m of climbing: a fast, open ride, the opposite of Forest Round.
- Island Hopping gets about 21 km: from the port over the bay to Forest Island, round its west, up the gorge, over to Beach Island, once round, and home. It goes round the other way than Beach Round.
- The lighthouse moves from the islet in the north (1530, -760) to the cape 380 m south of it, because there one rides round it.

## Global Constraints

- The climb's, the crossing's and Forest Island's lines, walls and route points stay byte for byte as they are; `client/test/bay/bayHeights.json` stays.
- Ways 2.5 m wide, of sand, boards, gravel, earth and paving; the quay is open stone. No grade above 10 %, no bend tighter than 9 m, no turn on the spot. No straight edges, no even channel: natural forms.
- No new texture sampler in the water shader. The number of lights never changes during a ride.
- Budgets of the spec against the bay alone: frame time +10 %, no stutter over 50 ms, memory 1.5 times (touch 939 MB, High 2,086 MB), ready 1.2 times, 12 MB before the first ride.
- New routes stay in `routes/drafts/`. The CSP stays `'self'`. Texts in en, de, fr and es.
- Every picture is judged at High and in the drawing for touch devices.

## Review Focus

1. The bay's eastern neighbour `inner-sea` is no longer empty: whoever rides in the bay must not pay for it in memory. (Task 8)
2. Whoever steps off a boardwalk, a dam of the salt pans or the quay gets back; whoever falls into the harbour gets ashore. (Tasks 3, 6, 7)
3. Swimmers and kayaks pass under both stone bridges, a tall sail does not get stuck in them. (Task 2)
4. Riders of Beach Round and Island Hopping meet in opposite directions on the same way without being in each other. (Task 4)
5. A rider who starts at the harbour gets there with the bay as the only area made in full so far. (Task 4)

## Tasks

### Task 1: The land and the lines

**Files:** Create `client/public/bay/src/island/beachLand.js`, `tools/bay-beach.mjs`, `client/public/bay/src/island/beachLines.js` (made), `client/test/bay/beach.test.js`. Modify `tools/bay-lines.mjs`, `tools/bay-forest.mjs` (shared search), `island/sketch.js`, `island/roads.js`, `island/shape.js`, `island/grid.js`, `Makefile`, ground files.

**Interfaces — Produces:**
- `BEACH_LANE: {points, length, bridges: {from, to}[]}`, from Forest Island's eastern way to the round; `BEACH_ROUND: {points, length}`, closed, clockwise from the harbour; `nearRoad` knows `'beach-lane'`, `'beach-round'` and, for both, `'beach'`; both are in `LANES`.
- `beachLand.js`: `SANDS`, `FLATS`, `nearSand(x, z): {d, s, own, beach} | null`, `sandy(x, z, h): number` 0...1.

- [ ] Tests that fail first: lane and round begin and end where they should, within 0.1 m; grades, bends and heights over the ground as in `forest.test.js`; round 6.8 to 7.5 km; the long beach is at least 700 m of ground between 0 and 3 m that rises nowhere more than 0.3; dunes behind it of 3 to 9 m with gaps; heights are equal on both sides of x = 1920 and z = 640; the older ways' points are what they were (hash); one wades 25 m out from the beach before the water is deeper than 1.5 m.
- [ ] A shallow, rocky sill under both bridges. `make bay-beach bay-ground`, tests green, commit.

### Task 2: The stone bridges

**Files:** Create `client/public/bay/src/worlds/crossing/arches.js`, `client/test/bay/stoneBridges.test.js`. Modify `worlds/crossing/bridges.js`, `island/farThings.js`.

- [ ] Tests: piers stand on the sea bed; arches of 9 to 16 m, no two neighbours alike; at least 3 m of free height for a kayak in the middle ones; parapets of 0.9 m on both sides without a gap, at least 2.6 m of free width; a collider under every metre of the deck; nothing collides in an opening at sea level.
- [ ] Old bridges of tawny stone with cutwaters, the longer with seven arches, the shorter with three and a hump; worn paving; plants in the joints; a niche in the middle. Their shapes from afar. Pictures from the deck, from a kayak and from both shores. Commit.

### Task 3: The ways, drawn; the sand

**Files:** Modify `worlds/road/make.js`, `worlds/crossing/wayside.js`, `tools/bay-lane.mjs`, `island/areaMaker.js`, `worlds/bay/terrain-material.js`, `client/test/bay/wayBack.js`. Test `client/test/bay/beachWays.test.js`.

- [ ] Tests: walls, stones and pictures of all older ways are what they were (hash); whoever steps off a way anywhere is back on it within 35 m; the ground is sand where the beaches, dunes and dune paths are.
- [ ] Boardwalks with rope posts through the dunes, sand and needles behind them, gravel on the cape, pale dams at the salt pans, earth on the ridge, low walls where it is steep. Signposts at the fork on Forest Island and where the lane meets the round.
- [ ] Pictures every 60 m. Commit.

### Task 4: Beach Round and Island Hopping

**Files:** Create `client/public/js/bay/beachLoop.js`, `routes/drafts/beach-round.json`, tests beside `forestLoops.test.js`. Modify `js/bay/hoppingLoop.js`, `js/bay/ways.js`, `tools/bay-routes.mjs`, `routes/maps/bay-island.json`, `js/view/bayPreview.js`, `js/bench/benchPlan.js`.

- [ ] Tests: closed; on shared stretches within 0.05 m of the other routes; all older routes but Island Hopping keep length and points; the server reads all files and offers the turns at the new junctions.
- [ ] Start menu pictures for both. Ride both in the real app. Commit.

### Task 5: What grows there

**Files:** Create `client/public/bay/src/worlds/beach/` (`plants.js` and one layout for each square), `client/test/bay/beachPlants.test.js`. Modify `island/layouts.js`, `island/grid.js`, `island/sow.js` for grass of the dunes.

- [ ] Beach grass and low juniper on the dunes, wind-bent pines and junipers behind them, open pine wood on the ridge with views to both sides, scrub on the cape, dry meadows and single carobs on the plain; Forest Island's wood goes on over its eastern tail.
- [ ] Tests: nothing grows on the open sand; no crown lower than 3.2 m over a way; never more than 5,000 trees in a square; the same place has the same plants on both sides of a square's edge.
- [ ] Pictures at noon and at dusk. Commit.

### Task 6: The harbour

**Files:** Create `client/public/bay/src/worlds/harbour/`, `client/test/bay/harbour.test.js`. Modify `island/pads.js`.

- [ ] A quay along the south of the bay, a curved mole with a small light, a slipway with a boatyard (a hull on trestles, a winch), a row of white boat sheds with coloured doors at the water, about ten houses round a small square with a café, fish market hall, nets, crates, rowing boats on a pontoon.
- [ ] Tests: everything on its own ground, nothing on the round, boats float in at least 1 m of water, one gets ashore at the slipway and at ladders. Pictures by day, at dusk and from a boat. Commit.

### Task 7: The places

**Files:** Create in `client/public/bay/src/worlds/beach/` one module for each place, `client/test/bay/beachPlaces.test.js`.

- [ ] **Beach bar** of boards and reeds with parasols, loungers, a lifeguard's chair and rowing shells on the sand. **Lighthouse** on the cape with its keeper's house. **Salt pans** with dams, white heaps, a sluice and a store. **Farm** with a wind pump, a threshing floor and dry-stone walls. **Cove** with boat ramps. **Lookout** on the ridge above the beach. **Bridge Island** with a ruined toll tower.
- [ ] Tests as in step 5. Pictures. Commit.

### Task 8: The whole step

- [ ] Every 120 m of the round both ways, High and touch, looked at. The bay before and after compared.
- [ ] Budgets against `/bay-before`: ready, download, memory on High and touch at the bay's eastern shore, the bridges, the harbour, the beach bar and the salt pans.
- [ ] `docs/routes.md`, ADR 0058, spec (numbers, map, order), PR text.
- [ ] Full client suite, lint, Rust tests once. One review, one round of fixes. Push, publish on the test address.
