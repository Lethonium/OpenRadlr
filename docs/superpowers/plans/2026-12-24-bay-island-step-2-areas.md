# Bay Island, Step 2: Several Areas in the Engine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** The bay's engine holds an island of nine areas, with the bay as the only finished one and plain ground around it that you can see and walk on.

**Architecture:** A new folder `client/public/bay/src/island/` knows the grid, the island's shape, the height files and which areas are held. Heights are made in a worker, from a file or from the shape function. The bay's own files keep their coordinates (the bay's middle is the island's origin) and are wrapped as one area; ground, sea, colliders and the backdrop become island-wide.

**Tech Stack:** Plain ES modules without a build step, Three 0.180 in `client/public/bay/lib/`, module worker, `DecompressionStream`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-bay-island-design.md` (step 2 of its order)

## Where this fits

One plan per step, written when the step before it has the owner's yes. All commits go into PR #300.

| Step | Plan | Adds to the engine |
|---|---|---|
| 1 | done | bench "The Bay"; the owner's three reports are open |
| **2** | **this one** | grid, height files, near and far ground, sea over the island |
| 3 | next | dropping and rebuilding a finished area during a ride, its far form (baked picture, crowns, block houses), rails and the shared map `bay-island` for more than one loop, asphalt lane, mountain, village, climb |
| 4 | later | harbour, terraces, the south lane into the bay |
| 5 | later | long beach, forest, route Forest and Terraces, swell on the west coast |
| 6 | later | cape, coves, the north-west lane, Island Loop |
| 7 | later | map, start menu, jumping to places, sounds, docs, languages |

**Moved from step 2 to step 3 on purpose:** the bay is never dropped in step 2, so it needs no far form yet. Both only matter once a second finished area exists. Task 5 measures how long the bay's build blocks a frame, because step 3 has to cut that up.

## Global Constraints

- Areas are squares of 1,280 m, centres at x = −2560, −1280, 0 and z = −1280, 0, 1280. x east, z south, y up, the bay's origin.
- The bay's heights within 560 m of its middle stay as they are (tolerance 1/256 m, from rounding). Its paths, plants, buildings, light, water and route stay.
- A neighbour is loaded from 500 m before its edge, in a worker and in slices of a few milliseconds. At most four areas are held in full.
- Budgets, against the bay as measured in step 1: p95 at most +10 %, no stutter over 50 ms while an area loads, memory at most 1.5 times, time until the ride starts at most 1.2 times, at most 12 MB compressed before the first ride.
- The water shader already binds 16 textures, all that WebGL2 guarantees: no new samplers in it.
- CSP stays as it is (`'self'`; `worker-src 'self'` allows the worker).
- The old island, its files and the start menu are not touched. Nothing new reaches the public server's routes.
- TDD, plain Node tests, no browser in tests. ESLint only, never Prettier. Never edit CHANGELOG.md.
- Node runs in Docker, from the worktree's root: `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test <files>` (below: `NODETEST <files>`).
- Browser shots only through `~/.cache/openradlr/bay-shots/pwnet.sh` (one browser at a time).

**Gate before Task 4:** the owner's bench reports of the bay from tablet, phone and MacBook are in. They are the baseline for the budgets, and if the bay misses 60/60/30 fps it is mended first. Tasks 1–3 change nothing that is drawn and can go ahead without them.

## Review Focus

- **Walking to and fro across a loading border:** an area must not load, drop and load again. → Task 1, hysteresis test.
- **A height file missing, cut short or from an older version:** the ground is computed instead, never a hole or a stuck loading screen. → Task 4.
- **Standing in or jumping to an area that is not loaded yet:** feet on the far ground, and not under the near ground when it arrives. → Tasks 4 and 7.
- **Leaving while an area still loads:** no error, no worker left running. → Task 5.
- **Swimming or sailing past the last area:** deep sea, not the height of the nearest edge and not `NaN`. → Task 4.

---

### Task 1: The grid and the areas held

**Files:**
- Create: `client/public/bay/src/island/grid.js`
- Test: `client/test/bay/islandGrid.test.js`

**Interfaces:**
- Produces:
  - `AREA_M = 1280`, `HALF = 640`, `RES = 1728`, `LOAD_M = 500`, `DROP_M = 620`
  - `AREAS: ReadonlyArray<{id, x, z}>`, ids `cape, mountain, coves, forest, village, bay, long-beach, terraces, harbour` (row by row from the north-west)
  - `areaAt(x, z): Area | null` (null outside the grid; a border belongs to the area east or south of it)
  - `outside(area, x, z): number` metres from the square, 0 inside
  - `sampleAt(i): number` offset of grid line `i` from the middle, exactly ±640 at both ends
  - `wantedAreas(x, z, heading, held: Set<id>): string[]` most urgent first, at most four

- [x] **Step 1: Write the failing tests**

```js
test("nine areas lie around the bay", () => {
  assert.equal(AREAS.length, 9);
  assert.equal(areaAt(0, 0).id, "bay");
  assert.equal(areaAt(-1280, -1280).id, "mountain");
  assert.equal(areaAt(900, 0), null);
});
test("neighbours share their border samples exactly", () => {
  assert.equal(-1280 + sampleAt(RES - 1), 0 + sampleAt(0));
});
test("the middle of the bay needs no neighbour", () => assert.deepEqual(wantedAreas(0, 0, 0, new Set()), ["bay"]));
test("a neighbour is wanted from 500 m before its edge", () => {
  assert.deepEqual(wantedAreas(-139, 0, 0, new Set()), ["bay"]);
  assert.deepEqual(wantedAreas(-141, 0, 0, new Set()), ["bay", "village"]);
});
test("a held area stays until 620 m, so walking to and fro loads nothing twice", () => {
  assert.deepEqual(wantedAreas(-100, 0, 0, new Set(["bay", "village"])), ["bay", "village"]);
  assert.deepEqual(wantedAreas(-10, 0, 0, new Set(["bay", "village"])), ["bay"]);
});
test("never more than four, wherever you are", () => { /* every 40 m over the grid, all areas held before: length <= 4, first is areaAt */ });
test("of two neighbours at the same distance the one ahead comes first", () => {
  // at (-300, 300): heading west (3π/2) → village before harbour; heading south (π) → harbour before village
});
```

Heading is the compass angle in radians, 0 = north, clockwise.

- [x] **Step 2: Run** `NODETEST test/bay/islandGrid.test.js` — FAIL, module not found
- [x] **Step 3: Implement `grid.js`**, no imports, so the worker, the tool and the page can all use it
- [x] **Step 4: Run** the same — PASS
- [x] **Step 5: Commit** `feat: Lay out the bay's island as a grid of areas`

