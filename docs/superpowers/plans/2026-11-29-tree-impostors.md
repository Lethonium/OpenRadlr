# Trees to the horizon (impostors, steps 1–2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every tree of the island is drawn to the horizon, as a lit hemi-octahedral impostor beyond a calibrated switch distance and as its 3D model inside it, baked on the device by one baker that also makes the 2D views' sprites.

**Architecture:** A shared bake core (`view3d/bake/`) stages a workbench asset in a small scene, fits an orthographic camera to it for a direction and runs jobs a step at a time on a renderer passed in. Two outputs use it: the impostor atlas (unlit colour + object-space normal, N×N hemi-octahedral views per kind, GPU render targets) and lit sprites (#145's side/top pictures into canvases). An impostor layer draws all trees as instanced camera-facing quads with a `MeshStandardMaterial` patched by hooks, so world lighting, fog and cloud shadows apply; 3D trees stop at the switch distance and both cross-fade by dither.

**Tech Stack:** Three.js (vendored r170, `client/public/js/three.js`), WebGL2, plain ES modules (no build step), `node --test` with fakes (`test/support/fakeRenderer.js`, `fakeEngine.js`), Playwright for shots.

**Spec:** `docs/superpowers/specs/2026-11-29-tree-impostors-design.md`

## Global Constraints

- Branch `feat/polished-world` (PR #144); read `CONTRIBUTING.md` and `AGENTS.md` first (TDD, injected time/RNG/I/O, one reason to fail per test, no sleeps).
- Client tests and lint in Docker: `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine sh -c "./node_modules/.bin/eslint . && node --test 'test/**/*.test.js'"` from the repo root; `node preload.mjs` after adding a module main.js loads eagerly.
- No frame may block for more than a few milliseconds on bake work; no mid-ride shader compile or upload from impostors (hitch log `shaders`/`upload` must stay quiet after the world shows).
- Atlas within 4096 px per side and about 50 MB for both textures with mipmaps.
- Impostors at every level, Low included; Low keeps its 60 fps on the owner's phone.
- Kinds in this plan: `broadleaf`, `birch`, `poplar`, `cypress`, `pine`, `olive`, `almond`, `umbrellaPine` (forest and roadside layers). `bush` and the rest are step 3 (own plan).
- Switch distances stay beyond the sun's shadow box (`SUN.shadowHalf` = 130 m) at levels with shadows.
- UI text via i18n (`js/i18n/en.js` + `de.js`); log/readout technical strings may carry `// i18n-ok`.
- Conventional Commits, imperative descriptions, attribution line from the session.

## Review Focus

1. **Season change mid-ride** (spring → winter): impostors must show bare winter crowns, never stale summer ones, and never a frame with no far trees. → Task 7 test `a new season rebakes the atlas and swaps it with the layer`.
2. **Context lost or renderer without MRT/float support** (old phones): the bake must fail into "no impostors, 3D trees out to their old far reach", not into a black or empty world. → Task 3 test `a bake whose render target cannot be made reports unavailable` and Task 7 test `without an atlas the forest keeps its 3D far trees`.
3. **Drone and menu cameras looking straight down**: the octahedral cell for a vertical view must be the top cell, not an edge or NaN. → Task 1 test `straight down maps to the centre cell`.
4. **Trees right at the switch distance** while riding back and forth: never both hidden (a gap) and never both fully drawn for long. → Task 5 test `fade weights of 3D and impostor add up to one across the band`.
5. **`?impostorNear` out of range** (0, negative, text): clamped, never zero switch distance (which would draw only impostors, even next to the road). → Task 5 test `the impostorNear factor is clamped`.

---

## File Structure

| File | Responsibility |
|---|---|
| `client/public/js/view3d/bake/octahedral.js` (new) | Pure: hemi-octahedral direction ↔ grid cell, view directions, GLSL chunk of the same mapping |
| `client/public/js/view3d/bake/atlasLayout.js` (new) | Pure: kinds → tile rectangles, atlas size from tile size and grid |
| `client/public/js/view3d/bake/bakeCore.js` (new) | Stage an asset, fit an ortho camera to a direction, step runner with time budget |
| `client/public/js/view3d/bake/impostorBake.js` (new) | Output 1: colour + normal atlas into render targets, edge dilation, mipmaps |
| `client/public/js/view3d/bake/spriteBake.js` (new) | Output 2: #145's lit side/top sprites into canvases, on the core |
| `client/public/js/view3d/assets/impostorMaterial.js` (new) | `MeshStandardMaterial` + hooks: billboard, cell pick/blend, albedo/normal from atlas, dither fade |
| `client/public/js/view3d/scene/impostorLayer.js` (new) | Instances from `plan.trees` + `plan.roadside`, cells, material, update/dispose |
| `client/public/js/view3d/quality.js` | `impostors` key per level; `setImpostorNear(factor)` like `setQualityOff` |
| `client/public/js/view3d/scene/plantChunks.js` | No far parts for impostor kinds; near reach = switch distance; dither fade hook on near parts |
| `client/public/js/view3d/assets/nature/*.js` | `impostor: true` on the eight tree kinds |
| `client/public/js/view3d/scene/worldScene.js` | Impostor layer in makers, `STATIC_LAYERS`, staged rebuild; bake driven from the scene |
| `client/public/js/view3d/view3d.js` | Drives the bake during warm-up / rebuild with the engine's renderer; log events |
| `client/public/js/main.js` | `?impostorNear=` read at start; readout and log show it |
| `docs/adr/0036-impostors.md` (new) | Technique, numbers chosen, why |

---

### Task 1: Hemi-octahedral mapping

**Files:**
- Create: `client/public/js/view3d/bake/octahedral.js`
- Test: `client/test/octahedral.test.js`

**Interfaces:**
- Produces:
  - `hemiOctEncode(dir: number[3]) -> [u, v]` in [0,1]², `dir` unit, y ≥ 0 (y < 0 clamped to the horizon)
  - `hemiOctDecode(u, v) -> number[3]` unit vector, y ≥ 0
  - `viewDirections(n: number) -> number[3][]` the direction at the centre of each of n×n cells, row-major
  - `cellFor(dir, n) -> {x, y, weights: [{x, y, w}×3]}` nearest cell and the three cells to blend with weights summing to 1
  - `OCTAHEDRAL_GLSL: string` defining `vec2 hemiOctEncode(vec3)` and `vec3 hemiOctDecode(vec2)` matching the JS

- [ ] **Step 1: Write the failing tests**

```js
test("encode and decode are inverse over the upper hemisphere", () => {
  for (const dir of [[0, 1, 0], [1, 0, 0], [0, 0.2, -0.98], [0.5, 0.5, 0.707]]) {
    const n = normalize(dir);
    assertClose(hemiOctDecode(...hemiOctEncode(n)), n, 1e-6);
  }
});
test("straight down maps to the centre cell", () => {
  const { x, y } = cellFor([0, 1, 0], 7);
  assert.deepEqual({ x, y }, { x: 3, y: 3 });
});
test("every view direction falls in its own cell", () => {
  viewDirections(8).forEach((dir, i) => assert.deepEqual([cellFor(dir, 8).x, cellFor(dir, 8).y], [i % 8, Math.floor(i / 8)]));
});
test("blend weights are three cells summing to one", () => {
  const { weights } = cellFor(normalize([0.3, 0.4, -0.2]), 8);
  assert.equal(weights.length, 3);
  assert.ok(Math.abs(weights.reduce((a, w) => a + w.w, 0) - 1) < 1e-9);
});
test("a direction below the horizon is treated as on it, never NaN", () => {
  const [u, v] = hemiOctEncode([0, -1, 0]);
  assert.ok(Number.isFinite(u) && Number.isFinite(v));
});
```

- [ ] **Step 2: Run them, expect FAIL** (`node --test test/octahedral.test.js`: module not found)
- [ ] **Step 3: Implement** the hemi-octahedral map (rotate the octahedron 45° so the upper hemisphere fills the square: `x' = d.x + d.z, z' = d.x - d.z` over `|x|+|y|+|z|`, then to [0,1]). Blending: the cell containing the point and its two neighbours across the nearer edges, barycentric weights of the point in that triangle. Mirror the encode/decode in `OCTAHEDRAL_GLSL`.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(client): Map view directions onto a hemi-octahedral grid`

### Task 2: Atlas layout

**Files:**
- Create: `client/public/js/view3d/bake/atlasLayout.js`
- Test: `client/test/atlasLayout.test.js`

**Interfaces:**
- Produces: `atlasLayout(kinds: string[], { grid: number, tile: number, max: 4096 }) -> { width, height, grid, tile, kinds: Map<string, {index, x, y, size}> }` — each kind a square block of `grid*tile` px, blocks packed in rows; throws if it cannot fit in `max` (callers lower `tile`).

- [ ] **Step 1: Write the failing tests**: eight kinds at grid 8, tile 64 fit in 2048×1024 (blocks of 512: 4 per row, 2 rows); blocks never overlap; every block lies inside the atlas; nine kinds at tile 192 (block 1536) throws `/does not fit/`; `kinds.get("pine").index` is its position in the list.
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** row packing, power-of-two width/height.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(client): Lay out the impostor atlas per kind`

### Task 3: Bake core and the impostor atlas output

**Files:**
- Create: `client/public/js/view3d/bake/bakeCore.js`, `client/public/js/view3d/bake/impostorBake.js`
- Test: `client/test/bakeCore.test.js`, `client/test/impostorBake.test.js`

**Interfaces:**
- Consumes: Task 1 `viewDirections`, Task 2 `atlasLayout`; `WORKBENCH_ASSETS[id].create({...options, season, track, uniforms})` and `groundAsset(object)` from `js/workbenchState.js`; `createTracker` from `view3d/scene/tracker.js`.
- Produces:
  - `createBakeCore({ renderer, season, track? }) -> { stage(id, options?) -> Staged, frame(camera, staged, direction, pad?) -> {width, height}, dispose() }` where `Staged = { object, box, size, center, radius, dispose() }`; `frame` aims an `OrthographicCamera` along `-direction` at the bounds' centre, fits left/right/top/bottom to the projected box.
  - `stepJob(steps: Iterable<() => void>, { budgetMs, now }) -> { step(): boolean /* done */, cancel() }` running steps until the budget is spent.
  - `createImpostorBake({ renderer, season, kinds, grid, tile, now? }) -> { step(): boolean, cancel(), result(): {colour: Texture, normal: Texture, layout} | null, dispose() }`; throws `BakeUnavailable` (exported from bakeCore.js) when the render targets cannot be made.

- [ ] **Step 1: Write the failing tests** (fakeRenderer, no WebGL):
  - `bakeCore: staging a tree grounds it and gives bounds around it` (`box.min.y` ≈ 0, radius > 0).
  - `bakeCore: framing straight down looks down the y axis and fits the crown` (camera direction (0,-1,0); projected box inside the frustum).
  - `bakeCore: a step job stops when the budget is spent and goes on next time` (injected `now`).
  - `impostorBake: every kind gets grid×grid colour and normal renders into its block` (fake renderer records viewport/scissor per render: 2 × kinds × grid² renders, each inside its kind's block).
  - `impostorBake: no step renders more than the budget allows` (fake `now` advancing 1 ms per render, budget 4 ms → ≤ 4 renders per step).
  - `impostorBake: the staged assets are freed when done and when cancelled` (tracker live count back to start).
  - `a bake whose render target cannot be made reports unavailable` (renderer whose `setRenderTarget` throws → `BakeUnavailable`).
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement.** Render targets: two `WebGLRenderTarget(layout.width, layout.height)`, RGBA8, `generateMipmaps: false` during the bake (mipmaps generated once at the end with `renderer.initRenderTarget`/`copyTextureToTexture` as needed). Colour pass: the asset's materials swapped for `MeshBasicMaterial` copies (`vertexColors`, `map`, `alphaTest`, `side` copied). Normal pass: a `ShaderMaterial` writing `normal * 0.5 + 0.5` in the asset's own space and alpha from the same map/alphaTest. Per view: set viewport+scissor to the cell's tile, `frame` the camera, render. After all views: one dilation pass per texture (a full-screen shader that copies each transparent texel's nearest opaque neighbour's RGB within 4 px, alpha unchanged), then mipmaps. Restore the renderer's target, viewport and scissor after every step.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(client): Bake impostor atlases on the device`

### Task 4: Lit sprites on the same core

**Files:**
- Create: `client/public/js/view3d/bake/spriteBake.js`
- Test: `client/test/spriteBake.test.js`

**Interfaces:**
- Consumes: Task 3 `createBakeCore`, `BakeUnavailable`.
- Produces: `createSpriteBaker({ season, createRenderer?, createCanvas? })` with the same API and results as `origin/feat/2d-views:client/public/js/view2d/sprites/baker.js` (`start(job) -> {step, cancel}`, `bake(job)`, `lost()`, `liveResources()`, `dispose()`; result `{frames, ox, oy, ppm, bytes}`), job shape `{key, id, options, view: "side"|"top", ppm, yaw, frames, dt, night}`; `SpriteBakerUnavailable` re-exported as an alias of `BakeUnavailable`.

- [ ] **Step 1: Port the tests** from `origin/feat/2d-views:client/test/spriteBaker.test.js` — the `baker:` tests (lines 23–82, 116–199) — replacing `spriteJobs`/`riderJob` with inline job objects (`{ key: "side:broadleaf", id: "broadleaf", options: {}, view: "side", ppm: 22, yaw: 0, frames: 1, dt: 0, night: false }`; a rider job: `id: "cyclist"`, `frames: 12`, `dt: 0.0556`, `ppm: 48`). Leave the `probe:` tests in #145.
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** by moving #145's `baker.js` here and replacing its staging/framing with `bakeCore` (its own renderer from `createRenderer`, lighting via `createWorldScene` as before, shadow catcher for top views).
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(client): Bake the 2D views' sprites on the shared bake core` (body: #145 drops its own baker for this one when it takes in this branch)

### Task 5: Quality keys, switch distance and the 3D side of the fade

**Files:**
- Modify: `client/public/js/view3d/quality.js`, `client/public/js/view3d/scene/plantChunks.js`, `client/public/js/view3d/scene/forestLayer.js`, `client/public/js/view3d/scene/roadsideLayer.js`, `client/public/js/view3d/assets/nature/broadleaf.js`, `pine.js`, `olive.js`, `almond.js`, `umbrellaPine.js` (the `impostor: true` flag on the eight kinds)
- Test: `client/test/quality.test.js`, `client/test/plantChunks.test.js` (create if missing), `client/test/forestLayer.test.js` or the existing forest tests

**Interfaces:**
- Produces:
  - `settings.impostors = { grid, tile, near, band, reach, blend }` per level — start values: Low `{grid: 8, tile: 64, near: 220, band: 0.15, reach: 5000, blend: false}`, Medium `{8, 96, 260, 0.12, 6500, true}`, High `{8, 128, 320, 0.1, 8000, true}`, Ultra `{8, 160, 420, 0.1, 9000, true}`; `near` is metres for a 10 m tree, scaled per kind by its height / 10 and never below `SUN.shadowHalf` (130) where `shadows`.
  - `switchDistance(settings, kindHeight) -> number` (pure, in quality.js).
  - `setImpostorNear(factor) -> number` (clamped to [0.25, 4]; non-numbers → 1); applies like `setQualityOff` (one object per level).
  - `impostorFade(distance, near, band) -> {model, impostor}` (pure, in quality.js): weights in [0,1], `model + impostor === 1` within the band, `model` 1 inside, `impostor` 1 outside.
  - `createPlantChunks(items, {..., impostorKinds?: Set<string>, switchFor?: (id) => number})`: no `far` group for impostor kinds; their `near` reach is `switchFor(id) * (1 + band)`; their near materials get a dither hook (`impostorDither(material, uniforms, {near, band})` in `assets/impostorMaterial.js` from Task 6 — add the function in this task, the material in Task 6).
- [ ] **Step 1: Write the failing tests**: `every level has impostor settings, reaching farther with bigger tiles as the level rises`; `the switch distance scales with the kind's height and never comes inside the shadow box`; `fade weights of 3D and impostor add up to one across the band`; `the impostorNear factor is clamped` (0 → 0.25, -1 → 0.25, "x" → 1, 10 → 4); `impostor kinds get no far parts and stop at their switch distance` (plantChunks with a fake asset flagged `impostor: true`); `a kind without the flag keeps near and far as before`.
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement.** `treeLod.hulls` stays only for non-impostor kinds (and for the fallback in Review Focus 2); forest and roadside pass `impostorKinds`/`switchFor` from `settings.impostors` and the asset heights (bounds of the near parts, computed once).
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(client): Stop the 3D trees at a switch distance, fading out by dither`

### Task 6: Impostor material and layer

**Files:**
- Create: `client/public/js/view3d/assets/impostorMaterial.js`, `client/public/js/view3d/scene/impostorLayer.js`
- Test: `client/test/impostorLayer.test.js`

**Interfaces:**
- Consumes: Task 1 `OCTAHEDRAL_GLSL`, Task 2 layout, Task 3 `result()`, Task 5 `impostorFade` semantics and `switchDistance`; `addHook`, `cloudShadows`, `heightFog` from `assets/materials.js`; `STRIDE` from `plantChunks.js`.
- Produces:
  - `impostorMaterial({ atlas: {colour, normal, layout}, settings, uniforms }) -> MeshStandardMaterial` with hooks: vertex = spherical billboard per instance (attributes `offset` vec3, `yawScale` vec2, `kind` float, `size` vec2), picks cells in the tree's own frame (camera direction rotated by −yaw), passes 3 tile UVs + weights (1 when `blend` false); fragment = blended albedo into `diffuseColor`, normal from the normal map rotated by yaw into view space into `normal`, alpha test, dither by `impostorFade`. Cloud shadows and height fog hooks added; `castShadow` false.
  - `createImpostorLayer(plan, { atlas, settings, uniforms, track }) -> { object, cells, update(frame), setAtlas(atlas), setEnvironment(), dispose() }` — instances from `plan.trees` and `plan.roadside` for impostor kinds; `InstancedBufferGeometry` per 1500 m cell; `object.name = "impostors"`; without an atlas the layer draws nothing (and reports `ready: false`).
- [ ] **Step 1: Write the failing tests**: `every tree of an impostor kind is one instance, others none` (fixture plan from `test/support/planFixture.js`); `instances are split into cells and each cell's bounds hold its trees`; `per instance six numbers: position, yaw, scale and kind`; `the layer draws nothing until it has an atlas`; `the material compiles with the world hooks` (its `customProgramCacheKey` contains the cloud and fog hook keys); `dispose frees everything` (tracker).
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement.** Normal: atlas stores object-space normals; in the shader rotate by the instance yaw, then into view space with `viewMatrix` before the standard lighting chunks.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(client): Draw far trees as lit impostors from the atlas`

### Task 7: Wiring into the world, the view and the readout

**Files:**
- Modify: `client/public/js/view3d/scene/worldScene.js`, `client/public/js/view3d/view3d.js`, `client/public/js/main.js`, `client/public/js/view/fpsMeter.js` (line shows the factor), `client/public/js/view/perfLog.js` header use in main
- Test: `client/test/worldScene.test.js`, `client/test/view3d.test.js`, `client/test/fpsMeter.test.js`

**Interfaces:**
- Consumes: Tasks 3, 5, 6.
- Produces:
  - worldScene: maker `impostors`, in `STATIC_LAYERS`, `QUALITY_LAYERS`, the season rebuild list; `worldScene.bakeJob()` returning the pending atlas bake or null; `worldScene.setAtlas(atlas)`.
  - View3D: runs `bakeJob().step()` within the frame (budget 4 ms) during `#warm` and staged rebuilds, with the engine's renderer; logs `impostors baked in N ms` through an injected `onEvent` (main wires it to `app.perfLog.event`).
  - main: `?impostorNear=` read at start → `setImpostorNear`; readout appends `· near ×0.5`, log header `impostorNear: 0.5`.
- [ ] **Step 1: Write the failing tests**: `a world scene bakes its atlas before the impostors show` (fake renderer; layer `ready` false → true after steps); `a new season rebakes the atlas and swaps it with the layer`; `without an atlas the forest keeps its 3D far trees` (bake unavailable → plant chunks built with far parts as before); `the view steps the bake within its budget each frame` (fake now); `the readout names the impostor factor when it is not 1`.
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement.** The forest and roadside layers are built with `impostorKinds` only once an atlas exists; until then (and when unavailable) with the old far parts. The bake starts in the staged rebuild of a new world, level (tile change) or season; the swap waits for it like the shader warm-up.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Full suite and lint** (Docker command above), `node preload.mjs`, expect 0 failures.
- [ ] **Step 6: Commit** `feat(client): Bake and show the impostors with the world`

### Task 8: See it in the browser

**Files:**
- Create: `docs/adr/0036-impostors.md`
- Scripts (not committed): `~/.cache/openradlr/scripts/` (shot and watch scripts from this session: `phone-drawcalls.cjs`, `phone-uploads5.cjs`, `phone-shaders.cjs`)

- [ ] **Step 1: Shots.** Dev server on 172.17.0.1:8080 serves `client/public`. `node client/worldShots.mjs` (Playwright image `mcr.microsoft.com/playwright:v1.65.1-noble`, host network) at Low and Medium, ride and drone, summer and winter, day and night; compare to shots from before Task 7 (`git stash` not needed: take the "before" set first). Expected: hills covered to the fog; no halos; no gap or double trees at the switch; winter crowns bare.
- [ ] **Step 2: Measurements (emulated Pixel 7, Medium).** Draw calls per frame (`?stats`) before/after — expected: forest down from ~90–200 per frame to the near chunks plus ≤ 10; no mid-ride shader links or uploads from `impostors` (shader and upload watch scripts); bake time from the log event.
- [ ] **Step 3: Fix what the shots show**, each fix with its test where it is logic (not look).
- [ ] **Step 4: ADR 0036**: context (bare hills, draw calls), decision (hemi-octahedral, live lit, one baker for impostors and sprites, switch per kind), numbers, consequences (memory, bake time, shadows limit).
- [ ] **Step 5: Commit** `docs: Record the impostor technique` (+ fixes as their own `fix(client):` commits)

### Task 9: Calibrate the switch distance (spec step 2)

- [ ] **Step 1:** Shots at a wood edge and a tree-lined verge, ride camera, phone viewport (Pixel 7), at `?impostorNear=0.5,0.75,1,1.5` per level; pick the closest factor where impostors are not noticeable at the switch.
- [ ] **Step 2:** Put the chosen `near` per level into `quality.js` (test values updated), commit `perf(client): Switch trees to impostors as close as they still look right`.
- [ ] **Step 3:** Hand over to the owner: test at Medium and High on the phone with the log (View > Frame rate > Save log) for `?impostorNear=1` and his preferred factor; adjust from the logs.
