# Performance bench — implementation plan

Spec: [2026-11-29-performance-bench-design.md](../specs/2026-11-29-performance-bench-design.md)

Pure modules under `client/public/js/bench/` with node tests; one composition root `client/public/js/bench.js`
for `client/public/bench.html`. Test first for every pure module.

1. **Frame statistics** (`bench/benchStats.js`): `summarize({frameMs, cpuMs, gpuMs})` → median, p95, p99, max,
   stutters (> 50 ms), share over 16.7 / 33.3 ms, median CPU and GPU; `verdict(summary)` → "60" | "30" | "slow";
   `headroom(summary)`; `refreshHz(intervals)`.
2. **Run plan** (`bench/benchPlan.js`): `benchVariants(mode, ref)` → the levels, then the reference level with each
   switch that changes its settings (`switchesFor(level)`, via `setQualityOff`-free comparison of settings);
   `benchSpots(length)`; a run state (`startRun`, `currentVariant`, `recordVariant`, `finished`) as plain data
   for `sessionStorage`.
3. **GPU timer** (`bench/gpuTimer.js`): wraps `EXT_disjoint_timer_query_webgl2` on an injected `gl`; `begin()`,
   `end()`, `poll()` → finished times in ms, disjoint results dropped; `available` false without the extension.
   Tested with a fake `gl`.
4. **Stretch recorder** (`bench/stretch.js`): fed frame times and render times, settles then measures for a set
   time, restarts on `pause()`; returns the raw arrays when done. Time injected.
5. **Report** (`bench/benchReport.js`): the text report (header, a line per level, effect costs against the
   reference variant) and the JSON payload.
6. **Page** (`bench.html`, `bench.css`, `bench.js`): start screen (Quick / Full, last report), the run (build world,
   wait for not busy, drive the rider through the stretches, reload for the next variant), report screen with
   Copy / Save; Wake Lock; English dev page (`// i18n-ok`).
7. **Docs**: `docs/performance-bench.md` (how to run on a phone, tablet, Mac; what the numbers mean), AGENTS.md line.
8. `make check`; a smoke run of the page against `make dev` in headless Chromium (numbers meaningless, the flow
   must finish and produce a report).
