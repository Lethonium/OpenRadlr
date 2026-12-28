# Textured house facades (design, 2026-12-01)

Piece 5 of the asset pass (`2026-12-01-asset-pass-design.md`).

## Why

Houses are built only from vertex-coloured shapes: every window, frame, shutter, sill, beam and quoin is its own
quad or box. Low drops the frames, sills and chimneys and keeps flat walls with dark panes, so villages look flat
exactly on the devices that cannot afford more triangles. The owner's rule: detail without depth goes into a texture,
geometry stays for depth and only on High and Ultra.

## What is built today

- `assets/buildings/house.js`: four styles (cottage, whitewashed, timber, stone); walls are boxes, windows are quads
  (glass, frame) plus boxes (sill, flower box), shutters quads, timber beams and stone quoins quads, a door box.
  `detail: false` (Low) keeps the walls, roof, glass quads and door.
- `scene/buildingMerge.js`: every house of a village merged into one geometry and one vertex-coloured
  `MeshStandardMaterial` with a tri-planar grain (three texture reads) on walls and roofs.
- Night: the glass quads have twins in a `glows` list that the world lights at night.

## The design

**One facade atlas, drawn by code at load** (like `foliageTextures.js`: typed arrays, deterministic, node-testable),
about 1024 x 1024 texels, sRGB, mipmapped:

- per style a *window bay* tile: the wall's own surface (plaster grain, stone courses, timber beams) with one window
  in it: glass, frame, sill line, shutters for the styles that have them, painted with light and shade;
- per style a *plain wall* tile (no window), a *door* tile, and a *roof* tile (rows of tiles or slate);
- the alpha channel says how much of a texel takes the house's vertex colour (wall plaster, roof) and how much keeps
  its own painted colour (glass, frames, shutters). One shader line: `rgb = mix(tex.rgb, tex.rgb * vColor, tex.a)`.
  Shutter colours come as two or three variants per style in the atlas, picked per house.

**UVs in bays.** The house generator already splits each wall into whole window columns (`w / 2.6`) and floors (3 m).
Each wall gets UVs so one tile is exactly one bay of one floor, so windows land where the glows are. Roofs get UVs in
metres along the slope.

**Per level:**

- Low and Medium: walls and roofs as textured boxes, and nothing else on the facade: about as many triangles as today (see the asset pass's "As built").
  The door is its bay's tile.
- High and Ultra: the same textured walls, plus the geometry that has depth: sills, flower boxes, door canopy and step,
  chimneys. The flat quads (frames, panes, shutters, beams, quoins) are gone on every level: the texture has them.
- Night: the glow quads stay as they are, on the painted glass.

**Cost:** one atlas read per building pixel replaces the tri-planar grain's three, so a house pixel gets cheaper.
Triangles stay about even (bays and the tiled roof take back what the frames saved). One material for all houses, so merging and draw calls stay as they are.

## Approaches (decided 2026-12-01)

- A. Atlas drawn by code at load: chosen.
- B. Painted or photo image files: no art for it.
- C. Facades drawn in the fragment shader: per-pixel maths on GPUs short of pixel power.

## Left to the builder

The atlas layout and size, the painting of each tile, how farm buildings, the café and the other buildings follow
(piece 6), and whether the far twin uses the atlas too (likely: one read, and the windows then show from afar).
