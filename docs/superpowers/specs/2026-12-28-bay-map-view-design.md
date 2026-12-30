# The Bay Islands on the 2D map

Date: 2026-12-28 · Status: approved by the owner in conversation (light 2D map like the Main Island's, set like it)

## Why

On the Main Island a rider can pick **Map**: a light top-down view for devices that are too slow for the 3D world. The
Bay Islands have no such view: whatever is stored, a ride there opens the islands' own 3D engine. A slow tablet can
therefore not ride there at all, and a rider who likes the map cannot have it.

## What

- The Map view works on the six routes of the Bay Islands, without starting the 3D engine.
- It is chosen as everywhere else: start menu (View settings), the ride's View sheet and page, the V key. It is the
  same stored setting, so a rider who rides the Main Island on the map also rides the islands on it.
- Switching between 3D and Map works during the ride, both ways.
- It shows what the Main Island's map shows: heading up, riders with names, draft band, time of day, headlights after
  dark. People on foot are shown too.
- It needs no WebGL. Without WebGL 2 the riders are drawn as dots in their kit colour, not as little cyclists.
- A device that proves too slow for the islands in 3D gets the map instead of the advice to ride elsewhere.

Not part of this: the side view, the video view, seasons and weather there (the islands have none), boats and people
moving on the picture, the map of the walk.

## Approaches

1. **Pictures of the finished islands, taken from straight above and shipped as tiles** (chosen). The device only
   shows images, so it is as light as it gets, and the picture has all the detail of the 3D islands. Costs: megabytes
   in the repository, and the pictures must be taken again when the islands change.
2. Drawing the islands on the device from their area data, as the Main Island's map does from its plan. Always up to
   date, but the islands' engine has no such plan: each of the ten areas would need a second, flat drawing that is
   plainer than the real thing and drifts from it.
3. A straight-down camera in the 3D engine. Little work, but it needs the very engine the slow device cannot run.

ADR 0037 turned pre-rendered pictures down for the Main Island because of its four seasons, its many routes and its
frequent asset changes. The islands have one season and fixed routes.

## How

- **Tiles:** squares of 128 m along every road of the islands' network, as far out as the widest view reaches. Only
  the tiles near the rider are loaded; a few dozen stay in memory.
- **Taking them:** `make bay-photos` runs the islands' engine in headless Chromium and photographs tile by tile. The
  engine picks its detail from a low spot over the tile, so trees are the near ones; the picture is taken from 3 km up
  through a narrow lens, so nothing leans and neighbouring tiles fit.
- **Time of day:** the pictures are taken by day; golden hour, dusk and night are the tint the Main Island's map uses.
- **Riders:** placed by the same way data (`js/bay/ways.js`) as in 3D.
- **Too slow or crashed:** the ride goes on, or the next one starts, on the map, for the islands only: the Main Island's
  view is left alone, because it needs far less. Picking a view by hand ends that.

## Left to the builder

Resolution and compression of the tiles (as sharp as fits in roughly 15 MB), how the tiles are listed, cache sizes.