### Task 2: The island's shape, with seams that meet

**Files:**
- Create: `client/public/bay/src/island/sketch.js` (coast outline and heights of the plain land), `client/public/bay/src/island/shape.js`
- Modify: `client/public/bay/src/worlds/bay/ground.js` (`quick`: no rough strip in the west, north and south; the deep water in the east stays rough), `client/public/bay/src/worlds/bay/terrain-maps.js` (`rim` weight only in the east)
- Test: `client/test/bay/islandShape.test.js`, fixture `client/test/bay/bayHeights.json`

**Interfaces:**
- Consumes: Task 1; `openShape(x, z)`, `shape(x, z)` and `BAY_GROUND.shape` from `ground.js`
- Produces:
  - `sketch.js`: `COAST: [x, z][]` closed outline, taken from `~/.cache/openradlr/bay-map/map.html`; `plainHeight(x, z): number`
  - `shape.js`: `SEAM_M = 160`, `SEA_BED = -28`, `islandShape(x, z): number`

`islandShape` is the bay's `BAY_GROUND.shape` inside the bay's square. Outside it runs from `openShape` to `plainHeight` with `smoothstep(0, SEAM_M, outside(bay, x, z))`; the bay's function was checked to run on without a break for 240 m. `plainHeight` follows the design: summit about 370 m in the middle of the mountain area, village shelf at 120–160 m, cape up to 80 m, the rest falling to the coast; no detail by hand.

- [x] **Step 1: Make the fixture from today's code, before any change:** 2,000 places within 554 m of the middle (seeded), plus one every 5 m along `PATHS`, as `[x, z, BAY_GROUND.shape(x, z)]` to 4 decimals
- [x] **Step 2: Write the failing tests**

```js
test("the bay keeps its heights", () => { for (const [x, z, h] of fixture) assert.ok(Math.abs(islandShape(x, z) - h) < 1e-3); });
test("the ground runs on over the bay's edge without a step", () => {
  // every 4 m along the west, north and south edge: |islandShape 0.1 m inside - 0.1 m outside| < 0.6
});
test("the summit is the highest place, at about 370 m", () => { /* 20 m grid: max 355..385, inside the mountain area */ });
test("the village lies on the slope", () => { const h = islandShape(-1280, 300); assert.ok(h > 120 && h < 160); });
test("the sea is all around", () => { /* every 40 m along the outer border of the grid: islandShape < -10 */ });
```

