# Grown Trees at Every Level — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Medium, High and Ultra draw the same grown trees as Cinematic (same individual, size, limbs, colours), simplified: impostor pictures baked from the grown tree, near trees as the grown limbs plus leaf cards textured with real grown sprays.

**Architecture:** One growth per kind and season (`growTree`) feeds every version. A pure module derives the versions from it (thinned Cinematic versions, the card tree); a CPU rasteriser bakes the card texture (like `foliageTextures.js`, node-testable). `plantKit(assets, settings)` decides per level which version the plant layers and the impostor bake get. Low and its assets are untouched.

**Tech Stack:** plain ES modules, three.js r170 (vendored), node:test (`node --test`), no build step.

**Spec:** `docs/superpowers/specs/2026-12-07-grown-trees-everywhere-design.md`

## Global Constraints

- Low is untouched: its trees, its impostor pictures, its budgets.
- One seed per kind (`SEED = 1` in `kit.js`); all versions of a kind come from one growth.
- Grown sizes are kept at every level from Medium up (no shrinking to today's sizes).
- Triangle budgets per tree (scale 1, summer): Ultra ≤ 2,600, High ≤ 1,600, Medium ≤ 900.
- Frame rate: per owner device at its usual level, bench p95 frame time ≤ +10 % vs today; a miss cuts the level's cards first.
- Load time on the phone: measured and reported; a blocker only at several minutes. No offline bake.
- Hedge and field wall keep today's real-time assets (field edges stretch a 1 m piece).
- Wind, cloud shadows and translucency keep working on near trees (`foliageMaterial` in `foliage.js`).
- Client tests stay plain node: no browser, no WebGL in tests; time/RNG injected (CONTRIBUTING.md).
- UI text, if any, in `js/i18n/en.js` + `de.js` (none expected).
- One PR, ordered commits, Conventional Commit messages; run via `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test "test/**/*.test.js"`.

## Review Focus

1. **Winter on deciduous kinds** (no palette): the card tree has wood only, no cards, no crash; impostors bake bare trees.
2. **Evergreen in winter** (pine, cypress, olive, umbrella pine): cards carry snow-tinted texels, like Cinematic's.
3. **Almond in spring** (blossom leaves, `flower: true`): blossoms reach the card texture, not only green leaves.
4. **Kinds without a grown tree shape** (lavender, rock, hay bale, vine — `props.js` "custom"): at Medium–Ultra they keep today's assets, nothing breaks.
5. **Level switch at runtime** (Ultra → Medium in settings): plant layers and impostors rebuild with the new level's version (`setQuality` → `rebuild`), no stale card tree.

Each is pinned by a test in the task that owns it (marked "Review Focus n").

---

### Task 1: Tree budgets per level

**Files:**
- Modify: `client/public/js/view3d/quality.js` (the `SETTINGS` table, the `level()` defaults, the `QualitySettings` typedef)
- Test: `client/test/quality.test.js`

**Interfaces:**
- Produces: `settings.trees: null | Readonly<{cards: number, sides: number, twig: number}>` — `null` at Low; Medium `{cards: 50, sides: 4, twig: 0.12}`, High `{cards: 90, sides: 5, twig: 0.09}`, Ultra `{cards: 150, sides: 5, twig: 0.06}`. `twig`: branches thinner than this (m, base radius) are left out of the wood.

- [ ] **Step 1: Write the failing test** `"grown trees from Medium up, with fewer cards per step down"`: `qualitySettings("low").trees === null`; Medium/High/Ultra `trees.cards` are 50/90/150, strictly increasing; `trees` frozen.
- [ ] **Step 2: Run it** — `node --test test/quality.test.js`; expected FAIL (`trees` undefined).
- [ ] **Step 3: Add `trees`** to each level in `SETTINGS`, `trees: null` in the `level()` defaults, freeze it like `treeLod`.
- [ ] **Step 4: Run it** — PASS; run the whole `quality.test.js` — PASS.
- [ ] **Step 5: Commit** — `feat(client): Give every level from Medium up a budget for grown trees`

### Task 2: One growth, thinned versions (move out of the spike)

**Files:**
- Create: `client/public/js/view3d/assets/nature/cinematic/derive.js`
- Modify: `client/public/js/view3d/assets/nature/cinematic/kit.js` (use `derive.js`; keep `closeFade`, `CINE_SEED`, `CLOSE`)
- Test: `client/test/grownDerive.test.js`

**Interfaces:**
- Consumes: `growTree(rules, seed, season)` and the geometry builders exported by `grow.js`; `SPECIES`, `cinematicBroadleaf`, `PROPS` (their `.asset.species` rules).
- Produces:
  - `grownRules(id) -> GrowthRules | null` — the species rules for a kind with a tree shape (`palette` set), else `null` (Review Focus 4); `hedge` is `null` too (field edges stretch a 1 m piece).
  - `growth(id, season) -> {rules, grown}` — memoised per `id/season`, seed `SEED = 1`.
  - `thinned(grown, {keep, grow, twig}) -> {branches, leaves, cores}` — pure data: branches with `level === 0 || radii[0] >= twig`, every `keep`-th leaf (flowers thinned separately) with `size × grow`, cores as is.
  - `LIGHT = {keep: 5, grow: √5, twig: 0.02}`, `SHADOW = {keep: 12, grow: √12, twig: 0.05}` move here from `kit.js`.

- [ ] **Step 1: Write failing tests** in `grownDerive.test.js`: `grownRules("lavender") === null`, `grownRules("hedge") === null` and `grownRules("broadleaf").palette` set; `growth("broadleaf","summer")` returns the same object twice (memo) and a second module-level call with a fresh memo gives equal branch/leaf counts (determinism); `thinned(grown, LIGHT).leaves.length === Math.ceil(blades/5) + Math.ceil(flowers/5)`; every kept branch has `level === 0 || radii[0] >= 0.02`; thinned leaf sizes are `√5 ×` the originals.
- [ ] **Step 2: Run** — FAIL (module missing).
- [ ] **Step 3: Implement** `derive.js`; switch `kit.js`'s `lightParts` to build geometry from `thinned(...)` (no behaviour change for Cinematic).
- [ ] **Step 4: Run** `grownDerive.test.js`, `plantChunks.test.js`, `natureAssets.test.js` — PASS. Re-run `/root/.cache/openradlr/cine-scripts/lightcheck.mjs` (same triangle counts as before: broadleaf 406k → 109k).
- [ ] **Step 5: Commit** — `refactor(client): Derive the grown trees' versions from one growth`

### Task 3: Impostors baked from the grown tree from Medium up

**Files:**
- Modify: `client/public/js/view3d/assets/nature/cinematic/kit.js` (`plantKit(assets, settings)`, `grownAsset(id)`; `create({version: "light"})`)
- Modify: `client/public/js/view3d/bake/bakeCore.js:61` (stage the grown asset when asked)
- Modify: `client/public/js/view3d/scene/worldScene.js` (impostor bake set: `key` and `assets` by `current.trees`; the layers' `plantKit` calls change in Task 7)
- Test: `client/test/bakeCore.test.js`, `client/test/grownDerive.test.js`

**Interfaces:**
- Consumes: Task 1 `settings.trees`; Task 2 `growth`, `thinned`, `LIGHT`.
- Produces:
  - `plantKit(assets, settings = null)` — Cinematic on → Cinematic versions (as today); else `settings?.trees` → grown card trees (Task 6; until then the assets unchanged); else `assets`.
  - `grownAsset(id) -> asset | null` with `create({season, version: "full"|"light", track, uniforms})`.
  - Impostor bake set: `assets: (kind) => current.trees && grownAsset(kind) ? {id: kind, options: {version: "light", grown: true}} : {id: kind}`; `key` gains `/grown` when `current.trees`. `bakeCore.stage(id, options)` uses `grownAsset(id)` when `options.grown`.

- [ ] **Step 1: Write failing tests**: in `bakeCore.test.js` `"stages the grown light tree when asked"` — staged `size.y` for broadleaf with `{grown: true, version: "light"}` within 5 % of 10.8 m, and without options within 5 % of 7.4 m; in `grownDerive.test.js` `"winter broadleaf grows bare"` — `grownAsset("broadleaf").create({season: "winter", version: "light"})` has one mesh (wood only) (Review Focus 1).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the three changes; the world-scene key change makes a level switch re-bake (Review Focus 5 for impostors).
- [ ] **Step 4: Run** `bakeCore.test.js`, `impostorBake.test.js`, `impostorLayer.test.js`, `grownDerive.test.js` — PASS.
- [ ] **Step 5: Look and load time on the Mac** — a world shot at Ultra on the Mac through the bench relay (`worldShots.mjs` ride entry, Rolling Hills, the stretch at frame 39,600 / 11:00 of the video) next to the Cinematic still; report the bench's world-build time at Medium and Ultra on this branch and on `main`.
- [ ] **Step 6: Commit** — `feat(client): Bake the far trees' pictures from the grown trees from Medium up`

### Task 4: Spray groups and card layout

**Files:**
- Modify: `client/public/js/view3d/assets/nature/cinematic/derive.js`
- Test: `client/test/grownDerive.test.js`

**Interfaces:**
- Produces:
  - `sprays(grown) -> Spray[]`, `Spray = {centre: Vector3, out: Vector3, extent: number, leaves: number[]}` — leaves grouped by the terminal branch they grew on (nearest terminal branch tip when the grower does not record it), `out` = unit vector from the crown's centre to `centre`, `extent` = radius holding 90 % of the group's leaf bases.
  - `cardLayout(sprays, count) -> Card[]`, `Card = {centre, out, size}` — exactly `count` cards (or one per spray if fewer sprays); merge the two nearest sprays (weighted centre, `size` from the union) until `count` remain.

- [ ] **Step 1: Write failing tests**: every leaf index appears in exactly one spray; `cardLayout(sprays(broadleaf), 150).length === 150`; every card centre lies inside the grown tree's bounding box grown by 0.5 m; card `size` > 0; `cardLayout(s, 10_000).length === s.length`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** (merge by a simple nearest-pair loop over a spatial grid is enough; build-time only).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(client): Group a grown tree's leaves into sprays and lay cards over them`

### Task 5: Card texture from real grown sprays

**Files:**
- Create: `client/public/js/view3d/assets/nature/cinematic/sprayTexture.js`
- Test: `client/test/sprayTexture.test.js`

**Interfaces:**
- Consumes: Task 4 `sprays`; `leafColour`-equivalent colouring from `grow.js` (export it if needed), `seededRandom`.
- Produces: `sprayTexture(grown, rules, season, {size = 512}) -> THREE.DataTexture | null` — a `size²` atlas of 2 × 2 square tiles, each the orthographic view of one large spray along its `out`, leaves rasterised as filled triangles (the 8 triangles of `leafGeometry` / the needle tufts / the flower petals), flat-lit by `rules.tint.light` on up-facing leaves, transparent elsewhere with the mid-colour trick of `foliageTextures.js` (`blank`). `null` palette (bare winter) → `null`.

- [ ] **Step 1: Write failing tests**: broadleaf summer: alpha > 0 on 30–80 % of each tile's texels; the mean opaque colour is within ΔE-ish 0.15 (RGB distance) of the palette mean; pine winter: some texels near `#eef2f7` (snow, Review Focus 2); almond spring: some texels near the blossom colours (Review Focus 3); broadleaf winter → `null`; same input twice → identical bytes.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** a scanline triangle fill into a `Uint8Array`; reuse `texture()`/`blank()` from `foliageTextures.js` (export them).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(client): Bake card textures from a grown tree's own sprays`

### Task 6: The card tree

**Files:**
- Create: `client/public/js/view3d/assets/nature/cinematic/cardTree.js`
- Modify: `client/public/js/view3d/assets/nature/cinematic/kit.js` (`plantKit(assets, settings)` returns card trees when `settings.trees`)
- Test: `client/test/cardTree.test.js`

**Interfaces:**
- Consumes: Task 1 budget; Task 2 `growth`; Task 4 `sprays`, `cardLayout`; Task 5 `sprayTexture`; `branchGeometry`, `coreGeometry` (`grow.js`; add a `sides` parameter to `branchGeometry`, default today's), `foliageMaterial` (`foliage.js`).
- Produces: `cardTreeParts(id, {season, trees, uniforms, own}) -> {near: PlantPart[], far: PlantPart[], vary: true}` — near: wood (branches with `level === 0 || radii[0] >= trees.twig`, `trees.sides`-sided, every 2nd polyline point kept), cards (two crossed quads per card, uv into the atlas tile chosen by card index, normals leaning `out`), cores in the palette (darkened ×0.8 like `hullShade`); far: wood of level 0 + cores. Winter deciduous: wood only.

- [ ] **Step 1: Write failing tests**: for every kind with `grownRules`, summer, each level: `total(near) ≤` 2,600 / 1,600 / 900; near bounding box within 10 % of the grown full tree's (height and width); determinism (two builds, equal position arrays); far has no cards; broadleaf winter: no card part (Review Focus 1); card material has `alphaTest > 0` and the wind hook key (`userData.hookKey` contains the wind hook); `plantKit(NATURE, qualitySettings("low")) === NATURE`-equivalent (Low untouched); `plantKit(NATURE, qualitySettings("ultra")).lavender === NATURE.lavender` (Review Focus 4).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `cardTree.js` and the `plantKit` branch.
- [ ] **Step 4: Run** `cardTree.test.js`, `natureAssets.test.js`, `plantLayers.test.js` — PASS.
- [ ] **Step 5: Commit** — `feat(client): Build near trees from the grown tree's limbs and spray cards`

### Task 7: In the world: variation, shadows, level switch

**Files:**
- Modify: `client/public/js/view3d/scene/plantChunks.js` (`vary` parts: mirrored or not, ±8 % width, tint via instance colour)
- Modify: `client/public/js/view3d/scene/worldScene.js` (all plant layers: `plantKit(NATURE, current)`; field edges keep `NATURE`)
- Test: `client/test/plantChunks.test.js`, `client/test/plantLayers.test.js`

**Interfaces:**
- Consumes: Task 6 `{vary: true}`; plan items `x, y, z, yaw, scale` (`STRIDE = 5`).
- Produces: per-instance matrix `setInstance` variant `setVariedInstance(array, n, data, i)` — mirror (x-scale sign) and width factor from a hash of the item's position (deterministic), height unchanged; instance colour ×(0.94…1.06).

- [ ] **Step 1: Write failing tests**: `setVariedInstance` keeps the height scale = plan scale; the width factor lies in [0.92, 1.08]; about half the instances are mirrored over 1,000 items; same item → same matrix; a layer built with Ultra then rebuilt with Medium settings holds Medium card trees (triangles per instance ≤ 900) (Review Focus 5); near card trees cast shadows when `leafShadows`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all client tests — PASS; `make lint` (ESLint only, no Prettier).
- [ ] **Step 5: Commit** — `feat(client): Plant the grown trees from Medium up, each one a little different`

### Task 8: Workbench shows the level's tree

**Files:**
- Modify: `client/public/js/workbench.js:48` (create through `plantKit(WORKBENCH_ASSETS, qualitySettings(state.quality))`)
- Test: `client/test/workbench.test.js`

**Interfaces:**
- Consumes: Task 6 `plantKit`.

- [ ] **Step 1: Write the failing test**: the workbench's asset factory for `broadleaf` at `quality=ultra` yields the card tree (≤ 2,600 triangles, height ≈ 10.8 m ± 10 %), at `quality=low` today's tree.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Look check**: workbench shots (`worldShots.mjs` `{"kind":"workbench","asset":"broadleaf","season":"summer"}`) for each grown kind at Ultra, next to the Cinematic still; put them on `dev.openradlr.com/ui-preview/cinematic/` for the owner.
- [ ] **Step 6: Commit** — `feat(client): Show each level's grown tree on the workbench`

### Task 9: Spacing in open land

**Files:**
- Modify: `client/public/js/world/plan/woods.js` (`OPEN_SHARE` per plant, applied in `densities()` outside forest blocks)
- Test: `client/test/plan.test.js` (or a new `woods.test.js` if `planWoods` has none)

**Interfaces:**
- Produces: `OPEN_SHARE = {broadleaf: 0.7, olive: 0.8, umbrellaPine: 0.8}` (others 1) — starting values; the owner tunes them on drone-view shots.

- [ ] **Step 1: Write the failing test**: on a fixed small plan, open-land broadleaf count ≈ 0.7 × before (±10 %); forest blocks unchanged.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Drone shots** at Ultra and Cinematic (in-game drone, 15 m) on two open-land stretches; owner tunes `OPEN_SHARE`.
- [ ] **Step 6: Commit** — `feat(client): Plant open land a little sparser for the bigger crowns`

### Task 10: Bench on the owner's devices

**Files:** none (results in the PR description; tuned budgets in `quality.js` if needed)

- [ ] **Step 1:** Ask the owner to open `dev.openradlr.com/vm/bench.html?remote=<device>` on phone, tablet and Mac; run the standard bench (docs/performance-bench.md "Remote runs") at each device's usual level on this branch and on `main` (the `:8080` server).
- [ ] **Step 2:** Compare p95 per device: ≤ +10 %. A miss: lower that level's `trees.cards` (then `sides`), re-run that device only.
- [ ] **Step 3:** Report load times (world built) per device; flag only if minutes.
- [ ] **Step 4: Commit** any budget change — `perf(client): Fit the grown trees' budgets to the bench`
