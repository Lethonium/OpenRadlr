# Lived-in Villages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Villages that look lived in. Houses stand level on plinths with their doors at ground height, paved ground
has no grass, pavements are continuous, bikes lean by some houses, and the grown houses get door paths and front
edges.

**Architecture:** The world plan (`world/plan/settlements/`, pure and seeded) records each plot's dressing: door
height, plinth, bikes, path and front edge. The settlement layer draws it. Items 1–4 apply at every level, items 5–6
only with the grown buildings on (`cinematicBuildings()`). The grass mask learns about every paved surface from the
same plan.

**Tech Stack:** Plain ES modules, Three.js, node:test, Mac bench relay for stills and frame times.

**Spec:** `docs/superpowers/specs/2026-12-11-lived-in-villages-design.md`

## Global Constraints

- Worktree `/root/projects/Open-Ride-cinematic`, branch `feat/cinematic-mode`. Never commit `openradlr-previewer-cinematic (1).zip` or the uncommitted ground tooling (`bench/groundPatches.js`, `filmRun.js`, `stills.js` diffs).
- Tests in Docker: `docker run --rm -v "$PWD":/w -w /w/client node:22 node --test test/<file>.test.js`. Full suite and lint once at the end.
- ESLint only. UI text via i18n (none expected here).
- The plan stays pure (no Three) and seeded: the same seed gives the same village, so recordings stay reproducible.
- Every new item is merged or instanced per settlement, never one mesh per item.
- Look is judged on Mac stills (`stills.mjs` with `shots-village.json`: village a–c and the city street), speed on the Mac bench (city spot 38 m, live Cinematic and Ultra). The live Cinematic city must stay ≤ 33 ms p95 (now 18).

## Review Focus

- A plot on a steep slope: the plinth must reach from the lowest corner to the door height, with no gap under the house and no floating door. Task 3 test.
- A plot whose front faces downhill: the door is at the front's ground, so the back of the plinth may be the tall side. Task 3 test.
- Two streets crossing: pavements may not draw over the other street's asphalt, but must not leave gaps elsewhere. Task 2 test.
- Bikes may not stand in the door path or the street. Task 4 test (bike spots off the path and inside the plot).
- Grown houses off: none of items 5–6 is drawn and the plan's paths do not clear grass. Task 5 test.

---

### Task 1: No grass on paved ground

**Files:** `world/plan/settlements/plan.js` (`stampSettlement`), test `client/test/settlementPlan.test.js` (or the existing settlement plan test file).

**Interfaces:** Produces masks where every pavement cell is `MASK.built`, the main street's too. Later tasks stamp paths with the same `stampBuilt`.

