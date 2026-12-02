# Video routes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A route with baked footage is ridden in a third view mode, `video`: the picture follows the rider's distance, stays smooth at any speed and shows the other riders on the filmed road.

**Architecture:** The server passes a `video` reference through the route file and serves a media directory with Range support. The client fetches frames by byte range, decodes them with WebCodecs, synthesises in-between frames in a shader from optical flow baked into the video, and draws the result as a backdrop of the existing 3D view, whose riders are drawn on top with a camera on the route.

**Tech Stack:** Rust (axum, tower-http, serde) server crate `openradlr-server`. Plain ES modules client with no build step, tests in plain `node --test`. Python 3 with OpenCV and ffmpeg for the bake tool only.

**Spec:** `docs/superpowers/specs/2026-11-30-video-routes-design.md` (read it with this plan). **ADR:** `docs/adr/0030-video-routes-decoded-by-the-client.md`.

## Global Constraints

- No WebSocket protocol change; `PROTOCOL_VERSION` stays.
- Route file: `video: { manifest: "<path below /media/>" }`, optional. `/api/info` routes: `has_video`, present when true.
- Media: `OPENRADLR_MEDIA_DIR`, served at `/media/`, never compressed, `Cache-Control: public, max-age=3600`.
- Manifest version 1 as in the spec: `fps`, `picture`, `frame`, `max_flow`, `codec`, `description`, `camera`, `points`, `samples`.
- Frame `i` is shown at `i / fps`. Held window: `target − 1 … target + 5`, ten slots.
- View mode id: `video`. Stored under the existing `openride.view` key.
- All UI text in `client/public/js/i18n/en.js` and `de.js` under `view.*` and `video.*`.
- Tests are written first, one reason to fail per test, no sleeps; decoder, `fetch` and GL are injected.
- No footage, baked video or manifest of third-party footage is committed.
- Don't edit `CHANGELOG.md`.
- Gate: `make check`.

## Review Focus

1. **Lap wrap and jumps.** The target frame jumps from the last frame to the first. Decoding must restart from a key frame and the picture must not show a stale frame from the other end. *Pinned in Task 4.*
2. **A slow decoder.** The source must never queue unboundedly; it shows the nearest held frame. *Pinned in Task 4 and Task 5.*
3. **Window shapes.** On a 4:3 or a 21:9 canvas the riders must still stand on the road. *Pinned in Task 6 (crop and field of view agree).*
4. **A broken or missing manifest.** The ride stays in 3D and says so once. *Pinned in Task 3 (validation) and Task 9.*
5. **Range requests through the whole stack.** `/media/` answers 206 uncompressed even when the client accepts gzip. *Pinned in Task 2.*

---

### Task 1: `video` in the route file and `has_video` in the summary (server)

**Files:** `server/crates/server/src/route_file.rs`, `server/crates/server/src/http.rs`, `docs/routes.md`, `docs/protocol.md` (HTTP table).

- [ ] Test: a route file with `video.manifest` round-trips through `RouteFile`.
- [ ] Test: a manifest path with `..`, a leading `/` or a scheme fails loading with a clear error.
- [ ] Test: `RouteSummary` has `has_video: true` for such a route and omits the field otherwise.
- [ ] Implement `RouteVideo { manifest: String }`, validation in the route file's existing validation, the summary flag.
- [ ] Document the field.

### Task 2: The media directory (server)

**Files:** `server/crates/server/src/config.rs`, `server/crates/server/src/http.rs`, `server/crates/server/src/app.rs`, `.env.example`, `.env.dev.example`, `docker-compose.yml`, `docs/deploy.md`.

