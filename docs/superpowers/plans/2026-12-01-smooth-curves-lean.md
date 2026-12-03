# Smooth riding line and lean Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Riders follow a smooth line through the route's corners and lean into bends by `atan(v²κ/g)`.

**Architecture:** A pure `world/ridingLine.js` rounds each route corner with a quadratic Bézier and gives a frame (position, heading, right, signed curvature) per distance; `riderPosition`/`bikeOnRoad` and the chase camera use it instead of the chord frame. A pure `view3d/lean.js` turns speed and curvature into an eased roll per rider, which `view3d.js` passes on and `riderLayer.js` applies as a roll about the bike's forward axis.

**Tech Stack:** plain ES modules, Three.js, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-01-smooth-curves-lean-design.md`

## Global Constraints

- No server or protocol change; distances stay the server's polyline distances.
- The road mesh and scenery keep using `roadFrame` (unchanged).
- Lean: g = 9.81, capped at 35° (0.6109 rad), eased; mass does not enter.
- No lean for vehicles, none in the 2D views; the camera never rolls.
- Tests: `docker run --rm -v "$PWD":/app -w /app/client node:22 node --test test/<file>.test.js` from the repo root (no host node). Lint: `... node:22 npx eslint .`. Full check once at the end: `make check`.
- No Prettier. Comments explain why, as the surrounding code does.

## Review Focus

- A long straight next to a short segment (Herne Hill: 2.5 m then 82 m): the corner may only use half of the *shorter* segment, else corners overlap → test in Task 1.
- The loop's seam (distance 0 / route.length): the corner at the start node joins the last segment to the first → test in Task 1.
- Open roads (`loop: false`): no corner at the two end nodes; distances past the ends clamp → test in Task 1.
- A rider riding a network road backwards (`rider.road.dir < 0`): curvature sign flips with the direction, so the lean still points into the bend → test in Task 4.
- A stopped rider in a bend: speed 0 → lean 0 → test in Task 3.

---

### Task 1: The riding line

**Files:**
- Create: `client/public/js/world/ridingLine.js`
- Test: `client/test/ridingLine.test.js`

**Interfaces:**
- Produces: `ridingFrame(route, distance) -> {center: number[3], forward: number[3], right: number[3], curvature: number}` — `center` is `[x, route.elevationAt(d), -y]`; `forward` unit, with the road's slope as `roadFrame` has it; `right` horizontal unit; `curvature` in 1/m in the route's x/y plane, **positive = turning left** (counter-clockwise seen from above), 0 on straights.

Construction (decided): at each interior node V (and node 0 on a loop, whose incoming segment is the last one) with incoming unit direction `a`, outgoing `b`, and `h = min(L_in, L_out) / 2`: for `|d − cum_V| < h` the point is the quadratic Bézier `P0 = V − h·a`, `P1 = V`, `P2 = V + h·b` at `t = (d − cum_V + h) / (2h)`; elsewhere the chord. Curvature from the Bézier: `(B'×B'') / |B'|³` (2D cross, signed). Precompute the per-node corner table once per route in a `WeakMap<RouteGeometry, …>`. Elevation and slope come from the route by distance as now.

- [ ] **Step 1: Write the failing tests** in `client/test/ridingLine.test.js`:
  - `on a straight the riding line is the road's centre line`: route `[[0,0,0],[100,0,0],[200,0,0]]`, `loop: false`; `ridingFrame(r, 50).center` ≈ `[50, 0, -0]`, `curvature === 0`.
  - `a corner is cut inside by half the sagitta`: square-ish loop `[[0,0,0],[20,0,0],[20,20,0],[0,20,0]]` (90° corners, 20 m sides, h = 10); at d = 20 the centre is `(20 − 2.5, 2.5)` in route x/y → `center ≈ [17.5, 0, -2.5]` (within 1e-6).
  - `heading turns continuously through a corner`: same loop; sample d from 9 to 31 every 0.1 m; the angle between consecutive `forward`s never exceeds 0.02 rad.
  - `a left turn has positive curvature, a right turn negative`: the loop above is counter-clockwise → `curvature` at d = 20 ≈ `Math.SQRT2 / 10` (1e-9; the Bézier's apex); the same points reversed → ≈ `−Math.SQRT2 / 10`; at d = 5 (mid-straight) `=== 0`.
  - `a corner only reaches half the shorter segment`: points `[[0,0,0],[2,0,0],[2,80,0],[100,80,0]]`, `loop: false`; at d = 4 (2 m past the corner at d = 2, whose h is 1) the frame is on the chord `x = 2` and `curvature === 0`.
  - `the loop's start node is rounded too`: the square loop at d = 0 and at d = route.length − 0.5 → `center` x/z differ from the chord (cut inside), and `ridingFrame(r, 0)` equals `ridingFrame(r, r.length)` within 1e-9.
  - `an open road keeps its end points`: open route `[[0,0,0],[10,0,0],[10,10,0]]`; `ridingFrame(r, 0).center ≈ [0,0,0]`, `ridingFrame(r, r.length).center ≈ [10, 0, -10]`.
  - `forward climbs with the road`: route `[[0,0,0],[100,0,10]]` open; `forward[1] > 0` and `right[1] === 0`.

- [ ] **Step 2: Run** `docker run --rm -v "$PWD":/app -w /app/client node:22 node --test test/ridingLine.test.js` — expected FAIL (module not found).
- [ ] **Step 3: Implement `ridingFrame`** in `client/public/js/world/ridingLine.js` as decided above, using `normalize` from `./vec.js`.
- [ ] **Step 4: Run** the same command — expected PASS.
- [ ] **Step 5: Commit** `feat(client): Add a smooth riding line through the route's corners`.

### Task 2: Riders and the camera on the riding line

**Files:**
- Modify: `client/public/js/world/roads.js` (`riderPosition`, `bikeOnRoad`)
- Modify: `client/public/js/view3d/chaseCamera.js` (`cameraPose`)
- Test: `client/test/bikeOnRoad.test.js`, `client/test/chaseCamera.test.js` (create if absent)

**Interfaces:**
- Consumes: `ridingFrame` (Task 1).
- Produces: `riderPosition(route, distance, lane)` and `bikeOnRoad(...)` now also return `curvature` (same sign convention); positions follow the riding line, the lane offset along the riding line's `right`.

- [ ] **Step 1: Failing tests:**
  - In `bikeOnRoad.test.js`: `in a corner the bike rides the rounded line and carries its curvature` — the 20 m square loop from Task 1 (lanes 2), `bikeOnRoad(sq, 20, 0)`: `position[0]` and `[2]` equal `ridingFrame(sq, 20).center + right·(−LANE_WIDTH/2)` within 1e-6, and `curvature > 0`. Existing tests stay green.
  - In `chaseCamera.test.js`: `the chase camera's eye follows the riding line` — square loop, `cameraPose(sq, 25, 0)` (back 5.5 → d = 19.5, inside the corner): `eye[0]`/`eye[2]` equal `ridingFrame(sq, 19.5).center` x/z within 1e-6; `eye[1] − center[1] === CAMERA.up`.
- [ ] **Step 2: Run** both files — expected FAIL.
- [ ] **Step 3: Implement:** `riderPosition` builds from `ridingFrame` (keep `grade: route.gradeAt(distance)` in the result); `bikeOnRoad` passes `curvature` through; `cameraPose` swaps `roadFrame` for `ridingFrame` in both branches.
- [ ] **Step 4: Run** `node --test test/bikeOnRoad.test.js test/chaseCamera.test.js test/view3d.test.js test/world3.test.js test/boards.test.js` (in the container) — expected PASS; fix any test that pinned chord positions *of riders/camera* by re-deriving the expected value from `ridingFrame`, not by loosening tolerances.
- [ ] **Step 5: Commit** `feat(client): Ride and film along the rounded line instead of the route's straight pieces`.

### Task 3: Lean from speed and curvature

**Files:**
- Create: `client/public/js/view3d/lean.js`
- Test: `client/test/lean.test.js`

**Interfaces:**
- Produces:
  - `LEAN = Object.freeze({ g: 9.81, max: 35 * Math.PI / 180, rate: 4 })` (`rate` per second, exponential approach).
  - `leanAngle(speed: number, curvature: number) -> number` — roll in radians, **positive = toward the rider's right**: `−sign(κ)·min(max, atan(v²|κ|/g))`; 0 for non-finite input.
  - `class LeanEaser { update(id, target, dt) -> number; forget(keepIds: Set) }` — per-id `lean += (target − lean)·(1 − exp(−rate·dt))`, starting at the first target.

- [ ] **Step 1: Failing tests:**
  - `a left bend leans the rider left`: `leanAngle(10, 1/50) ≈ −atan(100/(9.81·50))` (1e-9).
  - `a right bend leans right`: `leanAngle(10, −1/50) > 0`.
  - `a stopped rider stands upright`: `leanAngle(0, 0.1) === 0`; `leanAngle(10, 0) === 0`.
  - `the lean is capped at 35°`: `leanAngle(30, 1/5) === −LEAN.max`.
  - `the lean eases toward its target`: easer at target 0 for id 1, then `update(1, 0.5, 0.1)` is strictly between 0 and 0.5 and equals `0.5·(1 − exp(−0.4))`; after 100 steps of 0.1 s it is within 1e-6 of 0.5.
  - `a new rider starts at its target`: first `update(7, 0.3, 0.016) === 0.3`.
  - `forgotten riders start afresh`: `forget(new Set())`, then `update(1, 0.2, 0.1) === 0.2`.
- [ ] **Step 2: Run** `node --test test/lean.test.js` — expected FAIL.
- [ ] **Step 3: Implement** `lean.js`.
- [ ] **Step 4: Run** — expected PASS.
- [ ] **Step 5: Commit** `feat(client): Work out a rider's lean from speed and curvature`.

### Task 4: Draw the lean

**Files:**
- Modify: `client/public/js/view3d/scene/riderLayer.js` (`orient` gains a roll; full and cheap riders use `rider.lean ?? 0`; vehicles and blobs keep 0)
- Modify: `client/public/js/view3d/view3d.js` (`#onRoad` flips `curvature` with `back`; road riders get `lean` from a `LeanEaser` fed `leanAngle(rider.speed ?? 0, curvature)` and the frame's `dt`; `forget` riders not placed this frame)
- Test: `client/test/riderLayer.test.js`, `client/test/view3d.test.js`

**Interfaces:**
- Consumes: `curvature` from `bikeOnRoad` (Task 2); `leanAngle`, `LeanEaser` (Task 3).
- Produces: road rider entries carry `lean` (radians, positive = right).

`orient(target, forward, roll = 0)`: the Euler is `"YZX"`, so `euler.x = roll` rolls about the bike's own forward (+x) axis after yaw and pitch; positive roll tips +y toward the local +z (the rider's right). The cyclist's origin sits on the road surface, so this roll pivots on the tyre line.

- [ ] **Step 1: Failing tests:**
  - In `riderLayer.test.js`: `a leaning rider tips toward its lean, wheels still in line` — entry with `forward [1,0,0]`, `lean: 0.3`: front−rear wheel direction still ≈ `[1,0,0]` (0.01); the cyclist's world up (`object.matrixWorld` y-column) ≈ `[0, cos 0.3, sin 0.3]` (0.01): tipped toward world +z, the right of a +x heading.
  - `riders without a lean stand upright`: no `lean` field → world up ≈ `[0,1,0]`.
  - In `view3d.test.js` (follow its existing harness for placing a rider on a route): `a rider in a left bend leans left` — rider at speed 10 on the square loop at d = 20 → its road-rider entry has `lean < 0`; `a rider riding a network road backwards leans into the bend` — the same bend ridden with `dir: −1` gives the opposite sign to `dir: 1` (skip this case only if view3d.test.js has no network harness; then pin the curvature flip in a unit test of the extracted helper instead).
- [ ] **Step 2: Run** `node --test test/riderLayer.test.js test/view3d.test.js` — expected FAIL.
- [ ] **Step 3: Implement** as described above.
- [ ] **Step 4: Run** the same — expected PASS.
- [ ] **Step 5: Full check:** `make check` (lint + all tests) — expected all pass.
- [ ] **Step 6: Visual check:** `make dev`, then the Playwright screenshot recipe from AGENTS.md with the simulator (`#use-simulated`) on `balcony-road` at a bend in chase view; the rider sits inside the lane and leans into the bend. Save to `~/.cache/openradlr/screenshots/`.
- [ ] **Step 7: Commit** `feat(client): Lean riders into bends by their speed`.
