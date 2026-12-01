# Asset pass: grass to the road, hedged fields, leafy hedges, a fuller birch, textured houses (design, 2026-12-01)

## Why

The owner rides the island at Low on a tablet and Medium on a phone. Several assets look odd there, and Low and
Medium look flat because they cannot afford the detail High and Ultra build out of triangles. The owner's rule for
this pass: **detail that does not need depth goes into a texture**; real geometry only where it adds depth, and only
on High and Ultra.

Goals: the four look fixes from the owner's notes (2026-11-30), and houses that do not look flat at Low and Medium.
Non-goals: new assets, a new art style, image files. Anti-goals: anything that costs the tablet more per pixel
(it is pixel-bound: alpha-tested overdraw and per-pixel shader maths are what it lacks).

## Approaches (for the textures)

- **A. Textures drawn by code at load (chosen).** Like the leaf textures (`foliageTextures.js`): typed-array drawing,
  no canvas, deterministic, testable in node. One shared atlas, one texture read per pixel.
- B. Painted or photo image files: richest, but needs art the project does not have.
- C. Facades drawn procedurally in the fragment shader: per-pixel maths on GPUs that lack pixel power. Ruled out.

## The pieces, in order (one commit each, screenshots before/after)

1. **Grass up to the road.** The grass clearance texture today is 0/1 per 4 m mask cell, cleared out to asphalt +
   verge + 0.5 m, read nearest: grass stops in steps 1–5 m from the asphalt. Instead it stores the distance to the
   nearest road edge, read with linear filtering, and the shader turns it into 0/1 at a line just off the asphalt.
   A distance field interpolates exactly along straight edges, so the line follows the road. Same texture read.
2. **Crop fields get a hedge (a wall in the dry south), no single plants.** The field surface keeps its shader-drawn
   rows; the stalk band along the edges and the interior plants go (all levels). The hedge or wall round the field
   uses the land-use edge segments (`parcelEdges`) and the region's edge kind.
3. **Hedges look like hedges.** Low and Medium: the box wears a leaf texture (no cut-outs, no overdraw). High and
   Ultra: a hull covered in leaf cards with a ragged top, using the trees' foliage material.
4. **A fuller birch.** Not more cards (each costs overdraw): a denser leaf texture on somewhat bigger cards, and the
   inner hull smaller and darker so it reads as depth.
5. **Textured houses.** A facade atlas per house style: wall grain (plaster, stone, timber beams), windows with frame,
   shutters and sill, the door, roof tiles. Low and Medium: walls and roof as textured boxes, fewer triangles than
   today. High and Ultra: the real sills, flower boxes and shutters stay on top. Night window glow keeps working.
   This piece gets its own short design before it is built.
6. **Other buildings and street details** the same way, after the houses.

Branch `feat/asset-pass`, from `feat/perf-bench` (PR #159), its own PR.

## Follow-ups (owner, 2026-12-01)

- **Low trees without leaf cards.** On Low, a tree's crown is its hull wearing a leaf texture (like the hedges: opaque,
  tiling, tinted by the season's colour) instead of hull plus cut-out leaf cards. No gaps, so no alpha-tested
  overdraw, and fewer triangles: cheaper on the tablet, which is pixel-bound. Medium and up keep the cards. The hull
  then needs a rounder, lumpier shape (more detail than the 20-face blob it is today) and UVs that keep the leaves'
  size; the far body and the tree pictures (impostors) stay as they are.

## As built (2026-12-01)

- **Low trees without leaf cards: done.** On Low the crown is 2–3 lumpy ellipsoids (the clusters grouped) wearing the
  tiling leaf mass texture; Medium and up keep the cards.
- **Street markings stay geometry.** The asphalt texture repeats every 12 m in both directions, so painted lines would
  need a texture per lane count, and where two roads overlap at a junction both surfaces would show their lines and
  flicker. The marks are small quads that cost few pixels, so baking them would save almost nothing.
- **Triangles.** A Low house is about as cheap as before (88–100 triangles against 94–110), not clearly cheaper: the
  bays and the tiled roof take back what the dropped frames saved. The gain on Low and Medium is the look, at the
  same cost, and one texture read for every building's grain instead of three.
- **Not done:** painted windows on the café and the spin studio (their own layer), Low crowns for the pines
  (`pine.js`), and a dark band seen behind some fields.
