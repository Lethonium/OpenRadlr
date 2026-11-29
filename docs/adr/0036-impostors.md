# 0036 — Far trees as baked, live-lit impostors

Date: 2026-11-29 · Status: accepted · Builds on [0034](0034-three-js-renderer.md) and [0035](0035-frame-budget.md)

## Context

On the owner's phone Medium held its frame rate only at about 70 % resolution. The woods were one of
the costs we could cut without losing anything on screen: every 300 m chunk of every tree kind drew
its leaf cards near and a light hull far, out to 2 km at Medium, so a view over the hills drew
about 90 forest draw calls per frame. Beyond that reach the hills were bare, and the far hulls
popped in late. The 2D views (#145) bake sprites of the same assets with their own baker.

## Decision

- **Hemi-octahedral impostors** for the eight tree kinds (`broadleaf`, `birch`, `poplar`,
  `cypress`, `pine`, `olive`, `almond`, `umbrellaPine`): each kind is photographed from 8 × 8
  directions over the upper hemisphere (`bake/octahedral.js`), so the view nearest the camera is
  found by arithmetic and three neighbours are blended (Medium and up; Low takes the nearest).
- **Baked on the device**, at load, not shipped: the season, the level's tile size and the assets'
  own code decide the pictures, so a new season or a changed tree needs no asset pipeline. A bake
  takes about a second on a desktop (8 kinds, 3072 × 1536 at Medium); the first world waits for it
  (at most 10 s) so the far trees are there from the start, later bakes run within 4 ms of each
  frame and swap in with the woods.
- **Lit live, not baked lit:** the atlas holds unlit colour and the surface direction in the tree's
  own space, and the impostor material is Three's standard one with hooks, so the sun, the sky, the
  time of day, cloud shadows and the height fog light the pictures like the 3D trees.
- **One baker for both outputs:** `bake/bakeCore.js` stages an asset, frames an orthographic camera
  and runs work within a budget; `impostorBake.js` writes the atlas, `spriteBake.js` the 2D views'
  lit sprites (#145 drops its own baker for it).
- **Switch per kind:** the level's distance for a 10 m tree, scaled by the kind's height, never
  inside the sun's 130 m shadow box where there are shadows (Low 220 m, Medium 260 m, High 320 m,
  Ultra 420 m before calibration). Across a band of 10–15 % the 3D tree and its picture cross-fade
  by dither with the same screen pattern, so every pixel is drawn by exactly one of them. Both sides
  take the distance from the height the bake measured, so the two halves always meet.
- **Pictures only of their own season and level:** after a season change the 3D far trees stand in
  until the new atlas is baked; a device that cannot bake (no render target, context lost) keeps
  them for good.
- **Test switches:** `?impostorNear=0.5` moves every switch (clamped to 0.25–4), `?off=impostors`
  turns the pictures off; both show in the frame-rate readout and the performance log, which also
  records each bake's time.

## Numbers (desktop, Medium, drone view, emulated in headless Chromium)

| | forest calls / frame | impostor calls / frame |
|---|---|---|
| `?off=impostors` | 87 | — |
| impostors | 14 | 14 |

Triangles go up by about 15 % (two per far tree, to 6.5 km instead of 2 km); they are quads with a
cheap vertex stage. The atlas is 3072 × 1536 per texture at Medium and up (2048 × 1024 at Low):
about 50 MB for both with mipmaps, tiles capped at 96 px (a 10 m tree at 260 m is about 45 px on a
phone).

## Consequences

- Hills are wooded to the horizon at every level, Low included, for fewer draw calls than before.
- The far trees no longer cast shadows (they are past the shadow box) and do not sway in the wind.
- A season change rebakes (about half a second on a desktop, spread over frames).
- The animals are now the biggest draw-call cost of a view over the hills (about 125 per frame at
  Medium); other repeated kinds (bushes, the fauna, buildings) can use the same baker and layer
  (step 3, its own plan).
