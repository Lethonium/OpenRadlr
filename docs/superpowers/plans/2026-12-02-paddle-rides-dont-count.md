# Paddle Rides Don't Count Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rides saved with `device: "paddle"` open no advent door and earn no achievement except Thumb Warrior.

**Architecture:** Filter on the `device` field ride records already carry, in the two pure modules that read the records:
`profile/advent.js` (doors) and `profile/achievements.js` (facts). Everything downstream (start menu doors, live
checks, sleigh bike) follows.

**Tech Stack:** Plain ES modules, `node --test` (run in the `node:22-alpine` container).

**Spec:** `docs/superpowers/specs/2026-12-02-paddle-rides-dont-count-design.md`

## Global Constraints
- Only `device === "paddle"` is excluded; `"sim"`, `"trainer"` and a missing `device` keep counting.
- Lemons and summits are untouched.
- Test command: `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test test/advent.test.js test/achievements.test.js`

## Review Focus
- A record with no `device` field (older rides) must still open doors and earn achievements — tested in Tasks 1 and 2.
- A simulator ride (`device: "sim"`) still counts — tested in Task 1.
- During a live paddle ride, `AchievementWatch` must not announce e.g. firstRide — follows from the facts; tested in Task 2.

---

### Task 1: Advent doors ignore paddle rides

**Files:**
- Modify: `client/public/js/profile/advent.js` (`valid`)
- Test: `client/test/advent.test.js`

- [ ] **Step 1: Write the failing tests**
```js
test("a paddle ride opens no door", () => assert.deepEqual(done([{ ...ride("rolling-hills", 5000, at(2026, 12, 1)), device: "paddle" }]), []));
test("simulator and older rides without a device still open doors", () => {
  assert.deepEqual(done([{ ...ride("rolling-hills", 5000, at(2026, 12, 1)), device: "sim" }, ride("riverside-flats", 5000, at(2026, 12, 2))]), [1, 2]);
});
```
- [ ] **Step 2: Run, expect the paddle test to FAIL** (door 1 returned).
- [ ] **Step 3: In `valid`, add `r.device !== "paddle"`;** extend the module doc comment ("a kept ride, not on phone paddles").
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(client): Open advent doors with trainer rides only, not phone paddles`

### Task 2: Achievements ignore paddle rides, except Thumb Warrior; tell paddle riders

**Files:**
- Modify: `client/public/js/profile/achievements.js` (`achievementFacts`, `thumbWarrior`)
- Modify: `client/public/js/i18n/en.js`, `de.js` (`start.rideWithYourThumbs`)
- Test: `client/test/achievements.test.js`

**Interfaces:** `achievementFacts` gains `paddleRides: boolean` (any kept ride on paddles); `rides` excludes them.

- [ ] **Step 1: Write the failing tests**
```js
test("a paddle ride counts for no achievement but Thumb Warrior", () => {
  assert.deepEqual(earnedNow({ records: [ride({ device: "paddle", measured: false, distanceM: 100_000 })], summits: [], lemons: 0, routes: null }), ["thumbWarrior"]);
});
test("an older ride without a device still counts", () => yes("firstRide", [ride({ device: undefined })]));
test("a live paddle ride shows no achievement", () => {
  const watch = new AchievementWatch({ storage: memoryStorage(), nowMs: NOW }); // use the file's existing storage fake
  watch.setHistory({ records: [], summits: [], lemons: 0, routes: null });
  assert.deepEqual(watch.check(ride({ device: "paddle" })), ["thumbWarrior"]); // match the live-check method name at line ~205
});
```
- [ ] **Step 2: Run, expect FAIL** (firstRide, marathon, century… also earned).
- [ ] **Step 3: In `achievementFacts`, drop `r.device === "paddle"` from `rides`; add `paddleRides`; `thumbWarrior` checks `(f) => f.paddleRides`.** Update the header comment.
- [ ] **Step 4: Add to `start.rideWithYourThumbs`:** en "They don't open advent doors or earn achievements." de "Sie öffnen keine Adventstürchen und bringen keine Erfolge." (match the wording the files already use for achievements/doors).
- [ ] **Step 5: Run the two test files, expect PASS; then `make check` once.**
- [ ] **Step 6: Commit** `feat(client): Earn achievements with trainer rides only; phone paddles keep Thumb Warrior`
