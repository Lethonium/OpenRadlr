# Live Cinematic Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A live "Cinematic" level on the owner's Mac: the recording's grown trees, houses and landmarks drawn once
per frame at a steady 30 fps (forest may settle at ~25).

**Architecture:** Live Cinematic is Ultra plus a session switch (`?quality=cinematic`). The switch turns on the
grown plants and buildings and merges a small set of extra settings into Ultra (`setUltraExtras`). Every saving is
first a bench trial switch (quality.js `OFF_SWITCHES`). It's measured on the Mac through the bench relay, and only
the ones that pay are folded into the extras. Building grown houses moves into a per-frame time budget.

**Tech Stack:** Plain ES modules, Three.js, node:test (no browser), bench relay for the Mac.

**Spec:** `docs/superpowers/specs/2026-12-11-live-cinematic-design.md`

## Global Constraints

- Worktree `/root/projects/Open-Ride-cinematic`, branch `feat/cinematic-mode`. Never commit `openradlr-previewer-cinematic (1).zip`.
- Client tests in Docker from the worktree root: `docker run --rm -v "$PWD":/w -w /w/client node:22 node --test test/<file>.test.js`. Full suite plus lint (`make check` equivalent) once, at the end.
- ESLint only, no Prettier. UI text through i18n (bench-only strings get `// i18n-ok`).
- Recordings (`bench/filmRun.js`) must not change: same geometry, same settings, unbounded build budget.
- Low to Ultra without `?quality=cinematic` must not change.
- Pass: bench p95 ≤ 33 ms (frame work, 30 fps cap off) at the forest (6138 m, chase and chase-drone camera) and the city (38 m) of Rolling Hills, on the `mac` device. If the forest still misses after Task 6: accept about 25 fps there; the city must pass.
- No resolution below Ultra's floor (0.75). No lighter trees closer than 25 m.
- Speed is judged only from Mac bench runs, never headless Chromium.

## Review Focus

- Switching graphics level in the View menu during a `?quality=cinematic` ride: the level leaves Cinematic cleanly (grown switches stay on for the built world; a new level rebuilds as that level). Task 1 test: `setUltraExtras(null)` restores Ultra exactly.
- Recording while the live switch was used earlier in the same page: filmRun resets the switches itself. Task 1 test: `enableLiveCinematic(false)` turns plants and buildings off.
- A city entered at speed: many houses due at once must never build more than the budget in one frame, but the nearest must come first. Task 5 tests.
- A budget smaller than one house: at least one house per frame is still built, or the queue never drains. Task 5 test.
- Trial switches combined (`keptshadows,halfssao`): each changes only its own keys. Task 3 test.

---

### Task 1: The live Cinematic switch

**Files:**
- Modify: `client/public/js/view3d/quality.js` (applyOverrides: merge extras into `ultra` before the `?off=` switches)
- Create: `client/public/js/view3d/liveCinematic.js`
- Modify: `client/public/js/main.js:~613` (level read) and the query parsing near line 243
- Test: `client/test/quality.test.js`, `client/test/liveCinematic.test.js`

**Interfaces:**
- Produces: `setUltraExtras(changes: object|null): void` (quality.js); `LIVE_CINEMATIC: Readonly<object>` (the extras, `{}` for now); `enableLiveCinematic(on = true): void` sets `setCinematicPlants(on)`, `setCinematicBuildings(on)`, `setCinematicBuildingsClose(250)`, `setCinematicClose(qualitySettings("ultra").treeClose ?? 40)` and `setUltraExtras(on ? LIVE_CINEMATIC : null)`; `liveCinematicAsked(search: string): boolean` (true for `quality=cinematic`).

- [ ] **Step 1: Write the failing tests**

```js
test("Ultra takes the extras, the other levels do not", () => {
  setUltraExtras({ shadowHalf: 99 });
  assert.equal(qualitySettings("ultra").shadowHalf, 99);
  assert.equal(qualitySettings("high").shadowHalf, 130);
  setUltraExtras(null);
  assert.equal(qualitySettings("ultra").shadowHalf, 130);
});
test("an ?off= switch still applies over the extras", () => {
  setUltraExtras({ shadowHalf: 99 });
  setQualityOff(["leanshadow"]);
  assert.equal(qualitySettings("ultra").shadowHalf, 80);
  setQualityOff([]); setUltraExtras(null);
});
// liveCinematic.test.js
test("the live switch turns the grown plants and buildings on and off", () => {
  enableLiveCinematic(true);
  assert.equal(cinematicPlants(), true);
  assert.equal(cinematicBuildings(), true);
  enableLiveCinematic(false);
  assert.equal(cinematicPlants(), false);
  assert.equal(cinematicBuildings(), false);
});
test("?quality=cinematic asks for it, anything else does not", () => {
  assert.equal(liveCinematicAsked("?quality=cinematic"), true);
  assert.equal(liveCinematicAsked("?quality=ultra"), false);
  assert.equal(liveCinematicAsked(""), false);
});
```

