# Video mode: the menu island and one route as pre-rendered video (design)

Issue #174. First version: one route (Rolling Hills), recorded on the owner's MacBook at Ultra, streamed from the dev
server, ridden on the owner's devices. Before it, as the first and simplest use of the same recorder: the start
menu's drone orbit over the island as a looping video, for devices that show no island today.

## Intent

The weakest devices should still get a beautiful ride. Instead of building the world on the device, the route is
rendered once on a strong machine, saved as a video, and the device plays it at the rider's speed. Everything
interactive (my rider, other riders, lemons, arches) is drawn live on top of it.

The longer-term point (owner's words): because the video is rendered ahead of time, it never has to run in real
time. Later, a special "film" level can go far beyond Ultra (more detail, supersampling, motion blur, eventually a
slow renderer), and every device streams the result. The recorder built here is the foundation for that: it renders
frame by frame, so frame rate does not matter.

## Goals

- **Menu island video (first).** The start menu's drone orbit over the island, recorded at Ultra on the Mac as one
  full circle that loops, shown as the menu's background on devices that get no 3D island today (`menuUses3d`
  false: Low, the 2D views, no WebGL 2). Nothing changes on devices that show the live island. No flight to the
  route on picking it: the orbit just keeps turning.
- A recorder that renders Rolling Hills (7.8 km loop) frame by frame on the Mac at Ultra, summer day, with a
  frame every 0.5 m. It saves the camera for every frame and the light (sun direction and colours) used.
- The video served from the dev server with range requests (streaming, seeking), so it plays on the owner's devices
  at dev.openradlr.com.
- A **Video** choice in the ride's View menu, offered only on a route that has a video. It plays the video in step
  with my distance and speed. A small 3D layer on top draws my rider, other riders, lemons and arches. Their shadows
  fall on the road from the recording's sun, so they look like they belong to the world.
- The memory readout from #173 works in video mode, so the owner can compare it with 2D and 3D Low on the 3 GB tablet.

## Non-goals (for this version)

- Other routes, seasons, times of day, weather. One look: summer day. In the menu video the season picker does not
  change the island (one summer video).
- The menu video on phones and tablets that show the live island (option B, declined for now: it would need a
  video per season).
- The "film" level beyond Ultra. The recorder only leaves room for it (render scale is a setting).
- Riders hidden behind trees or houses (would need a depth video). Accepted; on a road it rarely shows.
- Junction turns onto another route, CDN hosting, offline caching, versioning videos against world changes.
- Self-hosters: nothing changes for them unless they set the new video directory.

## Anti-goals

- Riders that look pasted on: no shadows, shadows pointing the wrong way, or much lighter or darker than the world's
  shadows. The owner named this as the thing that has to be believable.
- My rider sliding forwards or backwards against the picture (the camera and my rider out of step).
- Jerky playback on slow climbs at the bit rates we serve.
- Video mode becoming heavier than 2D on the weak device it is for.

## Approaches considered (overlay)

- **A. A small 3D layer over the video (picked by the owner).** A see-through WebGL canvas over a `<video>`, drawn
  with the recorded camera of the frame on screen. Only riders, lemons and arches, plus an invisible road strip that
  only catches their shadows, lit with the recording's sun. Real shadow shapes and perspective. Costs one WebGL
  context and the rider models, still far below 3D Low (no world plan, terrain, plants).
- B. 2D sprites with blob shadows. Cheapest, but the 2D sprites are drawn for the top-down map, not a view from
  behind, and dark ovals are exactly the unbelievable shadows the owner ruled out.
- C. Riders baked into the video: impossible, they move live.

## Design

### 0. Menu island video

- Recorded with the same frame-by-frame recorder (section 1), but the camera is the menu camera's orbit
  (`MenuCamera`, `MENU_CAMERA.orbitRate` 0.025 rad/s: one circle ≈ 251 s ≈ 7,540 frames at 30 fps), with the
  intro, flights and route following off. World at Ultra, Day preset, summer, no riders.
- Frame: wide, 1920×1080 output (drawn at 2× and scaled down), the island centred. On screen it fills the menu
  like `object-fit: cover`; `object-position` follows the menu stage's offset (`stageOffset`) as the live view's
  `viewOffset` does, as far as cropping allows.
- Loop: the camera closes the circle by construction; clouds and sea do not. The last second crossfades into
  the first (in the recording, so the file itself loops cleanly), and the `<video>` plays with `loop`.
- Size: a slow orbit compresses well; aim at ~2 Mbps (≈ 60 MB for the circle). Streamed with range requests, so a
  phone only fetches what it shows. `preload="metadata"`, muted, `playsinline`, autoplay. With data saver on, or
  when the video can't play: a still picture (one frame of the recording, as an image) or today's plain menu.
