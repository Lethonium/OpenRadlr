# Performance bench

`/bench.html` measures what a device holds in the 3D world, the same way every time, so two runs (two devices,
two builds, before and after a change) can be compared. Design: [spec](superpowers/specs/2026-11-29-performance-bench-design.md).

## Running it

Open `https://<server>/bench.html` in the device's browser (Chrome on Android, Safari or Chrome on a Mac) and
start one of four runs:

- **Levels** (about a minute per level): the levels *from* one *up to* another (Medium to High by default). A level
  whose median frame misses 60 fps, or that crashes or never gets ready, skips the levels above it.
- **Effects** (about 8 minutes): the level picked under *at* (Medium by default) as it is, then once with each effect
  it draws switched off, then once with half its pixels. Half the pixels tells fill rate from the rest: a device whose
  frames barely change is held back by its CPU or by geometry, not by pixels.
- **Scenery** (about 13 minutes): that level once without each kind of scenery (grass, 3D trees, far trees, crops,
  roadside plants, orchards and vines, field edges and scrub, towns, farms, landmarks and islets, animals and props,
  clouds). The world scene builds a left-out layer as an empty stand-in, so neither its drawing nor its per-frame
  work is paid for.
- **The Bay** (about two minutes per level, most of it loading): the bay's own engine past its four heaviest places,
  at the bay's own levels: a computer from medium to ultra (the islands have no Low), a phone or tablet the one
  drawing made for it ("mobile"). The levels above one that is out of reach are skipped.
  At the end of each level the rider passes the pine climb once more while the land north of the bay is taken away and
  made anew. That is what crossing into another part of the island costs. It has its own line in the report, `loading`,
  with the time the land took, the longest frame and the stutters, and does not count towards the level's numbers.
  With `?route=the-climb` the same run measures the mountain island: the village square, the road around the mountain, the
  hairpins, the summit and the way down. It ends with the village taken away and made anew while the rider comes down to it.
  With `?route=over-the-bridge` it measures the olive terraces, the high bridge, the ridge, the coast path and the way down
  to the port, which is taken away and made anew at the end.
  With `?route=forest-round` it measures the north coast, the eastern headland, the quarry, the pebble cove and the neck of
  Forest Island, with `?route=beach-round` the dunes, the lighthouse, the salt pans, the ridge and the south coast of
  Beach Island, with `?route=island-hopping` the high bridge, the bay, the timber bridge and the gorge in one ride.

Medium is the floor of the look (Low does not look like the game), so the effects and scenery runs measure at
Medium: what Medium has to give up, and what it can keep, on each device.

Then:

- keep the page in front and the screen on (the page asks for a wake lock where the browser has one);
- plug the phone or tablet in, close other apps, let a hot device cool down first: a throttled GPU measures
  slower than a cool one;
- do not touch the screen: tapping the status line in the corner stops the run, and the report then shows the
  variants measured so far (a device that breaks on High still reports Low and Medium).

`?route=<id>` benches another route than the server's default. The report stays on the device (the start page
shows the last one) until the next run.

**Copy report** puts the text report on the clipboard, to paste into a chat or an issue. **Save JSON** saves
everything, every frame of every stretch.

Numbers from a machine without a GPU (the dev server, Playwright, SwiftShader) say nothing about any device; they
only show the bench runs.

## Remote runs

The dev machine can start runs on a device and get the reports back, with nobody at the device:

1. On the dev machine, the relay runs next to the dev server (a container, restarted with Docker):
   `docker run -d --name bench-relay --restart unless-stopped --network host -v $PWD/client:/app -v ~/.cache/openradlr:/root/.cache/openradlr -w /app node:22-alpine node benchRelay.mjs`
   (it listens on `172.17.0.1:8081`; the dev proxy routes `/bench-relay/` to it, behind its basic auth).
2. On the device, open `https://dev.openradlr.com/bench.html?remote=tablet` (any name) and leave it in front, plugged
   in. It says "waiting for a run".
