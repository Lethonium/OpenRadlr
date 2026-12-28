# 0059 — The Bay Islands' 2D map is made of pictures taken from above

Date: 2026-12-28 · Status: accepted

## Context

The 2D map (ADR 0037) is drawn on the device from the scene the 3D world is built from. The Bay Islands have an engine
of their own (ADR 0057) and no such scene, so they had no map: a device too slow for that engine could not ride there.

## Decision

- The islands are photographed once from straight above with their own engine (`make bay-photos`,
  `client/bayPhotos.mjs`) and shipped as WebP squares of 128 m along every road, 5 pixels per metre
  (`client/public/bay/above/`). Which squares there are follows from the road network (`bayPhotoPlan.mjs`).
- The 2D map draws them in place of its painted tiles (`view2d/pictureTiles.js`); riders, names, the draft band, the
  tint of the hour and headlights are drawn over them as on the Main Island. `View2D` takes them as `pictures`.
- Riders are placed by the islands' ways (`bay/ways.js`), as in 3D.
- Without WebGL 2 the map still works; riders are dots then, because their sprites cannot be baked.
- When the islands in 3D were too much for a device, its rides there start on the map
  (`openradlr.islandsOnMap`), without touching the view stored for the Main Island.

ADR 0037 rejected pre-rendered pictures for the Main Island: four seasons, riders that change, assets that change
often. Here there is one season, only the ground is a picture, and the routes are fixed.

## Consequences

- The map costs next to nothing to draw and shows every detail of the islands.
- **The pictures go stale.** Whoever changes how the islands look runs `make bay-photos` again for the squares concerned.
  A test notices moved roads and missing files, not a moved house.
- About 15 MB more in the repository and in the installed app; a rider loads only the squares they pass.
- The tool changes a few shaders of the engine on their way to the browser. It stops with a message when one of those
  places has changed.
- What moves on the islands (boats under way, animals, waves) does not move on the map.