- [x] **Step 3: Run** `NODETEST test/bay/islandShape.test.js` — FAIL
- [x] **Step 4: Implement** both files and the two edits
- [x] **Step 5: Run** `NODETEST test/bay/*.test.js` — PASS (the riding line reads `openShape`, so `pathLoop.test.js` shows whether it moved)
- [x] **Step 6: Commit** `feat: Shape the land around the bay`

### Task 3: Height files

**Files:**
- Create: `client/public/bay/src/island/heightFile.js`, `tools/bay-ground.mjs`, `client/public/bay/ground/bay.bin`, `client/public/bay/ground/island.bin`
- Modify: `Makefile` (target `bay-ground`, next to `routes`)
- Test: `client/test/bay/heightFile.test.js`

**Interfaces:**
- Consumes: Tasks 1 and 2
- Produces:
  - `STEP = 1 / 128`, `LOWEST = -64`; `roundHeight(h): number`
  - `encodeHeights(heights: Float32Array, res: number): Promise<Uint8Array>`
  - `decodeHeights(bytes: Uint8Array): Promise<{res, heights: Float32Array}>`, throws `Error("not a height file")`
  - `sampleArea(area): Float32Array` (RES × RES, rounded), `sampleIsland(): Float32Array`; `FAR_M = 8`, `FAR_RES = 481`
  - `bay.bin` (1728², about 2.4 MB) and `island.bin` (481², all nine areas at 8 m)

Format: `OBG1`, `res` as uint16, then gzip over two byte planes (low bytes, high bytes) of the zigzag-coded difference to `left + above − above-left`. Measured: 2.44 MB at 1/128 m, 2.82 MB at 1/256 m. Only finished areas get a file; the others are computed on the device from the same functions, so nothing half-done is committed.

- [x] **Step 1: Write the failing tests**

```js
test("heights survive the file", async () => { /* 64 x 64 of islandShape: decoded equals roundHeight of each */ });
test("the summit and the sea bed fit", () => { assert.equal(roundHeight(384), 384); assert.equal(roundHeight(-30), -30); });
test("a file that is cut short is refused", () => assert.rejects(decodeHeights(bytes.slice(0, 200)), /not a height file/));
test("the committed files match the code", async () => {
  // bay.bin: 3,000 seeded samples; island.bin: 1,000. Each equals roundHeight(islandShape(x, z)).
  // On failure say: "run make bay-ground and commit the files"
});
test("the bay's download stays small", () => assert.ok(statSync(bayBin).size < 2_700_000));
```

- [x] **Step 2: Run** `NODETEST test/bay/heightFile.test.js` — FAIL
- [x] **Step 3: Implement** the module and the tool (`node tools/bay-ground.mjs`, prints name, size and seconds per file), run `make bay-ground`
- [x] **Step 4: Run** the test — PASS
- [x] **Step 5: Commit** `feat: Compute the bay's ground ahead` (files included)

### Task 4: One ground, loaded by a worker

**Gate:** baseline reports, see above.

**Files:**
- Create: `client/public/bay/src/island/ground.js`, `client/public/bay/src/island/areaHeights.js`, `client/public/bay/src/island/areaWorker.js`, `client/public/bay/src/island/areaLoader.js`
- Modify: `client/public/bay/src/core/heightfield.js`, `client/public/bay/src/core/context.js`
- Test: `client/test/bay/islandGround.test.js`, `client/test/bay/areaLoader.test.js`

**Interfaces:**
- Consumes: Tasks 1–3
- Produces:
  - `Heightfield.from({data, x, z, half, res}): Heightfield`; `x, z` = the square's middle, today's constructor still works, with its middle at 0, 0
  - `class IslandGround { constructor({far: Heightfield}); add(id, heightfield); remove(id); heightAt(x, z); normalAt(x, z, out?, e?); slopeAt(x, z, e?); has(id): boolean }`
  - `areaHeights(id, {readFile}): Promise<Float32Array>` file first, on any failure `sampleArea`
  - `class AreaLoader { constructor({makeWorker, onError}); load(id): Promise<{heights, tiles}>; dispose() }`; `load` twice for one id gives the same promise
  - `ctx.ground: IslandGround`; `ctx.heightfield` stays the bay's own field, so the bay's parts read what they read today

