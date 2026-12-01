# Performance bench — design

Date: 2026-11-29 · Status: approved (owner: "just dive in")

## Why

Since the Three.js world (#144) the game stutters on every device the owner has: an Android phone barely holds
Medium, an old Samsung tablet only Low, and even an M5 Pro MacBook on High drops frames. The old renderer ran
on the tablet without one stutter. Before cutting or reworking effects we need numbers we can trust: what each
device holds at each level, and what each effect costs on it. Today's tools (View > Frame rate, its saved log,
`?off=`, `?stats`) measure whatever ride happens to be going on, with the automatic level and dynamic resolution
changing the work underneath, so two readings are never comparable.

## Goals

- One page, `/bench.html`, that any device opens in its browser and that measures the 3D world the same way every
  time: same route, same stretches of road, same season, sun, sky and speed, nothing adapting while it measures.
- Per graphics level: frame times (median, p95, p99, longest), stutters, CPU time per frame, GPU time per frame
  where the browser can time it, draw calls and triangles, and a verdict against 60 and 30 fps.
- Per effect (full run): the same numbers at one reference level with each effect switched off, so the report says
  what each one costs on this device.
- A short text report to copy into a chat or issue, and the full results (every frame) as a JSON file.

## Non-goals

- Changing any effect or level. This is the measuring stick; the cuts come after, judged by it.
- Running inside the app's ride, or with other riders and bots. A bench rides alone, by design.
- Measuring the old renderer: it is gone from the tree. Its smoothness on the tablet stays the bar to reach.
- Uploading reports to the server (a later step if pasting proves clumsy).

## Anti-goals

- Numbers that drift between runs of the same build on the same device for reasons outside the world (a dimmed
  screen, a hidden tab, shader compiles, the first bake) — those frames are left out or the stretch is redone.
- Headless or software-GPU numbers posing as device numbers: the dev server has no GPU; the bench only means
  something on real hardware.

## Approaches considered

1. **A dev page of its own (chosen).** Like `workbench.html`: its own composition root builds the ride's world
   (`buildScene`, `View3D`) with no game server connection beyond the route files, drives a stand-in rider, and
   reloads itself between variants so each one starts from a fresh page and GPU state. Repeatable, isolated, and
   it leaves the app untouched.
2. *A bench mode inside a ride.* Measures the real ride loop, but needs a server ride, a trainer or simulator and
   the app's state machine; a level or `?off=` change mid-page is not a clean slate (staged rebuilds, leftover GPU
   memory). Rejected for repeatability.
3. *Playwright on the dev server.* No GPU there; numbers would describe SwiftShader. Rejected.

## Design

- **Pinned conditions.** Summer, clear sky, the "day" sun at a fixed UTC time, dynamic resolution off (`dynres`:
  the scene at the level's own pixel cap), no automatic level. The route is the server's default, or `?route=<id>`.
- **Stretches.** Three spots along the route (15 %, 50 % and 80 % of its length). At each the rider rides at
  30 km/h: 3 s settling (not measured), then 10 s measured.
- **Variants.** Quick: Low, Medium, High, Ultra. Full: those, then the reference level (Medium; `?ref=` picks
  another) once with each `?off=` switch that changes something at that level. Each variant is one page load;
  progress lives in `sessionStorage`, so a reload continues the run.
- **Waiting.** A variant waits until the view is no longer busy (shaders compiled, impostors baked, layers built),
  at most 90 s, and records how long that took.
- **Frame measures.** The rAF interval; CPU time is the time spent in `View3D.render`; GPU time comes from
  `EXT_disjoint_timer_query_webgl2` when present (a query around each frame, read back when ready, dropped on a
  disjoint). A hidden page restarts the stretch.
- **Stutter and verdict.** A stutter is a frame over 50 ms. "60" when p95 ≤ 20 ms, p99 ≤ 34 ms and no stutter;
  "30" when p95 ≤ 36 ms and no stutter; otherwise "too slow". *Headroom* is the larger of median CPU and median GPU
  time as a share of the 16.7 ms budget: on a 60 Hz screen a device at 15 ms and one at 5 ms both show 16.7 ms
  frames, headroom tells them apart.
- **Report.** A header (build, browser, GPU, cores, memory, screen, refresh rate measured before the run, whether
  the GPU timer is there) and one line per variant; the full run adds each effect's cost (GPU or CPU ms saved
  when off, and the change in p95). Shown on the page with Copy and Save buttons; the screen is kept awake with
  the Wake Lock API where available.

## Revision after the first reports (2026-11-29)

- **Medium is the floor of the look.** The owner judged Low not viable: its sky and world do not look like
  Medium, High or Ultra. So the bench measures what Medium costs and what it can give up; Low stays measurable but
  is not a target.
- **Three runs instead of quick/full:** *Levels* from one level up to another, skipping the levels above one that
  cannot hold 60 (or that crashes); *Effects* at a level with each effect off and with half its pixels; *Scenery* at
  a level with each group of scenery layers left out (`setHiddenLayers`, built as empty stand-ins).
- **Stutter causes:** what the frame before each stutter did (uploads, textures, shaders), from the ride's own
  `HitchLog` at the bench's 50 ms.
- **Stopping keeps a partial report**; a lost WebGL context fails the variant; the header gives the GPU's largest
  texture and fragment `highp`.

## Left to the builder

Module split, exact on-page layout, file names (`docs/performance-bench.md` documents how to run it).
