# Video mode (menu island + Rolling Hills) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record the start menu's island orbit and the Rolling Hills route frame by frame at Ultra on the owner's Mac,
serve the videos from the dev server, show the island video in the menu on devices without the live island, and ride
Rolling Hills in a Video view with riders, lemons and arches (and their shadows) drawn live on top.

**Architecture:** A `film` mode on the bench page renders frames deterministically through the existing View3D and
encodes them with WebCodecs in parts, sent back through the bench relay as reports; a node script on the dev machine
joins them with ffmpeg. The server serves an optional video directory with range requests and lists what exists in
`/api/info`. In the app, a `<video>` plays the menu loop or the route at the rider's speed; for the route a small
Three.js overlay scene (rider/lemon/arch layers, a shadow-only road strip, the Day preset's sun) is drawn with the
recorded camera of the frame on screen.

**Tech Stack:** Rust (axum, tower-http `ServeDir`, `CompressionLayer`), plain ES modules + Three.js (no build step),
WebCodecs `VideoEncoder`, `HTMLVideoElement.requestVideoFrameCallback`, ffmpeg 6 (libx264) on the dev machine,
node:test.

**Spec:** `docs/superpowers/specs/2026-12-04-video-mode-design.md`

## Global Constraints

- Plain ES modules, no build step, no new client dependencies.
- Output: menu 1920×1080, route 1280×720; drawn at 2× and scaled down (`renderScale: 2`); 30 fps; H.264.
- Route: one frame per `0.5` m (`METRES_PER_FRAME = 0.5`), 15 m/s at 1× playback; keyframe every 30 frames.
- Menu: one orbit, `2π / MENU_CAMERA.orbitRate` s (≈ 251 s), last 1 s crossfaded into the first; ~2 Mbps.
- Route bit rate ~4 Mbps. Recording world: Ultra, `setTimeMode("day")`, summer, weather off, dynres off.
- Video files live outside the repo: dev machine `~/.cache/openradlr/videos/`, layout
  `menu/island.mp4`, `menu/island.jpg`, `routes/<route id>/video.mp4`, `routes/<route id>/track.json`.
- Server setting `OPENRADLR_VIDEO_DIR`; URL prefix `/video/`. `video/mp4` is never compressed.
- Menu video only where `menuUses3d(...)` is false; never with `navigator.connection.saveData`.
- UI text in `client/public/js/i18n/en.js` and `de.js` (ADR 0017). Dev-aid text stays English with `// i18n-ok`.
- Tests: node:test with injected fakes, one reason to fail per test, no sleeps (CONTRIBUTING.md). No browser in tests.
- Run checks in Docker: client `docker run --rm -v "$PWD":/app -w /app/client node:22 sh -c 'node --test "test/**/*.test.js"; npx eslint .'`;
  server `docker run --rm -v "$PWD":/w -w /w/server rust:1 sh -c 'rustup component add rustfmt clippy >/dev/null 2>&1; cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test'`.
  Targeted tests per task; the full run once at the end.
- One PR, ordered Conventional Commits; refactors in their own commits. Work in worktree `/root/projects/Open-Ride-video`
  on `feat/video-mode`.
- Looks and smoothness are judged on the owner's devices, never headless Chromium here.

## Review Focus

1. **Video missing or 404 / decode error** (dev dir unset, file deleted, codec unsupported): the menu shows today's
   plain menu, the ride falls back to the 2D map with a note — never a black screen. Tests in Tasks 5 and 8.
2. **Route wrap**: distance past the loop's end (7,797 m) maps back to frame 0..N, and other riders just over the seam
   stay a few metres apart, not 7.8 km. Tests in Tasks 7 and 9.
3. **Stopped / very slow rider** (below 0.0625× ≈ 3.4 km/h) and **very fast** (above 4× i.e. 216 km/h, a descent
   bug or a paddle cheat): pause, resp. cap the rate and seek forward; never throw on a rate the browser refuses.
   Test in Task 7.
4. **Tab hidden on the Mac mid-recording**: frames still come out in order and complete (the part is re-run, not a
   gap). Test in Task 2 (part plan resumes from the missing parts).
5. **Old client / old server**: `/api/info` without `videos` means no video anywhere (client), and a server without the
   setting serves no `/video/` and lists none. Tests in Tasks 1 and 5.

---

### Task 1: Server — video directory, `/video/` and `/api/info`

**Files:**
- Modify: `server/crates/server/src/config.rs` (field `video_dir: Option<PathBuf>` next to `static_dir`, reader
  `OPENRADLR_VIDEO_DIR`, empty = none; existing config tests extended)
- Create: `server/crates/server/src/videos.rs` (`VideoSummary`, `video_summary`)
- Modify: `server/crates/server/src/http.rs` (route, compression predicate, `InfoResponse.videos`, module doc table)
- Modify: `server/crates/server/src/app.rs` (pass `config.video_dir` into router and `AppState`)
- Modify: `.env.example`, `.env.dev.example`, `docs/protocol.md` (`/api/info` field), `docs/` server settings list
- Test: unit tests in `videos.rs`; router tests in `http.rs`'s `#[cfg(test)]`

**Interfaces:**
- Produces: `/api/info` → `"videos": {"menu": bool, "routes": ["rolling-hills", ...]}` (always present; `menu:false,
  routes:[]` without the setting). `GET /video/<path>` serves the file with `Accept-Ranges`, `206` for ranges.
- Produces (Rust): `pub struct VideoSummary { pub menu: bool, pub routes: Vec<String> }` (Serialize, Default);
  `pub fn video_summary(dir: Option<&Path>, route_ids: &[&str]) -> VideoSummary` — `menu` when `menu/island.mp4`
  exists; `routes` = those of `route_ids` (in that order) with both `routes/<id>/video.mp4` and `track.json`. Read on
  every `/api/info` call (no restart needed after a recording).

- [ ] **Step 1: failing tests** in `videos.rs` with a temp dir: `no_dir_lists_nothing`, `menu_needs_island_mp4`,
  `route_needs_video_and_track` (only `video.mp4` → not listed), `routes_keep_the_given_order_and_skip_unknown_dirs`.
- [ ] **Step 2:** run `cargo test -p openradlr-server videos` (crate name as in its Cargo.toml) → FAIL (missing module).
- [ ] **Step 3:** implement `videos.rs`.
- [ ] **Step 4:** router tests in `http.rs`: `video_route_serves_ranges` (GET with `Range: bytes=0-9` → 206, 10 bytes),
  `video_is_not_compressed` (`Accept-Encoding: br, gzip` on an `.mp4` → no `content-encoding`),
  `track_json_is_still_compressed` (a >1 KB `track.json` → `content-encoding: br`), `no_video_dir_404s`,
  `info_lists_videos` (`videos.routes == ["rolling-hills"]`). Run → FAIL.
- [ ] **Step 5:** implement: `router.nest_service("/video", ServeDir::new(dir))` when set (before the static fallback);
  `CompressionLayer::new().br(true).gzip(true).compress_when(DefaultPredicate::new().and(NotForContentType::const_new("video/")))`;
  `InfoResponse.videos` from `video_summary(state.video_dir.as_deref(), ids)`. Cache-Control on `/video/`: `no-cache`
  like static files (revalidation is a cheap 304).
- [ ] **Step 6:** run the server crate's tests + clippy + fmt (Docker command above) → PASS.
- [ ] **Step 7:** commit `feat(server): Serve recorded videos from OPENRADLR_VIDEO_DIR and list them in /api/info`.

### Task 2: Film recorder — the pure plan

**Files:**
- Create: `client/public/js/video/film.js`
- Test: `client/test/video/film.test.js`

**Interfaces:**
- Produces:
  - `export const METRES_PER_FRAME = 0.5; export const FILM_FPS = 30;`
  - `routeFrameCount(length: number, metresPerFrame = METRES_PER_FRAME): number` → `Math.floor(length / metresPerFrame)`
    (a loop's last frame is not the first again).
  - `menuFrameCount(orbitRate: number, fps = FILM_FPS): number` → `Math.round(2 * Math.PI / orbitRate * fps)`.
  - `filmParts(frameCount: number, partSize: number, done: number[] = []): {index: number, from: number, count: number}[]`
    — the parts not in `done` (part indices), each `count ≤ partSize`, the last shorter.
  - `trackRow(eye: number[], target: number[]): number[]` → the 6 numbers rounded to 0.01 m.
  - `encoderConfig({width, height, bitrate, fps = FILM_FPS}) : VideoEncoderConfig` →
    `{codec: "avc1.640028", width, height, bitrate, framerate: fps, avc: {format: "annexb"}, latencyMode: "quality"}`.
  - `isKeyFrame(frameInPart: number, fps = FILM_FPS): boolean` → `frameInPart % fps === 0` (every part starts with one).

- [ ] **Step 1:** tests: `routeFrameCount(7797.5) === 15595`; `menuFrameCount(0.025) === 7540`;
  `filmParts(2000, 900)` → `[{0,0,900},{1,900,900},{2,1800,200}]`; `filmParts(2000, 900, [0, 2])` → only part 1;
  `trackRow([1.234,2,3],[4,5.678,6])` → `[1.23,2,3,4,5.68,6]`; `isKeyFrame(0)`, `!isKeyFrame(29)`, `isKeyFrame(30)`;
  `encoderConfig({width:1280,height:720,bitrate:4e6}).avc.format === "annexb"`.
- [ ] **Step 2:** run `node --test test/video/film.test.js` (Docker) → FAIL.
- [ ] **Step 3:** implement `film.js`.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5:** commit `feat(client): Plan film recordings in parts of frames`.

### Task 3: Film mode on the bench page (records on the Mac)

**Files:**
- Create: `client/public/js/bench/filmRun.js` (browser-only: drives View3D, encodes, reports)
- Modify: `client/public/js/bench.js` (dispatch remote `mode: "film"` to `runFilm`; reuse `loadWorld`, View3D setup,
  `droneLens`, `MenuCamera`, `NOON_UTC`, `COLORS`)
- Modify: `client/public/js/bench/remote.js` only if `commandUrl` drops unknown modes
- Modify: `docs/performance-bench.md` (new section "Film recordings": command, parts, join)

**Interfaces:**
- Consumes: Task 2 (`filmParts`, `trackRow`, `encoderConfig`, `isKeyFrame`, `METRES_PER_FRAME`, `FILM_FPS`).
- Produces: relay command `{device, mode: "film", film: "menu"|"route", route?: "rolling-hills", part: number,
  partSize: 900, width, height, bitrate, renderScale: 2}` (one command per part, so a reload loses one part). Report
  `json: {film, part, from, count, width, height, fps, h264: <base64 annex-b>, rows?: number[][], meta?: object}`;
  `rows` (route only) = one `trackRow` per frame; `meta` on part 0 = `{route, length, metresPerFrame, fps, lane,
  fovY, near, far, timeMode: "day", season: "summer", arches: world.scene.arches}` (route) or `{orbitRate}` (menu).
- `runFilm(command, {canvas, loadWorld, sendProgress}) : Promise<object>` returns the report json.

Behaviour (implementer writes it; this pins the decisions):
- Before building: `setQualityOff(["dynres"])`, `setHiddenLayers(["riders", "lemons", "highlight", "crowd", "weather"])`
  (arches stay in the video: they are static and cast real shadows), `view.setTimeMode("day")`, weather
  `{date: null, override: null}`, level `"ultra"`. Canvas CSS size = output size, `view` pixel ratio = `renderScale`.
- Route frame `i`: `view.render({riders: [{id: ME, distance: i * METRES_PER_FRAME, lane, speed: 15, power: 0, cadence: 0}],
  myId: ME, timeS: i / FILM_FPS, utcSeconds: NOON_UTC + i / FILM_FPS, colors: COLORS})` with `lane =
  Math.floor(route.lanes / 2)`; before frame `from` of a part, render 60 warm-up frames ending at `from` (the chase
  camera's sideways smoothing settles). Row = `trackRow(view.camera.eye, view.camera.target)`.
- Menu frame `i`: `MenuCamera(world.scene.overview, {intro: false})`, `drone.update(1 / FILM_FPS)` per frame from 0
  (advance `from` frames first without rendering), `view.lens = droneLens(...)`, `view.viewOffset = [0, 0]`.
- After each render, wait until every pending world build has settled (`view.settleQuality()` / the world worker
  idle, as the bench's settle step does) so no frame shows half-loaded scenery; then
  `new VideoFrame(canvas, {timestamp: frameIndex * 1e6 / FILM_FPS})`, drawn through a 2D canvas of output size
  (the downscale), `encoder.encode(frame, {keyFrame: isKeyFrame(i - from)})`, `frame.close()`.
  Await `encoder.flush()` at the end of the part.
- If `VideoEncoder.isConfigSupported(encoderConfig(...))` is false: report `json.jpeg: [<base64>...]` (quality 0.92)
  instead of `h264` — the spec's fallback; Task 4 handles both.

- [ ] **Step 1:** implement `filmRun.js` and the dispatch in `bench.js`; `npx eslint` clean.
- [ ] **Step 2:** start the relay and dev server from this worktree; on the Mac open
  `https://dev.openradlr.com/bench.html?remote=mac`; send `{"device":"mac","mode":"film","film":"menu","part":0,
  "partSize":90,"width":1920,"height":1080,"bitrate":2000000,"renderScale":2}`; expect a report json with `h264` of
  > 0 bytes within a few minutes.
- [ ] **Step 3:** decode it here: `base64 -d > /tmp/p0.h264 && ffprobe -f h264 /tmp/p0.h264` → 90 frames 1920×1080.
- [ ] **Step 4:** commit `feat(client): Record the island and a route frame by frame on the bench page`.

### Task 4: Join script on the dev machine

**Files:**
- Create: `client/filmJoin.mjs` (node, CLI: `node filmJoin.mjs <menu|route> <reports dir> <out dir> [--route id]`)
- Create: `client/filmJoinPlan.mjs` (pure: which parts are present/missing, ffmpeg argument lists, track assembly)
- Create: `client/filmSend.mjs` (CLI: sends all missing parts' commands to the relay and waits for each result; uses
  `filmParts(..., done)` from Task 2 with `done` read from the reports dir)
- Test: `client/test/filmJoinPlan.test.js`
- Modify: `docs/performance-bench.md` "Film recordings"

**Interfaces:**
- Consumes: report files `<device>-<id>.json` written by the relay (Task 3 json).
- Produces (pure, in `filmJoinPlan.mjs`):
  - `missingParts(reports: {part:number}[], partCount: number): number[]`
  - `assembleTrack(reports): {route, version: 1, metresPerFrame, fps, lane, fovY, near, far, timeMode, season,
    width, height, arches, frames: number[][]}` — rows concatenated in part order; throws if a part is missing.
  - `routeFfmpegArgs(h264Path, outMp4): string[]` → `["-y","-f","h264","-framerate","30","-i",h264Path,"-c","copy","-movflags","+faststart",outMp4]`
  - `menuFfmpegArgs(h264Path, outMp4, frameCount): string[]` — re-encode with libx264 `-b:v 2M -maxrate 3M -bufsize 6M
    -g 30 -pix_fmt yuv420p -movflags +faststart`, the loop's seam: output = frames 30..N−1 where the last 30 are
    `xfade=transition=fade:duration=1` of [frames N−30..N−1] into [frames 0..29] (filter_complex with `trim` +
    `xfade`), so the file's end flows into its start.
  - `posterArgs(mp4, jpg): string[]` → one frame at 0 s, `-q:v 3`.
- Output: `~/.cache/openradlr/videos/menu/island.{mp4,jpg}` or `.../routes/<id>/{video.mp4,track.json}`. JPEG-fallback
  parts are encoded with `-f image2pipe` instead of `-f h264` (`routeFfmpegArgs` gets a `{jpeg: true}` option).

- [ ] **Step 1:** tests: `missingParts([{part:0},{part:2}], 3)` → `[1]`; `assembleTrack` of parts given out of order
  → rows in part order and `frames.length` = total; `assembleTrack` with a gap throws `/part 1 missing/`;
  `routeFfmpegArgs` exact list above; `menuFfmpegArgs(...)` contains `xfade` and `-b:v`, `2M`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5:** commit `feat(client): Join recorded film parts into a video with ffmpeg`.

### Task 5: Island video in the start menu

**Files:**
- Create: `client/public/js/video/menuVideo.js`
- Modify: `client/public/js/main.js` (`initMenuStage`: when `!use3d`, mount the menu video), `client/public/index.html`
  (a `<video id="menu-video" muted playsinline loop preload="metadata" hidden>` inside `#menu-world`, CSP-safe),
  `client/public/styles.css` (`#menu-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }`
  — check for an existing `#menu-world` rule first, no duplicate selectors)
- Modify: `client/public/js/util/glMemory.js` readout only if it needs to know the video is up (else nothing)
- Test: `client/test/video/menuVideo.test.js`

**Interfaces:**
- Consumes: `/api/info` `videos.menu` (Task 1). `stageOffset` from `main.js`.
- Produces:
  - `menuVideoWanted({use3d: boolean, saveData: boolean, videos: object|undefined}): boolean` → `!use3d && !saveData &&
    videos?.menu === true`.
  - `objectPosition(offset: [number, number]): string` → `"${50 + 50*ox*k}% ${50 - 50*oy*k}%"` with `k = 0.5`
    (the live view centres the island on the stage; cover-cropping can only shift within the cropped margin),
    clamped to 0–100%.
  - `mountMenuVideo(video: HTMLVideoElement, {src: "/video/menu/island.mp4", poster: "/video/menu/island.jpg",
    onFail: () => void}): {setOffset(offset), dispose()}` — sets `poster`, `src`, `play()`; on `error` or a rejected
    `play()` shows the poster if it loaded, else hides the element and calls `onFail`.

- [ ] **Step 1:** tests: wanted only when not 3D, no save-data and `videos.menu` true; `videos` undefined → false (old
  server); `objectPosition([0,0]) === "50% 50%"`; `objectPosition([0.85, -0.85])` clamps within 0–100%;
  `mountMenuVideo` with a fake element whose `play()` rejects → `onFail` not called when poster set, element shown
  with poster; fake `error` event with no poster → hidden + `onFail` called once.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement + wire into `initMenuStage` (offset updates from
  `measureStage`). **Step 4:** run targeted tests → PASS; eslint clean.
- [ ] **Step 5:** commit `feat(client): Show a recorded island flight in the start menu where it isn't drawn live`.

### Task 6: Record the island and put it on dev.openradlr.com

Operational; no code unless a bug shows up (then fix with a test in the owning task's files).

- [ ] **Step 1:** on the Mac (`bench.html?remote=mac`, tab in front, plugged in): `node client/filmSend.mjs menu
  --device mac --part-size 900` until no part is missing (9 parts of ≤ 900 frames, 7540 total).
- [ ] **Step 2:** `node client/filmJoin.mjs menu ~/.cache/openradlr/bench ~/.cache/openradlr/videos`; check:
  `ffprobe` → 1920×1080, 30 fps, duration ≈ 250.3 s; size ≈ 60 MB; watch the seam (`ffmpeg -sseof -2 ... + -t 2`) for
  a jump.
- [ ] **Step 3:** run this worktree's server on the dev port with `OPENRADLR_VIDEO_DIR=$HOME/.cache/openradlr/videos`
  (check which branch/server owns 172.17.0.1:8080 first — shared checkout; use a second port + Caddy route if it's
  in use for something else); `curl -sI -H 'Range: bytes=0-99' http://172.17.0.1:<port>/video/menu/island.mp4` → 206;
  `/api/info` → `videos.menu: true`.
- [ ] **Step 4:** ask the owner to open the menu on the 3 GB tablet at Low (or in 2D) and send the memory readout.

### Task 7: Route playback — the pure steering

**Files:**
- Create: `client/public/js/video/playback.js`
- Test: `client/test/video/playback.test.js`

**Interfaces:**
- Produces:
  - `export const RATE_MIN = 0.0625, RATE_MAX = 4, SEEK_AFTER_S = 2, CATCH_UP_PER_S = 0.5;`
  - `videoTimeOf(distance: number, {length, metresPerFrame, fps}): number` → `wrap(distance, length) / metresPerFrame / fps`.
  - `frameOf(mediaTime: number, fps: number, frameCount: number): number` → `Math.min(frameCount - 1, Math.round(mediaTime * fps))`.
  - `shownDistance(frame: number, metresPerFrame: number): number`.
  - `steer({distance, speed, currentTime, duration}, track): {pause: boolean, rate: number, seekTo: number|null}`
    — base = `speed / (metresPerFrame * fps)`; error = signed shortest gap from `currentTime` to the target on the
    loop (duration-periodic); `|error| > SEEK_AFTER_S` → `seekTo = target`; else `rate = clamp(base + error *
    CATCH_UP_PER_S, RATE_MIN, RATE_MAX)`; `pause` when `base < RATE_MIN` and `|error| < 1/fps`.
  - `overlayDistances(riders, myId, shown: number, length: number): riders` — my rider gets `distance = shown`;
    others get `distance + signedGap(mine.distance, shown)` on the loop, so gaps stay right across the seam.

- [ ] **Step 1:** tests: `videoTimeOf(7797.5 + 15, track)` → 1 s (wraps); `steer` at 36 km/h on target → rate ≈
  0.667, no seek; 3 s behind → `seekTo`; target just after the seam while `currentTime` near the end → small positive
  error, no seek (loop gap); speed 0 on target → `pause`; speed 80 m/s → `rate === RATE_MAX`;
  `overlayDistances` me at 7790 shown 7792, other at 5 → other at 7 (not −7785 / 7797).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5:** commit `feat(client): Steer a route video's playback by the rider's distance and speed`.

### Task 8: Video view in the ride

**Files:**
- Create: `client/public/js/video/rideVideo.js` (controller: element, track fetch, `requestVideoFrameCallback` loop,
  calls `steer`, hands `{frame, shown}` to the overlay from Task 9 via a callback)
- Modify: `client/public/js/main.js` (`setViewMode` gains `"video"`; `#view-video` button shown when
  `info.videos.routes` includes `app.routeFile.id` and not studio/workout; choosing it builds neither the 3D world nor
  the 2D map; on fail → `setViewMode("map", {remember: false})` + note; leaving the route (junction) → map)
- Modify: `client/public/index.html` (`#view-video` next to `#view-side`; `<div id="ride-video" hidden>` holding
  `<video muted playsinline preload="auto">` and the overlay canvas), `styles.css`, `i18n/en.js` + `de.js`
  (`view.video` "Video" / "Video"; `view.videoFailed` "The video can't play here: back to the map." / "Das Video
  lässt sich hier nicht abspielen: zurück zur Karte.")
- Modify: frame-rate/memory readout so it runs in video mode (count the overlay's GL memory)
- Test: `client/test/video/rideVideo.test.js` (fake video element, fake clock, fake fetch)

**Interfaces:**
- Consumes: Task 7 (`steer`, `frameOf`, `shownDistance`, `videoTimeOf`); Task 1 `videos.routes`.
- Produces: `createRideVideo({video, fetch, routeId, onFrame: ({frame, shown, track}) => void, onFail: (reason) => void})
  : Promise<{update({distance, speed}), dispose()}>` — fetches `/video/routes/<id>/track.json`, sets
  `src = /video/routes/<id>/video.mp4`; `update` applies `steer` (sets `playbackRate`, `currentTime` on seek,
  `pause()`/`play()`); each presented frame calls `onFrame` with `frameOf(metadata.mediaTime, ...)`.
  `trackFor(routeId)` cached so a second Video pick in the same session doesn't refetch.

- [ ] **Step 1:** tests: track 404 → `onFail("track")`, no `src` set; video `error` event → `onFail("video")` once;
  `update` with a 3 s error sets `currentTime` once and not again next tick; `update` speed 0 → `pause()` called;
  presented-frame callback with `mediaTime 2` → `onFrame({frame: 60, shown: 30, ...})`; a `playbackRate` setter that
  throws (browser refuses) → clamped value retried, no throw out of `update`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement + wire into `main.js`. **Step 4:** run → PASS; eslint clean.
- [ ] **Step 5:** commit `feat(client): Ride a route in a Video view that plays its recording at my speed`.

### Task 9: Overlay — riders, lemons, arches and their shadows over the video

**Files:**
- Refactor first (own commit): `client/public/js/view3d/view3d.js` → extract the road-rider placing and dressing
  (`#onRoad`, `#onRoute`, `#dressed`, the lean smoothing) into `client/public/js/view3d/riderPlacement.js`
  (`placeRoadRiders(riders, {route, routes, myId, lean, looks, tints, colourCode, dt}) → RiderEntry[]`) used by
  View3D unchanged in behaviour; existing View3D tests stay green.
- Create: `client/public/js/video/overlay.js` (Three.js: renderer `{alpha: true, premultipliedAlpha: true}` on the
  overlay canvas; scene with `createRiderLayer`, `createLemonLayer`, `createArchLayer(track, ...)`; a
  `THREE.HemisphereLight` + `THREE.DirectionalLight` from `resolvePreset("day")`; shadow-catcher strip)
- Create: `client/public/js/video/shadowStrip.js` (pure geometry)
- Modify: `client/public/js/view3d/quality.js` (a non-pickable `VIDEO_OVERLAY` settings object: Low's, with
  `shadows: true, shadowMapSize: 1024, shadowHalf: 30, riders: {full: 4, reach: 60}`; not in `QUALITY_LEVELS`)
- Modify: `rideVideo.js` / `main.js` wiring (`onFrame` → `overlay.draw(...)`; labels via existing
  `riderLabelElement`/`visibleLabels` + `projectToScreen`)
- Test: `client/test/video/shadowStrip.test.js`, `client/test/video/overlay.test.js` (pure parts only),
  `client/test/view3d/riderPlacement.test.js`

**Interfaces:**
- Consumes: Task 8 `onFrame({frame, shown, track})`; Task 7 `overlayDistances`; track `frames[frame]` = `[eye3, target3]`,
  `fovY, near, far, arches, lane`.
- Produces:
  - `roadStrip(route, centre: number, {behind = 20, ahead = 120, step = 2, halfWidth}) : {positions: Float32Array,
    indices: Uint32Array}` — a triangle strip across the road from `roadFrame` (wraps on loops), 2 cm above the road.
  - `createOverlay(canvas, {route, routes, track, looks, colors}) : {draw({frame, riders, myId, lemons, timeS}), resize(w,h), dispose()}`
    — camera: `PerspectiveCamera(track.fovY in degrees, aspect, near, far)` at `frames[frame]`, `lookAt(target)`;
    sun position = rider focus + `preset.sun * 60`, shadow box ±`shadowHalf`; strip rebuilt when the shown distance
    moves > 20 m; strip material `THREE.ShadowMaterial({opacity: preset.shadowStrength})` (tuned in Task 10);
    tone mapping = the engine's (`ACESFilmicToneMapping` and its exposure), no post.

- [ ] **Step 1:** refactor commit: extract `riderPlacement.js`; run View3D's existing tests → PASS; commit
  `refactor(client): Place and dress road riders outside View3D`.
- [ ] **Step 2:** tests: `roadStrip` on Rolling Hills at 7790 crosses the seam (positions continue near the start,
  no 7.8 km triangle: max edge length < 3 m); width = 2 × halfWidth ± 1 cm; `placeRoadRiders` places my rider at the
  given distance in the given lane (same positions View3D produced before, compared on a fixture).
- [ ] **Step 3:** run → FAIL. **Step 4:** implement `shadowStrip.js`, `overlay.js`, `VIDEO_OVERLAY`, wiring.
  **Step 5:** run → PASS; eslint clean.
- [ ] **Step 6:** commit `feat(client): Draw riders, lemons and arches with their shadows over the route video`.

### Task 10: Record Rolling Hills, match test, deploy, owner test

Operational, with the owner.

- [ ] **Step 1:** match clip: on the Mac record route frames 2000–2299 twice with `filmSend.mjs route --from 2000
  --count 300`: once as usual (empty road), once with a `matchRider: true` command flag that leaves `riders` visible
  and puts a default-look rider in the lane at the frame's distance (add the flag to `filmRun.js` in this step;
  dev-only). Play the empty one with the overlay drawing that rider (`rideVideo` dev query `?videoMatch=1`), shoot
  both on the Mac via remote shots, put them side by side. Tune `ShadowMaterial.opacity`, the overlay's exposure and
  light intensities until shadow darkness and rider brightness match; record the values in `overlay.js` with a
  comment. Commit `fix(client): Match the overlay's light and shadows to the recording`.
- [ ] **Step 2:** record all of Rolling Hills: `filmSend.mjs route --route rolling-hills --part-size 900` (18 parts,
  15595 frames); join; `ffprobe` → 1280×720, 30 fps, ≈ 519.8 s; `track.json` frames = 15595.
- [ ] **Step 3:** deploy as in Task 6 Step 3; `/api/info` → `videos.routes: ["rolling-hills"]`.
- [ ] **Step 4:** full checks (Docker commands in Global Constraints) → all PASS; push `feat/video-mode`; open the PR
  (assign RalfLeonFasler; title `feat: Ride Rolling Hills and see the island as a recorded video on weak devices`).
- [ ] **Step 5:** owner tests on the 3 GB tablet, phone and Mac: memory vs 2D map (≤ ~230 MB on the phone),
  no drift on a climb and a descent, shadows believable. Fix what they find in the owning task's files.
