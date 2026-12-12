# First-person Road Camera Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fifth road camera, "My view", sits in my rider's head with only my hands on the hoods in sight, and shows the wheel gap on the backs of riders up to 10 m ahead.

**Architecture:** A `pov` entry in `CAMERA_MODES` with its own pose function built from my placed rider (position, forward, lean), not from distance/lane, so the eye never drifts off the body. The view switches to a short-near-plane lens and keeps close riders in that mode. The rider layer gets a `firstPerson` flag that hides body and bike and shows a hands-only skinned mesh sharing the rig's skeleton. Gap tags are DOM overlays like the name labels.

**Tech Stack:** plain ES modules, Three.js (vendored `client/public/js/three.js`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-02-first-person-camera-design.md`

## Global Constraints

- Mode id `pov`; label key `camera.pov` ("My view" / "Meine Sicht"), already in `en.js`/`de.js` and in `CAMERA_KEYS` (`view/viewControls.js`).
- Gap tags: first person only, riders ahead within **10 m** wheel gap, not ghosts, not in vehicles.
- Camera roll is a fraction (start **⅓**) of my rider's eased lean; the rock is a hint; **both 0 with reduced motion**.
- Aboard a vehicle, `pov` falls back to the Close pose.
- No per-frame allocations on hot paths (`docs/` memory rules, commit e3475274): reuse arrays/elements across frames.
- Client is not Prettier-formatted; lint with ESLint only (`make lint`). UI text only via i18n.
- Commits: Conventional Commits, imperative; end with the `Co-Authored-By` line.

## Review Focus

1. **Lane changes and bends:** the eye must stay inside my rider's head (hands stay put at the bottom edge) while the lane glides and the bike leans. → Task 1 test "the pov eye follows the leaned head, not the road centre".
2. **Loop routes across the finish line:** a rider 3 m ahead just past the start/finish must get "3 m", not be dropped. → Task 4 test using `signedGap` on a loop.
3. **Switching modes mid-ride:** blending from Chase into pov and back must not flash hidden bodies or a missing bike (flags follow the mode, not the blend). → Task 3 test "leaving first person shows body and bike again".
4. **Riders on another route in the same world (ADR 0027):** never tagged. → Task 4 test.
5. **Near plane at 0.1 m:** distant terrain z-fighting. → Task 5 screenshot check of a far ridge; if it fights, raise `POV_LENS.near` to 0.2 and check the hands still don't clip.

---

### Task 1: The pov pose and mode

**Files:**
- Modify: `client/public/js/view3d/chaseCamera.js`
- Test: `client/test/chaseCamera.test.js`

**Interfaces:**
- Produces:
  - `CAMERA_MODES.pov = { label: "My view", pov: true, up: 1.42, ahead: 0.18, lookAhead: 12, lookUp: 1.0, rollShare: 1/3, rock: 0.01, fovY: 66° in radians }` (`// i18n-ok` like its siblings; values are starting points to tune in Task 5).
  - `povPose(me, settings, { roll = me.lean, rock = 0 } = {}) → { eye, target, up }` where `me = { position: number[3], forward: number[3], lean: number }`. Eye = `position + forward·ahead + (cos(lean)·Y + sin(lean)·right)·up` (full lean: the eye stays in the head); target = eye-level point `lookAhead` along `forward`, at `position.y + lookUp`; `up` = world Y rotated about `forward` by `settings.rollShare·roll + rock` (positive tips right, as `lean.js`). `right` = normalised `cross(forward, Y)`.
  - `ChaseCamera` gains `up` (default `[0,1,0]`, set every update; non-pov modes keep `[0,1,0]`), constructor option `{ reducedMotion = false }` (third argument object, after `settings`), `fovY` getter (`CAMERA_MODES[mode].fovY` or `undefined`).
  - `ChaseCamera.update(distance, lane, dt, vehicle = null, me = null)` where `me = { position, forward, lean, cadence, power }`. In `pov` with `me` and no `vehicle`, uses `povPose`; with a vehicle, uses the Close settings; without `me` (no rider placed yet), uses Close. Rock = `rock · effort · sin(2π·cadence/60·t)`, effort 0 at ≤200 W rising to 1 at ≥400 W (the cyclist's `EFFORT_W`), `t` accumulated from `dt`. Reduced motion: roll share and rock both 0. Blending lerps `up` too.
  - `cycle()` now goes chase → close → drone → side → pov → chase (key order).

- [ ] **Step 1: Write the failing tests** in `chaseCamera.test.js`:
  - `"the pov eye sits in the head above my rider"`: `povPose({position:[0,0,0], forward:[1,0,0], lean:0}, CAMERA_MODES.pov)` → eye ≈ `[0.18, 1.42, 0]`, target x > eye x, `up` ≈ `[0,1,0]`.
  - `"the pov eye follows the leaned head, not the road centre"`: lean 0.3 → eye z ≈ `sin(0.3)·1.42` toward the rider's right (`cross([1,0,0],[0,1,0])` = `[0,0,1]`), eye y ≈ `cos(0.3)·1.42`.
  - `"the pov camera rolls a third of the lean"`: lean 0.3 → angle between `up` and Y ≈ 0.1.
  - `"reduced motion keeps the pov horizon level"`: `new ChaseCamera(route, CAMERA, { reducedMotion: true })`, `setMode("pov")`, update with lean 0.3, power 500, cadence 90 over several dt → `up` ≈ `[0,1,0]` every frame.
  - `"pov aboard a vehicle falls back to the close camera"`: eye equals `cameraPose(route, d, lateral, vehicleSettings(CAMERA_MODES.close, vehicle))` after the blend completes.
  - `"the chase camera keeps its up straight"`: chase mode → `up` deep-equals `[0,1,0]`.
- [ ] **Step 2:** `cd client && node --test test/chaseCamera.test.js` → the new tests FAIL (`povPose` not exported).
- [ ] **Step 3:** Implement as in Interfaces.
- [ ] **Step 4:** Same command → PASS; `node --test test/viewControls.test.js` still passes (the road list now has five cameras; fix any count assertion there to include `pov`).
- [ ] **Step 5:** Commit `feat(client): Add a first-person road camera pose`.

### Task 2: The view rides in first person

**Files:**
- Modify: `client/public/js/view3d/lenses.js`, `client/public/js/view3d/view3d.js`, `client/public/js/main.js` (the four `new View3D(` calls), `client/public/js/bench.js` only if it passes options it must keep
- Test: `client/test/lenses.test.js` (create if missing)

**Interfaces:**
- Consumes: Task 1's `ChaseCamera` (`up`, `fovY`, `update(..., me)`, `{ reducedMotion }`).
- Produces:
  - `POV_LENS = Object.freeze({ ...RIDE_LENS, near: 0.1 })` and `lensFor(lens, cameraMode) → lens` in `lenses.js`: `POV_LENS` when `lens === RIDE_LENS && cameraMode === "pov"`, else `lens`.
  - `View3D` option `reducedMotion = false`, passed to every `new ChaseCamera(...)`.
  - In `render`: `lens = lensFor(this.lens, this.camera.mode)`; backdrop still checks `this.lens === RIDE_LENS`; `fovY = this.camera.fovY ?? SCENE.fovY` for the projection and `#backdropFor`; `lookAt(eye, target, this.camera.up ?? [0,1,0])`; the near-hide distance is `0.3` instead of `SCENE.nearCameraHide` while the mode is `pov` (riders beside and just ahead stay drawn); `this.camera.update(distance, lane, dt, myVehicle, { position, forward, lean, cadence: myCadence, power })` with my placed rider's lean from `#leans` (compute my lean before the camera update and reuse the value in the riders loop — never call `#leans.update` twice for one rider in a frame).
  - `main.js`: one `const reducedMotion = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)` helper used for the new option (and the existing two inline copies may use it).

- [ ] **Step 1:** Failing tests in `lenses.test.js`: `"first person on the ride lens draws from 10 cm"` (`lensFor(RIDE_LENS, "pov").near === 0.1`), `"other cameras and lenses are left alone"` (`lensFor(RIDE_LENS, "chase") === RIDE_LENS`, `lensFor(DRONE_LENS, "pov") === DRONE_LENS`).
- [ ] **Step 2:** `node --test test/lenses.test.js` → FAIL.
- [ ] **Step 3:** Implement `lensFor` and the view/main wiring above.
- [ ] **Step 4:** `node --test test/lenses.test.js test/chaseCamera.test.js test/camera.test.js` → PASS.
- [ ] **Step 5:** Commit `feat(client): Ride the road in first person`.

### Task 3: Only my hands in first person

**Files:**
- Modify: `client/public/js/view3d/assets/riders/rider.js`, `client/public/js/view3d/scene/riderLayer.js`, `client/public/js/view3d/view3d.js` (the road `roadRiders.push`)
- Test: `client/test/riderRig.test.js`, `client/test/riderLayer.test.js`

**Interfaces:**
- Produces:
  - `handsGeometry(geometry, bones) → BufferGeometry` in `rider.js`: the triangles whose three vertices all have their largest skin weight on a bone index in `bones`; shares the attribute arrays, only the index is new (works for indexed and non-indexed input).
  - `createHandsMesh(rider) → SkinnedMesh` in `rider.js`: `handsGeometry` over the indices of `forearm_L, hand_L, forearm_R, hand_R` in the rig's bone order; same material; bound to `rider.mesh.skeleton` with `rider.mesh.bindMatrix`; `frustumCulled: false`, `castShadow: false`; added to `rider.mesh.parent`; `visible: false`.
  - Rider layer entry property `firstPerson?: boolean` (typedef next to `hideBody`). When true: body meshes hidden, `cyclist.bike.object.visible = false`, the hands mesh (created lazily once per record, disposed with the record's owner) visible. When false: all back as before. Classic cyclists have no rig: body and bike hidden, no hands. Track the state on the record (`record.firstPerson`) and only touch meshes when it changes.
  - `view3d.js`: my road entry gets `firstPerson: mine && this.camera.mode === "pov" && !myVehicle`.

- [ ] **Step 1:** Failing tests:
  - `riderRig.test.js` `"the hands mesh keeps only forearm and hand triangles"`: build a rider with the default look; every vertex referenced by `createHandsMesh(rider).geometry.index` has its max-weight bone among the four; the triangle count is > 0 and < a quarter of the body's.
  - `riderLayer.test.js` `"first person hides my body and bike and shows my hands"` and `"leaving first person shows body and bike again"`: update with `{ ...me, firstPerson: true }`, then without; assert `visible` on the body meshes, the bike object and the hands mesh (find via `name: "hands"`).
- [ ] **Step 2:** `node --test test/riderRig.test.js test/riderLayer.test.js` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(client): Show only my hands on the hoods in first person`.

### Task 4: Wheel gaps on the backs ahead

**Files:**
- Create: `client/public/js/view3d/wheelGaps.js`
- Modify: `client/public/js/util/format.js`, `client/public/js/view3d/view3d.js`, `client/public/styles.css`
- Test: `client/test/wheelGaps.test.js`, `client/test/format.test.js`

**Interfaces:**
- Produces:
  - `WHEEL_GAP = Object.freeze({ maxM: 10, bikeM: 1.75 })`.
  - `wheelGaps(route, me, riders, out = []) → out` filled with `{ rider, gapM }`: riders with `rider.route` equal to mine (`null`/missing counting as the main route as in `#onRoute`), not me, not `ghost`, not `vehicle`, with `0 < route.signedGap(me.distance, rider.distance)`, `gapM = max(0, signedGap − bikeM)`, `gapM ≤ maxM`. `out` is cleared and reused (no per-frame allocation of the array).
  - `formatWheelGap(metres) → string` in `format.js`: one decimal, `"1.2 m"` / `"3.9 ft"` (`M_PER_FOOT`), via `formatNumber`.
  - In `view3d.js`, while the mode is `pov`: for each gap, the anchor `position + forward·(−0.35) + Y·1.05` of the placed rider is projected with the frame's `viewProjection`; behind the camera or off screen → no tag. Tags are `<div class="gap3d">` elements in `labelLayer`, kept in a `Map` by rider id and reused, positioned with `transform` like `label3d`, scaled with `labelLook(distance, WHEEL_GAP.maxM + 5)`. Tags not used this frame (or any mode but pov) are removed.
  - `.gap3d` in `styles.css`: monospace, white with a dark text shadow, ~0.8 opacity, `pointer-events: none`; no selector that already exists in the file (no duplicate rules).

- [ ] **Step 1:** Failing tests:
  - `wheelGaps.test.js`: `"a rider 3 m ahead shows the gap between the wheels"` (gap 1.25), `"riders behind, further than 10 m, ghosts and in vehicles get no tag"`, `"on a loop a rider just past the line counts as ahead"` (me at `length − 1`, them at 2 → gap `3 − 1.75`), `"a rider on another route gets no tag"`.
  - `format.test.js`: `"wheel gaps read to a tenth"`: metric `formatWheelGap(1.234) === "1.2 m"`; after `setUnits("imperial")`, `formatWheelGap(1.2) === "3.9 ft"`; reset units after.
- [ ] **Step 2:** `node --test test/wheelGaps.test.js test/format.test.js` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(client): Show the wheel gap on the backs of riders just ahead in first person`.

### Task 5: Tune, check and document

**Files:**
- Modify: `client/public/js/view3d/chaseCamera.js` (tuned values only), `docs/architecture.md` (camera list)

- [ ] **Step 1:** `make dev`, then a ride with bots on the simulator (`#use-simulated`, see memory "World shots on the simulator") in a pack; switch the camera to "My view"; screenshot at 1× with the Playwright recipe from AGENTS.md (`make screenshot ... ARGS="--out ~/.cache/openradlr/screenshots/pov.png"`), waiting for ~1 fps software GL. Check: hands at the bottom edge and not clipped, no own body/bike, riders just ahead drawn with gap tags, no terrain z-fighting on the far ridge. Tune `up`, `ahead`, `fovY` (and `POV_LENS.near` per Review Focus 5) until it reads like the reference.
- [ ] **Step 2:** Add "My view" to the road cameras in `docs/architecture.md`.
- [ ] **Step 3:** `make check` → all lint and tests pass.
- [ ] **Step 4:** Commit `chore(client): Tune the first-person camera` (only if values changed) and `docs: List the first-person camera`.
