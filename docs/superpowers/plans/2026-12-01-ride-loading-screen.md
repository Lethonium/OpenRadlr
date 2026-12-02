# Ride Loading Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ride starts only after its world is fully built, baked and warmed up on a loading screen (before joining the server). The menu shows no 3D island on Low, the start menu gets the ride's View settings, and only one world is ever in memory.

**Architecture:** A new `ride/rideLoader.js` orchestrates fetch → build → view → warm-up with injected dependencies. A pure `ride/warmUp.js` drives hidden frames until the view is ready and steady (capped). `main.js` runs the loader in `joinRide`/`joinWorkout` before `connection.join` and hands the finished view to `initViews`. The 2D-first path (`coverWithMap`, `offerWorld`, world call) goes. Mid-ride rebuilds (graphics or season) dispose first, then go through the same loader under an overlay. The automatic probe lowers `View3D.pixelShare` live instead of rebuilding.

**Tech Stack:** Plain ES modules (no build step), Three.js, `node --test` with fakes.

**Spec:** `docs/superpowers/specs/2026-12-01-ride-loading-screen-design.md`

## Global Constraints

- Branch `feat/ride-loading` off `main`, in a worktree (`feat/asset-pass` has unrelated uncommitted work: don't touch it). One PR, ordered commits.
- TDD: each behaviour starts with a failing node test; no sleeps; time, frames and storage injected (CONTRIBUTING.md).
- All UI text in `client/public/js/i18n/en.js` **and** `de.js` (`i18nParity` test enforces it).
- No duplicate selectors or overridden properties in `styles.css`.
- ESLint only, never Prettier. Node via Docker: `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test "test/**/*.test.js"`.
- Targeted test files per edit; one `make check` at the end.
- Warm-up cap 10 000 ms. Acceptance (owner's tablet, Low): no hitch > 100 ms in the first 60 s, loading < ~20 s, no 3D in the menu.
- Conventional Commits, imperative, user-facing.

## Review Focus

1. **Cancel mid-load:** the built view and the half-made scene are disposed, no join happens, the menu works again, and a later Join loads cleanly. Tests go in Task 3.
2. **Join fails after loading** (server down, bad vehicle code): the loaded view is disposed and the menu returns with the error, as `joinFailed` does today. Test in Task 3 (loader result disposal) plus a manual check in Task 5.
3. **Rider in map view or without WebGL 2:** no 3D steps, no View3D, loading goes straight to Joining. Test in Task 3.
4. **Season or graphics changed twice quickly mid-ride:** only the newest rebuild may show. Older ones dispose their own view and never swap in. Test in Task 6.
5. **Warm-up on a device that never gets steady:** it stops at the cap and the ride starts anyway. Test in Task 2.

---

### Task 1: Quality decisions (pure)

**Files:**
- Modify: `client/public/js/view3d/qualityPick.js`
- Test: `client/test/qualityPick.test.js`

**Interfaces:**
- Produces:
  - `menuUses3d(level, signals, view)` returns false when `level === "low"` (other rules unchanged).
  - `canTakeOverMenuWorld({ viewLevel, rideLevel, deviceMemory }) → boolean`: true only when `viewLevel === rideLevel` and (`deviceMemory > 4` or, with `deviceMemory` undefined, `rideLevel` is "high" or "ultra").
  - `crashStepDown({ marker, level, auto }) → string | null`: when `marker` is truthy and `auto`, returns one level below `level` ("low" stays "low"); otherwise null.
  - `nextPixelShare(share, floor = PIXEL_SHARE_FLOOR) → number | null`: `share - 0.15` clamped to `floor`, or null when `share <= floor`. Export `PIXEL_SHARE_FLOOR = 0.5` (builder may tune).

- [ ] **Step 1: Write failing tests**

```js
test("a stored Low shows no island in the menu", () => {
  assert.equal(menuUses3d("low", strong), false);
});
test("Medium still shows the island", () => {
  assert.equal(menuUses3d("medium", strong), true);
});
test("the menu's world is taken over at the same level on a device with more than 4 GB", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "high", rideLevel: "high", deviceMemory: 8 }), true);
});
test("a 4 GB device never takes over the menu's world", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "medium", rideLevel: "medium", deviceMemory: 4 }), false);
});
test("another level is never taken over", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "high", rideLevel: "ultra", deviceMemory: 8 }), false);
});
test("unknown memory takes over High only", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "high", rideLevel: "high", deviceMemory: undefined }), true);
  assert.equal(canTakeOverMenuWorld({ viewLevel: "medium", rideLevel: "medium", deviceMemory: undefined }), false);
});
test("a crash on the automatic level steps down once", () => {
  assert.equal(crashStepDown({ marker: true, level: "medium", auto: true }), "low");
});
test("a crash on a picked level keeps it", () => {
  assert.equal(crashStepDown({ marker: true, level: "medium", auto: false }), null);
});
test("no marker, no step", () => {
  assert.equal(crashStepDown({ marker: false, level: "high", auto: true }), null);
});
test("the pixel share drops in steps to its floor", () => {
  assert.equal(nextPixelShare(1), 0.85);
  assert.equal(nextPixelShare(0.6), 0.5);
  assert.equal(nextPixelShare(0.5), null);
});
```

Also update any existing `menuUses3d` test that expects `true` for a stored Low (the old doc comment said "a stored Low shows it too").

- [ ] **Step 2: Run, expect FAIL** — `node --test test/qualityPick.test.js` (in the Docker node container, cwd `client`).
- [ ] **Step 3: Implement** the four exports in `qualityPick.js` and fix the `menuUses3d` doc comment.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(client): Keep the 3D island out of the menu on Low`

---

### Task 2: Warm-up driver (pure)

**Files:**
- Create: `client/public/js/ride/warmUp.js`
- Test: `client/test/warmUp.test.js`

**Interfaces:**
- Produces: `warmUp({ render, ready, now, nextFrame, capMs = 10000, steadyFrames = 20, steadyMs = 50, signal }) → Promise<{ frames: number, ms: number, steady: boolean, aborted: boolean }>`
  - `render(i)` draws hidden frame `i`. `ready()` is `view.ready`. `nextFrame()` returns a Promise that resolves on the next animation frame. `now()` is in ms. `signal` is an AbortSignal.
  - Loops: render, await the next frame, measure the gap. Done when `ready()` is true **and** the last `steadyFrames` gaps are all ≤ `steadyMs` (`steady: true`), or when `now() - start ≥ capMs` (`steady: false`), or on abort (`aborted: true`).

- [ ] **Step 1: Write failing tests** with a fake clock where `nextFrame` advances `now` by a scripted gap per frame:
  - `"stops once ready and the last 20 frames are steady"`: gaps 200 ms × 5, then 16 ms; `ready` true from frame 3 → `steady === true`, `frames === 25`.
  - `"never steady stops at the cap"`: gaps always 100 ms → `steady === false`, `ms >= 10000`, `frames === 100`.
  - `"not ready keeps going even when steady"`: `ready` false until frame 40, gaps 16 ms → `frames === 40 + …`; assert `frames >= 40`.
  - `"an abort stops at once"`: abort after frame 2 → `aborted === true`, `frames <= 3`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `warmUp`.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(client): Warm a new world up until its frames are steady`

---

### Task 3: Ride loader (orchestration)

**Files:**
- Create: `client/public/js/ride/rideLoader.js`
- Test: `client/test/rideLoader.test.js`

**Interfaces:**
- Consumes: `warmUp` (Task 2), `canTakeOverMenuWorld` (Task 1).
- Produces: `loadRideWorld(deps, options) → Promise<LoadResult>`
  - `deps`: `{ fetchRoute(id), fetchNeighbours(routeFile), fetchNetwork(routeFile), buildScene(file, others, opts), createView(route, scene), warmUp(view), onStep(step), onEvent(text) }`
  - `options`: `{ routeId, wants3d: boolean, menuView: View3D | null, takeOver: boolean, sceneOptions: { biome, season, detail }, signal }`
  - `LoadResult`: `{ routeFile, others, network, scene, view: View3D | null, error: Error | null, aborted: boolean }`
  - `STEPS = ["route", "world", "scenery", "warm", "join"]` (exported; `"join"` is reported by main.js).
  - Order: `onStep("route")` → fetch route, neighbours and network (neighbour or network failure → `[]` / `null`, as today) → if `!wants3d` return without a view → if `takeOver && menuView`, use it (skip the build) → else dispose `menuView` **first**, then `onStep("world")` → `buildScene` → `onStep("scenery")` → `createView` (non-progressive) → `onStep("warm")` → `warmUp(view)` → return.
  - Build or `createView` throws → `{ view: null, error }` (the ride then starts on the map).
  - Abort at any await → dispose whatever view exists (built or taken over) and return `{ aborted: true, view: null }`.
  - `onEvent("world built <level> <ms> ms")` after `createView`.

- [ ] **Step 1: Write failing tests** (all deps are fakes that record calls):
  - `"loads route, builds, warms up, in that order"`: asserts the step list `["route","world","scenery","warm"]` and that `warmUp` got the created view.
  - `"the menu's world is disposed before a new one is built"`: the fake records `"dispose menu"` before `"buildScene"`.
  - `"a taken-over menu world skips the build but is warmed"`: `buildScene` is never called and `warmUp` gets `menuView`.
  - `"the map view loads no world"`: `wants3d: false` → no `buildScene`, `view === null`, `menuView` disposed.
  - `"a failed build gives no view and the error"`.
  - `"cancel during warm-up disposes the new view"`: abort the signal inside the fake `warmUp` → `aborted`, the view's `dispose` is called once.
  - `"cancel during the build disposes the scene's view once it arrives, never shows it"`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `loadRideWorld`.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(client): Load a ride's world before it starts`

---

### Task 4: Loading screen UI

**Files:**
- Create: `client/public/js/view/loadingScreen.js`
- Modify: `client/public/index.html` (a `<section id="loading" hidden>` beside `#setup`: title, `<p id="loading-route">`, `<progress id="loading-bar" max="1">`, `<p id="loading-step" aria-live="polite">`, `<button id="loading-cancel" class="secondary">`), `client/public/styles.css`, `client/public/js/i18n/en.js`, `client/public/js/i18n/de.js`
- Test: `client/test/loadingScreen.test.js`

**Interfaces:**
- Consumes: `STEPS` (Task 3).
- Produces:
  - `loadingProgress(step) → { fraction: number, key: string }` with fractions `route 0.1, world 0.3, scenery 0.6, warm 0.8, join 0.95` and keys `loading.route`, `loading.world`, `loading.scenery`, `loading.warm`, `loading.join`.
  - `class LoadingScreen { constructor(root, { t }); show(routeName); step(step); hide(); onCancel(fn); }`, plus `LoadingScreen.overlay(root)` for the mid-ride variant (same markup and the `.overlay` class, no Cancel).
- Copy (en / de):
  - `loading.title` "Getting your ride ready" / "Deine Fahrt wird vorbereitet"
  - `loading.route` "Fetching the route" / "Strecke wird geladen"
  - `loading.world` "Building the island" / "Insel wird gebaut"
  - `loading.scenery` "Adding the scenery" / "Landschaft wird ergänzt"
  - `loading.warm` "Warming up the graphics" / "Grafik wird vorgewärmt"
  - `loading.join` "Joining" / "Verbinde"
  - `loading.cancel` "Cancel" / "Abbrechen"
  - `loading.applying` "Applying graphics…" / "Grafik wird umgestellt…"

- [ ] **Step 1: Failing tests:** each step's fraction and key; the fractions rise monotonically in `STEPS` order; `step()` on a fake element sets `bar.value` and the step text through `t`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the module, markup, styles (full-screen, matches the start screen's panel look, respects reduced motion) and i18n keys.
- [ ] **Step 4: Run `loadingScreen`, `i18nParity`, `i18nHtml` tests, expect PASS.**
- [ ] **Step 5: Commit** `feat(client): Add the ride loading screen`

---

### Task 5: Wire loading before joining; drop the 2D-first start

**Files:**
- Modify: `client/public/js/main.js` (`joinRide` ~2410, `joinWorkout` ~2545, `closeMenuStage` ~1316, `initViews` ~6397, `show3d` ~6447, `buildRideWorld` ~347, `coverWithMap`/`uncoverMap`/`endMapCover` ~6716, `offerWorld`/`hideWorldCall` ~385, studio start ~3360), `client/public/js/view/menuStage.js` (remove `#prepareRide`, the `rideLevel` dep and its call), `client/public/index.html` (remove `#world-call`, `#world-status` if they become unused), `styles.css` (remove `.covering`/`.fading` rules if unused)
- Test: `client/test/menu.test.js` (remove the `preparingStage` tests; add `"the menu builds no ride level ahead"`: a stage's view never gets `preloadQuality` called)

**Interfaces:**
- Consumes: `loadRideWorld`, `STEPS` (Task 3); `LoadingScreen` (Task 4); `canTakeOverMenuWorld` (Task 1); `warmUp` (Task 2).
- Produces: `app.loadedWorld = { scene, view } | null`, read once by `initViews`. `show3d(scene, view)` keeps its signature; `coverWithMap` and `offerWorld` are deleted.

- [ ] **Step 1: Update `menu.test.js`** as above, run it, expect FAIL on the new test.
- [ ] **Step 2: Remove `#prepareRide`/`rideLevel` from `MenuStage`**, run `menu.test.js`, expect PASS. Commit `refactor(client): Stop building the ride level behind the menu`.
- [ ] **Step 3: In `joinRide`**, after validation and before `new GameConnection`:
  - Stop the menu with `app.menu.takeView(...)` (keep `closeMenuStage`'s canvas move).
  - Show `LoadingScreen`.
  - Call `loadRideWorld` with:
    - `wants3d`: WebGL 2 and the stored view isn't the map;
    - `takeOver: canTakeOverMenuWorld({ viewLevel: menuView?.quality, rideLevel, deviceMemory })`;
    - `sceneOptions.detail = qualityLevel(readSetting(QUALITY_KEY))`;
    - a `warmUp` dep that calls `view.rideMode()`, sets the route and the stored camera, then renders with the ride's `render` args (`riders: []`; the camera sits at `joinAtMetres` / `restored.snapshot.resumePoint` / the route start);
    - an AbortController wired to Cancel.
  - Use the result's route file, neighbours and network for `app.routeFile`, `app.routes` and `app.network`. They replace today's fire-and-forget neighbour and network fetches.
  - Set `app.loadedWorld`, `step("join")`, then `connection.join`.
  - On Cancel: `endRide()`-style reset back to the menu (re-init the menu stage).
  - On join failure, `joinFailed` also disposes `app.loadedWorld.view`.
  - Hide the loading screen in `startRide`, right before the first frame.
  - Apply the same to `joinWorkout`. Do the same for the studio: its world build (today in `startStudio`) moves into the loader through the same deps, with the studio's own scene and view factory.
- [ ] **Step 4: `initViews`** takes `app.loadedWorld` (`show3d(scene, view)`), sets the stored view mode directly, and never calls `buildRideWorld` at the start. Delete `coverWithMap`, `uncoverMap`, `endMapCover`, `offerWorld`, `hideWorldCall`, `showWorldStatus`, the world-call button handler and their markup/CSS/i18n keys once nothing references them (grep). `show2d` stays lazy (the side view's baker is a second renderer: only made when the side view is picked). If the stored view is `side`, `initViews` calls `app.view2d.prepare?.()` (or one render) before the loading screen hides.
- [ ] **Step 5: Run `menu.test.js`, `startMenu.test.js`, `i18n*` and `view3d.test.js`, expect PASS.**
- [ ] **Step 6: Manual check:** `make dev`, then a Playwright screenshot of the loading page mid-load (`--wait` short) and of the ride after it. Join with the server stopped: you land back on the menu with the error and nothing is left over (the canvas is back in the menu, Join works again).
- [ ] **Step 7: Commit** `feat(client): Start rides after a loading screen instead of on the 2D map`

---

### Task 6: Mid-ride rebuilds go through the loader, old world first out

**Files:**
- Modify: `client/public/js/main.js` (`setGraphics`/`setQuality` ~6583, `replanRideWorld` ~6664, `buildRideWorld` ~347, season change ~335)
- Test: `client/test/rideLoader.test.js`

**Interfaces:**
- Consumes: `loadRideWorld` (with `menuView: app.view3d`, `takeOver: false`, so it disposes the old view before building), `LoadingScreen.overlay`.
- Produces: `rebuildRideWorld({ quality, season })` in main.js replaces both `buildRideWorld` and `replanRideWorld`. It shows the overlay, increments a build token, disposes `app.view3d` and the 2D views first, runs the loader, and shows the result only if its token is still the newest (else disposes it).

- [ ] **Step 1: Failing test in `rideLoader.test.js`**: `"a newer load makes an older one dispose its view"`. Two calls share a `isCurrent()` dep; the first finishes after the second started → the first's view is disposed and its result has `view: null`. Add `isCurrent` to `loadRideWorld` deps (checked after `createView` and after `warmUp`).
- [ ] **Step 2: Run, expect FAIL.** **Step 3: Implement** `isCurrent` in the loader. **Step 4: PASS.**
- [ ] **Step 5: Switch `setGraphics`, the season change and the time-independent rebuild callers to `rebuildRideWorld`.** `View3D.setQuality` is no longer called mid-ride with `planFollows`. Remove `replanRideWorld`, `replanNeeded` and the `View3D.preloadQuality`/`preparedFor`/`#ahead` path if nothing else uses it (grep `client/public/js` and `client/test`; adjust `view3d.test.js` tests that cover it).
- [ ] **Step 6: Run `view3d.test.js`, `rideLoader.test.js`, expect PASS.** Manual: change graphics mid-ride. The overlay shows, the HUD stays live, the ride continues at the new level.
- [ ] **Step 7: Commit** `fix(client): Free the old world before a graphics or season change builds the new one`

---

### Task 7: Automatic level lowers the resolution live, not the world

**Files:**
- Modify: `client/public/js/main.js` (`probeRideQuality` ~1185)
- Test: `client/test/qualityPick.test.js`

**Interfaces:**
- Consumes: `nextPixelShare`, `PIXEL_SHARE_FLOOR` (Task 1); `View3D.pixelShare` (existing, live).
- Produces: `slowFrameAction({ level, share }) → { share: number } | { map: true, nextLevel: string | "2d" }` in `qualityPick.js`. When the probe asks for a step down:
  - above the floor, lower the share;
  - at the floor, go to the map for this ride and store the level one step lower ("2d" from Low, as today) for the next ride's loading screen.

- [ ] **Step 1: Failing tests:** `slowFrameAction({ level: "medium", share: 1 })` → `{ share: 0.85 }`; `({ level: "medium", share: 0.5 })` → `{ map: true, nextLevel: "low" }`; `({ level: "low", share: 0.5 })` → `{ map: true, nextLevel: "2d" }`.
- [ ] **Step 2: FAIL. Step 3: Implement** and use it in `probeRideQuality`. Write `QUALITY_KEY` (or the stored view "map" for "2d") without touching `app.view3d`'s level. Log `pixel share <x>` to the perf log. **Step 4: PASS.**
- [ ] **Step 5: Commit** `fix(client): Lower the resolution instead of rebuilding the world when frames are slow`

---

### Task 8: View settings in the start menu; the menu follows them

**Files:**
- Modify: `client/public/index.html` (`#start-settings .settings-list`: rows `#start-view`, `#start-graphics`, `#start-camera`, `#start-time` as `<select>`, `#start-fps` checkbox), `client/public/js/main.js`, `client/public/js/view/menuStage.js`, i18n en/de (reuse existing `view.*`, `graphics.*`, `camera.*`, `viewPopover.*` keys; add only row labels that are missing)
- Test: `client/test/menu.test.js`

**Interfaces:**
- Consumes: `viewControls({ studio: false })` for the options; `menuUses3d` (Task 1).
- Produces: `MenuStage.set3d(on: boolean)`. Off disposes the island and calls `onWorld(false)`. On builds the picked route's island as `#build` does today. This needs `buildScene`/`createView` to always be passed in, and `uses3d` to become a mutable flag. In main.js, `applyMenuViewSetting(kind, value)` writes the same keys as the ride (`VIEW_KEY`, `QUALITY_KEY` + `QUALITY_AUTO_KEY` for "auto", `CAMERA_KEY`, `TIME_KEY`, `FPS_KEY`), then calls `app.menu?.set3d(menuUses3d(...))`. `setGraphics` and `setViewMode` already write these keys in the ride; the menu reads them on open, so both always agree.

- [ ] **Step 1: Failing tests in `menu.test.js`:** `"set3d(false) disposes the island and reports no world"`; `"set3d(true) builds the picked route's island"`; `"a stage made without 3D builds nothing until set3d(true)"`.
- [ ] **Step 2: FAIL. Step 3: Implement** `set3d`, the rows and their wiring (`initMenuStage` always passes the builders; the initial `set3d` comes from `menuUses3d`). The `.world-building` class follows `set3d`. **Step 4: PASS** (`menu.test.js`, `startMenu.test.js`, `i18n*`).
- [ ] **Step 5: Manual check:** in the menu, pick Low → the island goes; pick High → it comes back; the ride's View popover shows the same picks.
- [ ] **Step 6: Commit** `feat(client): Pick view, graphics, camera and time of day in the start menu`

---

### Task 9: Crash marker and memory in the performance log

**Files:**
- Modify: `client/public/js/main.js`, `client/public/js/view/perfLog.js`
- Test: `client/test/perfLog.test.js`

**Interfaces:**
- Consumes: `crashStepDown` (Task 1).
- Produces: `PerfLog.sample` accepts an optional `heapMb`, written as `heap <n> MB` when present. Storage key `openradlr.rideRunning` is set when the loader starts and cleared by Cancel, `endRide` and `pagehide`-with-a-finished-ride. On boot: `crashStepDown({ marker, level: stored level, auto })` → if non-null, store it, notify `quality.crashStepDown` ("The last ride stopped unexpectedly — graphics set to {level}." / "Die letzte Fahrt endete unerwartet – Grafik auf {level} gestellt.") and clear the marker.

- [ ] **Step 1: Failing test:** `"a sample with heap writes its size"` and `"a sample without heap writes none"` in `perfLog.test.js`.
- [ ] **Step 2: FAIL. Step 3: Implement**, pass `performance.memory?.usedJSHeapSize` from `renderFpsReadout`, log `world built` / `world disposed` events (the loader's `onEvent` plus `view.dispose` call sites), and wire the marker. **Step 4: PASS.**
- [ ] **Step 5: Commit** `feat(client): Step the automatic level down after a crash and log memory`

---

### Task 10: ADR, full check, hand-over

**Files:**
- Create: `docs/adr/0040-load-before-joining.md` (context: stutters and crashes on 3–4 GB devices; decision: load, bake and warm up before joining, with one world in memory and live resolution instead of mid-ride step-down rebuilds; consequences: longer wait before the ride, no 2D-first start, event latecomers)
- Modify: `AGENTS.md` (ADR count) only if it states a number that is now wrong.

- [ ] **Step 1: Write the ADR.**
- [ ] **Step 2: `make check`.** Expected: lint clean, all client and server tests pass.
- [ ] **Step 3: Commit** `docs: Record loading the ride before joining`
- [ ] **Step 4: Ask the owner for an on-device run:** the tablet on Low and the 3 GB device. Check the perf log for the first 60 s (no hitch > 100 ms), loading time and the menu with no 3D. Also ask for a `/bench.html` before/after on the Mac.
