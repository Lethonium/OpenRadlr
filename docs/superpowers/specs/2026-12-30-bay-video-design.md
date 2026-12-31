# Video view on the Bay Islands (design)

Follows [video mode](2026-12-04-video-mode-design.md) (#174), which plays a recording of a Main Island route at the
rider's speed and draws the riders over it. The Bay Islands have an engine of their own (ADR 0057) and no Low level, so
weak devices have no light way to ride there. First route: **The Bay** (3.6 km). The other five need only a recording.

## Goals

- The Video view on a route of the Bay Islands that has a recording, picked like on the Main Island.
- Picked before the ride, the islands' engine is not loaded at all: that is the point on a weak device.
- My rider and the others stand on the path as it is in the picture, in their lane there, with shadows from the
  recording's sun.

## Not in this version

- People on foot and boats of others over the video. Arches, lemons and boards do not exist on the islands.
- Recordings of the other five routes, other times of day.
- The 2D map there (#316). Until it is there, a video that fails goes back to 3D.

## Design

**A road under the riders that can be swapped.** `video/overlay.js` asks our route geometry where a rider stands. It
now asks a `road` with three answers: where a bike is (`bikeAt(distance, lane)`), where the shadows' strip runs, and how
steep it is. `video/roads.js` has two of them: the Main Island's as before, and the islands', made from the route's way
(`js/bay/ways.js`, plain numbers without the engine) and the ground under it, which the recorder measured.

**The track** of such a recording has `ground` (rows of the drawn ground's height at the left edge, the middle and the
right edge of the ridden strip, one per `groundStep` metre) and `sun` (the direction of its light). A track without
`ground` is read as today. The riders keep the Main Island's Day light. `boards` and `arches` are empty.

**Recorder** (`bay/bayFilm.js`). `bench.js` hands a route of the islands to it. It builds the engine's world without a
person in it, moves its camera along the ideal line of the ride's chase camera, waits at every frame until the land in
reach is there, and moves the clock by the calm pace. Same frame distances, parts, encoder, report and join script as
today, so `filmSend.mjs` and `filmJoin.mjs` stay as they are.

**In the ride.** With Video picked and a recording there, the ride loads no engine. Changing to 3D loads it then. The
View settings offer 3D and Video on such a route, and nothing to choose on the others. There is one stored choice for
both worlds: a stored Map shows 3D on the islands and stays stored.

## How to judge it

- Tests: both roads, the track's new fields, the choice of view at the start.
- A short part recorded on the dev machine (slow, but enough to see it) with riders over it: wheels on the path, on the
  boardwalk and on the bridge, shadows the right way.
- Then the owner's Mac records the whole lap at Ultra.
