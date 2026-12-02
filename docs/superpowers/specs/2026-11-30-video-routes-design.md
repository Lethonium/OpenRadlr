# Video routes — design

Date: 2026-11-30 · Status: agreed in discussion, prototype verified, awaiting spec review

## Goal

A route can be ridden through real footage of its road. The picture follows
the rider's distance: it stands when the rider stands, crawls on a steep
climb and runs at filming speed only when the rider is as fast as the camera
was. Two things carry the feature and are in the first version:

1. **Smooth motion at any speed.** Footage is filmed at 25–60 km/h; a rider
   often does a fifth of that. Showing source frames alone gives a slide show.
   In-between frames are synthesised from motion data baked into the video.
2. **The other riders are in the picture.** Riders and bots near me are drawn
   on the filmed road with the existing 3D rider models, at the right place
   and size.

A throwaway prototype (not in the repository) confirmed both in Chrome on a
90 s clip: every drawn frame was an in-between frame from 3 km/h to above
filming speed, a roadside post and an oncoming car stayed single and sharp
where a cross-fade doubled them, and riders stood on the road through a bend
with no per-video tuning.

## Decisions

| Question | Decision |
| --- | --- |
| Where it sits in the client | A third view mode, `video`, beside `3d` and `2d`; offered only on routes with a video |
| How the picture is decoded | WebCodecs `VideoDecoder`, fed by HTTP Range requests; no `<video>` element |
| Why not `<video>` | It skips frames near filming speed and has a minimum playback rate; interpolation needs every frame, by number |
| Slow motion | Optical flow baked offline into a strip beside the picture; the client warps the two neighbouring frames and blends them |
| Riders in the picture | The 3D view draws its riders over the video with a camera placed on the route at my distance |
| What links video and route | A table of `[distance_m, time_s]` in route distance, in the video's manifest |
| Where videos live | A media directory outside the repository, `OPENRADLR_MEDIA_DIR`, served at `/media/` |
| Route format | Optional `video: { manifest }` in the route file; `has_video` in `/api/info` |
| Protocol | No WebSocket change. `/api/route` and `/api/info` gain optional fields |
| Footage | The operator's own recordings. No footage is bundled |
| Route shape | Filmed loops only (the track ends within 200 m of its start), like every route |
| Out of scope | Riders hidden behind filmed objects, camera orientation from gyro data, point-to-point routes, turning off the route in video mode, video in the spin studio, the cockpit and the native apps' offline cache, uploading footage in the app |

## The baked video

One MP4 per route, H.264, no B-frames, a key frame at least every 30 frames,
no audio. Every frame holds the picture on the left and a **motion strip** on
the right, a quarter of the picture's width:

```
+---------------------------+------+
|                           | fdx  |   fdx, fdy: motion from this frame to the next
|          picture          | fdy  |   bdx, bdy: motion from this frame to the previous
|        (16:9, W×H)        | bdx  |
|                           | bdy  |   each tile W/4 × H/4, grey
+---------------------------+------+
```

- Motion is in fractions of the picture size, so it survives rescaling.
- A value `v` is coded as grey `0.5 + 0.5 · sign(v) · sqrt(|v| / max_flow)`.
  The square root keeps precision for small motion; `max_flow` is 0.08.
- Grey only: chroma is subsampled and its matrix differs between decoders.
- The first frame's backward tiles and the last frame's forward tiles are
  neutral grey.

Storing the motion with the frame means the two can never get out of step,
and the client needs no second download.

### In-between frames

For a target between frames A and B at phase `t` (0 at A, 1 at B), for each
output pixel `p`:

```
fa = forward(A,  p);  fa = forward(A,  p - t·fa)          # one refinement step
fb = backward(B, p);  fb = backward(B, p - (1-t)·fb)
colour = mix(A[p - t·fa], B[p - (1-t)·fb], t)
```

A source position outside the picture drops out of the mix. Each frame is
warped by its own flow, so edges that move differently in A and B do not tear
as they do with one shared flow field.

## The manifest

`<media>/<name>/video.json`, next to `video.mp4`:

```json
{
  "version": 1,
  "file": "video.mp4",
  "fps": 59.94,
  "picture": [1920, 1080],
  "frame": [2400, 1080],
  "max_flow": 0.08,
  "codec": "avc1.64002a",
  "description": "<avcC, base64>",
  "camera": { "height": 1.3, "fov_y": 58, "pitch": 0, "yaw": 0 },
  "points": [[0, 10.3], [4.0, 10.84], ...],
  "samples": [[2375, 117316, 1], [119691, 72190, 0], ...]
}
```

- `points`: `[distance_m, time_s]`, both increasing; distance is **route
  distance**, the same the server reports for riders. About one row per 5 m.
- `samples`: `[byte_offset, byte_size, key]` for each frame in order. Frame
  `i` is shown at `i / fps`. With it the client fetches a group of frames with
  one Range request and needs no MP4 parser.
- `camera`: where the filming camera sat relative to the road. `fov_y` is the
  vertical field of view of the 16:9 picture, in degrees.