- [ ] **Step 2: Run them and check they fail.** Run: `node --test test/quality.test.js test/liveCinematic.test.js`. Expected: FAIL (`setUltraExtras` not exported, module missing).
- [ ] **Step 3: Implement.** `applyOverrides` treats `EXTRAS !== null` as an override: `levelOf("ultra")` starts from `{...SETTINGS.ultra, ...EXTRAS}`. In main.js, when `liveCinematicAsked(location.search)`, call `enableLiveCinematic()` once at start, ride at `"ultra"` without writing `openride.quality`, and show the frame rate readout. In filmRun, call `enableLiveCinematic(false)` at the end in place of the two separate resets.
- [ ] **Step 4: Run the tests and check they pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): Ride the Cinematic world live with ?quality=cinematic`.

### Task 2: Bench options for the live level

**Files:**
- Modify: `client/public/js/bench/benchPlan.js` (`benchSpots`)
- Modify: `client/public/bench.js` (begin and measureVariant: `?cinematic`, `?at=`, `?camera=`)
- Test: `client/test/benchPlan.test.js`

**Interfaces:**
- Consumes: `enableLiveCinematic` (Task 1).
- Produces: `benchSpots(length: number, stretchM: number, at: number[]|null = null): number[]` (`at` given: those metres, each clamped to `[0, length − stretchM]`). Run fields: `cinematic: boolean`, `at: number[]|null`, `camera: "drone"|null`, saved in the header for the report.

- [ ] **Step 1: Write the failing test**

```js
test("named spots replace the shares, clamped to the route", () => {
  assert.deepEqual(benchSpots(10_000, 120, [38, 6138, 9990]), [38, 6138, 9880]);
});
```

- [ ] **Step 2: Run it and check it fails.** Run: `node --test test/benchPlan.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `benchSpots` takes the third argument.
  - bench.js reads `?cinematic` (calls `enableLiveCinematic()` in `measureVariant` after `setQualityOff`, before `loadWorld`), `?at=38,6138` and `?camera=drone` (`view.camera.setMode?.("drone")` on the ride camera, as filmRun does).
  - The header records all three.
