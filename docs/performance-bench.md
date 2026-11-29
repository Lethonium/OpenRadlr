# Performance bench

`/bench.html` measures what a device holds in the 3D world, the same way every time, so two runs (two devices,
two builds, before and after a change) can be compared. Design: [spec](superpowers/specs/2026-11-29-performance-bench-design.md).

## Running it

Open `https://<server>/bench.html` in the device's browser (Chrome on Android, Safari or Chrome on a Mac) and
tap **Quick run** (every level, about 3 minutes) or **Full run** (every level, then the level picked under
*Effects at* once with each effect off, about 8 minutes). Then:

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
        drawn 1280x800 · 1.5 km p95 17.1 stut 0 · 5.0 km p95 17.2 stut 0 · 8.0 km p95 17.0 stut 0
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
- **stutters after**: what the frame before each stutter did, tallied: `upload` (geometry sent to the GPU),
  `texture`, `shaders` (compiled mid-ride), `resize`, `rebuild`, or `?` (nothing counted: the GPU itself, a garbage
  collection, the browser).
- The header also gives the GPU's largest texture and whether fragment shaders have full floats (`highp`); a GPU
  without them can draw depth effects with bands and blotches.

A full run adds what each effect costs at the reference level: the GPU time, CPU time and p95 saved when it is
off. The costliest comes first. On a device without GPU timing the p95 change is the only measure, and it only
shows when the level is not already at the refresh rate.