- Stored as `<video dir>/menu/island.mp4` (+ `island.jpg`); `/api/info` says whether the menu video exists.
- Memory readout as in the ride, so the owner can see it costs next to nothing on the 3 GB tablet.

### 1. Recorder (on the Mac, through the bench relay)

- A new remote-shot step, or a mode next to `shot`, driven from the dev machine through the bench relay
  (`docs/performance-bench.md` "Remote shots"; `client/public/js/bench/shots.js`). It builds the world like
  `bench.js` does: View3D with the route from `/api/route`, no game server needed.
- For frame `i`: distance `d = i × 0.5 m`, game time `t = i / 30 s` (wind, clouds and animals move as they would at
  15 m/s). The camera is the chase camera on the riding line in the default lane, placed for a rider at `d`.
  That rider is **not drawn** (the road is empty in the video). The camera is the chase camera's *ideal* pose: no
  sideways smoothing, no speed lean, no effort rock, in the route's middle lane (lane index `floor(lanes / 2)`; my
  call). The overlay uses the same pose function, so the recorded camera and my rider agree exactly.
  Time mode fixed to the **Day** preset (not Auto), so the sun does not move during the recording and one `light`
  object in `track.json` is enough. No other riders, no lemons, no arches, no labels,
  no HUD. Dynamic resolution off; the frame is drawn completely before it is grabbed. Weather off, summer, day preset.
- Render scale: the world is drawn at 2× the output size (2560×1440) and scaled down to 1280×720 (smoother edges).
  A setting, so the film level can raise it.
- Encoding on the Mac with WebCodecs `VideoEncoder`: H.264, 1280×720, 30 fps, a keyframe every 30 frames (seeking
  and rate correction stay cheap), ~4 Mbps. Frames go in at fixed timestamps, so nothing is dropped however slow a
  frame is.
- Work in parts: one command records a range of frames (e.g. 900 = 450 m) and posts the encoded chunks (raw H.264)
  plus the camera rows back to the relay. The relay stores each part on disk. A part that fails is recorded again; a
  reload loses at most one part. The tab must stay in front (a hidden tab's frames are throttled).
- If WebCodecs H.264 encoding turns out unavailable or unreliable in the Mac's browser (Chrome on Apple silicon has
  it, so not expected), fall back to posting JPEG frames to the relay and encoding with ffmpeg on the dev machine
  (my call: acceptable, only slower to transfer).
- On the dev machine, a script joins the parts with ffmpeg (`-c copy`, no re-encode) into one MP4 with `faststart`,
  and writes the camera track as JSON next to it.

### 2. What is stored for a route

`<video dir>/rolling-hills/` holds:

- `video.mp4`: H.264 720p, 30 fps, about 15,600 frames, ~8.7 min, roughly 250 MB.
- `track.json`: `{route, version, metresPerFrame: 0.5, fps: 30, lane, width, height, light: {sun, sunColor,
  sunIntensity, hemisphere colours, shadowStrength}, frames: [[eye(3), target(3), up(3), fovY], ...]}`. Numbers
  rounded to cm / 1e-4. Around 2 MB raw, much less compressed; if too big, store every 5th frame and interpolate.

### 3. Serving

- New server setting `OPENRADLR_VIDEO_DIR`. When set, `/video/*` serves that directory with `ServeDir` (range
  requests are built in). Videos stay out of the repo.
- `/api/info` lists the routes that have a video, so the client knows when to offer the Video view.
- The compression layer must not compress `video/mp4` (it would break range requests and gains nothing).
  `track.json` should still be compressed.
- On the dev machine: the videos live in `~/.cache/openradlr/videos/`; the dev server for this branch runs with
  that directory. How it is put on dev.openradlr.com (the 8080 server, or a second port with a Caddy route like the
  old-world cookie) is decided when deploying; see Shared checkout in memory notes.

### 4. Playback tied to my speed

- The video's time for distance `d` is `d / 0.5 / 30` seconds. Base rate: `speed / 15 m/s` (36 km/h ≈ 0.67×).
- Play continuously and steer `playbackRate`; never seek per frame. Each tick: rate = base rate + a small correction
  towards where the video should be. Seek only when it is more than about 2 s off (a join, a jump, the loop's end).
- Below the browser's minimum rate (Chrome 0.0625×, about 3.4 km/h) pause; stopped is paused.
- The loop: video and overlay work with my distance modulo the route length. At the end, seek to the start; the
  world (clouds, animals) does not match across the seam and a short hitch is accepted for now. Riders and shadows
  don't jump, because they are placed by distance modulo length on both sides of the seam.

### 5. Overlay (approach A)

- A transparent WebGL canvas over the `<video>`, same size and aspect (letterboxed together).
- Drawn on `requestVideoFrameCallback`: the frame's `mediaTime` gives the frame index, which gives the camera from
  `track.json`. The overlay always matches the picture on screen, not the game's clock.
- **My rider** is drawn at the shown frame's distance (in my lane), not at my true distance. So my rider never
  slides against the picture. Other riders are drawn at their own distance plus (shown − true) of mine, so gaps
  between us stay right.
- Riders, lemons and arches come from the existing layers (`riderLayer`, `lemonLayer`, `archLayer`) in a scene of
  their own. Quality: Low's settings, except riders get their full look within a short reach (e.g. 60 m, a few
  riders), since riders are all that is drawn (my call; tuned on the tablet). Only those layers and the engine are
  built, none of the world's scenery.