- [x] **Step 1: Write the failing tests**

```js
test("a held area answers with its own heights, the rest from the far grid");
test("on the border between two held areas both sides give the same height"); // |a - b| < 1e-6 at 50 places
test("beyond the island the sea is deep"); // heightAt(3000, 0) and heightAt(-9000, 9000) === SEA_BED
test("removing an area falls back to the far grid"); // never NaN
test("without its file an area is computed", async () => { /* readFile rejects → equals sampleArea */ });
test("asking twice loads once"); // fake worker counts messages
test("a worker that fails rejects the load and the next load asks again");
test("dispose ends the worker and pending loads never call back");
```

- [x] **Step 2: Run** both files — FAIL
- [x] **Step 3: Implement.** `areaWorker.js` only passes messages to `areaHeights` and hands the arrays over as transferables; `areaHeights` runs in Node as well. `tiles` stays empty until Task 5. `createContext` becomes able to wait: the bay's field comes from the loader before the first part is built
- [x] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [x] **Step 5: Ride The Bay in the browser** (`ride.cjs`, `walk.cjs`); compare with pictures of the commit before: no visible difference, and note the time until ready before and after
- [x] **Step 6: Commit** `feat: Load the bay's ground from a file, in a worker`

### Task 5: Areas come and go

**Files:**
- Create: `client/public/bay/src/island/areaHost.js`, `client/public/bay/src/island/slices.js`, `client/public/bay/src/island/bounds.js`, `client/public/bay/src/worlds/plain/index.js`, `client/public/bay/src/worlds/plain/terrain.js`
- Modify: `client/public/bay/src/world.js` (`make`, `addPart`, `draw`, `leave`), `client/public/bay/src/worlds/bay/index.js`, `client/public/bay/src/worlds/bay/terrain-maps.js` (`groundTiles`, `maskTextures`), `terrain-textures.js`, `terrain-material.js`, `client/public/bay/src/player.js` (`Colliders`)
- Test: `client/test/bay/areaHost.test.js`, `client/test/bay/bounds.test.js`, `client/test/bay/slices.test.js`, `client/test/bay/colliders.test.js`

**Interfaces:**
- Consumes: `wantedAreas`, `AreaLoader`, `IslandGround`, `COAST`
- Produces:
  - `boundIsland(p)` in `bounds.js`, instead of the bay's own bound: at most 300 m off the coast, inside the grid
  - `class Slices { constructor({now, budgetMs = 4}); add(steps: Iterator): Promise<void>; run(): void }` — `run()` once per frame, stops after the step that passes the budget
  - `class AreaHost { constructor({loader, ground, colliders, build, show, keep: ["bay"]}); update(x, z, heading); get held(): string[]; settled(): Promise<void>; dispose() }`; `build(id, data): Iterator`, `show(id, on)`
  - `Colliders.addAll(owner: string, list)`, `Colliders.removeAll(owner: string)`
  - `groundTiles(D, quality, keep, gone, place)` with `place = {x, z, paths, rim}`; the bay's call gives today's result
  - an area's definition: `{id, layout, terrain, …}`; `worlds/bay/index.js` lists its parts as `area` (terrain, buildings, vegetation, life, boats) and `shared` (water, character, audio)

Plain ground uses the bay's ground material with grass, scrub earth and rock by height and slope, no plants, stones or paths. Its heights, tiles and masks are made in the worker; the page only uploads them, one tile group per slice. Baked ground pictures are 1024² for a plain area.

- [x] **Step 1: Write the failing tests**

```js
test("an area is loaded, built in slices, then shown and solid"); // order: load → build → ground.add + colliders → show
test("an area left behind is hidden, its colliders and ground removed, its pictures freed"); // dispose called once
test("the bay is never dropped");
test("turning back while a neighbour still loads drops its result"); // not shown, not in the ground
test("dispose while an area loads: no show, no error, loader disposed");
test("a load that fails is tried again only when the area is wanted anew"); // no request per frame
test("run() stops after the step that passes 4 ms and goes on in the next frame"); // injected clock
test("removing one area's colliders leaves the others standing");
test("people stay within 300 m of the coast and may leave the bay on land"); // boundIsland leaves (-900, 0) alone
```

