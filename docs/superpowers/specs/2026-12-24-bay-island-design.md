# Islands in the bay's style

Date: 2026-12-24 · Branch: `feat/bay` (PR #300) · Status: approved by the owner on 2026-12-24;
changed the same day from one island to four (map approved by the owner: "Yes, this looks absolutely great"),
and from a mountain of 1,000 m to one of 300 m after the owner had ridden it

## Why

The owner on the bay: "the visuals are just absolutely great". The old island is large, but has "not this level of visual
detail and not this feeling". The wish: "keep the bay as is, but expand it to a whole small island that is full of this
visual detail", with beach, forest, mountains to climb and a small village, and only three or four routes on it.

Two wishes came later and changed the shape of it: instead of one island several of the size of one to three bays, with
small ones scattered between them and long bridges, so that there is water between them for rowing (issue #302); and a real
climb: "300 meters is not enough. I think we should aim more like 1,000 meters." That was built and ridden, and did not work on an
island of this size: "the mountain is just way too large and steep. [...] Lets keep the island there but let's try a way more realistic
300m mountain".

## Goals

- Four islands around a sheltered inner sea, on which every place that can be reached looks as finished as the bay.
- Variety within one ride: beach, pine wood, bare mountain, stone village, olive terraces, harbour, bridges over the sea.
- A climb to 300 m on a mountain that looks as if it had always stood there: once around it above the sea, then hairpins to a summit from
  which all islands can be seen.
- Water between the islands that is worth rowing on.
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

- **A. Areas of the bay's size, loaded around you (picked).** The map is a grid of 5 × 5 squares of 1,280 m. The one
  you are in and those close by are there in full, the others in a cheap far form. The bay is one of them and keeps
  its code and its numbers. Cost: the engine has to learn to hold several squares, and edges must meet exactly.
- B. One bigger square. Simplest to think about, but many times the ground, trees and pictures at once, and as many
  times the memory. No phone holds that.
- C. Rebuild the look in the old island's engine. One engine to keep, but the water, plants and light would have to be
  made again, and what makes the bay good would be lost on the way (ADR 0057).

The owner approved A with the outline.

## The islands

![Map of the four islands: land, ways and bridges as built, only the rowing courses planned](https://raw.githubusercontent.com/Lethonium/OpenRadlr/pr-screenshots/the-bay/islands-map-8.jpg)

The islands are what is left of a crater's rim: an open ring around an inner sea, where the water is calmer than outside.
x is east, z is south, metres; the bay's middle is the origin and the middle of the map.

| Island | Size | What it is |
|---|---|---|
| **Mountain Island**, west | about 2 bays | Grey limestone up to 300 m, with ridges and valleys as water leaves them, wooded slopes that run out gently to the sea. Fishing port and olive terraces in the south, the village on the slope at about 35 m, a chapel ruin on the summit |
| **Bay Island**, middle | about 1 bay | The bay as it is, inside an island with a coast of its own |
| **Forest Island**, south | 0.6 | Closed pine and holm oak wood, a gorge, an old charcoal clearing |
| **Beach Island**, east | 0.7 | 750 m of pale sand, dunes with boardwalks, a beach bar, a lighthouse, salt pans, a farm, a cove with boat huts, a wooded ridge, the harbour with a mole and a boatyard |

About twenty small islands lie between and around them. Only **Windmill Island** (at the bay, as today) and **Bridge
Island** (between the forest and the beach) carry a bridge; the others are reached by boat or by swimming.

**Bridges:** Mountain–Bay, a high one of 541 m, built; Bay–Forest, about 410 m, built with step 5; Forest–Bridge Island–Beach,
two old ones of stone, 148 and 88 m, built with step 6 (shorter than first planned: the coasts were reshaped).

**Coasts** are natural: headlands, coves and beaches; no channel with parallel sides, no straight edge.

**Areas.** 25 squares of the bay's size, the bay in the middle. Eight of them are open sea with next to no land; they are
only ever seen from afar. West to east, north to south:

| | | | | |
|---|---|---|---|---|
| sea | sea | sea | sea | sea |
| summit | mountain | north islets | bird island | sea |
| west flank | village | **the bay** | inner sea | beach north |
| south cape | terraces | bay south | harbour | beach |
| sea | wreck | forest | forest east | sea |

Each area with a road gets three to five **composed places** (a view, a building with its surroundings, a bend worth
remembering) and the ground between them grown from rules, as in the bay. The rest is left to the builder.

**The village** is the heart of Mountain Island. About 25 houses from the bay's house kit (stone walls, tiled roofs, shutters),
a church, a square with a fountain and a café under plane trees, steps between the houses, walls with bougainvillea,
washing lines, cats, lamps that light up at dusk. The road goes through the square. Houses cannot be entered, except the
church.

**The backdrop** of today's bay (land and mountains to the west and north, ranges far across the sea) disappears: there is
real land now, and beyond the map only the sea.

## Routes

Routes on one shared map `bay-island`, by the mechanism of ADR 0010. Lengths and climbing are targets, ±10 %; The Climb's
are measured.

| Route | Way | Length | Climbing |
|---|---|---|---|
| **The Bay** | its footpaths, with boardwalks where they were too steep and as a loop at either end (owner, 2026-12-25) | 3.7 km | 92 m |
| **The Climb** | Fishing port, terraces, village square, once around the mountain, hairpins on its southern shoulder to the chapel, once round the summit; the same road back down, and home along the quay | 14.8 km a lap | 290 m |
| **Over the Bridge** | Fishing port, terraces, the high bridge, the lane over the ridge to the bay's beach, past the jetty and round the outer point, and back (built with step 4) | 5.8 km | about 140 m |
| **Island Hopping** | Over all four islands and their bridges: from the port to the bay, Forest Island, once round Beach Island, back through the gorge and home (step 6; longer than first planned, because the owner wants more to ride) | 20.9 km | 360 m |
| **Beach Round** | Once round Beach Island: long beach and dunes, lighthouse, salt pans, farm, cove, ridge, harbour (added with step 6) | 7.1 km | 68 m |
| **Forest Round** | Once round Forest Island: north coast, eastern headland, quarry, southern tip, pebble cove, charcoal burners (built with step 5; a first version of 6.9 km with switchbacks over the eastern ridge felt needlessly long, so the owner chose this one, 2026-12-26) | 4.3 km | 76 m |

Rowing courses, built with issue #302: **Regatta**, 2 km straight on the inner sea; **Around the Bay**, 7.6 km; **Grand
Tour**, 21 km around the islands.

- The climb averages 3.9 % and is nowhere steeper than 10 %; the hairpins themselves are flatter. It carries one climb marker
  from the sea to the summit, so climb banner and best times work. It is a loop that goes once round the summit and at the port along the quay, because
  one-way routes cannot share a road network yet (ADR 0055 in PR #298).
- **Roads:** the climb and Island Hopping use an old, pale, patched asphalt lane 4 m wide with stone edges, low walls on the
  outside of bends and along part of the steep flights, no markings. Forest Round uses gravel, packed earth and stone paving, 2.5 to 3 m wide. The bay
  keeps its footpaths.
- **Into the bay:** two lanes, 2.5 m wide and unpaved, join its paths where the bridges to Mountain Island and Forest Island
  arrive. Island Hopping rides the bay's coast path past the jetty and the beach, together with the riders of The Bay. See
  "The bay itself".
- `routes/bay.json` is made from the riders' line through the bay (`client/public/js/bay/pathLoop.js`). It becomes a walk over edges of the shared map, out and back on the
  same ones, and gains the two junctions, where riders may turn off as on the old island.
- The climb's way up is one direction of its edges, the way down the other. Its marker belongs to the upward direction only,
  so nothing is counted twice.
- Nothing here waits for PR #298.
- Bots ride all four routes, few on each, as on the bay today.

## On foot and by boat

People can walk everywhere, swim and take boats between all islands. Bicycles stand in the village and at the port too, kayaks
at the beach and at both harbours. The map covers all islands; a tap on the bay, the village, a harbour or the summit takes
you there, because walking across takes long. The open sea ends about 500 m off the coasts, by the gentle turning back the
bay uses today.

## The bay itself

Its paths, plants, buildings, light, water and route stay as they are. Three things change:

- around its water, its paths and its houses nothing moves. Further out its hills run into the island's own land within
  150 m. At first the whole square stayed as it was, and one saw it: "the bay island is again to square" (owner, 2026-12-25);
- the view shows the real mountain, the other islands and the inner sea instead of the backdrop;
- the two lanes above are cut through scrub and wood where nobody walks today. Without them the bay stays an island on the
  island, and its riders never meet the others. The owner said yes to them.

In the part that is kept its heights stay as they are, but for the banks of the two lanes: 8 m to either side where the land falls away, up to 20 m where the lane was cut, so that its sides are gentle. A test compares them.
What is kept follows the paths (`KEPT` in `island/shape.js`), so its edge is nowhere straight.

## How it works

1. **Area.** An area is a folder with its layout, ground, plants, buildings and warm-up views, and one description with its
   place in the grid. The bay becomes the first one; its files are wrapped, not rewritten.
2. **Ground.** Heights of all areas are computed ahead by a tool (`make bay-ground`), stored as about 2 MB per area and
   fetched when needed. The files are committed, as the client has no build step; about 20 MB in the end, so an area's file
   is committed when the area is done, not at every change. The tool computes both sides of every edge from the same
   function, so edges cannot differ. A test compares samples of the files with the code.
3. **Near and far.** Your area is there in full; a neighbour is loaded in full from about 500 m before its edge, in a
   worker and in slices of a few milliseconds, so the ride does not stutter. An area left behind is dropped. At most four
   are held in full, where corners meet.
4. **Far form.** All areas also exist in a small form that is always loaded: ground on an 8 m grid, one baked picture,
   woods as low, soft crowns, houses as simple blocks. It is what the mountain shows from the bay and the bay from the
   summit. Loading must never show as a jump: the near form fades in where the far one stood.
5. **Sea.** The water's map (depth, swell, distance to the shore) covers the whole island coarsely and your surroundings
   finely.
6. **One height everywhere.** Riders, walkers, boats, plants and the picture read the ground through one function that
   knows which area answers.

If the code turns out to need another split than this, the builder may choose it; the bay's unchanged look, exact edges
and the budgets below are fixed.

7. **The road comes before the mountain's rock.** A tool (`make bay-climb`) traces the climb on the bare form of the mountain;
   the land near the road then follows it, and rock, gullies and bands are laid over the rest.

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
3. **Mountain Island with village and climb.** The hardest part first: height, hairpins, houses, the view from the top. It is
   built in two halves: ground and road first, which the owner rides before the details are added; then rock, plants, places
   and the village. **Here we decide whether the plan holds**: is it as good as the bay, and does it run? If not, the map ends
   here: Bay Island and Mountain Island.
4. **The high bridge** between Mountain and Bay Island, port and terraces, and the lane into the bay.
5. **Forest Island** with its bridge and Forest Round.
6. **Beach Island** with harbour, Bridge Island and its bridges, which closes Island Hopping.
7. **Finish:** map, start menu, small islands, sounds of the new places, docs, languages.

Rowing follows with issue #302, on water that is there from step 3 on.

### In the start menu

Decided with the owner on 2026-12-26 (`client/public/js/view/worldChoice.js`):

- The Ride tab asks for the **world** first: two cards with a picture, Main Island and Bay Islands (working names). Below
  them are only that world's routes. The menu opens in the world last used. Not a tab of its own: the tabs say what one
  does, not where, and workouts or events may come to the islands too.
- On Bay Islands a second choice follows: **With a trainer** (the routes, as ever) or **Without a trainer**. The latter
  leaves only a name, a place to start from (bay, fishing port, mountain village, Forest Island, beach harbour, each beside
  bicycles) and one button, *Explore the islands*. A browser that cannot reach a trainer starts there.
- **Bicycles.** Everybody rides the bicycle of their profile: road, gravel, city, sleigh, or the bay's own touring bicycle,
  which the profile offers as one more choice in both worlds. The app's shapes are carried over into the bay's engine
  (`js/bay/ownBikes.js`) with the figure's seat, reach and pedals for each; they load with the first ride or walk, not
  before. What a walker borrows stays the touring bicycle. The low-poly classic rider is left out here.
- **Going elsewhere on foot.** The walk's menu offers the same five places as the start menu; the land there is built
  behind the loading screen. The bay among them is also the way out for somebody who is stuck.
- Phone paddles are not offered on Bay Islands. Tapping needs both thumbs, so one could not steer. Later,
  perhaps: take a bicycle and follow a route by tapping, the bicycle keeping to it. The simulated trainer
  is there wherever the server allows it.

- The islands have **no Low graphics** (owner, 2026-12-27): they keep their look instead of a plainer one for old devices. A
  computer on Low draws them at Medium, and whoever is on Low reads so below the worlds, with the Main Island as the way
  out. A ride there that stays slow says it once.

The old island stays the default in the start menu until the owner decides otherwise. The new routes left
`routes/drafts/` with step 7, on 2026-12-27.

## Tests

- Plain Node tests: edges of neighbouring areas meet; the bay's heights are unchanged; every route is closed, within its
  target length and never above 10 %; no tree, rock or house stands on a road; which areas are held for a place and
  direction.
- Every island has its size, water lies between them, and every coast can be climbed not far from where a swimmer arrives.
- Pictures of fixed places in every area, taken by script, looked at before anything is called done.
- The benchmark on the owner's three devices after steps 1, 3 and 7.

## Risks

- **The summit view.** All islands at once are the most expensive picture and the one that shows a cheap far form
  most. It comes in step 3 for that reason. Ways out: haze, a smaller far form, a summit that looks mainly to one side.
- **Handwork.** Three islands at the bay's quality are by far the largest part. They can be dropped from the end of the order and
  the rest still works: that is easier with islands than with one.
- **Fewer riders per road.** The old island and the new ones split the riders. Shared roads on the new ones and events only on the old one keep
  that small.
- **Two engines** stay to be looked after (ADR 0057).

## Left to the builder

File formats and split, exact coordinates of roads and houses, distances at which detail changes, names of files, the
number of bots, and which plants grow where, as long as it stays within what the bay already has plus holm oak, almond,
plane tree and bougainvillea.

## My calls, for the owner to check

- Two narrow lanes join the bay to the bridges (see "The bay itself").
- The climb is an out-and-back lap with a round of its own at each end: about the summit, and through the port along its quay.
- Asphalt lane 4 m wide on the climb and Island Hopping; everything else unpaved or stone.
- Jumping to four places on the map when on foot.
- Races and events stay on the old island for now.
- Working names: The Climb, Island Hopping, Forest Round, and the islands' names.
