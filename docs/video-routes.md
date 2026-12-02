# Video routes

A route can be ridden through real footage of its road. The picture follows
your distance: it stands when you stand, crawls on a climb and reaches filming
speed only when you ride as fast as the camera did. The riders near you are
drawn on the filmed road. The design is in
[ADR 0030](adr/0030-video-routes-decoded-by-the-client.md) and the
[spec](superpowers/specs/2026-11-30-video-routes-design.md).

No footage is bundled. You film it, bake it and put it in the server's media
directory.

## What you need

- **Footage** of a loop: the ride ends within 200 m of where it starts, like
  every route. Filmed facing forward from a bike or a car, with a steady
  camera. 16:9, 30 or 60 frames per second.
- **A GPX track recorded with it**, with a time on every point (a bike
  computer, a phone, or exported from an action camera's GPS).
- **When the video starts on the track's clock**, to about half a second.
- Python 3 with `numpy` and `opencv-python`, `ffmpeg` and Node for the tools.
- A browser with WebCodecs and WebGL 2 to ride it (current Chrome, Edge,
  Safari and Firefox). Others ride the route in 3D.

Filming advice: mount the camera level and looking straight ahead, at a known
height. Keep the lens clean and the exposure locked if you can. Ride or drive
smoothly; the slower you film, the less the picture has to be slowed down
later. Use footage you have the right to publish.

## 1. Bake the footage

```
python3 tools/video-bake.py ride.mp4 --out media/valley [--height 1080] [--start s] [--duration s] [--crf 22]
```

This writes `media/valley/video.mp4` and `media/valley/frames.json`. The baked
video is a quarter wider than the footage: beside every picture lies a grey
strip with the motion to the next and to the previous frame (optical flow).
The client uses it to draw frames that were never filmed, which is what keeps
the picture smooth far below filming speed.

Baking runs at roughly real time for 720p and slower for 1080p. An hour of
1080p60 comes out in the order of 10 GB; `--height 720`, 30 fps footage or a
higher `--crf` make it smaller. A plain MP4 does not play as a video route: it
has no motion strip, and the client needs the frame index in `frames.json`.

## 2. Make the route and the manifest

```
node tools/video-route.mjs ride.gpx --id valley --name "Valley Loop" \
  --media media --video valley --video-start 2026-07-01T10:00:05Z \
  [--camera-height 1.3] [--fov 58] [--pitch 0] [--yaw 0] [--lateral 0] \
  [--description text] [--lanes 2] --out routes/valley.json
```

This builds the route from the track exactly as
[`gpx-route.mjs`](routes.md#converting-a-gpx) does, adds
`"video": { "manifest": "valley/video.json" }` to it, and writes the manifest
`media/valley/video.json`: the frame index plus a table of route distance to
video time, one row about every 5 m. Each GPS fix is placed on the finished
route, so the table uses the same distances the riders have.

`--video-start` is the time of the video's first frame on the track's clock;
`--offset s` gives it as seconds after the track's first point instead. The
report on stderr shows which part of the lap the footage covers and the
average filming speed. A new bundled route also needs its
`route.<id>.description` in both dictionaries (see CONTRIBUTING.md).

### The camera values

The riders are drawn with a camera standing on the route where the filming
camera was, so they land on the filmed road:

| Option | Meaning | Default |
| --- | --- | --- |
| `--camera-height` | lens above the road, metres | 1.3 |
| `--fov` | vertical field of view of the 16:9 picture, degrees | 58 |
| `--pitch` | camera tilted up (+) or down (−), degrees | 0 |
| `--yaw` | camera turned right (+) or left (−), degrees | 0 |
| `--lateral` | camera right (+) or left (−) of the GPS line, metres | 0 |

If riders float above the road or sink into it, correct the height or the
pitch; if they are too large or small for their distance, the field of view;
if they ride beside the road on a straight, the yaw or the lateral offset. The
values are plain JSON in `video.json` under `camera`: edit and reload.

## 3. Serve it

The server serves the media directory at `/media/` with byte ranges:

- Docker: `media/` beside `docker-compose.yml` is mounted read-only.
- `make dev`: set `OPENRADLR_MEDIA_DIR=../media` in `.env.dev`.

Restart the server so it loads the new route. The start menu marks the route
with *Video*, and the ride opens in the video view unless you chose 3D or 2D
before. `V`, the View button and the menu switch between the views.

## Limits

- Fast things close to the camera (an overtaking car, a post at the kerb) can
  smear in the in-between frames.
- Riders are never hidden behind filmed things: one behind a parked van still
  shows. To keep that rare, only riders up to 150 m ahead along the road are
  drawn, and none round a corner.
- Riders sit as well on the road as the GPS track does. Under trees or between
  houses they can drift sideways.
- Where the footage does not cover the lap, the 3D world is shown for that
  stretch.
- After a turn off the route, in a workout and in the spin studio the 3D
  world is shown.
- The cockpit page, the native apps' offline cache and the service worker do
  not keep footage: it is streamed.
