# Ride loading screen, no menu island on Low, and one world in memory

Date: 2026-12-01 · Status: draft for the owner's approval

## Why

On the owner's tablet (Low, 4 GB) and a 3 GB test device the app stutters and has crashed:

- The menu's drone island stutters on Low.
- Starting a ride is a chain of hitches. The ride opens on the 2D map (`coverWithMap`) while the world builds or is
  taken over from the menu, then switches to 3D. The world adds its scenery "progressively" over the first frames,
  impostors bake on first sight, and the side view's sprites are baked from the 3D world (`show2d`). Each step is a
  visible stall while the rider is already on the road.
- Crashes are most likely the browser running out of memory: several worlds or levels in memory at once. The menu
  island plus a second plan at the ride level (`MenuStage#prepareRide` → `view.preloadQuality`), the old backdrop held
  while a new level builds (`View3D` "held" backdrop), and automatic step-downs mid-ride, each rebuilding the world.

What success looks like: on the tablet, the menu is calm and the ride starts after a loading screen. From the first
pedal stroke there are no stutters and no switches between views. No crash from piling up worlds.

## Goals

1. **Loading screen before joining.** Join → full-screen loading page → everything for the ride is built, baked and
   warmed up → *then* the client joins the server and the ride starts in the rider's view. The rider is not on the
   road, the ride clock does not run and power is not counted while it loads.
2. **No menu island on Low.** On a Low level (picked, or reached by the automatic step-down) the menu shows the flat
   map and never builds a 3D world.
3. **View settings in the start menu.** The start screen's Settings panel (`#start-settings`) gets the ride's View
   options: view (3D / map / side), graphics (Auto, Low, Medium, High, Ultra), camera, time of day, frame-rate readout.
   They read and write the same stored settings as the ride's View popover, so both always agree.
4. **One world in memory at a time,** so 3–4 GB devices don't run out.

## Non-goals

- Making Low itself draw faster (asset/level tuning is the asset pass's work, `2026-12-01-asset-pass-design.md`).
- No server or protocol change.

## Anti-goals (failure even if it "works")

- Any visible stall or view switch in the first seconds of the ride on the tablet.
- The loading screen hanging on a slow device (it must finish or fall back within a bounded time).
- Two worlds, or two levels of one world, alive at once on a low-memory device.

## Approaches considered (owner picked 1)

1. **Finish the known jobs, then warm up (picked).** The world gets an explicit "finish everything now" path: all
   scenery layers in, impostors baked, side-view sprites baked, shaders compiled (`renderer.compile`). Then a few
   seconds of hidden warm-up frames from the start line, with the ride camera and a short look around, until frame
   times settle, capped at ~10 s. This catches the lazy work we know about and first-draw costs we don't (texture
   uploads).
2. Known jobs only: shorter loading, but missed lazy work still hitches in the first seconds.
3. Warm-up frames only: simple, but spread-out work looks "steady" while still running.

Joining before loading (rider parked on the road while it loads) was rejected by the owner.

## Design

### Loading screen

- A full-screen page shown in place of the start screen: route name, a progress bar with the current step's name
  ("Fetching route", "Building the island", "Adding scenery", "Baking", "Warming up", "Joining"), and Cancel (back to
  the menu, everything built is disposed). Text in `i18n/en.js` + `de.js`.
- Order: validate the setup form as today → show loading → fetch route + neighbours + network → build the scene in the
  worker at the ride level → create the `View3D` non-progressively → finish all deferred work → compile → warm-up frames
  → bake the side view's sprites if the side view is available → join the server (`connection.join`) → `startRide()`
  in the stored view, with no map cover and no "3D is ready" call.
- The warm-up renders into the real canvas while it is covered by the loading page (or with the page on top), so
  uploads land on the real context. It stops when the last N frame times are below a threshold, or at the cap. Either
  way the ride starts; the cap prevents hanging.
- Riders in 2D (map view, or no WebGL 2) skip the 3D steps: route fetch, join, ride.
- Errors: a failed build falls back to the map view (as `view.unavailable` does today), shown on the loading screen,
  then the ride starts on the map. A failed join returns to the menu with the error, as today, with the built world
  disposed.
- A restored (unfinished) ride and a joined event or vehicle code go through the same loading screen.

### Menu island