- [ ] **Step 1: Failing test.** A settlement whose main street is a route road: a point on its pavement (offset road half-width + verge + half the pavement from the street's line) is `MASK.built` in `maskAt`.
- [ ] **Step 2: Run, check it fails.**
- [ ] **Step 3: Implement.** Stamp the main street's pavement band at its real offset (`streetStrips.js` uses `roadHalfWidth` + `VERGE` for it). Each other street already gets `street.width + 2 * pavement`.
- [ ] **Step 4: Run, check it passes.** Also run `grassField` and `streetStrips` tests.
- [ ] **Step 5: Commit** `fix(client): Keep grass off village pavements`.

### Task 2: Continuous pavements

**Files:** `world/plan/streetStrips.js` (the pavement `ribbon` with `skip: touchesOther`), test `client/test/streetStrips.test.js`.

- [ ] **Step 1: Look first.** On the Task 1 stills, judge whether the "slabs" are only grass between pieces of pavement. If they are, this task is only Step 5's stills. If not, find the seam: per-plot quads, `step`, or `skip`.
- [ ] **Step 2: Failing test.** On a street with no crossing, the pavement quads along one side cover its whole length with no gap longer than 0.05 m between consecutive quads.
- [ ] **Step 3: Implement** the smallest fix the cause shows (skip only the quads that actually overlap another street's asphalt; one ribbon per side).
- [ ] **Step 4: Run, check it passes.**
- [ ] **Step 5: Stills** of the city street and a village street. **Commit** `fix(client): Lay village pavements as one path along each street`.

### Task 3: Houses level on plinths (all levels)

**Files:** `world/plan/settlements/plan.js` (per plot: `door` ground height at the front's middle; `ground` stays the lowest corner), `view3d/scene/settlementLayer.js` (house and grown house at `door`, plinth below), new `view3d/assets/buildings/plinth.js`, tests `client/test/settlementPlan.test.js`, `client/test/plinth.test.js`.

**Interfaces:**
- Produces: the settlement plan gains `door: Float32Array`, the ground height (m) at each plot's front middle, `FRONT_GAP` back from the street.
- `plinthParts({ width, depth, height, own }) → {near: [{geometry, material}]}`: a grey box from y = −height to y = 0.05, under the footprint.

- [ ] **Step 1: Failing tests.**
  - On a terrain that rises 2 m across a plot, from front to back, `door[i]` equals the front's ground and `ground[i]` the lowest corner.
  - `plinthParts` with height 1.2 spans y −1.2 … 0.05.
- [ ] **Step 2: Run, check they fail.**
- [ ] **Step 3: Implement.**
  - The house's y is `door[i]`.
  - The plinth's height is `door[i] − ground[i] + 0.3`, so it reaches below the lowest corner.
  - Grown houses use the same y and the house's fitted footprint.
  - The plinth is merged into the settlement's collector (game houses) or added as one more grown part.
  - Where the plinth stands over 0.5 m at the door, add one step block in front of the door.
- [ ] **Step 4: Run, check they pass.** Also `buildingLayers`, `nightLights`, `buildingAssets`.
- [ ] **Step 5: Stills** (village a–c), looking for a floating or sunk door. **Commit** `fix(client): Stand village houses level on a plinth, their doors at the ground`.

### Task 4: Bikes by the houses (all levels)

**Files:** `world/plan/settlements/dress.js` (new, pure: `plotBikes(plot, seed) → {x, z, yaw}[]`), `settlementLayer.js` (instanced `createSimpleBike` per settlement within `settings.buildings.near`), tests `client/test/settlementDress.test.js`.

**Interfaces:** `plotBikes(plot, seed, { share = 0.3, door }) → Array<{x, z, yaw}>`. About `share` of the plots get one bike, a few of those two. Bikes lean against the front wall beside the door, at least 1.2 m from the door's middle, inside the plot.

- [ ] **Step 1: Failing tests.**
  - Over 200 plots, between 20% and 40% have bikes.
  - The same seed gives the same bikes.
  - Every bike is inside its plot and at least 1.2 m from the door.
- [ ] **Step 2: Run, check they fail.** **Step 3: Implement** (instanced by frame colour; the cafés' `createSimpleBike` geometry, merged once). **Step 4: Run, check they pass.**
- [ ] **Step 5: Stills, plus a Mac bench of the city at Ultra and live Cinematic** (expected ≤ 1 ms). **Commit** `feat(client): Park the villagers' bikes by their houses`.

### Task 5: Door paths (grown buildings)

**Files:** `world/plan/settlements/dress.js` (`plotPath(plot, door) → {from: [x, z], to: [x, z], width}`), the stamping in `plan.js` (only when asked: `planWorld(..., { dress: true })`, passed by the grown-building world), the road strips or a path strip in `streetStrips.js`, tests `settlementDress.test.js`.

- [ ] **Step 1: Failing tests.**
  - A path runs from the pavement's inner edge to the door, 1.2 m wide.
  - With `dress` off, no path is planned and the masks are unchanged.
- [ ] **Step 2–4: Run (FAIL), implement, run (PASS).** The path is a pavement-kind strip (the same material), and the grass is cleared under it through the mask.
- [ ] **Step 5: Commit** `feat(client): Lay a path from the pavement to each grown house's door`.

### Task 6: Front edges (grown buildings)

**Files:** `dress.js` (`plotEdge(plot, seed) → {kind: "fence"|"hedge"|"wall"|"open", from, to, gap}`), new `view3d/assets/buildings/cinematic/edges.js` (fence, hedge and low wall geometry along a line, leaving the path's gap), `settlementLayer.js` (through `grownBuildings`, so they share its reach and frame budget), tests `settlementDress.test.js`, `client/test/edges.test.js`.

- [ ] **Step 1: Failing tests.**
  - Over 200 plots every kind occurs and "open" is at most a third.
  - The edge runs along the plot's street side and leaves a gap at least the path's width round the path.
  - Neighbouring plots on one street keep the same kind 60% of the time or more, so a street reads as planned.
- [ ] **Step 2–4: Run (FAIL), implement, run (PASS).**
- [ ] **Step 5: Stills and a live Cinematic Mac bench of the city.** **Commit** `feat(client): Give grown houses a fence, hedge or low wall at the street`.

### Task 7: Finish

- [ ] Full suite and lint, push. Show the owner the village stills (before against after) and the city frame times.
