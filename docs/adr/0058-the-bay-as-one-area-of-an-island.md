# 0058 — The bay as one area of a map of islands that loads around you

Date: 2026-12-24 · Status: accepted · Builds on [0057](0057-the-bay.md)

## Context

The bay (ADR 0057) is to grow into a map of its own with the same density: four islands and many small ones on 5 × 5
squares of 1,280 m, about 7 km² of land, with a mountain of 300 m.
Its engine built one square, once, behind the loading screen, and everything in it assumed that square: heights on the
page's main thread, the sea's maps, the pictures on the ground, the hills behind it as painted scenery. Many times that
would neither load in time nor fit into a phone.

## Decision

- **Areas.** The map is a grid of 5 × 5 squares of the bay's size (`island/grid.js`). `AreaHost` holds the ones
  within 500 m of the person and lets go of them beyond 620 m, so never more than four. The bay stays
  loaded all the time, on top of these: far from it that makes five. Squares of open sea are never held.
- **Beside the page.** A worker computes an area's heights, ground meshes and sea maps (`areaMaker.js`). What needs the
  graphics card is made in slices of 4 ms per frame, and the area then fades in over its far form.
- **A far form that is always there.** All squares on a grid of 8 m with one baked picture. It replaces the painted
  hills, so what you see on the horizon is where you can go.
- **Heights as files.** A finished area, and every neighbour of the bay, has its heights in the repository (`client/public/bay/ground/*.bin`, made by
  `make bay-ground`). Without the file they are computed on the device. The bay's are kept to 1/32768 m: where its
  trees and rocks stand is drawn by lot against the heights, and with heights rounded to 8 mm half of them moved. All others are kept to 1/256 m.
- **Land nobody has shaped yet** is plain: the sketched shape with grass, scrub and rock painted on it, and nothing on it.
- **The mountain grown, not written.** `make bay-mountain` lets a small erosion model shape 300 m of rock and stores it as a
  grid (`island/massifGrid.js`); ridges and valleys as water leaves them could not be had from a formula. A first mountain
  of 1,000 m, from a formula, was too large and too steep for the island.
- **The road before the rock.** `make bay-climb` finds the 7.1 km of The Climb on that bare mountain by least cost at a gentle
  grade and writes its line to a file. The land near the road follows it, gullies and bands of rock are laid over the rest
  (`island/shape.js`), and level places for houses are cut in (`island/pads.js`).
- **Finished areas are made by the worker too.** It sows the plants (`island/sow.js`: every cell of 16 m draws its own lots) and
  builds the houses as plain arrays (`island/sites.js`); the page hands them to the graphics card step by step.
- **Woods and houses from afar.** `ground/crowns.bin` (264 kB) keeps 30,000 trees of the finished areas. From another area
  each is the picture it is from 170 m on anyway, and a house is a block with its roof, so nothing jumps when an area comes in.
- **The bay's rim is the island's.** The bay's height file stays as it came, because its lots hang on it, and its plants are
  still drawn on it. When the area is made, the land beyond its water, paths and houses is replaced by the island's own form
  (`reshaped` in `island/shape.js`), and what stood there gives way to the island's wood (`worlds/bay/rim.js`).
- **Ways and walls traced ahead.** Like the climb, the lane over the ridge (`make bay-crossing`) and the walls of the olive
  terraces (`make bay-terraces`) are found by a tool and kept as lists of points. The terraces follow the slope that the road
  asks for, so road and strips agree, and the land takes its steps from the same function.
- **Forest Island the same way.** `make bay-forest` finds the lane from the bay over the southern ridge, the line of the
  timber bridge, the way round the west and through the gorge, and the one through the east, and keeps them as points
  (`island/forestLines.js`). The eastern way passes a few places given by hand; between them the tool looks for the way that
  climbs and digs least, once along the coast and never back beside itself, then rounds it and moves it to where the slope carries it. The gorge is cut into the land before the
  ways are laid (`island/gorge.js`), and its walls get a sowing of rocks of their own.
- **Beach Island as well.** `make bay-beach` finds the lane over Bridge Island and the way round the beach, and keeps them in
  `island/beachLines.js`; the beaches, dunes and level grounds are functions of the place (`island/beachLand.js`). Where the
  way runs through the dunes it lies on boards (`worlds/beach/plan.js`). The harbour uses the same builders for quay, mole and
  sheds as the fishing port (`worlds/port/stone.js`), both bridges the same as the high bridge (`worlds/crossing/viaduct.js`).
- **Only roads that a route rides are offered.** Riders in the bay follow lines (`js/bay/ways.js`), so one can only turn onto a
  road that some route rides in that direction. A junction therefore leaves out the others (`routesOnly` in
  `js/ride/junction.js`): nobody is offered the way down the gorge, which only Island Hopping rides, upwards.
- **Two worlds in the start menu.** The Ride tab lets one choose the main island or the bay's islands and lists only that
  world's routes. On the bay's islands whoever has no trainer explores: one button, no phone paddles, no simulator
  (`js/view/worldChoice.js`; `?simulator` brings the latter back for trying a route out).
- **Coasts from a few arms and coves** (`island/coast.js`), bent by noise, worked out place by place when first asked for, as
  the page needs only a few of them.
- **One sea in two layers.** The water shader already uses all 16 textures a device must offer. So its two maps became
  texture arrays with a coarse layer for the island and a fine one for the area the person is in; `seaLayers.js` is the
  only reader, for the shaders and for the boats.
- **Sounds ask the land.** The bay's sound read everything from the bay's layout. Now `island/hearing.js` answers for any place
  how far the water is, what its edge is made of and how close the trees stand: the layout inside the bay, the ground itself
  elsewhere. `island/soundPlaces.js` lists what makes a sound of its own (masts, roofs, springs, the wind pump, the gulls).

## Consequences

- An area can be finished on its own and replaces its plain form without touching the others.
- `ground/` holds 15 MB. A first visit downloads 9 to 11 MB in all, depending on where it starts, 5 MB of it the bay's own heights; each further
  finished area adds 0.1 to 1.3 MB, but only when somebody goes near it.
- Changing the mountain means running its tools one after another: `make bay-mountain bay-climb bay-crossing bay-terraces bay-forest bay-beach bay-lane bay-ground bay-routes`.
- Changing the bay's shape by a hair moves its trees. `client/test/bay/heightFile.test.js` fails until the files are
  made again.
- Lots drawn from one long sequence are fragile. New areas draw theirs per place.
- Next to a border the fine sea map changes with the person, over half a second; the far shore of a neighbour has its
  foam where the coarse map puts it.