- `menuUses3d` returns false when the stored level is Low (and keeps today's other rules). The island is drawn at the
  ride's level elsewhere.
- The menu no longer builds the ride level ahead (`#prepareRide` / `preloadQuality` go). The loading screen builds it.
- Taking over the menu's island for the ride stays where it is the same route map, biome and level and the device
  has more than 4 GB (or `deviceMemory` is unknown and the level is High/Ultra). It still goes through "finish
  everything + warm up". Otherwise the menu's view is disposed **before** the ride's world is built.

### One world in memory

- Every rebuild disposes the old view (GPU buffers, textures, impostor targets, sprite atlases, worker data) before
  the new one is built. The rebuilds are the menu route/season change, ride season change and a level change. No
  "held" backdrop on low-memory devices.
- A level change mid-ride (picked in the View popover) goes through a small "Applying graphics…" overlay over the
  ride: dispose → build → finish → warm up → show. The ride keeps running on the server meanwhile (that is
  unavoidable mid-ride and acceptable because the rider asked for it).
- The automatic step-down no longer rebuilds mid-ride. When frames are slow it lowers the draw scale live (no
  rebuild); the lower level is stored and the *next* ride's loading screen builds at it. Stepping to 2D mid-ride stays
  (switching to the map costs no build). *(Builder's call how far the draw scale may drop.)*
- The performance log gets "world built (level, ms)" / "world disposed" events and, where the browser offers it
  (`performance.memory`), the JS heap size. Then the next log from a crashing device shows what was alive.
- Crash detection: a "ride running" marker in storage is cleared on a clean end. If it is still set on the next load
  and the level was automatic, the level steps down once and a perf-log note records it. *(My call; cheap, and it
  turns a repeat crash into a working ride.)*

### Settings in the start menu

- New rows in `#start-settings`, reusing `viewControls()` options and the same setters/keys as the View popover:
  View, Graphics, Camera, Time of day, Frame rate (on/off; "save log" stays ride-only).
- Changing Graphics or View in the menu re-evaluates `menuUses3d`: going to Low or map disposes the island; going
  up from Low builds it (debounced like today's rebuilds).

### Settled details (from the builder check)

- **Scope of "finish everything".** The world is built for the whole map, as today (that is what `buildScene` makes);
  nothing new streams in by distance. The warm-up camera sits at the ride's start point. For a restored ride, that is
  `restored.snapshot.resumePoint`, which the client already has before joining.
- **Mid-ride level change.** An opaque "Applying graphics…" overlay with the progress bar covers the 3D area; the HUD
  stays visible and live. `coverWithMap` / `offerWorld` / the "3D is ready" call are removed (the ride never starts on
  a map cover any more). *(My call.)*
- **Which flows load.** Road rides, restored rides, event joins and vehicle-code joins all load before joining. A
  rider who presses Join late for an event is late, as with any other delay. The café workout and the studio need
  their 3D world too, so they show the same loading screen before their join. *(My call: one path for every start.)*
- **Live step-down.** `View3D.pixelShare` already scales the drawn pixels live. The automatic probe lowers it in
  steps (down to a floor). Below the floor and still slow it goes to the map as today, and the next ride's loading
  screen builds one level lower.
- **Taking over the menu's island.** That decision is one pure function next to `chooseQuality` in `qualityPick.js`,
  with tests. Since the island never shows on Low, low-memory devices (which start on Low) never take it over anyway.
- **Crash marker.** It goes in `localStorage`, set while a ride or a load runs and cleared on a clean end or Cancel.
  At most one step down per marker. A false step-down from a reload mid-ride is acceptable (the rider can pick the
  level again). *(My call.)*
- **Acceptance on the tablet (Low).** The perf log shows no hitch over 100 ms in the first 60 s of the ride. Loading
  takes under ~20 s. The menu shows no 3D. A bench run before/after shows no regression on the Mac. *(My call on the
  numbers.)*

## Constraints

- Plain ES modules, no build step; TDD with node tests (fakes for timers, storage, devices). Pure decisions (when
  the island shows, when warm-up is done, whether to take over the menu view, crash step-down) live in small pure
  functions with tests.
- Performance is judged by a before/after `/bench.html` run and rides on the owner's tablet, never headless Chromium.
- UI text in en + de.

## Left to the builder

- Exact warm-up thresholds, the look-around path and the cap (start ~10 s).
- How "finish everything now" is exposed on `View3D` / `worldScene` (e.g. `await view.complete()`).
- Progress weighting of the steps.
- Layout and styling of the loading page and new settings rows (match the start screen).
- How far the live draw scale may drop (its floor) before the probe goes to the map.