- [x] **Step 2: Run** the four files — FAIL
- [x] **Step 3: Implement**; `world.js` calls `areaHost.update` from `draw` with the player's place, at most four times a second, and waits for `settled()` once before `warmUp`
- [x] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [x] **Step 5: Look at it:** walk from the bay over the west, north and south edge; no gap or step at the seam, the ground's colours run on. The 12 comparison places inside the bay look as before (except what is behind them)
- [x] **Step 6: Measure** the longest blocking step of the bay's own build (`times` in `terrain.js`, the same marks for the other parts) and write the numbers under "Findings" at the end of this file, for step 3
- [x] **Step 7: Commit** `feat: Hold several areas around the player`

### Task 6: The island from afar

**Files:**
- Create: `client/public/bay/src/island/farForm.js`
- Modify: `client/public/bay/src/worlds/bay/terrain-maps.js` (`farGeometry`: sea bed and the ranges across the sea only, no land in the west, north and south), `terrain.js` (the backdrop moves out of the bay's terrain), `terrain-material.js` (fade)
- Test: `client/test/bay/farForm.test.js`

**Interfaces:**
- Consumes: `island.bin`, `AreaHost`'s `show`
- Produces:
  - `farTiles(far: Heightfield): {id, geometry}[]` one per area, 8 m grid, with skirts of 6 m on its edges
  - `class Fade { constructor({seconds = 0.8}); show(id, on); step(dt); near(id): number }`, 0…1; the far form shows `1 − near`
  - material uniform `uShow` (0…1): below 1, pixels are left out by the same fixed pattern in both forms, so together they always cover the ground

- [x] **Step 1: Write the failing tests**

```js
test("the far form covers all nine areas and follows the far grid"); // each tile's bounds = its square, 200 vertices equal heightAt
test("far tiles of neighbours meet"); // same heights on the shared border
test("the backdrop has no land where the island is"); // farGeometry: every vertex inside the grid's bounds is below -20
test("the ranges across the sea stay"); // highest vertex in the east > 100 m
test("near and far together always add up to one, and a fade turned round goes back from where it is");
```

- [x] **Step 2: Run** `NODETEST test/bay/farForm.test.js` — FAIL
- [x] **Step 3: Implement.** The bay's far tile exists but stays hidden, as the bay is always held
- [x] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [x] **Step 5: Look at it** from the bay's peak (128, −330), the beach and the bridge, and from the summit (`at=-1280,-1280` from Task 7, or a camera in the shot script). Take ten pictures in a row while a neighbour loads: no hole, no jump
- [x] **Step 6: Commit** `feat: Show the rest of the island from afar`

### Task 7: The sea around the island, and walking there

**Files:**
- Create: `client/public/bay/src/island/seaLayers.js`, `client/public/js/bay/startPlace.js`
- Modify: `client/public/bay/src/worlds/bay/water-maps.js` (`seaMap`, `seaSight`), `water.js`, `water-glsl.js`, `water-sim-glsl.js`, `life-bed.js` (all readers of `tHF` and `tM`), `worlds/bay/index.js` (`shore`), `client/public/js/bay/walk.js`, `client/public/js/bay/bayMap.js`, `client/public/js/main.js`
- Test: `client/test/bay/seaLayers.test.js`, `client/test/bay/startPlace.test.js`

**Interfaces:**
- Consumes: `IslandGround`, `AREAS`, `boundIsland`
- Produces:
  - `tHF` and `tM` become texture arrays with two layers: 0 = the whole grid, 3,840 m, coarse; 1 = the area you are in, fine. The number of samplers stays 16
  - `SEA_GLSL`: `bedAt(vec2)` and `seaAt(vec2)`, the only readers; uniform `uFine = (x, z, half, blend)`, from fine to coarse over the last 40 m before the square's edge where the neighbour has no fine layer
  - `class SeaLayers { constructor({far, fine}); follow(id); at(x, z): {amp, d, chop} }`, the same mix on the CPU, so boats float where the picture shows the water
  - `startPlace(search: string): {x, z} | null` for `?at=x,z`, inside the island's bounds

- [x] **Step 1: Write the failing tests**

```js
test("in the bay the sea reads as before"); // 500 places more than 40 m inside: amp, d, chop equal to seaMap's
test("the sea has no step where fine turns to coarse"); // 1 m steps over the blend: |Δd| < 2 m, |Δamp| < 0.05
test("the shader names no more than 16 samplers"); // counted in FS, simulation included separately
test("a start place outside the island or not a number is ignored"); // "?at=9999,0", "?at=x", "" → null
test("the map keeps people beyond its picture at its edge");
```

- [x] **Step 2: Run** both files — FAIL
- [x] **Step 3: Implement.** The fine layer is swapped with a partial upload when the area changes. `seaSight` keeps its 20 m points in the bay and takes 40 m points elsewhere. A walk with `at` waits until that area is held before the figure is placed; the figure is lifted if near ground arrives above its feet
- [x] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [x] **Step 5: Look at it:** water in the bay as before (surface, under water, night glow); kayak out of the bay around the south edge; swim on the west coast
- [x] **Step 6: Commit** `feat: Walk, swim and paddle around the whole island`

### Task 8: Proof, papers, hand-over

**Files:**
- Modify: `client/public/js/bench/benchPlan.js`, `client/public/js/bench.js`, `client/public/js/bench/benchReport.js`, `docs/performance-bench.md`, `docs/superpowers/plans/2026-12-24-bay-island-step-2-areas.md` (Findings)
- Create: `docs/adr/0058-the-bay-as-one-area-of-an-island.md` (or the next free number)
- Test: `client/test/benchPlan.test.js`, `client/test/benchReport.test.js`

**Interfaces:**
- Consumes: `AreaHost.dispose/update`, `STUTTER_MS`
- Produces: a fifth bay stretch `{at: 640, reload: "village"}` that drops and loads a neighbour while it measures; its report line starts with `loading`

- [x] **Step 1: Write the failing tests:** a bay run has the four spots and then the loading stretch; the report names it and gives its longest frame and stutters
- [x] **Step 2: Run** `NODETEST test/benchPlan.test.js test/benchReport.test.js` — FAIL
- [x] **Step 3: Implement**, then run again — PASS
- [x] **Step 4: Compare the bay picture by picture:** the 12 places at High and on the touch level, before (b30605ae) and after, side by side. Every difference is either the view inland or a fault to mend
- [x] **Step 5: Add up the download** before the first ride: at most 12 MB compressed
- [x] **Step 6: Write the ADR** (one square → areas; height files in the repository; computed when missing; two sea layers because of the 16 samplers) and the bench page's paragraph
- [x] **Step 7: Full check:** `make check` in Docker (`~/.cache/openradlr/bay-shots/final.sh`) — lint clean, all tests pass
- [x] **Step 8: Commit** `feat: Measure loading an area on the bench`, push to `feat/bay`, add pictures from the bay, the seam and the summit to PR #300
- [ ] **Step 9: Ask the owner** to open the test address, walk out of the bay, ride The Bay, and run the bench on tablet, phone and MacBook. Step 3's plan starts after the yes

## Findings

Measured on the development machine (4 cores, no graphics card, Chromium in software, level Low), before = 202c3012. The numbers say how the two versions compare, not how fast a device is.

| | Before | After | Budget |
|---|---|---|---|
| Time until ready | 57 s | 59 s (61–83 s over all runs, before 56–91 s) | 1.2 × |
| Longest single step while the bay is built | 15.0 s (the ground's pictures) | 13.7 s | |
| Download before the first walk, packed | about 4 MB | 9.1 MB: menu 1.7, bay 7.4, of it 5.1 heights | 12 MB |
| Page memory after a tour of the island | 588 MB (the bay alone) | 793–842 MB, three areas held at the end | 1.5 × |
| An area changing over near the village, ten pictures in a row | | no hole, no jump | |

- The heights had to be finer than planned: rounded to 1/128 m, half of the bay's trees and rocks moved, because their places are drawn by lot against the heights. At 1/32768 m none of 7,305 plants moved. That makes the bay's file 4.7 MB instead of about 2.
- The hills on the horizon look different from before: they are the real island now.
- The sky was a ball of 2,800 m around the bay's middle and went black at the west beach. It now goes along with the camera.
- The bay stays loaded for good, so at the corner of cape, mountain, forest and village five areas are held, not four. Memory there is still to be measured on a phone.
- The review found that the bay would not have opened on phones and tablets: their drawing gives back pictures the page still reads. Compare at the touch level before every step from now on.
- Swimmers could not get back on land almost anywhere on the sketched coast: it rose too steeply. Only the cape keeps cliffs now.
- Bench reports from a tablet, a phone and a MacBook, before and after: still to come from the owner. Frame rate and stutters on a real device are not known until then.