3. From the dev machine:

   ```sh
   R=172.17.0.1:8081/bench-relay
   curl -s $R/devices                                   # who is waiting, and what each is running
   curl -s -X POST $R/command -d '{"device":"tablet","mode":"effects","ref":"low","query":"only=groundshade"}'
   curl -s "$R/result?id=<id>"                          # waits up to 25 s; ask again until it answers
   ```

   `mode` is `levels` (with `from`, `upTo`), `effects` or `scenery` (with `ref`), or `bay`; `query` is put on the page's URL
   (`only=…`, `route=…`, `lens=drone` to measure the start menu's drone view instead of the ride). The page reloads into that URL, runs, posts the report with its console's errors and
   warnings, and waits for the next. Reports are also kept in `~/.cache/openradlr/bench/<device>-<id>.txt` (and the
   frames as `.json`).

## Remote shots

The same relay lets a fast device render screenshots and clips of the 3D world for the landing page and promos
(software GL on the dev machine needs minutes per frame; a laptop with a GPU renders Ultra in real time). On the device,
open `https://dev.openradlr.com/?shot=mac` (any name) and leave it in front, awake and plugged in. Then queue a shot:

```sh
curl -s -X POST $R/command -d '{"device":"mac","mode":"shot","query":"at=4800",
  "storage":{"openride.quality":"ultra","openride.qualityAuto":"0","openride.camera":"drone","openride.time":"golden",
             "openradlr.look":{"kit":"road","bike":"road","primary":"#f2c200","secondary":"#15161a"}},
  "steps":[{"click":"#use-simulated"},{"click":"#join"},{"waitFor":"#world-wrap"},{"power":288},{"wait":9000},
           {"still":"hero"},{"record":"ride","seconds":5,"fps":30,"bitrate":16000000}]}'
```

The page writes `storage` (only those keys, put back afterwards), reloads into the query, runs the steps
(`click`, `fill`, `waitFor`, `waitHidden`, `wait`, `key`, `power`, `view` [kind, id], `still` name, `record` name with
`seconds`, `fps`, `bitrate`) and posts the files in its report: `~/.cache/openradlr/bench/<device>-<id>.json` holds
them base64 encoded under `files`. Stills and clips are the 3D canvas only, without the HUD. A shot answers the app's
questions with yes, so each join drops the unfinished ride the last shot left on the device.

## What it does

Each variant runs on a fresh page (the run is kept in `sessionStorage` and the page reloads in between): it builds
the ride's world for the route at that level (as a ride does, in the world worker), waits until the shaders are
compiled, the impostors baked and the layers built, then rides alone at 30 km/h over three stretches, at 15, 50 and
80 % of the route: 3 s to settle, 10 s measured. Summer, clear sky, noon, the chase camera. Dynamic resolution is
off and nothing steps the level down, so the work per frame stays the level's own. A page that dies on a variant
(out of memory, lost GPU) is noted as *crashed* when the next page loads, and the run goes on.

## Reading the report

```
level   fps   p50   p95   p99   max  stut   cpu   gpu  load  calls   tris  ready
low     60   16.7  17.1  18.0    24     0   3.1   8.2   49%    180   210k   4.2s
        drawn 1280x800 · mem JS 212 · GPU 389 MB · 1.5 km p95 17.1 stut 0 · 5.0 km p95 17.2 stut 0 · 8.0 km p95 17.0 stut 0
```

- **fps**: `60` when p95 ≤ 20 ms, p99 ≤ 34 ms and not one stutter; `30` when p95 ≤ 36 ms and no stutter;
  otherwise `slow`. A single stutter loses the level: the old renderer never stuttered on the owner's tablet.
- **p50 / p95 / p99 / max**: the time between frames (ms) over all three stretches.
- **stut**: frames over 50 ms.
- **cpu**: median time of the frame's drawing on the main thread (scene update and the WebGL calls).
- **gpu**: median GPU time per frame, where the browser has `EXT_disjoint_timer_query_webgl2` (Chrome on an
  M5 Mac has it, Chrome on a Samsung Xclipse phone does not). `-` without.
- **load**: the busier of cpu and gpu as a share of the 16.7 ms budget. Frames wait for the screen's refresh, so a
  device at 15 ms and one at 5 ms both show 16.7 ms frames; load tells them apart. Near 100 % a level is on the
  edge; over it, it cannot hold 60.
- **calls / tris**: draw calls and triangles per frame before the post chain; **ready**: seconds from the page's
  start until the world was ready.
- **drawn**: the scene's resolution in device pixels.
- **mem**: the most memory the level held. **JS** is the page's JavaScript heap where the browser tells it (Chrome;
  rounded coarsely unless Chrome runs with `--enable-precise-memory-info`); **GPU** is an estimate, the WebGL
  allocations counted as they happen (`util/glMemory.js`: buffers, textures with their mip levels, render buffers),
  which drivers pad. Typed arrays (the world's plan) and canvases are in neither. In a ride, View > Frame rate shows
  the same live, plus the 2D views' canvases (`2D`).
- **stutters after**: what the frame before each stutter did, tallied: `upload` (geometry sent to the GPU),
  `texture`, `shaders` (compiled mid-ride), `resize`, `rebuild`, or `?` (nothing counted: the GPU itself, a garbage
  collection, the browser).
- The header also gives the GPU's largest texture and whether fragment shaders have full floats (`highp`); a GPU
  without them can draw depth effects with bands and blotches.

An effects or scenery run adds what each change saves at its level: the GPU time, CPU time and p95 saved, the
triangles and draw calls saved, and the verdict the level gets with the change (`→ 60`: without it the level holds
60). The costliest comes first. On a device without GPU timing the p95 change and the verdict are the measures; they
only move when the level is not already at the refresh rate. Triangles and draw calls are the same on every device
for the same window shape.

On a Mac, GPU times are soft: Apple GPUs clock down when a frame has time to spare, so the measured time drifts
towards the budget. For firm numbers quit Chrome and start it uncapped:
`open -a "Google Chrome" --args --disable-frame-rate-limit --disable-gpu-vsync`.

## Film recordings

Video mode (#174) plays the world as a video recorded ahead of time on a fast device. The bench page records it frame
by frame, so the device's frame rate does not matter: every frame waits until the world is fully built, then goes to
a WebCodecs H.264 encoder (no B-frames; JPEG frames where the browser has no H.264 encoder). Riders, lemons,
highlights, the crowd and weather are left out (drawn live over the video); the boards stand with blank faces (their
posters are drawn over the video). A route has as many frames as one every 12.5 cm, spaced by the climb (denser
uphill), at 60 fps and 1920×1080; the world's clock runs at a calm 25 km/h. Each part is one remote command, so a
reload or a sleeping laptop loses at most one part. Keep the bench tab in front and the laptop plugged in.

1. On the recording device open `/bench.html?remote=mac` (dev.openradlr.com: first `/video-mode` while the branch
   isn't on the main dev server).
2. On the dev machine, send the parts and collect them in `~/.cache/openradlr/film/<menu|route id>/`:

       docker run --rm --network host -v "$PWD":/app -v $HOME/.cache/openradlr:/root/.cache/openradlr -w /app/client openradlr-film node filmSend.mjs menu --device mac
       docker run ... node filmSend.mjs route --route rolling-hills --device mac

   Run it again to record only the parts still missing (`--parts 3,4` for given ones).
3. Join them into `~/.cache/openradlr/videos/` (the server's `OPENRADLR_VIDEO_DIR`):

       docker run ... node filmJoin.mjs menu            # menu/island.mp4 + island.jpg (loop with a 1 s crossfade)
       docker run ... node filmJoin.mjs rolling-hills   # routes/rolling-hills/video-1080.mp4, video-720.mp4 + track.json

   For 4K, record with `--width 3840 --height 2160` (parts of 200 frames at 40 Mbit/s, each pixel drawn once); the
   join then writes `video-2160.mp4` and makes 1080p and 720p from it.

The Bay Islands' routes (`--route bay`, …) are recorded the same way by the islands' own engine
(`js/bay/bayFilm.js`), always at Ultra. Their track also holds the ground under the path and the sun's direction, so
riders stand on the path as it is in the picture. Without a recording a route there has no Video view.

A route is offered in the Video view as soon as the server's `OPENRADLR_VIDEO_DIR` holds its `track.json` and at
least one `video-<720|1080|2160>.mp4` (read on every `/api/info`, no restart, no release). A recording whose route
length differs from the live route's by more than 1 m (the route changed since) is refused: record it again.

`openradlr-film` is `node:22` with ffmpeg (`FROM node:22` + `apt-get install -y ffmpeg`). Videos never go into git
(`.gitignore`); copy them to a server's video directory by hand.
