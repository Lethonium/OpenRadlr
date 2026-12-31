# The sea around the Bay Islands: plan

> **For agentic workers:** use superpowers:executing-plans. Steps are ticked off here.

**Goal:** the bay's sea life along all coasts, with corals, without more memory on phones.

**Spec:** `docs/superpowers/specs/2026-12-28-bay-underwater-design.md`

**Global constraints:** the bay's own items stay as they are (a test compares them); no `Math.random()`; no new downloads; nothing
of this touches the main island.

All code is in `client/public/bay/src/worlds/bay/`, all tests in `client/test/bay/`.

- [x] **1. Seagrass everywhere.** `Meadow.squareAt(i, j)` gives `{ d, lo }` of a 2 m square, worked out when first asked for and
  kept in a ring around the camera. In the bay the formula stays; outside it is `plainGrass * layout.green`. Test (`seagrass.test.js`):
  the same values as the old map in the bay, grass off the forest island, none where the area is not held.
- [x] **2. One way to put stones together.** `life-sow.js` with `class Sower { add, reef, flat }`, `Bed` uses it. Test
  (`bedLife.test.js`): the bay's list of items has the same number and check sum as before.
- [x] **3. Shapes.** `life-coral.js`: `fan` (red, yellow), `cups`, `jelly`. Test (`coral.test.js`): each has three levels that get
  smaller, fits its size, and all together stay below 300 KB.
- [x] **4. Cells.** `planCell(i, j, land)` → `{ items, sites, solids }`. Tests (`reefCells.test.js`): the same twice; nothing above
  the water or inside the bay's own ground; at most `ROOM` items; stones along every island; gardens about every 60 m of coast;
  boulders end 1.5 m below the surface; growth on a pier's faces.
- [x] **5. Around the camera.** `Reef.update(cam, dry, colliders)`: nearest cells first, six per frame; frees them when far.
  Tests: places in the pool are given back; solids follow; nothing is made when riding high above the sea.
- [x] **6. Fish.** Sites as objects that come and go; schools without the 480 m limit; anthias instead of golden fish. Tests
  (`fishPlaces.test.js`): a group leaves a place that is gone and takes one near the swimmer.
- [x] **7. Corals on the bay's dive walls,** sown after everything else with seeds of their own.
- [x] **8. Look and measure.** Pictures at the baseline's spots, desktop and phone; memory at the high bridge; frame times.
- [x] **9.** `docs/`: the bay's README or ADR if it says where sea life is; draft PR on `feat/bay`.
