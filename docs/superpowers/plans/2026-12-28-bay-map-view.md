# The Bay Islands on the 2D map: plan

**Goal:** the Map view on the islands' six routes, light, without their 3D engine, chosen like on the Main Island.

**Spec:** `docs/superpowers/specs/2026-12-28-bay-map-view-design.md` · **Decision:** `docs/adr/0059-bay-map-from-pictures.md`

1. **Tiles from pictures.** `view2d/pictureTiles.js`: `createPictureTiles({ sizeM, urlOf, load, … })` with the painted
   tiles' interface (`beginFrame, tile, finishFrame, bytes, clear, count`) plus `waiting()`. Nearest first, a few at a
   time, the squares round the view ahead, least recently used let go, failures tried again later.
   `createMapView` takes `tiles`; people on foot are drawn.
2. **`View2D` over pictures.** Option `pictures: { tiles, place }`: no scene, no side view (`hasSide`), goes on without
   the sprite baker.
3. **Places.** `placeOnMap(route, rider)` in `bay/ways.js`; `bay/aboveTiles.js` with the list of squares.
4. **The camera tool.** `bayPhotoPlan.mjs` (which squares, tested), `bayPhotos.mjs` (Playwright), `make bay-photos`.
5. **The ride.** `bayViewMode`, `slowBayAction`, `bayCrashAction` in `bay/bayRoute.js`; `main.js`: load the map without
   the engine, switch both ways, no side view there, the engine silent behind the map, slow and crashed devices to the map.
6. **Words and pictures of the menu** in four languages; the 3D and Map cards show the islands.
7. **Check** in the browser: a ride on every route on the map, switching during the ride, a turn at a junction, a phone,
   night, no WebGL 2; the whole suite and lint.
