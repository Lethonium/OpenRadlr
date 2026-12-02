# 0040 — The ride's world loads before joining, one world at a time

Date: 2026-12-01 · Status: accepted · Builds on [0035](0035-frame-budget.md), [0039](0039-far-panorama.md) · Design: [ride loading screen](../superpowers/specs/2026-12-01-ride-loading-screen-design.md)

## Context

On the owner's tablet (Low, 4 GB) and a 3 GB test device, a ride's first minute was a chain of stalls and the app
sometimes crashed. A ride joined first and showed the 2D map while its world was built, or taken over from the menu.
Then it switched to 3D, added its scenery over the first frames, baked impostors and side-view sprites on first
sight, and rebuilt the whole world whenever the automatic level stepped down. Several worlds or levels were in
memory together: the menu's island, the ride's level built ahead behind it (`preloadQuality`), and the old level
while a new one was built. On 3–4 GB devices that is the likely cause of the crashes.

## Decision

- **A loading screen before joining.** Join fetches the route, builds the ride's world at its level, makes its
  scenery and draws hidden warm-up frames from where the rider starts (`ride/rideLoader.js`, `ride/warmUp.js`). It
  stops when the view is ready and 20 frames in a row are steady, or after 10 s. Only then does the client join the
  server. The ride starts in the stored view; there is no 2D-first start, map cover or "3D is ready" call. Cancel
  goes back to the menu at once and drops whatever the build makes. Before the warm-up the view gets my look, the
  gyms' statues and the boards' posters, so nothing is made after it shows. After it, the 2D views (map and side) are
  made and their sprites baked off screen (`View2D.prepare`, at most 6 s), so the first switch to them has nothing
  left to build. The screen shows shots of the island, the mascot riding (a muted looping video, still with reduced
  motion) and a tip that changes every 7 s (no key tips on a touch screen).
- **One world in memory.** The menu's island is freed before the ride's world is built. It is taken over instead
  only at the same level on a device with more than 4 GB (`canTakeOverMenuWorld`). The menu no longer builds the
  ride's level ahead. A graphics or season change mid-ride frees the old world first, then builds the new one under
  an overlay over the 3D view while the HUD and the ride go on. Its warm-up draws the ride as it is: my rider and the
  others where they are now (the rider rides on during the build), not a stand-in where the build began.
- **WebGL 2 is asked about once per page** (`isWebGl2Available`), and the probe's context is given back at once: each
  view switch used to make a context, and a browser drops the oldest past about 16.
- **No island behind the menu on Low** (`menuUses3d`). The start menu's settings carry the ride's view, graphics,
  camera, time of day and frame rate, and the island follows them (`MenuStage.set3d`).
- **Slow frames lower the resolution, not the world.** The automatic probe lowers `View3D.pixelShare` in steps down to
  a floor (`slowFrameAction`). At the floor, the ride goes to the map and the next ride loads one level lower.
- **A crash steps the automatic level down.** A marker is set while a ride loads or runs, and cleared when the ride
  ends or the page is left. Still set on the next visit, it means the browser killed the page: the next ride is one
  level lower (`crashStepDown`). The performance log records world builds, frees and the JS heap where the browser
  tells it.

## Consequences

- A ride starts a few seconds later (longer on a slow device), but steady from its first frame. A rider who presses
  Join late for an event is late by the loading time.
- The 2D views' sprite baker (a second, small WebGL renderer) now lives through the whole ride, not only once a 2D
  view is first shown: some memory for a quick first switch.
- A rider on the map view loads no world. Asking for 3D or the side view mid-ride builds it under the overlay.
- The studio still builds its world after joining: it depends on the server's room. `View3D.preloadQuality`,
  `setPlan` and the menu's ride-level build-ahead in `worldScene` are no longer used by the app and can go.
