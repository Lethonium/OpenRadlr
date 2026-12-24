# A small island in the bay's style

Date: 2026-12-24 · Branch: `feat/bay` (PR #300) · Status: outline approved 2026-12-24, this document awaits the owner's yes

## Why

The owner on the bay: "the visuals are just absolutely great". The old island is large, but has "not this level of visual
detail and not this feeling". The wish: "keep the bay as is, but expand it to a whole small island that is full of this
visual detail", with beach, forest, mountains to climb and a small village, and only three or four routes on it.

## Goals

- One island, about 3.8 km across, on which every place that can be reached looks as finished as the bay.
- Variety within one ride: beach, pine wood, gorge, bare mountain, stone village, olive terraces, harbour.
- A real climb with hairpins, to a summit from which the whole island can be seen.
- Four routes that share roads, so riders meet. People on foot can go everywhere.
- It runs on the owner's tablet, phone and MacBook as well as the bay does.

## Non-goals

- Replacing or changing the old island. It stays, with its many routes.
- Seasons, weather, posters, lemons, races and scheduled events on the new island. They can follow.
- Our 2D map and side views of a ride there. The start menu and the walk keep their map picture, grown to the island.
- Moving the bay's scenery into `view3d/`.
- A story, characters or tasks.

## Anti-goals

- Stretching: a bigger island with the same number of things on it. Fewer places, all finished, beat more places.
- Filling areas from a random generator until they look alike. Every area has places composed by hand.
- A wide modern street. The bay's charm is narrow ways between trees and walls.
- A bay that looks or rides differently from today, except where stated under "The bay itself".

## What exists

Measured on `feat/bay`:

- The bay is one square of 1,280 m (`half` 640) with 1.12 km² of land. Heights lie on a 1728 × 1728 grid (0.74 m): 3.0
  million samples, 9.1 s to compute here in Node. Stored as differences and compressed, one square is about 2 MB.
- Everything is placed in `worlds/bay/layout.js` and shaped in `ground.js`, much of it by hand and by coordinate. Up to
  10,500 trees and 17,000 shrubs are spread over the square; the ground's colours are baked into one picture of it.
- The outermost strip (beyond 566 m from the middle) is read from an 8 m grid, since nobody gets there. The land beyond
  the square, with the mountains, is a backdrop of a few rings (`farGeometry`).
- Near things are real meshes, far trees are pictures, the ground has four levels of detail. That already works per tile.
- The engine is written for one world with one square: `HALF`, the coast grid, the sea map, the masks and the tree plan
  all assume it.
- The server makes one world per road map: every file in `routes/maps/` is a world of its own, shared by the routes that
  name it, with turning at junctions (ADR 0010). Walkers join the world of a route. A second island needs a second map
  file and no new ids, bounds or messages.
- The bay's engine and files are 3.6 MB to download, compressed.
- None of the bay's paths reaches the edge of its square; they end 250 m and more before it.

Not measured: frame rate and memory on any real device. Step 1 closes that gap.

## Approaches

- **A. Areas of the bay's size, loaded around you (picked).** The island is a grid of 3 × 3 squares of 1,280 m. The one
  you are in and those close by are there in full, the others in a cheap far form. The bay is one of the nine and keeps
  its code and its numbers. Cost: the engine has to learn to hold several squares, and edges must meet exactly.
- B. One bigger square. Simplest to think about, but nine times the ground, trees and pictures at once: nine times the
  time to build and about nine times the memory. No phone holds that.
- C. Rebuild the look in the old island's engine. One engine to keep, but the water, plants and light would have to be
  made again, and what makes the bay good would be lost on the way (ADR 0057).

The owner approved A with the outline.

## The island

![Map of the island with its areas and four routes](https://raw.githubusercontent.com/Lethonium/OpenRadlr/pr-screenshots/the-bay/island-map.jpg)

The bay on the map is measured; the rest is a sketch to scale. Coast and roads may still move.

The bay lies in the middle of the east coast and opens to the east. x is east, z is south, metres, the bay's own origin.
Area centres are at x = −2560, −1280, 0 and z = −1280, 0, 1280.

| | West | Middle | East |
|---|---|---|---|
| **North** | **Cape**: cliffs up to 80 m, a lighthouse, wind-bent pines, a cove reached by steps | **Mountain**: grey limestone, summit at about 370 m with a chapel ruin and a view over everything | **Coves**: broken rocky coast, small turquoise inlets, the back of the bay's headland |
| **Middle** | **Forest**: closed pine and holm oak wood, a gorge with a dry stream bed, an old charcoal clearing | **Village**: stone houses on the slope at 120–160 m, hairpins above and below it | **The bay**, as it is |
| **South** | **Long beach**: 900 m of pale sand, dunes, a beach bar, shallow water | **Terraces**: olive and almond terraces, dry stone walls, a farm, a well | **Harbour**: a dozen houses, boats, a mole with a light, a slipway |

The sea surrounds it: the coast runs through the eight outer areas, so well over a third of the 14.7 km² is water. The bay
is the easternmost land: beyond its islands there is only the sea of today.

The village lies in the southern part of its area and the summit in the middle of the mountain's, about 1.7 km apart. The
road between them climbs 230 m on about 3.7 km, so it crosses the slope in long flights stacked above each other. These
hairpins, seen from the village and from the summit, are meant to be the sight of the climb.

Each area gets three to five **composed places** (a view, a building with its surroundings, a bend worth remembering) and
the ground between them grown from rules, as in the bay. The table names the main ones; the rest is left to the builder.

**The village** is the heart of the island. About 25 houses from the bay's house kit (stone walls, tiled roofs, shutters),
a church, a square with a fountain and a café under plane trees, steps between the houses, walls with bougainvillea,
washing lines, cats, lamps that light up at dusk. The road goes through the square. Houses cannot be entered, except the
church.

**The backdrop** of today's bay (land and mountains to the west and north) disappears where the island now has real land.
The mountain ranges far across the sea stay.

## Routes

Four routes on one shared map `bay-island`, by the mechanism of ADR 0010. Lengths and climbing are targets, ±10 %.

| Route | Way | Length | Climbing |
|---|---|---|---|
| **The Bay** | unchanged | 3.5 km | 87 m |
| **The Climb** | Harbour, terraces, village square, hairpins, summit; the same road back down | 12 km a lap: 6 km up, 6 km down | 360 m |
| **Island Loop** | Bay, harbour, terraces, long beach, forest edge, cape, coves, back over the bay's headland | 12 km | about 200 m |
| **Forest and Terraces** | Village, gorge, forest, terraces, village | 7 km | about 180 m |

- The climb averages 6 % and is nowhere steeper than 10 %; the hairpins themselves are flatter. It carries one climb marker
  from the sea to the summit, so climb banner and best times work. It is a loop with a turning place at the top, because
  one-way routes cannot share a road network yet (ADR 0055 in PR #298).
- **Roads:** the climb and the loop use an old, pale, patched asphalt lane 4 m wide with stone edges, low walls on the
  outside of bends, no markings. Forest and Terraces uses gravel, packed earth and stone paving, 2.5 to 3 m wide. The bay
  keeps its footpaths.
- **Into the bay:** two lanes, 2.5 m wide and unpaved, join its paths: one from the south at the captain's house, one from
  the north-west at the coast path in the pine wood. Between them the Island Loop rides the bay's coast path past the
  jetty and the beach, together with the riders of The Bay. See "The bay itself".
- `routes/bay.json` keeps its line, length and heights. It becomes a walk over edges of the shared map, out and back on the
  same ones, and gains the two junctions, where riders may turn off as on the old island.
- The climb's way up is one direction of its edges, the way down the other. Its marker belongs to the upward direction only,
  so nothing is counted twice.
- Nothing here waits for PR #298.
- Bots ride all four routes, few on each, as on the bay today.

## On foot and by boat

People can walk everywhere, swim and take boats around the whole island. Bicycles stand in the village and at the harbour
too, kayaks at the long beach and the harbour. The map covers the island; a tap on the bay, the village, the harbour or
the summit takes you there, because walking across takes half an hour. The open sea ends about 300 m off the coast, by the
gentle turning back the bay uses today.

## The bay itself

Its paths, plants, buildings, light, water and route stay as they are. Three things change:

- the outer 80 m or so in the west, north and south, which are coarse today, become real ground that meets the neighbours;
- the view inland shows the real mountain, village and forest instead of the backdrop;
- the two lanes above are cut through scrub and wood where nobody walks today. Without them the bay stays an island on the
  island, and its riders never meet the others. **The owner decides this one.**

Everything within 560 m of its middle, except 8 m to either side of the two lanes, has the same heights as before: a test
compares them. Neighbours start at the seam with the bay's own height function and only move away from it further out, so
its hills run on without a step. The deep water in the east stays as it is.

## How it works

1. **Area.** An area is a folder with its layout, ground, plants, buildings and warm-up views, and one description with its
   place in the grid. The bay becomes the first one; its files are wrapped, not rewritten.
2. **Ground.** Heights of all areas are computed ahead by a tool (`make bay-ground`), stored as about 2 MB per area and
   fetched when needed. The files are committed, as the client has no build step; about 18 MB in the end, so an area's file
   is committed when the area is done, not at every change. The tool computes both sides of every edge from the same
   function, so edges cannot differ. A test compares samples of the files with the code.
3. **Near and far.** Your area is there in full; a neighbour is loaded in full from about 500 m before its edge, in a
   worker and in slices of a few milliseconds, so the ride does not stutter. An area left behind is dropped. At most four
   are held in full, where corners meet.
4. **Far form.** All nine areas also exist in a small form that is always loaded: ground on an 8 m grid, one baked picture,
   woods as low, soft crowns, houses as simple blocks. It is what the mountain shows from the bay and the bay from the
   summit. Loading must never show as a jump: the near form fades in where the far one stood.
5. **Sea.** The water's map (depth, swell, distance to the shore) covers the whole island coarsely and your surroundings
   finely.
6. **One height everywhere.** Riders, walkers, boats, plants and the picture read the ground through one function that
   knows which area answers.

If the code turns out to need another split than this, the builder may choose it; the bay's unchanged look, exact edges
and the budgets below are fixed.

## Budgets

Two kinds, and both must hold. **Absolute:** 60 frames per second on the MacBook at High and on the tablet, 30 on the phone,
in the drawing made for phones and tablets. **Compared with the bay** on the same device and level, as measured in step 1:

- frame time (p95) at every bench spot of the island at most 10 % above the bay's worst spot, the summit included;
- no stutter over 50 ms while an area loads;
- memory at most 1.5 times the bay's;
- time until the ride starts at most 1.2 times the bay's;
- at most 12 MB downloaded, compressed, before the first ride starts, the engine's 3.6 MB included. That is room for two
  areas and the far form; the others come during the ride.

If the bay itself misses the absolute numbers, that is mended first, before the island grows. If it cannot be mended without
losing the look, the owner decides which devices the island is for.

## Order

Each step ends with something the owner can open on the test address, and a yes before the next one begins.

1. **Benchmark for the bay** on `/bench.html`, run by the owner on tablet, phone and MacBook. Goes into PR #300.
2. **Several areas in the engine**, with the bay as the only finished one and plain ground around it. The bay is compared
   picture by picture with today's.
3. **Mountain, village and climb.** The hardest part first: height, hairpins, houses, the view from the top. **Here we
   decide whether the plan holds**: is it as good as the bay, and does it run? If not, the island ends here: bay, mountain
   and village with the climb, closed by a coast behind them.
4. **Harbour and terraces**, which the climb's lower part passes. In step 3 they are there as ground and road only.
5. **Long beach and forest**, then the route Forest and Terraces.
6. **Cape and coves**, which closes the Island Loop.
7. **Finish:** map, start menu with both islands, sounds of the new places, docs, languages.

The old island stays the default in the start menu until the owner decides otherwise. The new routes stay off the public
server until step 7.

## Tests

- Plain Node tests: edges of neighbouring areas meet; the bay's heights are unchanged; every route is closed, within its
  target length and never above 10 %; no tree, rock or house stands on a road; which areas are held for a place and
  direction.
- Pictures of fixed places in every area, taken by script, looked at before anything is called done.
- The benchmark on the owner's three devices after steps 1, 3 and 7.

## Risks

- **The summit view.** The whole island at once is the most expensive picture and the one that shows a cheap far form
  most. It comes in step 3 for that reason. Ways out: haze, a smaller far form, a summit that looks mainly to one side.
- **Handwork.** Eight areas at the bay's quality is by far the largest part. Areas can be dropped from the end of the order
  and the island still works: the coast then closes earlier.
- **Fewer riders per road.** Two islands split the riders. Shared roads on the new one and events only on the old one keep
  that small.
- **Two engines** stay to be looked after (ADR 0057).

## Left to the builder

File formats and split, exact coordinates of roads and houses, distances at which detail changes, names of files, the
number of bots, and which plants grow where, as long as it stays within what the bay already has plus holm oak, almond,
plane tree and bougainvillea.

## My calls, for the owner to check

- Two narrow lanes join the bay to the island (see "The bay itself").
- The climb is an out-and-back lap with a turning place at the summit.
- Asphalt lane 4 m wide on the climb and the loop; everything else unpaved or stone.
- Jumping to four places on the map when on foot.
- Races and events stay on the old island for now.
- Working names: The Climb, Island Loop, Forest and Terraces.