The manifest is fetched once per ride, when video mode is first shown, and
revalidated each time, so a retuned camera shows on the next ride. For an
hour at 60 fps it is about 3 MB before compression.

## Server

- **Route file:** `RouteFile` gains
  `video: Option<RouteVideo>` with `RouteVideo { manifest: String }`, a path
  below `/media/`. Passed through to `/api/route` unchanged; the server never
  opens it. Today an unknown `video` key would be dropped silently.
- **`/api/info`:** `RouteSummary.has_video`, present when true.
- **Media directory:** `OPENRADLR_MEDIA_DIR` (unset: no `/media/`). Served by
  `ServeDir` under `/media/`, nested outside the compression layer: a
  compressed answer cannot be ranged, and video does not shrink.
  `Cache-Control: public, max-age=3600`.
- A manifest path with `..` or a leading `/` fails route loading.

## Client

### Modules

| Module | Role | Tested |
| --- | --- | --- |
| `route/videoTrack.js` | Manifest → `frameAt(distance)`: `{ index, phase }`, clamped; validates the manifest | node |
| `view/video/frameWindow.js` | Which frames to hold, when to restart, which group to fetch; no I/O | node |
| `view/video/frameSource.js` | Runs `frameWindow` against an injected decoder and `fetch`; uploads frames into slots | node, with fakes |
| `view/video/videoCamera.js` | Route + distance + lane + `camera` → eye, target and field of view for a canvas of any aspect | node |
| `view/video/videoPicture.js` | The shader: draws A/B/phase into the 3D view's context, cover-cropped | by screenshot |
| `view3d/view3d.js` | A backdrop mode: draw the picture instead of sky and world, then riders, shadows and labels | existing fakes |

`main.js` wires them, as the only composition root.

### Frames

- The target frame is `floor(time · fps)`, the phase its fraction.
- The source holds frames `target − 1 … target + 5` as textures, ten slots.
- It restarts decoding from the group's key frame when the target leaves the
  window (ride start, lap wrap, a rider moved by the server).
- It feeds the decoder only while its queue is short, so a slow device falls
  back to the nearest held frame without interpolation instead of queueing.
- Groups are fetched by Range, the next group ahead of time, five kept.

### Riders

- The 3D view already places every rider on its route in world coordinates.
  In video mode it skips the sky, terrain, scenery and weather, draws the
  picture as a backdrop and then the riders, their ground shadows and the name
  labels.
- The camera stands at my distance on the route, `camera.height` above the
  road, looking along the road's tangent with the manifest's pitch and yaw. My
  own rider is not drawn (the camera is my eyes).
- The picture is cover-cropped to the canvas. The camera's field of view is
  widened or narrowed by the same crop, so riders stay on the road at any
  window shape.
- Only riders up my road are drawn: ahead of me along the route (not in a
  straight line, which would reach another stretch of the loop), within 150 m,
  fading over the last 30 m. That also hides most cases where a rider would
  show through a filmed object.
- A rider round a corner (the road there turned more than 60° from the
  camera's direction) is left out, fading from 40°: something filmed would
  hide them, and their place is least certain there.
- Where the footage does not cover the lap, the 3D world is drawn for that
  stretch, and riders on it are not drawn over the footage.

### Choosing the mode

- `viewControls` offers `video` when the route has one and the browser has
  `VideoDecoder` and WebGL 2. The in-ride toggle cycles through the offered
  modes.
- The start menu marks routes with video. A ride on such a route starts in
  video mode unless the rider last chose another.
- Off my route (after a turn), parked in a workout, or when the manifest fails
  to load, the view falls back to 3D and says so once.
- The service worker does not cache `/media/`.

## Tools

- `tools/video-bake.py` (Python, OpenCV, ffmpeg): footage → baked MP4 and a
  frame index. The only non-Node tool; optical flow needs it.
- `tools/video-route.mjs` (Node): a GPX track recorded with the footage, the
  video's start time in the track and the frame index → the route file (through
  the existing `gpxImport.js`) and the manifest. Each GPS fix is projected onto
  the finished route, so the table is in route distance and stays increasing.
  The table-building is a pure function in `client/public/js/route/` with
  tests.

Both are documented in `docs/video-routes.md` with a worked example.

## Limits, stated to the operator

- Fast objects close to the camera can smear in in-between frames.
- Riders are never hidden behind filmed objects.
- Riders drift off the road where the GPS track is poor.
- A baked hour at 1080p60 is in the order of 10 GB. 1080p30 halves that and
  interpolation covers the missing frames.
- Browsers without WebCodecs do not get the mode.

## Testing

- Unit tests for every pure module, written first.
- Server: route file round trip with `video`, `has_video` in the summary,
  a Range request on `/media/` answered with 206 and not compressed, a bad
  manifest path rejected.
- End to end by hand: `make dev` with a media directory, screenshots in video
  mode at a slow and a fast speed (system Chrome, since Playwright's Chromium
  has no H.264).