- **Shadows:** one directional light from the recorded sun direction, with a small shadow map that follows my rider
  (riders near the camera only). A strip of road around the camera, built from the route geometry (with the road's
  height and slope), uses a shadow-only material: invisible, only darkened where a shadow falls. Shadow darkness and
  light colours come from `track.json`, so they match the recording.
- **Matching the look:** the same tone mapping and colour grade as the world where it is cheap (no SSAO, bloom or
  depth of field on the overlay). Check it with a match test: record one short clip **with** a rider in the world,
  and the same clip empty with the overlay drawing that rider; compare them side by side, and tune shadow opacity
  and rider brightness until they look the same.
- Labels (names over riders) as in 3D, projected with the same camera.

- `/video/*` is public like the client's static files: no login, same origin, so no CORS.

### 6. In the ride

- The View menu offers **Video** when `/api/info` says the ride's route has one. Picking it builds no 3D world and
  no 2D map; it loads the overlay layer and the video.
- If the video can't load or play, or I leave the route (junction turn), the ride falls back to the 2D map with a
  short note.
- The frame rate and memory readout (#173) work in video mode, including the GPU memory of the overlay canvas.

## How we judge it (my call)

- Memory in video mode at or below the 2D map on the same device (#173 readout: ~230 MB total on the phone).
- On the device: no visible drift of my rider against the road, smooth on a slow climb and a fast descent,
  shadows that read as part of the world in the match test. Judged by the owner on the 3 GB tablet, phone and Mac.
- Dev server only: the production Deployment (nginx, Docker) gets no `/video` route in this version.

## Constraints

- Plain ES modules, no build step, no new client dependencies (WebCodecs and ffmpeg cover encoding and muxing).
- Pure, injected logic tested in node (CONTRIBUTING.md): frame ↔ distance, rate steering, track lookup and
  interpolation, the shown-distance offset for riders, the part plan of the recorder, `/api/info` listing, the
  server's video route and its non-compression.
- UI text in `js/i18n/en.js` and `de.js`.
- Judge looks and smoothness on the owner's devices, not in headless Chromium here (no GPU).

## Order of work (one PR, ordered commits)

1. Server: `OPENRADLR_VIDEO_DIR`, `/video/*` with ranges and no compression, routes with a video in `/api/info`.
2. Recorder: deterministic frame stepping, camera and light export, WebCodecs encoding in parts, relay storage,
   ffmpeg join script. Record the menu orbit on the Mac first.
3. Menu island video on devices without the live island; deploy to dev.openradlr.com, the owner checks it.
4. Record Rolling Hills on the Mac.
5. Playback: the Video view, speed-tied playback, fallback to 2D.
6. Overlay: riders, lemons, arches, labels, shadows; the match test and tuning.
7. Deploy to dev.openradlr.com; the owner tests on the 3 GB tablet, the phone and the Mac.

## Left to the builder

- Exact bit rate, keyframe interval, and how the encoded parts travel (base64 in the report like `record`, or a
  binary upload endpoint on the relay if the reports get too big).
- How the recorder hides my rider and every interactive layer (layer switches as in `setHiddenLayers`, or render
  with no riders and place the chase camera from the riding line directly).
- The size of the overlay's shadow map and road strip.
- Whether `track.json` stores every frame or every n-th.

## Round 2 (after the owner's first device test, 2026-12-04)

What the first test showed: the menu video and the Video view work, with shadows. Fixed already: my rider didn't
pedal (cadence), bots past 60 m weren't drawn (reach now 300 m as Low), Video is in the top bar's View menu.
Lemons work (one per ~1.5 km, none passed yet). Open points, decided with the owner:

1. **Boards: drawn live over the video (option A, owner's pick).** The recording showed blank cream boards (the
   recorder painted no posters). The next recording hides the `boards` layer; the overlay draws the board frames
   and posters like 3D (`boardLayer`, `paintBoardPosters`: language, daily pick, my uploads, goal boards). Board
   placements go into `track.json` (from `world.scene.boards`, as arches are). No profile notice needed.
2. **Compression artifacts:** visible at 720p / 4 Mbit/s (grass). Higher bit rates in the next recording.
3. **Quality setting (owner's idea):** record once at the top quality, the dev machine transcodes it to
   720p / 1080p (/ 4K later) with identical frames, so one `track.json` serves all. A "Video quality" row in the
   View menu while in Video: Auto (by screen size; 720p with data saver), 720p, 1080p (4K later). Switching keeps
   the spot. `/api/info` lists the qualities per route. *Proposed: 720p + 1080p now, 4K later as an overnight
   recording; owner hasn't confirmed the 4K timing yet.* 4K parts exceed the relay's 32 MB body limit: make
   `MAX_BODY` a setting and restart `bench-relay` when 4K comes.
4. **Stutter when slow (owner found it below ~20 km/h):** a frame every 0.5 m shows only speed/0.5 distinct frames
   a second (7 km/h → 4). Fix: far more frames, and **spaced by the climb (owner's idea)**: the same total as one
   every 12.5 cm over the lap (Rolling Hills ≈ 62,400 frames), but denser where riders are slow (uphill) and
   sparser where they are fast (downhill). Spacing at distance d ∝ expected speed at the grade there (e.g. a
   ~200 W rider from the sim's physics), so every spot gets about the same number of distinct frames per second at
   its typical speed; clamped (e.g. 4–50 cm), then scaled so the frames add up to the budget. The file plays at
   60 fps.
   - `track.json` then stores each frame's distance (`frames[i] = [d, eye3, target3]`); `metresPerFrame` goes.
   - Playback maps distance → frame by binary search over those distances, and video time = frame / fps; the
     rate is `speed / (local spacing × fps)`; `shownDistance` reads the frame's stored distance.
   - At high speed the browser drops frames it can't show (fine).
5. **Clouds, wind, animals:** each frame is drawn at a world time tied to its distance (today frame i at i/30 s,
   as if riding 54 km/h), so they move in slow motion when slow and freeze when stopped. Next recording ties the
   world's time to a calm pace (~25 km/h) so their motion looks natural at normal speeds. Drawing clouds live
   over the video was rejected: horizon clouds would cover hills.
6. **No bots in the recording** (confirmed): the bench has no game server; the camera's own rider, lemons,
   spectators, highlights and weather are hidden. Animals and arches are in the video.

Next session: plan these as tasks (playback by stored distances + steering, recorder with graded spacing and
calm time, boards hidden + overlay boards, transcode ladder + quality setting + `/api/info`), then one
re-recording of Rolling Hills (720p + 1080p) and the menu stays as it is.

## Later: stitching streets and junction turns (owner's idea, 2026-12-04)

Record the network once instead of each route: every street between two junctions (once per direction it is ridden)
and every turn through a junction as its own clip, each with its own track. A route is then a playlist of clips, and
a turn away from my route at a junction plays that junction's turn clip, then the street I turned into, from where
the turn ends. Routes sharing streets share their recordings.

To work out when we build it:
- **Seamless joins:** play the clips back to back without a gap. Options are Media Source Extensions (append each
  clip's segments to one stream; each clip starts on a key frame) or two video elements handing over.
- **Camera at the seams:** the chase camera lags and leans, so a clip's last frame and the next clip's first frame
  must match. Record each clip with warm-up frames from the road before it, and end it with the same camera state
  the next clip starts with.
- **World time at the seams:** clouds and shadows are drawn at each frame's clock. A clip's clock must not depend on
  its route, or clouds jump at a join. Fix the clouds per clip, or keep the sky calm enough that a jump isn't seen.
- **Turns:** a junction with n roads has up to n·(n−1) turn clips. Record only the turns the network allows.

## Owner's notes during the re-recording (2026-12-04), for later

- **Video in the start menu's View picker:** the game menu's View only offers 3D, Map and Side. Video belongs there
  too, on routes with a recording.
- **Styled drop-downs (whole app):** the menus' drop-downs are the operating system's native ones. They should be
  styled like the rest of the app.
- **Settings expander padding:** on desktop and tablets the expandable settings section looks like it's missing its
  bottom padding.

## Later: real filmed routes (owner's question, 2026-12-04)

The player only needs each frame's distance along the route (`track.json`), so filmed rides fit it too:
- **Distance per frame** from the camera's GPS, matched to a route built from the same GPS track. Frames where the
  filmer stood still are dropped, so distances only rise.
- **Riders over real footage** need each frame's camera pose. Recordings store it; real footage would need it
  estimated (GPS plus heading and a fixed camera height, or worked out from the footage). A first version can play
  real videos without riders drawn over them, or with simple markers.
- **Frame spacing** is set by the filmer's speed (about 30 cm at 30 km/h and 30 fps), so slow climbs stutter
  unless the footage was ridden slowly there.