- [ ] **Step 4: Run the test and check it passes.** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): Measure the live Cinematic level at named spots on the bench`.

### Task 3: Baseline on the Mac, and the saving trials

**Files:**
- Modify: `client/public/js/view3d/quality.js` (`OFF_SWITCHES`, `APPLIES`), `client/public/js/bench/benchPlan.js` (`TRIAL_LABELS`)
- Test: `client/test/quality.test.js`

**Interfaces:**
- Produces trial switches:
  - `keptshadows: { shadowCache: { step: 4, turn: 0.002 } }`
  - `halfssao: (b) => ({ ssao: b.ssao && { ...b.ssao, full: false } })`
  - `close25: { treeClose: 25 }`
  - The existing `nearimpostors` (impostors from half the distance) is reused.
- Labels: "sun shadows kept for 4 m", "SSAO at half size", "full trees within 25 m".

- [ ] **Step 1: Push the branch** (Tasks 1–2) so the Mac's page at `/vm/` serves it. Restart the :8083 server if it caches.
- [ ] **Step 2: Baseline runs.** From `~/.cache/openradlr/cine-scripts`, mounting the bench folder so `send.mjs` can copy reports: `docker run --rm --network host -v $PWD:/s -v $HOME/.cache/openradlr:/root/.cache/openradlr node:22 node /s/send.mjs '<cmd>' /root/.cache/openradlr/film-cinematic/live-<name>.json`. Commands:
  - `{"device":"mac","mode":"levels","from":"ultra","upTo":"ultra","query":"cinematic&at=38,6138"}`
  - the same with `&camera=drone`
  - `{"device":"mac","mode":"effects","ref":"ultra","query":"cinematic&at=6138"}`
  - `{"device":"mac","mode":"scenery","ref":"ultra","query":"cinematic&at=6138"}`

  Expected: reports with p50/p95, GPU ms and hitches per spot.
- [ ] **Step 3: Write the failing tests**

```js
test("each saving trial changes only its own setting", () => {
  setQualityOff(["keptshadows", "halfssao", "close25"]);
  const ultra = qualitySettings("ultra");
  assert.deepEqual(ultra.shadowCache, { step: 4, turn: 0.002 });
  assert.equal(ultra.ssao.full, false);
  assert.equal(ultra.ssao.samples, 16);
  assert.equal(ultra.treeClose, 25);
  assert.equal(ultra.shadowHalf, 130);
  setQualityOff([]);
});
```

- [ ] **Step 4: Run, implement, run.** FAIL, then PASS. `enableLiveCinematic` already reads `treeClose`, so `close25` reaches the plants.
- [ ] **Step 5: Trial run.** `{"device":"mac","mode":"effects","ref":"ultra","only":["keptshadows","halfssao","close25","nearimpostors"],"query":"cinematic&at=38,6138"}`. Use the `only` query param if `commandChoice` doesn't carry it.
- [ ] **Step 6: Fold in the winners.** Every trial that saves at least 1 ms p95 at a spot, with no visible loss on a still pair (old/new, `film:"stills"` at the forest), goes into `LIVE_CINEMATIC`.
- [ ] **Step 6b: Far trees' shadows (spec 3c).** Check in `kit.js` that the shadow map draws the `SHADOW` version beyond the full-tree reach (it does for recordings). If live Cinematic takes another path (`nearShadows.js`), route it the same way. Note the result in the spec.
- [ ] **Step 7: Show the owner.** Append a "Results" section to the spec: a table of spot × p50/p95 for baseline and with the winners. Show the owner, with the stills pair.
- [ ] **Step 8: Commit** `perf(client): Keep shadows and lighten effects in live Cinematic where the Mac bench shows it pays`.

### Task 4: A frame cap at 30

**Files:**
- Create: `client/public/js/view/frameCap.js`
- Modify: main.js's ride render loop (the `requestAnimationFrame` callback that calls `view.render`)
- Test: `client/test/frameCap.test.js`

**Interfaces:**
- Produces: `class FrameCap { constructor(fps: number); due(timeMs: number): boolean }`. It draws when at least `1000/fps − 4` ms have passed since the last drawn frame (the 4 ms slack keeps a 60 Hz display on every second vsync). Used only when live Cinematic is on.

- [ ] **Step 1: Write the failing tests**

```js
test("at 30 on a 60 Hz display every second frame is drawn", () => {
  const cap = new FrameCap(30);
  const drawn = [0, 16.7, 33.3, 50, 66.7, 83.3].map((t) => cap.due(t));
  assert.deepEqual(drawn, [true, false, true, false, true, false]);
});
test("a late frame is drawn at once and the next interval counts from it", () => {
  const cap = new FrameCap(30);
  cap.due(0);
  assert.equal(cap.due(45), true);
  assert.equal(cap.due(61.7), false);
  assert.equal(cap.due(78.3), true);
});
```

- [ ] **Step 2–4: Run (FAIL), implement, run (PASS).**
- [ ] **Step 5: Commit** `feat(client): Hold live Cinematic at an even 30 fps`.

### Task 5: Build grown houses within a frame budget

**Files:**
- Create: `client/public/js/view3d/scene/buildQueue.js`
- Modify: `client/public/js/view3d/scene/grownBuildings.js` (`update(frame)` builds through the queue; `createGrownBuildings` takes `budgetMs = Infinity` and `now = () => performance.now()`)
- Modify: settlement, farm and landmark layers: pass `budgetMs` from settings (`settings.buildBudgetMs`, Infinity unless set), `LIVE_CINEMATIC.buildBudgetMs = 4`
- Test: `client/test/buildQueue.test.js`, `client/test/grownBuildings.test.js` (new, with fake builds)

**Interfaces:**
- Produces: `takeWithin(due: {distance: number}[], budgetMs: number, now: () => number, build: (entry) => void): number`. It builds nearest first, always at least one, then stops once `now()` passes start + budget, and returns how many it built. `grownBuildings.pending(): number`. View3D's `busy` stays true while any layer has pending builds, so recordings and the bench's settle wait still see a finished world.

- [ ] **Step 1: Write the failing tests**

```js
test("nearest first, and it stops when the budget is spent", () => {
  let t = 0; const built = [];
  const n = takeWithin([{ distance: 90 }, { distance: 10 }, { distance: 50 }], 4, () => t, (e) => { built.push(e.distance); t += 3; });
  assert.deepEqual(built, [10, 50]);
  assert.equal(n, 2);
});
test("a budget smaller than one house still builds one", () => {
  let t = 0;
  assert.equal(takeWithin([{ distance: 5 }, { distance: 6 }], 1, () => t, () => (t += 10)), 1);
});
test("without a budget a frame builds everything due (recordings)", () => {
  let t = 0;
  assert.equal(takeWithin([{ distance: 5 }, { distance: 6 }, { distance: 7 }], Infinity, () => t, () => (t += 10)), 3);
});
test("grown buildings in reach wait for later frames when the budget is spent", () => {
  // createGrownBuildings with budgetMs 4, a fake clock that adds 3 ms per build, three entries within reach:
  // after the first update(frame) pending() is 1, after the second 0.
});
```

- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement.** `update` gathers the unbuilt entries within reach with their camera distance and hands them to `takeWithin`. Stand-ins stay visible for an entry until it is built.
- [ ] **Step 4: Run them and check they pass.** Then run the existing `test/buildingAssets.test.js`. Expected: PASS.
- [ ] **Step 5: Check recordings are unchanged.** Run the stills set (`stills.mjs` with `shots-fixed.json`) on the Mac. The city-street and windmill jpegs should match the earlier `fixed-*` byte for byte, or by eye when jitter differs.
- [ ] **Step 6: Commit** `perf(client): Build live Cinematic's houses a few milliseconds a frame`.

