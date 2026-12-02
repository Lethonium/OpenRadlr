# 30. Video routes are decoded and interpolated by the client

Date: 2026-11-30 · Status: proposed

## Context

Riding through real footage of a road is what several commercial trainers
offer. The footage is filmed from a car or a bike at 25–60 km/h, and the rider
moves at anything from a standstill to slightly faster than that. Two things
decide whether the mode is worth having: the picture must stay smooth far
below filming speed, and the other riders must be in it.

A prototype compared two ways to show the footage:

- **A `<video>` element with `playbackRate`.** Simple, but the browser decides
  which frames reach the page. Near filming speed it handed over only every
  second frame, and it has a minimum rate (1/16 in Chrome) below which the
  video must be paused and stepped by seeking.
- **WebCodecs.** The page fetches the encoded frames and decodes them itself.
  Every frame is available by number, at any speed including zero.

Smoothness needs frames that were never filmed. Computing optical flow in the
browser is too slow; shipping it as a second file doubles the requests and can
drift out of step with the picture.

## Decision

- **A video route is a route with a `video` manifest.** The server passes the
  reference through and serves the files from a media directory with Range
  support. It does not read video.
- **The client decodes with WebCodecs.** The manifest lists every frame's byte
  range, so the client needs no container parser.
- **Optical flow is baked into the video** as a grey strip beside the picture,
  forward and backward, computed offline. The client synthesises in-between
  frames in a fragment shader from the two neighbouring frames.
- **The video is a backdrop of the 3D view**, in the same WebGL context. The
  riders are the 3D view's own models, drawn with a camera placed on the route
  at the rider's distance.
- **Video and route share one distance.** The manifest maps route distance to
  video time; the simulation is untouched.

## Consequences

- No protocol change and no simulation change: a video route races, drafts
  and records like any other.
- One more mode in the view switch rather than a separate page; layouts, HUD
  and photos keep working because the picture lands in the same canvas.
- The mode needs WebCodecs and WebGL 2. Other browsers keep 3D and 2D.
- The baked file is a quarter wider than the footage and must be encoded
  without B-frames. Footage has to pass through the bake tool; a plain MP4 does
  not play.
- The bake tool is Python with OpenCV, the first tool here that is not Node.
- Riders are never hidden behind filmed objects, and their place on the road
  is as good as the GPS track. Both are accepted for now.
- Footage is large and belongs to whoever filmed it. None is bundled; the
  media directory is a deployment concern (a volume in Docker).
