# Lively rider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Effort rock, hand changes and a speed tuck for near 3D riders.
**Architecture:** `cyclist.js` decides (rock amount, grip schedule, tuck) from `power`, `speed`, `grade`; `rider.js` `poseRide` takes the new pose inputs; `view3d.js` → `riderLayer.js` pass `power` through.
**Tech Stack:** ES modules, Three.js, `node --test`.
**Spec:** `docs/superpowers/specs/2026-12-02-lively-rider-design.md`

## Global Constraints
- Values from the spec: rock 0 at ≤ 200 W → 0.035 rad at ≥ 400 W, counter-roll 60 %; grip changes every 20–60 s seeded, glide 0.5 s; tops at < 120 W or grade > 4 %; tuck 10 → 12.5 m/s.
- Randomness only from the cyclist's `seededRandom(seed)`; no `Math.random`.
- Tests via `docker run --rm -v "$PWD":/app -w /app/client node:22 node --test test/<f>.test.js`.

## Review Focus
- A TT bike (`aero`) and flat bars never switch grips.
- A grip change while tucking: the tuck wins (drops), no flicker between choices.
- Coasting downhill fast (cadence 0, power 0): tuck yes, no rock.
- `power` missing (older callers, workbench): treated as 0, pose as before.

---

### Task 1: Pose inputs in `rider.js`
**Files:** Modify `client/public/js/view3d/assets/riders/rider.js` (`poseRide`); Test `client/test/riderRig.test.js` (or the file that already tests `poseRide`).
**Produces:** `poseRide(fit, { …, grip?, gripFrom?, gripMix? (0..1, share of grip), tuck? (0..1), counterRoll? (radians) })`. Wrist targets, wrist offsets and hand directions lerp from `gripFrom` to `grip` by `gripMix`; `reach *= 1 - 0.12 * tuck`; head pitch eases toward looking up the road with tuck; `roll += counterRoll`.
- [ ] Tests: hands at `gripMix` 0.5 lie halfway between their hoods and drops positions (within 1 cm); a tucked rider's head is lower than the untucked (same fit, crank, t); defaults leave the pose identical to before.
- [ ] Run → fail; implement; run → pass; commit `feat(client): Let the rider's pose glide between grips and tuck`.

### Task 2: Effort rock, hand changes and tuck in `cyclist.js`
**Files:** Modify `client/public/js/view3d/assets/riders/cyclist.js`; Test `client/test/cyclist.test.js`.
**Consumes:** Task 1's inputs. **Produces:** `ride(dt, { …, power = 0 })`.
- [ ] Tests: at 400 W seated the bike's `tilt` rocks by up to 0.035 (max |rotation.x| over a crank turn ≈ 0.035, ±0.003); at 150 W it stays 0; over 10 simulated minutes at 200 W on the flat a road bike uses at least two grips; a TT bike only `aero`; at 13 m/s a road rider ends on `drops` with tuck ≈ 1; same seed → same grip sequence. Expose `cyclist.grip` and `cyclist.tuck` getters for this.
- [ ] Run → fail; implement; run → pass; commit `feat(client): Rock the bike with effort, change hands, tuck at speed`.

### Task 3: Power to the rider layer
**Files:** Modify `client/public/js/view3d/view3d.js` (road rider entry gets `power: rider.power ?? 0`), `client/public/js/view3d/scene/riderLayer.js` (pass `power` to `cyclist.ride`, typedef); Test `client/test/riderLayer.test.js`.
- [ ] Test: a full rider entry with `power: 400` rocks its cyclist's tilt group within a few frames; without `power` it does not.
- [ ] Run → fail; implement; run → pass; full client suite + lint; burst of velodrome shots to eyeball; commit `feat(client): Drive the rider's liveliness by their power`.
