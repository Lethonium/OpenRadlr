# Video mode, round 2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Smooth slow riding (climb-graded frames at 60 fps), calm world time, real posters on the boards, and a
720p / 1080p quality choice, then one re-recording of Rolling Hills.

**Architecture:** The recorder places frames by a speed profile of the route (pure `video/film.js`) and stores each
frame's distance in `track.json`; playback maps distance → frame by binary search over those distances. Board frames
stay in the recording (cream faces, real shadows); the overlay draws only the poster quads near the shown road. The
dev machine copies the 1080p recording and transcodes a 720p one with identical frames; the server lists the
qualities, the client picks one (Auto / 720p / 1080p).

**Tech Stack:** plain ES modules + Three.js, node:test, WebCodecs, ffmpeg (docker `openradlr-film`), Rust/axum.

**Spec:** `docs/superpowers/specs/2026-12-04-video-mode-design.md`, section "Round 2".

## Global Constraints

- Budget: `floor(route.length / 0.125)` frames per route; spacing clamped 0.04–0.5 m; file at 60 fps.
- Track: `version: 2`, `frames[i] = [d, ex, ey, ez, tx, ty, tz]` (cm), no `metresPerFrame`.
- World time of frame i: `d_i / CALM_SPEED`, `CALM_SPEED = 25 / 3.6` m/s.
- Files: `routes/<id>/video-<height>.mp4` (720, 1080) + `track.json`; videos never committed.
- Menu video unchanged (30 fps, `menu/island.mp4`).
- Node tooling in docker (node:22, repo root mounted); no Prettier; Conventional Commits with the attribution trailer.

## Review Focus

- A rider at a distance past the last frame's `d` (between it and the loop's end) must map to a time before the
  duration, not past it.
- Zero or negative speed: pause, no NaN rate.
- A route with a non-loop end: `frameDistances` never exceeds `length`.
- Switching quality mid-ride keeps the spot (the new video seeks to my distance on its first update).
- Posters behind a hill far ahead must not float: only boards within reach of the shown road are drawn.

---

### Task 1: Graded frame distances (`video/film.js`)

**Files:** Modify `client/public/js/video/film.js`; Test `client/test/video/film.test.js`

**Interfaces — Produces:**
- `ROUTE_FPS = 60`, `MENU_FPS = 30` (replaces `FILM_FPS`), `CALM_SPEED = 25 / 3.6`, `FRAME_STEP_M = 0.125`,
  `SPACING = {min: 0.04, max: 0.5}`.
- `steadySpeed(gradePct, {power = 200, massKg = 84, cda = 0.32, crr = 0.004, rho = 1.225} = {}) → m/s` (solves
  `P = v·(m·g·(sinθ + crr·cosθ) + ½ρ·cda·v²)`, bisection on 0.5–30 m/s).
- `frameDistances(route, {budget = floor(length/FRAME_STEP_M)} = {}) → Float64Array` ascending from 0, all `< length`,
  length ≈ budget (±1%): spacing `clamp(k·steadySpeed(route.gradeAt(d)))`, `k` found by bisection.
- `trackRow(d, eye, target) → [d, ...eye, ...target]` rounded to cm. `routeFrameCount`/`METRES_PER_FRAME` removed.

- [ ] Tests: `steadySpeed(0)` ≈ 9.2 m/s (±0.6), `steadySpeed(8) < steadySpeed(0) < steadySpeed(-5)`;
  flat fake route (`gradeAt → 0`, length 1000) gives ~8000 evenly spaced frames; a fake route uphill on the first
  half and downhill on the second has denser frames on the first half; spacings within 0.04–0.5; `trackRow` rounds.
- [ ] Run `node --test test/video/film.test.js` → FAIL, implement, → PASS. Commit
  `feat(client): Space a route's recorded frames by the climb`.

### Task 2: Playback by stored distances

**Files:** Modify `video/playback.js`, `video/rideVideo.js`, `video/overlay.js` (camera row offset by 1);
Tests `test/video/playback.test.js`, `rideVideo.test.js`, `overlay.test.js`.

**Interfaces — Produces:**
- `frameAt(distance, track) → number` fractional index (binary search on `frames[i][0]`; past the last frame it runs
  on to `frames.length` at `length`, the loop's seam).
- `videoTimeOf(distance, track) = frameAt / fps`; `spacingAt(frame, track)` = gap to the next frame's d (last: to
  `length`); `shownDistance(frame, track) = frames[frame][0]`.
- `steer` base rate `speed / (spacingAt(round(frameAt)) · fps)`; otherwise unchanged.
- Overlay camera: eye `row[1..3]`, target `row[4..6]`.

