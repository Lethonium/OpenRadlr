# Trees to the horizon: baked impostors for repeated scenery

Date: 2026-11-29 · Branch: `feat/polished-world` (PR #144) · Status: design, awaiting approval

## Intent

The new Three.js world must run at full resolution on a mid-range phone: Medium at a steady 100 %, High if
possible. Today it does not. The owner's phone (logs and screenshots, 2026-11-28/29) holds 60 fps at Low but
drops Medium to 67–80 % resolution. And the world looks wrong at a distance: the ride camera sees 9 km, but trees
end at 1.4 km (Low) / 2 km (Medium), so the hills beyond are bare and trees pop in at that edge.

This design fixes both with the standard technique for distant scenery in games: **impostors**. Each kind of
repeated object (a tree species, a bush, a rock, a hay bale, …) is baked once on the device into small pictures
from many directions; every object of that kind beyond a switch distance is drawn as one camera-facing quad that
shows the right picture, lit live like the 3D models. All of them together cost a few draw calls, and they reach
the horizon from the first frame.

The owner also wants the switch as close to the camera as still looks right (2026-11-29: "if we can do it up to
1 km or so, we are even saving rendering"). A 128-pixel view of a 10 m tree has as many pixels as the tree covers
on a phone screen from about 60 m on, so switching at a few hundred metres is realistic: then impostors replace
most of the 3D scenery, not only the far trees, and that is where the big saving is. The switch distance per kind
and level is therefore found by measuring and looking, not fixed up front.

The owner asked for best practice ("make sure that we do it right"). The approach below is the one current
engines ship (Unreal's and Fortnite's octahedral impostors, Ryan Brucks' "Octahedral Impostors").

## Goals

- Trees fill the hills to the horizon (as far as the fog lets anything be seen), at every level, from the first
  frame the world is shown. No bare hills, no tree line moving with the rider.
- A general system: any repeated, instanced kind can opt in; trees first, then the other kinds that cost the most
  to draw (see Which kinds).
- The switch to 3D is as close as still looks right: per kind and level, calibrated on shots and the owner's
  phone (target: a few hundred metres for trees, less for small objects), with a URL switch to try distances
  live.
- Far trees cost little: draw calls for the forest drop from hundreds (one instanced mesh per tree kind per
  300 m square, near and far) to the near 3D chunks plus a handful for all impostors.
- Impostors look right from the ride camera (low, near-horizontal) and the drone and menu cameras (high,
  looking down), and in every light: sun position, time of day, night, season, weather.
- The change from impostor to 3D tree is not visible as a pop: a short distance-based cross-fade.
- Seasons keep working: bare winter crowns, autumn colours.
- Measurable: on the owner's phone at Medium, the performance log (View > Frame rate > Save log) shows fewer
  draw calls and more frames or a higher resolution than before.

## Non-goals

- Baked shadows and ambient occlusion: a separate, later design, informed by the `?off=` logs.
- Unique, non-repeated objects (villages, farmsteads, landmarks, the café, bridges): one impostor per object is a
  different technique (each is baked on its own); a later step can reuse the baker for their far versions.
- Fields and crop plants (ground paint and stalk layers already handle distance), roads, terrain.
- Changing where trees stand (the plan) or the near 3D trees' look.
- Changing the 2D views (PR #145) themselves: they move onto this baker (see One baker) when #145 next takes in
  this branch, as part of #145.
- Cached bakes on disk: the bake is small enough to redo each session (see Baking).

## Anti-goals (failure even if it works)

- A visible flat cut-out: billboards that turn with the camera, especially seen from above in the drone view.
- Halos or dark fringes around far trees (unbled alpha edges in mipmaps) or shimmering crowns.
- Far trees lit differently from near ones: bright at night, wrong side lit, missing the season or the fog.
- A freeze while baking (the owner just spent rounds removing hitches): the bake must not block a frame for more
  than a few milliseconds, and must not add mid-ride shader compiles or uploads (see the hitch log).
- More GPU memory than a phone can take: the atlas stays in the tens of megabytes.
- A regression at Low, where the owner's phone runs at 60 fps today.

## Current state (what the builder starts from)

- `view3d/scene/plantChunks.js` builds every planted kind (from `plan.trees`, `STRIDE` = 5 numbers: x, y, z,
  yaw, scale) into 300 m chunks; each chunk has a `near` group (hull + leaf cards) and a `far` group (a light
  hull), one `InstancedMesh` per part. `update` shows near within `reach.near`, far within `reach.far`.
- `forestLayer.js` uses it with `reach = { near: treeLod.cards, far: treeLod.hulls }` (quality.js: Low 420/1400,
  Medium 600/2000, High 750/2600, Ultra 1300/3600). `roadsideLayer.js` and `scrubLayer.js` use the same chunks
  for verge trees and bushes.
- Tree assets: `view3d/assets/nature/` (`broadleaf`, `birch`, `poplar`, `cypress`, `pine`, `olive`, `almond`,
  `umbrellaPine`, `bush`, …). `asset.parts({ season, detail, uniforms, own })` returns `{ near, far }` arrays of
  `{ geometry, material, depth? }`; leaf cards are alpha-tested; colours are per-vertex and per season
  (winter crowns are bare twigs).
- Materials get shared hooks from `assets/materials.js` (`addHook`, `cloudShadows`, `heightFog`); every world
  material is a `MeshStandardMaterial`. Lighting: hemisphere + sun (`worldScene.js`), night lamps by night.
- Engine (`view3d/engine/engine.js`): one renderer per canvas; shaders are compiled ahead (`warm`), the world
  is uploaded ahead (`preupload`, `engine/preload.js`), quality levels in `quality.js`, static layers' matrices
  fixed once (`STATIC_LAYERS` in `worldScene.js`).
- The forest layer is rebuilt on a level or season change (`worldScene.js` staged rebuild).
- PR #145 has a sprite baker (`view2d/sprites/baker.js`) for the 2D views: lit colour sprites (side view and
  top-down with a shadow on a catcher ground) through a second WebGL context into canvases, a frame at a time
  (`start/step/cancel`). It cannot make impostors as it is (no normals, CPU canvases only), so this design builds
  one baker both can use (next section). Its framing code is the starting point.

## Approaches considered

1. **Single-view billboards** (one baked side view per kind, turned to face the camera). Cheapest. Rejected:
   reads as a flat cut-out from the drone and menu cameras, and the light is baked in, so dusk and night are
   wrong.
2. **Hemi-octahedral impostors with live lighting** — chosen by the owner (2026-11-29). Each kind is baked
   from a grid of directions over the upper hemisphere into colour and normal maps; the shader picks and blends
   the views nearest the camera's direction and lights the result like any other world material.
3. **3D far trees to the horizon, merged into fewer meshes.** No baking, but millions of triangles at a
   distance: the opposite of cheap on a phone. Rejected.

## Design

### Overview

A new **impostor layer** draws every object of an opted-in kind beyond its switch distance as one quad, from a
per-kind atlas baked on the device. The 3D `far` parts of those kinds are no longer built; the near 3D parts stay
as they are, but only out to the switch distance (which replaces `treeLod.cards` and the other layers' reaches
for those kinds). Around that boundary 3D models fade out and impostors fade in over a short band.

```
camera ── 3D models (as today) ── fade band ── impostors ──────────────────────── fog / horizon
          0 … switch distance      ~±10 %       … impostor reach (several km)
          (per kind and level, calibrated: a few hundred metres for trees, less for small kinds)
```

### Which kinds

Any kind whose asset opts in (a flag on the asset, e.g. `impostor: true`) and is placed as instances. In order:

1. **Trees** (`broadleaf`, `birch`, `poplar`, `cypress`, `pine`, `olive`, `almond`, `umbrellaPine`) from the
   forest and roadside layers: the bare hills and most of the forest's draw calls.
2. **The other repeated kinds that cost the most to draw**, measured rather than guessed: per layer, the draw
   calls and triangles at Medium on the ride (`?stats`; the preload candidate counts showed scrub ~1270, roadside
   ~1190, field edges ~650, land rows ~160 drawables). Likely candidates: `bush`, `lavender`, `rock`, `hayBale`
   (roadside and scrub), orchard and vine rows (`landRows`), hedge and wall pieces (`fieldEdges`) if their
   pieces read correctly as impostors (long, thin pieces may not: measured and looked at, then decided).

Each kind gets its own switch distance (a small bush can switch much closer than a 12 m poplar). Kinds that do
not look right as impostors at a useful distance stay 3D.

### The atlas

- Per kind, a square grid of N×N views on a **hemi-octahedron** (directions above the horizon). N = 8 is the
  usual choice (64 views); the builder may settle on less if the look holds (measured in shots).
- Two textures per atlas, same layout:
  - **colour**: the kind's unlit albedo (vertex colours, leaf textures) with alpha;
  - **normal**: the surface normal in the tree's own space, packed to RGB, plus depth in A if the builder uses
    depth-based blending (optional).
- One atlas texture pair for all kinds of a season (kinds side by side), so all impostors share one material.
- View size per level from a quality key (e.g. `impostors.tile`): Low 64–96 px, Medium 96–128, High/Ultra
  128–192. Atlas size follows (e.g. 9 kinds × 8×8 views × 128 px ≈ 3072×3072 at most; keep within 4096 and
  within ~50 MB for both textures with mipmaps).
- **Edge bleeding**: empty texels next to the silhouette get the neighbouring colour/normal (a dilation pass
  after baking) so mipmaps do not darken the edges. Alpha uses alpha-to-coverage where MSAA is on, alpha test
  otherwise, with the alpha threshold kept stable across mip levels (best practice: scale alpha by mip, or
  "alpha-tested mipmap coverage preservation"); the builder picks what holds up in shots.

### One baker for both (owner, 2026-11-29)

There is to be one baker, not two: the impostors and the 2D views of #145 use the same one.

- **Core** (shared): builds an asset (its parts for a season and detail) into a small bake scene, fits an
  orthographic camera to its bounds for a given direction, and runs jobs a few views per frame within a time
  budget (`start/step/cancel`, as #145's), on a **renderer passed in**.
- **Outputs**:
  - *impostor atlas*: unlit colour and object-space normal of N×N hemi-octahedral directions into GPU render
    targets (below), with the 3D view's own renderer;
  - *lit sprites*: the 2D views' side and top-down pictures, lit by the season's day (night lamps on), with the
    ground shadow on a catcher, read into canvases — what #145's baker makes today, with its own small renderer
    because a device riding in 2D may have no 3D view.
- This branch builds the core and both outputs, with tests for the sprite output that match what #145's baker
  produces (frame sizes, origins, pixels per metre); #145 then deletes its baker and uses this one.

### Baking (impostor atlas)

- On the device, with the engine's own renderer (no second WebGL context, no read-back to the CPU): each view
  is rendered with an orthographic camera fitted to the kind's bounds into its tile of the atlas render
  targets. Colour pass: the asset's materials swapped for unlit copies (same vertex colours, maps, alpha test,
  side). Normal pass: a material writing the object-space normal (alpha-tested with the same maps).
- Uses the kind's **near** parts (the most detailed), season as the world's.
- Spread over frames like the rest of the engine's ahead-of-time work: a few views per frame, within a time
  budget, during the world's warm-up (`View3D.#warm`) or the staged rebuild, never in one blocking call. Its
  render targets and materials are compiled and uploaded before the ride shows (no hitch-log entries mid-ride).
- Rebaked on a season change (the crowns change); a level change rebakes only if the tile size changes.
- Cost check: 9 kinds × 64 views × 2 passes of one small tree each is little GPU work; measured on the owner's
  phone through the log (an event line "impostors baked in N ms").

### Drawing

- One `InstancedBufferGeometry` quad with per-instance attributes (position, yaw, scale, kind/atlas tile;
  about 6 floats per tree), built from the same `plan.trees` data as the chunks. Static: uploaded once (and
  ahead, by the preload queue).
- Split into a few large cells (e.g. 1–2 km) so the GPU still culls what is behind the camera; one draw call
  per cell. The builder may choose one mesh for the whole island if culling buys nothing.
- Vertex shader: the quad faces the camera (spherical billboard sized from the kind's bounds), picks the
  octahedral cell for the camera's direction in the tree's own space (yaw included), passes the three nearest
  views and their weights.
- Fragment shader: samples colour and normal from those views, blends them (simple weight blend; depth-aware
  parallax is optional), discards by alpha, and hands albedo and normal to **the standard world lighting**:
  the material is a `MeshStandardMaterial` with hooks (as `assets/materials.js` does), so sun, hemisphere,
  night lamps, fog (`heightFog`) and cloud shadows (`cloudShadows`) apply as to every other material. It does
  not cast shadows (all impostors are far beyond the shadow box) and receives cloud shadows.
- A per-instance distance fade: an impostor shows from `fadeStart` on (screen-door dither, no blending), the
  near 3D trees disappear by the same rule from the other side, so a tree is never missing and never doubled
  for long. The near trees' fade needs a small hook on their materials (dither by instance distance); the
  chunk-level visibility in `plantChunks.update` stays as the coarse cut.
- Far end: impostors are drawn out to `impostorReach` (several km per level, about where the fog hides them);
  past it nothing.

### Quality levels and calibration

New keys in `quality.js` (names are the builder's): impostor view size, reach, whether to blend three views or
take the nearest (Low), fade band width, and the switch distance per kind (or per size class) and level.
`treeLod.hulls` goes away. All levels get impostors, Low included.

Two limits on how close a switch may go:
- **Shadows.** The sun's shadow map covers about 130 m around the rider (`SUN.shadowHalf`); 3D models in it cast
  shadows, impostors do not. A switch inside that range would make shadows vanish at the switch, so switches
  stay beyond it at levels with shadows, unless impostors are made to cast shadows (a depth pass over the same
  quads; the builder's call if calibration wants closer switches).
- **Wind.** 3D crowns sway (`uWind`), impostors are still. Not visible at a few hundred metres; at closer switches
  a cheap whole-quad sway in the vertex shader is enough.

The switch distances are found, not guessed:
- Start from the pixel match: switch where the kind's height on screen (a phone held upright, the ride camera's
  field of view) falls to about the view tile's size, then try closer and farther in shots.
- A URL switch for trying it live on a phone, e.g. `?impostorNear=0.5` (a factor on every switch distance),
  shown in the frame rate readout and the performance log like `?off=`.
- Settle per level on shots (ride, close to a wood and a verge; drone) and the owner's look on his phone; record
  the chosen numbers and why in the ADR.

### Where it fits

- New: `view3d/impostors/` (or under `view3d/scene/` and `view3d/engine/`, the builder's call): pure modules
  for the octahedral mapping and atlas layout (unit-tested), the baker (engine-side), the impostor layer.
- `plantChunks.js`: no far parts for impostor kinds; near parts get the fade hook.
- `worldScene.js`: the impostor layer joins the layers (static: `STATIC_LAYERS`), rebuilt with the forest on a
  season or level change, part of the staged rebuild and its warm-up.
- `engine/preload.js` picks up the new instance buffers like any object.
- Docs: an ADR for the impostor technique (`docs/adr/`), next to 0035.

## Order of work

1. The impostor system with trees only (baker, atlas, layer, fade, quality keys, URL switch).
2. Calibrate the trees' switch distances; owner checks on his phone (performance log before/after).
3. Measure the other repeated kinds' cost; opt in those that pay off and look right, one kind at a time, each
   with its own distance.

## Verification

- Unit tests (plain node): octahedral direction ↔ cell mapping and its inverse, atlas tile layout, instance
  packing from `plan.trees`, fade ranges per level, quality keys present and ordered by level, the layer's
  dispose frees everything (tracker), no far 3D parts left for impostor kinds.
- Shots (`worldShots`, ride and drone, summer and winter, day and night): before/after pairs; hills filled to
  the horizon; no halos; no visible switch at the fade band.
- Emulated phone (Playwright): draw calls per frame before/after (`?stats`), no mid-ride shader links or big
  uploads (the existing watch scripts), bake time.
- The owner's phone: the performance log at Medium and High, before/after.

## Left to the builder

- Exact view grid (N), tile sizes, fade band, reach per level, cell size and the switch distances: start with
  the numbers above and settle them on shots and the phone log.
- Which of the non-tree kinds opt in, after measuring them.
- Whether depth is baked and used for parallax-correct blending.
- Mip and alpha handling details, as long as the anti-goals hold.
- File names and module boundaries within `view3d/`.
