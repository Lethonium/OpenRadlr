# Next up: a remote-controlled bench, and an asset pass (notes, 2026-11-30)

Notes from the owner, written down to pick up in the next session. Nothing here is built yet.

## 1. Bench driven from the dev machine

Today the owner opens `/bench.html` on the tablet, phone or Mac, picks a run, waits and pastes the report into the
chat. Wanted: while the bench page is open on a device, the agent on the dev machine can start runs (levels,
effects, `?only=` trials, scenery) and gets the reports and logs back automatically.

Rough shape to design:
- The bench page connects to the server (WebSocket or long poll), says which device it is (from its user agent /
  GPU string) and waits for commands; it shows that it is under remote control.
- A small dev-only endpoint on the server takes a command ("run levels at low with `?only=groundshade`") for a
  named device and returns the report when the page posts it back. The agent drives it with `curl`.
- Reports and the console log (shader errors, `compiled:` lines) are stored on the server too, so a run is never
  lost if the chat isn't watching.
- Dev-only: behind the existing dev basic auth (dev.openradlr.com), off in production.
- Keep the screen awake while waiting (Wake Lock), and reload the page between runs when a trial needs a fresh
  start.

## 2. Asset pass (look)

- **Birch tree:** the leaves are too sparse, so the primitive in the middle shows through. Denser crown, or hide the
  core.
- **Hedges at the field edges** look odd.
- **Crop fields with crops only along the sides** look odd. Try: a proper hedge round the field and no single wheat
  stalks inside; compare on the bench's scenery shots.
- **Grass along the road:** it is placed on a square grid, so it never reaches the road's edge; it stops in a
  stair-step pattern, which looks very odd. Grass should follow the road edge.

## 3. Open from the performance work (feat/perf-bench)

- Tablet runs still to do at Low: scenery (what fills the GPU at the 3.9 and 6.2 km stretches; suspected: tree
  leaf cards), `?only=pixels75`, `?only=groundshade`.
- The spin studio's 3 shader stutters are fixed (it compiles at creation); the bench's new `compiled:` line names
  any shader a stretch still compiles.
- Panorama (ADR 0039): make it Low's and Medium's own if the owner likes the look.
- `cachedshadows` stays a trial: receiving shadows costs the tablet's GPU too much.
- Later: windmill sails turned on the GPU, impostors for small repeated props, Medium on the phone gets some look
  back.