- [ ] Test: `OPENRADLR_MEDIA_DIR` is read; empty means none.
- [ ] Test (router): `GET /media/x.bin` with `Range: bytes=2-5` and `Accept-Encoding: gzip` answers 206, the four bytes, no `Content-Encoding`.
- [ ] Test: without a media directory `/media/x.bin` is 404 (or the static fallback's answer).
- [ ] Implement: `nest_service("/media", ServeDir)` added after the compression layer is applied to the rest.
- [ ] Docker: a `media` volume mounted read-only; documented.

### Task 3: `VideoTrack` (client)

**Files:** create `client/public/js/route/videoTrack.js`, `client/test/videoTrack.test.js`.

**Interface:** `new VideoTrack(manifest)` throws on a manifest that is not version 1, has fewer than two points, non-increasing points or no samples. `timeAt(distance)`, `frameAt(distance) → { index, phase }` clamped to the first and last frame, `frameCount`, `fps`, `camera` with defaults.

- [ ] Tests for interpolation between points, clamping at both ends, phase, validation errors, camera defaults.
- [ ] Implement.

### Task 4: `frameWindow` (client)

**Files:** create `client/public/js/view/video/frameWindow.js`, `client/test/frameWindow.test.js`.

**Interface:** `groupOf(keys, index) → { start, end }`; `new FrameWindow(samples, { behind = 1, ahead = 5, slots = 10 })` with `plan(target, { next, queued }) → { restartAt | null, feedUpTo, groups: [{ start, end, from, to }] }`, `slotFor(index, target, heldIndices) → slot | null`, `bracket(index, held) → { a, b, interpolate }`.

- [ ] Tests: first call restarts at the group's key frame; steady advance never restarts; a jump back (lap wrap) and a jump far ahead restart; nothing is fed past `target + ahead` or while `queued ≥ 4`; the slot farthest from the target is reused; `bracket` falls back to the nearest held frame.
- [ ] Implement.

### Task 5: `FrameSource` (client)

**Files:** create `client/public/js/view/video/frameSource.js`, `client/test/frameSource.test.js`.

**Interface:** `new FrameSource({ track, url, createDecoder, fetchRange, upload })`; `update(index)` pumps; `frames(index) → { a, b, t-ready }`; `dispose()`. `createDecoder({ output, error })` returns `{ configure, decode, reset, close, decodeQueueSize }`; `upload(slot, frame)`; `fetchRange(url, from, to) → Promise<Uint8Array>`.

- [ ] Tests with a fake decoder that outputs on demand: frames land in slots, frames before the window are closed without upload, every frame is closed, a failed fetch is retried on the next update, a restart resets the decoder, decoder errors surface through `onError` once.
- [ ] Implement, plus the production adapters (`VideoDecoder`, `fetch` with `Range`).

### Task 6: `videoCamera` (client)

**Files:** create `client/public/js/view/video/videoCamera.js`, `client/test/videoCamera.test.js`.

**Interface:** `coverCrop(pictureAspect, canvasAspect) → { scaleX, scaleY }`; `videoCameraPose(route, distance, lane, camera, canvasAspect) → { eye, target, fovY }` in the 3D view's world coordinates (reuse `riderPosition` from `view3d/world.js`).

- [ ] Tests: on a straight flat road the eye is `height` above the road and looks down it; pitch and yaw turn the target; on a wider canvas the vertical field of view narrows by the crop, on a taller one it is unchanged and the sides are cut.
- [ ] Implement.

### Task 7: `videoPicture` (client)

**Files:** create `client/public/js/view/video/videoPicture.js`.

- [ ] The shader from the spec, drawing into a given `WebGL2RenderingContext`: `draw({ a, b, t, interpolate, crop })`. Creates and owns the slot textures; `upload(slot, frame)` is what `FrameSource` is given.
- [ ] Restores the GL state the mesh renderer expects (program, active texture, depth).

### Task 8: Backdrop mode in the 3D view (client)

**Files:** `client/public/js/view3d/view3d.js`, `client/public/js/view3d/renderer.js`, `client/test/view3d*.test.js`.

- [ ] Test (fake renderer): with a backdrop, `render` draws no world, sky, weather or my own rider; it draws the other riders and their shadows; riders beyond 150 m are skipped, those in the last 30 m fade.
- [ ] `Renderer.beginOver({ viewProjection, camera, … })`: clears depth only and sets the shared uniforms.
- [ ] `View3D.setBackdrop({ draw, pose } | null)`; `render` branches early.

### Task 9: Wiring, mode switch and fallbacks (client)

**Files:** `client/public/js/main.js`, `client/public/js/view/viewControls.js`, `client/public/js/view/workoutStudioView.js`, `client/public/js/view/startMenu.js`, `client/public/index.html`, `client/public/styles.css`, `client/public/sw.js`, `client/public/js/i18n/en.js`, `de.js`, tests beside each.

- [ ] Test: `viewControls({ studio, video })` offers `video` only when `video` is true.
- [ ] Test: the starting view mode is `video` on a video route unless the rider chose another; never `video` without support.
- [ ] Test: the route card shows the video mark from `has_video`.
- [ ] Test: the service worker's `isLive` covers `/media/`.
- [ ] `setViewMode("video")`: loads the manifest once, builds `VideoTrack`, `FrameSource`, `VideoPicture`, sets the backdrop; on failure falls back to 3D with one toast.
- [ ] `frame()`: in video mode `source.update(track.frameAt(me.distance).index)`, then `view3d.render`. Off my route or parked: 3D.
- [ ] The toggle key cycles the offered modes.

### Task 10: Tools and documentation

**Files:** create `tools/video-bake.py`, `tools/video-route.mjs`, `client/public/js/route/videoPoints.js`, `client/test/videoPoints.test.js`, `docs/video-routes.md`; modify `README.md` (feature list), `docs/architecture.md`.

- [ ] Test: `videoPoints(fixes, route, videoStartS)` projects fixes onto the route, keeps distance increasing, drops fixes before the video starts.
- [ ] `video-bake.py`: footage → baked MP4 and frame index (from the prototype).
- [ ] `video-route.mjs`: GPX + frame index → route file and manifest.
- [ ] `docs/video-routes.md`: filming advice, the two commands, the camera values, the limits.

### Task 11: Verification

- [ ] `make check`.
- [ ] `make dev` with a media directory; screenshots in video mode at 8 and 45 km/h and on a narrow window with system Chrome.
