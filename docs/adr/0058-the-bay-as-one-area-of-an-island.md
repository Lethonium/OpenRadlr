# 58. The bay as one area of an island that loads around you

2026-12-24 · Proposed

## Context

The bay (ADR 0057) is to grow into a small island with the same density: 9 squares of 1,280 m, about 9 km² of land.
Its engine built one square, once, behind the loading screen, and everything in it assumed that square: heights on the
page's main thread, the sea's maps, the pictures on the ground, the hills behind it as painted scenery. Nine times that
would neither load in time nor fit into a phone.

## Decision

- **Areas.** The island is a grid of 3 × 3 squares of the bay's size (`island/grid.js`). `AreaHost` holds the ones
  within 500 m of the person and lets go of them beyond 620 m, so never more than four. The bay stays
  loaded all the time, on top of these: at the far corners that makes five.
- **Beside the page.** A worker computes an area's heights, ground meshes and sea maps (`areaMaker.js`). What needs the
  graphics card is made in slices of 4 ms per frame, and the area then fades in over its far form.
- **A far form that is always there.** All nine squares on a grid of 8 m with one baked picture. It replaces the painted
  hills, so what you see on the horizon is where you can go.
- **Heights as files.** A finished area has its heights in the repository (`client/public/bay/ground/*.bin`, made by
  `make bay-ground`). Without the file they are computed on the device. They are kept to 1/32768 m: where the bay's
  trees and rocks stand is drawn by lot against the heights, and with heights rounded to 8 mm half of them moved.
- **Land nobody has shaped yet** is plain: the sketched shape with grass, scrub and rock painted on it, and nothing on it.
- **One sea in two layers.** The water shader already uses all 16 textures a device must offer. So its two maps became
  texture arrays with a coarse layer for the island and a fine one for the area the person is in; `seaLayers.js` is the
  only reader, for the shaders and for the boats.

## Consequences

- An area can be finished on its own and replaces its plain form without touching the others.
- The first visit downloads 5 MB of heights. Each further finished area adds up to that, but only when somebody goes there.
- Changing the bay's shape by a hair moves its trees. `client/test/bay/heightFile.test.js` fails until the files are
  made again.
- Lots drawn from one long sequence are fragile. New areas should draw theirs per place, not in a row.
- Next to a border the fine sea map changes with the person, over half a second; the far shore of a neighbour has its
  foam where the coarse map puts it.