### Task 6: Spread the shadow redraw (only if Task 3's run shows redraw hitches)

Do this task only if, with `keptshadows` folded in, the forest spot's report shows hitches over 50 ms at the redraws, or a p95 over 33 that drops without them. Otherwise skip it and note why in the spec's Results.

**Files:**
- Create: `client/public/js/view3d/engine/spreadShadow.js`
- Modify: `client/public/js/view3d/engine/engine.js` (the cached-shadow branch near line 280), `client/public/js/view3d/scene/worldScene.js` (the cache's redraw request)
- Test: `client/test/spreadShadow.test.js`

**Interfaces:**
- Produces: `spreadSlices(casterCount: number, frames: number): Array<[from: number, to: number]>` (even slices covering all casters). `createSpreadShadow({ renderer, light, frames = 4 })` → `{ begin(focus), step(scene): boolean /* true when the back map is complete and swapped in */ }`.
- The back depth map is cleared on `begin`. Each `step` draws one slice of the shadow casters with the light's frozen camera into it; min-depth testing makes the result identical to one full draw. After the last slice it swaps with the shown map. The shown map stays valid all the while because the sun and box only move at the swap.

- [ ] **Step 1: Write the failing test**

```js
test("slices cover every caster once, in order", () => {
  assert.deepEqual(spreadSlices(10, 4), [[0, 3], [3, 6], [6, 8], [8, 10]]);
  assert.deepEqual(spreadSlices(2, 4), [[0, 1], [1, 2], [2, 2], [2, 2]]);
});
```

- [ ] **Step 2–4: Run (FAIL), implement, run (PASS).** Gate the engine path behind setting `shadowSpread: frames|0` (0: the old path), set in `LIVE_CINEMATIC` only.
- [ ] **Step 5: Bench the forest spot on the Mac** (as in Task 3, Step 2). Expected: no hitch over 50 ms at the redraws. Look at a still pair for shadow artefacts at the swap.
- [ ] **Step 6: Commit** `perf(client): Draw live Cinematic's sun shadows over several frames`.

### Task 7: Final run, the owner's ride, and finish

- [ ] **Step 1: Full suite and lint** in Docker (`npm ci` first if node_modules is incomplete). Expected: all pass, no lint errors.
- [ ] **Step 2: Push** `feat/cinematic-mode`.
- [ ] **Step 3: Final Mac runs:** levels at both cameras (Task 3, Step 2 commands). Add the final numbers to the spec's Results and say whether each spot passes (≤ 33 ms p95; forest ≤ 40 accepted).
- [ ] **Step 4: Hand over to the owner** for a ride at `https://dev.openradlr.com/vm/?quality=cinematic` with the trainer. Update the cinematic-mode memory.
- [ ] **Step 5: Commit** `docs: Record the live Cinematic bench results`.