- [ ] Tests rewritten for the 7-number rows (uneven spacing: rate doubles where spacing halves; distance in the seam
  gap maps before duration; speed 0 pauses), → FAIL, implement, → PASS. Commit
  `feat(client): Play route videos by each frame's stored distance`.

### Task 3: Recorder and join for graded, calm 1080p recordings

**Files:** Modify `bench/filmRun.js`, `client/filmJoinPlan.mjs`, `client/filmJoin.mjs`, `docs/performance-bench.md`;
Test `test/filmJoinPlan.test.js`.

- Route frames at `frameDistances(world.route)`; `timeS = d / CALM_SPEED`; the hidden rider's speed
  `steadySpeed(grade)`; warm frames at `d_from − (60−k)·0.125`; 60 fps timestamps, key frame each 60.
- Defaults: route 1920×1080, 12 Mbit/s, partSize 600 (≈20 MB base64 < relay 32 MB). Menu as before.
- Boards are no longer painted or hidden; `meta` = `{route, length, fps: 60, lane, fovY, near, far, timeMode,
  season, arches, boards: [{kind, distance, position (cm), yaw}]}`; `assembleTrack` sets `version: 2`.
- `routeFfmpegArgs(input, output, {jpeg, fps})`; `ladderArgs(input, output, {height: 720, bitrate: "5M"})`
  (`scale=-2:720`, libx264 medium, `-g 60`, `-bf 0`, faststart). `filmJoin` writes `video-1080.mp4` and
  `video-720.mp4` and checks both frame counts.
- [ ] Tests for `routeFfmpegArgs` fps and `ladderArgs`, `assembleTrack` version 2. Commit
  `feat(client): Record routes with climb-graded frames at 60 fps and join them into 720p and 1080p`.

### Task 4: Server lists qualities

**Files:** `server/crates/server/src/videos.rs`, `tests/videos.rs`, `docs/protocol.md`.

- `VideoSummary { menu: bool, routes: Vec<RouteVideos> }`, `RouteVideos { id: String, qualities: Vec<u32> }`:
  qualities = heights `h` of existing `routes/<id>/video-<h>.mp4` for `h ∈ [720, 1080, 2160]`, ascending; a route is
  listed with `track.json` and at least one.
- [ ] Unit + e2e tests updated (cargo in rust:1). Commit `feat(server): List each route video's qualities`.

### Task 5: Video quality choice

**Files:** Create `video/quality.js` (+ test); modify `video/rideVideo.js`, `view/viewControls.js`,
`view/viewPopover.js`, `main.js`, `i18n/en.js`, `de.js`.

- `VIDEO_QUALITY_CHOICES = ["auto", "720", "1080"]`; `pickVideoQuality(qualities, {choice, shortSidePx, saveData,
  deviceMemory}) → number`: a pick that is offered wins; Auto → 720 with saveData or deviceMemory < 4, else 1080 when
  `shortSidePx ≥ 1000`; falls back to the nearest offered.
- `routeVideoUrls(routeId, quality)` → `video-<q>.mp4`; `createRideVideo({..., quality})`.
- Popover row `videoQuality` (heading `viewPopover.videoQuality`), shown only in `mode === "video"`; setting key
  `openradlr.videoQuality`; a change restarts the ride video at the same spot.
- [ ] Tests for `pickVideoQuality` and the popover row. Commit
  `feat(client): Choose the video quality in the View menu`.

### Task 6: Posters over the video

**Files:** Create `video/posterLayer.js` (+ test); modify `video/overlay.js`, `main.js`.

- `createPosterLayer(boards) → {object, setPosters(atlas, slotOf), update(shown, route), dispose}`: quads from
  `posterQuad(slotUv(slot))` at each board's place (as boardLayer), drawn only for boards with
  `route.signedGap(shown, distance)` in [−30, 300]; cream until posters arrive (then not drawn at all until then).
- Overlay `setPosters(atlas, slotOf)`; main paints them with `ridePosterPlan(track.boards, …)` (uploads, language,
  daily pick) at the High atlas size. Goal boards: not in this round (they need frames the recording lacks).
- [ ] Tests: reach filter, slot UVs. Commit `feat(client): Show the boards' posters over the video`.

### Task 7: Re-record Rolling Hills (with the owner's Mac)

- [ ] Full suite + lint; restart the 8083 server; owner opens `/vm/bench.html?remote=mac`; `filmSend` route parts;
  `filmJoin`; verify counts, spacing and a frame at a board; owner tests on devices.
