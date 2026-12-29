# Bay Island, Step 3: Mountain, Village and Climb — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ride The Climb from the fishing port through a stone village up the hairpins to a summit from which the whole island can be seen, as finished as the bay, so that the owner can decide whether the island goes on.

**Architecture:** One road module holds the climb's line and heights; the land, the lane's picture, the route files and the riders all read it. Mountain and village become finished areas: a worker makes everything that needs no graphics card (heights, plants, rocks, house geometry), the page adds it in small slices. The far form gets crowns and block houses, and the bay is drawn in it too when you are far away.

**Tech Stack:** Plain ES modules without a build step, Three 0.180 in `client/public/bay/lib/`, module worker, `node --test`; Rust only for a test of the route files.

**Spec:** `docs/superpowers/specs/2026-12-24-bay-island-design.md` (step 3 of its order)

## Changed on 2026-12-24: four islands, a mountain of 1,000 m

The owner approved a new map after Task 7: four islands around an inner sea, and a climb to 1,000 m instead of 370 m. Tasks 1 to 7
below are done and stay as they were written; **where their numbers differ from Task 6b, Task 6b counts**. Tasks 6b to 11 are the way
from here. After Task 6b the owner rides the bare climb and says whether height and road feel right; the details come after that.

## Changed again on 2026-12-24: a mountain of 300 m

The owner rode Task 6b and turned the mountain down: "Ok the mountain is just way too large and steep. This isnt going anywhere. Lets keep
the island there but let's try a way more realistic 300m mountain ok?" So **Task 6b2 replaces the form, the road and the numbers of Task
6b**; coasts, areas and everything else of it stay. As before, the owner rides it before the details of Task 6c.

## Where this fits

| Step | Adds |
|---|---|
| 1, 2 | done: bench, several areas. The owner's bench reports are open |
| **3** | **this plan** |
| 4 | the high bridge to Bay Island, port, terraces, the lane into the bay |
| 5 | Forest Island, its bridge, Forest Round |
| 6 | Beach Island, harbour, Bridge Island and its bridges, Island Hopping |
| 7 | map, start menu, small islands, jumping to places, sounds, docs, languages |

## What was measured before planning

- The line from the approved map works: 5,578 m one way, 364 m up, 6.5 % on average, 6.8 % on the steepest 100 m. The square comes at 2,000 m and 138 m. Two flights are never closer than 139 m, and the land between them never has to be steeper than 27 %.
- **The sketched mountain does not fit it.** Behind the village the land stays flat for 2 km and then rises at 18 %; the road would lie up to 90 m deep in rock. So the land follows the road: its southern flank rises evenly from the village to the top.
- An area without a height file takes about 4 s to compute here, several times that on a phone. With steps of 1/256 m a file is below 1 MB (the bay needs 1/32768 m, because its trees are drawn by lot in one long row).

## Global Constraints

- Areas are squares of 1,280 m, five by five, the bay in the middle: summit (−2560, −1280), mountain (−1280, −1280), west flank (−2560, 0), village (−1280, 0), terraces (−1280, 1280). x east, z south, y up, metres.
- The climb: 14.3 km a lap ±10 %, 280 m up ±10 %, averages 4 % and is nowhere steeper than 9 %; the hairpins themselves are flatter, one climb marker in the upward direction only, a turning place at the top.
- The road: "an old, pale, patched asphalt lane 4 m wide with stone edges, low walls on the outside of bends and along part of the steep flights, no markings".
- The village: "About 25 houses from the bay's house kit (stone walls, tiled roofs, shutters), a church, a square with a fountain and a café under plane trees, steps between the houses, walls with bougainvillea, washing lines, cats, lamps that light up at dusk. The road goes through the square. Houses cannot be entered, except the church."
- The mountain: grey limestone, summit at 300 m with a chapel ruin and a view over all islands.
- Each area gets three to five places composed by hand. New plants: holm oak, almond, plane tree, bougainvillea, no others.
- The bay's square: its heights, plants, buildings, light and route stay as they are. `client/test/bay/bayHeights.json` is not touched.
- Port and terraces are ground, road and wild plants only.
- Budgets against the bay (`/bay-before`): p95 at most +10 % at every spot, the summit included; no stutter over 50 ms while an area loads; memory at most 1.5 times; ready at most 1.2 times; at most 12 MB compressed before the first ride.
- No new samplers in the water shader (16 of 16 used). Never change the number of lights in the scene during a ride: it makes every shader compile again.
- The Climb stays off the public server until step 7. The old island stays the default. CSP stays `'self'`.
- Lots in new areas are drawn per cell from its own seed, never in one long row (ADR 0058).
- Plain Node tests first, no browser in tests. ESLint only, never Prettier. Never edit CHANGELOG.md. Strings in en, de, fr, es.
- `NODETEST <files>` = `docker run --rm --network none -v "$PWD":/w -w /w/client node:22-alpine node --test <files>`. Pictures only through `~/.cache/openradlr/bay-shots/pwnet.sh`, always at High **and** with `TOUCH=1`.

## Review Focus

- **Riders of The Bay and The Climb in one world:** each on their own road, never projected onto the other's. → Task 4.
- **Joining, resuming or teleporting onto a hairpin whose area is not loaded:** the bike stands on the road, not in the bank of the coarse far ground. → Task 4.
- **Riders going up and coming down on a 4 m lane:** they pass each other, and the camera does not end up in the slope. → Tasks 4 and 5.
- **Descending at 60 km/h:** the next area is there before you are. → Tasks 6 and 11.
- **On foot off the road:** nobody gets locked in between houses and walls, or falls through the ground at a wall. → Task 8.
- **Nightfall while riding into the village:** lamps go on without a stop in the picture. → Task 8.

---

### Task 1: The road

**Files:**
- Create: `client/public/bay/src/island/roads.js`
- Test: `client/test/bay/roads.test.js`

**Interfaces:**
- Produces:
  - `CLIMB: { points: {x, z, y, s}[], length, square: number }` one point every 2 m, harbour to summit; `square` = metres to the village square
  - `ROAD_HALF = 2`
  - `nearRoad(x, z, reach = 260): { d, s, y } | null` distance to the centre line, place along it, road height; from a hash grid, no allocation in the inner loop
  - `roadPull(x, z): { y, near }` the height the road asks of the land around it (all flights weighted by 1/(d² + 100)²) and `d` of the nearest one

Corner points, rounded with the Catmull-Rom spline of `sketch.js`:

```js
const LOW = [[-20, 1262], [-150, 1210], [-300, 1130], [-480, 1165], [-640, 1060], [-800, 1090], [-930, 960], [-900, 820], [-1040, 760], [-1200, 790], [-1290, 690], [-1200, 590], [-1255, 490], [-1280, 400]];
const HIGH = [[-1320, 290], [-1430, 180], [-1300, 95], [-1110, 60], [-1090, -30], [-1250, -70], [-1450, -90], [-1480, -190], [-1300, -235], [-1110, -260], [-1100, -360], [-1270, -400], [-1430, -430], [-1440, -530], [-1290, -575], [-1150, -610], [-1150, -705], [-1280, -745], [-1400, -790], [-1385, -880], [-1260, -920], [-1180, -985], [-1240, -1075], [-1350, -1130], [-1330, -1220], [-1280, -1265]];
```

Heights: from 6 m to 370 m, the rise shared out by a weight of 1 on straights and 0.45 in bends tighter than 35 m, evened over 40 passes. The road does not ask the land.

- [ ] **Step 1: Write the failing tests**

```js
test("the climb is about 5.6 km and 364 m", () => { assert.ok(CLIMB.length > 5400 && CLIMB.length < 5900); assert.ok(Math.abs(at(-1).y - at(0).y - 364) < 2); });
test("it is nowhere steeper than 10 %, and hairpins are flatter", () => { /* every 20 m stretch <= 0.10; mean grade where the radius is < 35 m <= 0.8 * mean of the rest */ });
test("it never goes down on the way up");
test("the square lies at 120 to 160 m");
test("two flights keep 100 m apart", () => { /* points more than 300 m apart along the road */ });
test("the nearest road is found from beside it", () => { /* 200 seeded places up to 200 m off: d equals the brute-force distance within 0.05 m */ });
test("far from any road there is none", () => assert.equal(nearRoad(-2600, -1500), null));
```

- [ ] **Step 2: Run** `NODETEST test/bay/roads.test.js` — FAIL, module not found
- [ ] **Step 3: Implement `roads.js`**, importing only `core/noise.js`, so that worker, tool, page and tests can use it
- [ ] **Step 4: Run** the same — PASS
- [ ] **Step 5: Commit** `feat: Lay out the climb from the harbour to the summit`

### Task 2: A mountain that carries the road

**Files:**
- Modify: `client/public/bay/src/island/sketch.js` (mountain, village slope), `shape.js` (land meets road), `heightFile.js` (step per file), `grid.js` (`FILES` + `harbour, terraces, village, mountain`), `tools/bay-ground.mjs`
- Create: `client/public/bay/ground/{harbour,terraces,village,mountain}.bin`
- Test: `client/test/bay/islandShape.test.js`, `client/test/bay/heightFile.test.js`

**Interfaces:**
- Consumes: `CLIMB`, `nearRoad`, `roadPull`
- Produces:
  - `islandShape(x, z)` as before, still one function for the whole island, so borders meet by construction
  - `encodeHeights(heights, res, fineness = 15)`; the file's head carries `fineness` (steps of 2^−fineness m). `bay` and `island` 15, all others 8. The mark becomes `OBG3`; a file with the old mark is refused and computed instead

Shape: within 90 m of the road the land is `roadPull().y` plus roughness, beyond 260 m it is the sketched land, `smoothstep` between. The sketched mountain gets a broad foot so that this is no plateau with an edge: 0.35–0.6 slope towards forest, cape and coves. On the lane (2 m to either side) the ground is the road's height; banks beside it start at 2.8 m and are at most 1:1 for the first 8 m. Between flights bare ribs of rock step up by 6–15 m, never within 12 m of the lane.

- [ ] **Step 1: Write the failing tests**

```js
test("the ground on the lane is the road", () => { /* every 10 m of CLIMB: |islandShape(centre) - y| < 0.03, 1.8 m to either side < 0.12 */ });
test("no wall and no drop right beside the lane", () => { /* 8 m to either side: |height - y| <= 6.5 */ });
test("the summit sees the whole island", () => {
  // line of sight from 2 m above the summit, sampled every 8 m, to 8 m above:
  // square, harbour (-20, 1262), the bay's middle and beach (-215, 40), long beach (-2640, 1180), cape (-2850, -1700), captain's house (-96, 218)
});
test("the hairpins are seen from the square", () => { /* from 1.7 m above it: more than 35 % of the road above it in sight */ });
test("the mountain is steepest where nobody rides", () => { /* 8 m grid over the mountain area: at least 6 % of the land steeper than 45 degrees, none of it within 12 m of the lane */ });
test("every area on the climb has a file below 1.2 MB");
test("a file of the older kind is refused");
```

The present tests stay: the bay's heights, no step at its edge, the summit highest at about 370 m, the sea all around, a way ashore for swimmers.

- [ ] **Step 2: Run** both files — FAIL
- [ ] **Step 3: Implement**, run `make bay-ground`; the bay's file, decoded, holds the same heights to the bit as the one of 4bf8cb7b
- [ ] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [ ] **Step 5: Look at the bare mountain** from the square, the harbour, the bay's beach, the sea in the west and the summit. Change the shape until it is a mountain and not a ramp: a ridge line, a clear peak, cliffs in the north and east. This is the cheapest moment to do it
- [ ] **Step 6: Commit** `feat: Raise a mountain that carries the climb`, and put two of the pictures on PR #300

### Task 3: One road map and the route

**Files:**
- Create: `tools/bay-routes.mjs`, `routes/maps/bay-island.json`, `routes/drafts/the-climb.json`
- Modify: `routes/bay.json` (adds `map` and `walk`, points untouched), `Makefile` (`bay-routes`), `client/public/js/i18n/{en,de,fr,es}.js`
- Test: `client/test/bay/islandRoutes.test.js`, `server/crates/server/src/route_file.rs` (tests), `server/crates/server/src/map_file.rs` (tests)

**Interfaces:**
- Consumes: `CLIMB`; `placeAt`, `heightAt`, `LOOP_LENGTH` from `pathLoop.js`
- Produces: map `bay-island` (y in the files = −z)
  - nodes `harbour`, `village-square`, `summit`, `bay-jetty`, `bay-harbour`, `bay-point`
  - edges `climb-low` (harbour → village-square), `climb-high` (village-square → summit), `bay-north` (bay-jetty → bay-harbour), `bay-south` (bay-jetty → bay-point)
  - route `the-climb`: loop, `lanes: 2`, walk `climb-low 1, climb-high 1, climb-high −1, climb-low −1`, a turning circle of 7 m radius at either end; markers `start_finish` at 0 and one `climb` from 60 m to the summit
  - route `bay`: walk `bay-north 1, bay-north −1, bay-south 1, bay-south −1`

`routes/drafts/` is not read by the server (it takes `*.json` of one folder), so nothing new appears in public; my test server gets the file copied into its own routes folder.

- [ ] **Step 1: Write the failing tests**

```js
test("the climb is closed, 10.8 to 13.2 km, 324 to 396 m up, never above 10 %");
test("the climb is marked once, on the way up");
test("the bay's route is the one it was", () => { /* sha256 of JSON.stringify(points) equals the one of 4bf8cb7b, written into the test */ });
test("every walk covers its route from 0 to its end without a gap");
test("no place offers a choice of roads yet", () => { /* onwardRoads(...).length <= 1 for each edge and direction */ });
test("the committed files match the tool");
```

```rust
#[test] fn the_bay_island_map_loads_with_both_its_routes() // walks name known edges; both to_route() are Ok; edge_at(length - 1.0) is Some
#[test] fn routes_in_drafts_are_not_served() // load_routes(rolling-hills, routes/) has no "the-climb"
```

- [ ] **Step 2: Run** — FAIL. Rust in the `rust:1` container, `cargo test -p openradlr-server route_file map_file`
- [ ] **Step 3: Implement** the tool, run `make bay-routes`, add `route.the-climb.name` and `.description` in four languages ("The Climb": "From the harbour through the olive terraces and the village square, up the hairpins to the chapel on the summit, and the same road home.")
- [ ] **Step 4: Run** — PASS
- [ ] **Step 5: Commit** `feat: Join the bay and the climb on one road map`

### Task 4: Riding it

**Files:**
- Create: `client/public/js/bay/ways.js`
- Modify: `client/public/js/bay/{rail,people,guidedBike,bayView,bayRoute}.js`, `client/public/js/main.js`, `client/public/js/view/bayPreview.js`
- Test: `client/test/bay/ways.test.js`, `client/test/bay/rail.test.js`, `client/test/bay/people.test.js` (new), `client/test/bay/bayRoute.test.js`

**Interfaces:**
- Consumes: `CLIMB`, `ROAD_HALF`, the exports of `pathLoop.js` (stays as it is)
- Produces:
  - `wayOf(routeId): Way`, `Way = { length, wrap(s), gap(a, b), placeAt(s), heightAt(s), aside(lane), solid }`; `aside`: bay 0.35 + 0.4 · lane, climb 0.7 + 0.5 · lane (m to the right); `solid: true` = wheels stand on the way's own height, not on the ground
  - `new Rail({ way, ground, crank })`
  - `People.setRiders(riders, { myId })`: each rider on `wayOf(rider.route)`, scaled by that route's length; riders of an unknown route are left out
  - `isBayRoute(id)` is true for `bay` and `the-climb`; `BAY_ROUTE_ID` stays for the walk

- [ ] **Step 1: Write the failing tests**

```js
test("the drawn climb is as long as the route the server rides, within a percent");
test("up and down pass each other", () => { /* at 20 places: riders with lane 0 going up and down are 1.2 to 3 m apart, both within ROAD_HALF of the centre */ });
test("the turning circle stays on level ground", () => { /* |heightAt - y of the end| < 0.4 along both circles */ });
test("on the climb the wheels stand on the road though the ground there is coarse", () => { /* ground 5 m too high: |rail.y - heightAt| < 0.05 */ });
test("in the bay the wheels still stand on the ground");
test("riders of the other route stand on their own road", () => { /* one on bay, one on the-climb, same distance: each within 3 m of wayOf(route).placeAt */ });
test("a rider of a route we do not know is not drawn");
```

- [ ] **Step 2: Run** the four files — FAIL
- [ ] **Step 3: Implement.** `#load` of `BayView` ends only when `areas.complete` at the ride's start, so nobody starts on far ground. For island routes `fetchNeighbours` answers `[]` (else each ride there would download every route file of the old island). The menu shows The Climb on `client/public/bay/island.jpg`: the far form from above, 1,600 px, below 350 KB, made with `views.cjs`; `pictureFrame` takes the picture's middle and size
- [ ] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [ ] **Step 5: Ride it** with `ride2.cjs` against the test server: start, square, second hairpin, summit, back down; then The Bay, compared with before
- [ ] **Step 6: Commit** `feat: Ride the climb`

### Task 5: The lane

**Files:**
- Create: `client/public/bay/src/worlds/road/index.js` (page), `client/public/bay/src/worlds/road/make.js` (worker)
- Modify: `client/public/bay/src/worlds/bay/terrain-material.js` (mode `road`), `client/public/bay/src/island/areaMaker.js`, `client/public/bay/src/worlds/plain/index.js`
- Test: `client/test/bay/lane.test.js`

**Interfaces:**
- Consumes: `CLIMB`, `nearRoad`, `fieldWall` and `BayKit` of the bay's kit
- Produces:
  - `makeLane(area, field): { pieces, walls, colliders }` everything of the climb inside a square, pieces of 40 m with three levels of detail
  - `walledStretches(): { from, to, side }[]` the outside of every bend tighter than 60 m where the land falls more than 1.5 m within 6 m, plus stretches set by hand
  - `buildLane(ctx, made): Iterator → { object, update, dispose }`

The lane lies 2 cm above the ground with a polygon offset. `groundTiles` treats it like the bay's paths, so the ground under it stays exact up to 210 m; beyond that only the baked picture shows it. The surface: pale asphalt with patches of three ages, cracks, crumbling edges with grass and sand, larger stones set along both sides; no markings. Walls 0.5 m high, 2.7 m from the centre, with gaps where a view is composed.

- [ ] **Step 1: Write the failing tests**

```js
test("the lane lies on the ground", () => { /* every vertex 0 to 6 cm above field.heightAt */ });
test("pieces of neighbouring areas meet", () => { /* same end points on the village/mountain border */ });
test("every bend with a drop outside has its wall, and no wall stands on the lane", () => { /* wall colliders at least 2.3 m from the centre line */ });
```

- [ ] **Step 2: Run** `NODETEST test/bay/lane.test.js` — FAIL
- [ ] **Step 3: Implement**; the plain areas (harbour, terraces) get the lane too
- [ ] **Step 4: Run** — PASS
- [ ] **Step 5: Look at it** from the rider's eye, from 3 m and 60 m above, at noon and at dusk. Bar: beside a picture of the bay's stone paths it must not look like another game
- [ ] **Step 6: Commit** `feat: Pave the climb with an old asphalt lane`

### Task 6: The mountain, and how finished areas are built

**Files:**
- Create: `client/public/bay/src/island/{sow,areaPlants,buildArea}.js`, `client/public/bay/src/worlds/mountain/{layout,buildings}.js`
- Modify: `client/public/bay/src/worlds/bay/vegetation.js` (exports its shared `kit(ctx)`), `vegetation-forest.js`, `vegetation-far.js`, `vegetation-cover.js` and `buildings.js` (`assemble`) in steps instead of at one go, `terrain-rocks.js` (shapes shared), `areaMaker.js`, `client/public/bay/src/world.js`
- Test: `client/test/bay/sow.test.js`, `client/test/bay/mountain.test.js`

**Interfaces:**
- Consumes: `Slices`, `AreaHost`'s `Part`, `makeLane`
- Produces:
  - an area's `layout.js`: `{ id, isClear(x, z, margin), wood(x, z, h), scrub(x, z, h), stony(x, z, h), sites: [name, seed, fn, ...args][], places: {id, x, z, yaw}[], blocks: {x, y, z, w, l, h, yaw}[] }`
  - `sowArea(layout, field, { veg }): { trees, shrubs, rocks }`, per 16 m cell from its own seed; at `veg` 1 at most 4,000 trees, 8,000 shrubs, 2,500 rocks
  - `makeSites(layout, field, detail)`: runs in the worker; geometry as plain arrays, plus colliders, seats, lamps
  - `buildFinished(ctx, area, made): Iterator → Part` with `setNear`, `update`, `dispose` like `buildPlain`

Mountain: bare grey karst with clints, crags on the ribs, scree below them; pines and holm oaks up to about 200 m, scrub to 300 m, above that only cushions between the rocks. Composed places: **the summit** (chapel ruin with one standing arch, a level place with the turning circle, a stone bench to the west, a survey pillar), **the balcony** (a hairpin at about 4,200 m with a gap in the wall and the bay below), **the snow pit** (a round, roofless store of stone beside the road at about 3,200 m), **the rock gate** (the lane passes between two crags just below the top).

- [ ] **Step 1: Write the failing tests**

```js
test("the same place always grows the same plants", () => { /* a cell sown alone equals the cell in the whole area */ });
test("no tree, rock or building stands on the road", () => { /* trunks 3 m, rocks r + 2.6 m, sites 2.6 m from the centre line; mountain and village */ });
test("low branches do not hang into the lane", () => { /* trees with foliage below 3.2 m keep their crown radius + 1 m */ });
test("the plants stay within their number at every level");
test("nothing grows on the summit's level place, and no crown stands in a composed view");
test("the steps of building an area are small", () => { /* longest synchronous step of the parts that run without a graphics card <= 15 ms on the test machine, measured three times, best counts */ });
```

- [ ] **Step 2: Run** both files — FAIL
- [ ] **Step 3: Implement** the shared way first with the mountain's plants and rocks, then the four places
- [ ] **Step 4: Check the bay:** `dump.cjs` + `cmp.py`: none of its plants moved
- [ ] **Step 5: Run** `NODETEST test/bay/*.test.js` — PASS
- [ ] **Step 6: Look at it:** each composed place, ten steps along the road, the rock from 3 m. Bar: the bay's peak and its karst plateau, side by side
- [ ] **Step 7: Commit** `feat: Build the mountain with its summit chapel`

### Task 6b: Mountain Island, ground and road

**Files:**
- Create: `client/public/bay/src/island/{coast,massif,climbLine}.js`, `tools/bay-climb.mjs`, `client/public/bay/ground/{summit,west-flank,north-islets,inner-sea,bay-south}.bin`
- Modify: `island/{grid,roads,sketch,shape,ground,heightFile,bounds,seaMap,layouts,areaMaker,farForm,sow}.js`, `worlds/mountain/*.js`, `worlds/road/make.js`, `worlds/bay/{water-maps,terrain-maps}.js`, `tools/bay-routes.mjs`, `Makefile` (`bay-climb`), route files
- Delete: `worlds/village/layout.js` (its plants are the mountain's; Task 8 gives the village a layout of its own)
- Test: all of `client/test/bay/`

**Interfaces:**
- Produces:
  - `shoreDist(x, z)`, `broadShoreDist(x, z)`, `islandAt(x, z): 'bay' | 'mountain' | 'forest' | 'beach' | 'islet'` (`coast.js`), worked out place by place when first asked for
  - `SUMMIT`, `massifHeight(x, z)`, `beltAt(h)` (`massif.js`): the bare mountain, and heights as the plants' belts know them
  - `AREAS[].open`: sea that is never loaded in full
  - `roadPull(x, z): { lift, near }`: how far the road raises or cuts the bare mountain
  - `CLIMB` as before, 13.9 km from the port (4 m) over the square (87 m, at 1.5 km) to the turning place (974 m)

- [x] **Step 1:** the tests say what the new map promises: four islands and their sizes, water between them, a coast that can be climbed near any cliff, 1,000 m, the climb's length, height, steepest 10 %, more than once around the peak, flights never closer than 20 m, the view from beside the chapel, walls on part of the steep flights
- [x] **Step 2:** coasts, bare mountain, traced road, land around it, ground files, routes
- [x] **Step 3:** bay heights test green without a change to it
- [x] **Step 4: Look at it** at High and with `TOUCH=1`: port, square site, hairpins, the way around the mountain, summit, the mountain from the bay, the inner sea
- [x] **Step 5: Compare** frame cost and memory with `/bay-before`, roughly, as there is no graphics card here. Memory near the top was 1.8 times the bay alone; raw ground was held after it had gone to the graphics card. Without that it is 1.35 times on a touch device and 1.33 on a computer. Time for a frame in software: no more than in the bay
- [ ] **Step 6: Commit, push, test address,** and ask the owner to ride it

### Task 6b2: A mountain of 300 m

**Files:**
- Create: `tools/bay-mountain.mjs` (`make bay-mountain`), `client/public/bay/src/island/massifGrid.js` (made by it)
- Modify: `island/{massif,sketch,shape,air}.js`, `tools/bay-climb.mjs` (rewritten), `worlds/mountain/{buildings,layout,slopes}.js`, ground and route files, texts of the route
- Test: `client/test/bay/{islandShape,roads,mountain,sow,lane,air,islandRoutes}.test.js`

**Interfaces:** `massifHeight`, `SUMMIT`, `beltAt`, `CLIMB`, `TURNS` as before; `RIDGE` is gone; `SEAT` (`mountain/buildings.js`)

- [x] **Step 1:** the tests say what is wanted: a summit at 300 m, a mountain nearly everywhere gentle enough to walk (half of it below 27°, less than 2 % too steep), a climb of 7 km and 280 m, nowhere above 9 %, once around the peak
- [x] **Step 2:** the form is grown: the land rises while streams cut into it and steep slopes slide; towards the sea it runs out gently
- [x] **Step 3:** the road is found: the cheapest way at a gentle grade past a few given places, without coming too close to itself
- [x] **Step 4: Look at it** at High and with `TOUCH=1`; memory near the top is 1.2 times the bay's on a touch device and on a computer
- [x] **Step 5: Commit, push, test address,** and ask the owner to ride it

### Task 6c: The mountain in detail

After the owner's yes to Task 6b2. Rock faces, scree and gullies of the high mountain, the balcony (a hairpin with a gap in the wall and the bay below) and the snow pit at new places beside the road, one more composed place on the way around the mountain. Tests as in Task 6.

### Task 7: Plants of the village

**Files:**
- Modify: `client/public/bay/src/worlds/bay/vegetation-pines.js` (`SPECS` 12–14), `vegetation-leaves.js`, `vegetation-textures.js`
- Create: `client/public/bay/src/worlds/village/climbers.js`
- Test: `client/test/bay/trees.test.js`

**Interfaces:**
- Produces: `HOLM_OAK = 12`, `ALMOND = 13`, `PLANE = 14` (appended, so every present number stays); `bougainvillea(K, wall, { w, h, tint })` leaves and bracts on a wall as building geometry, no new tree picture

- [x] **Step 1: Write the failing tests:** each new tree has its four levels, each with fewer triangles than the one before; the finest no heavier than the bay's round pine; the picture sheet stays within 4,608 × 3,552 px; the first twelve kinds are unchanged (geometry hash)
- [x] **Step 2: Run** `NODETEST test/bay/trees.test.js` — FAIL
- [x] **Step 3: Implement**, then run again — PASS
- [x] **Step 4: Look at each one** alone at 4 m, 20 m and as its far picture, beside the bay's olive and pine
- [x] **Step 5: Commit** `feat: Grow holm oaks, almonds, plane trees and bougainvillea`

### Task 8: The village

**Files:**
- Create: `client/public/bay/src/worlds/village/{layout,houses,church,square,lanes,life}.js`
- Modify: `client/public/bay/src/assets/buildings-kit.js` (`lampLights`), `client/public/bay/src/world.js` (bicycles, sounds underfoot, rooms), `worlds/bay/buildings-mat.js` (signs of the café and the church; `roomTable` from 4 to 5 rows, as the church is room 4)
- Test: `client/test/bay/village.test.js`

**Interfaces:**
- Consumes: Tasks 6 and 7; `block`, `room`, `clayRoof`, `shutter`, `treads`, `paving`, `voussoirs`, `fieldWall`
- Produces:
  - `HOUSES: { id, x, z, y, yaw, w, l, floors, ridge, wall, shutters, extras }[]`, 25 entries set by hand
  - `lampLights(...)` gains `addLamps(owner, lamps)` and `removeLamps(owner)`: the same five lights for the whole island

Layout: the houses climb the slope around the square at (−1390, 410) on three levels linked by stepped lanes 1.6–2.4 m wide. The square lies at `CLIMB.square`, 26 × 20 m, paved, crossed by the lane. No two houses are alike: footprint 6–11 × 5–8 m, one to three floors, plaster or bare stone, six shutter colours, and from a list balcony, outside stair, vine, arch, bench, pots, wood pile. Composed places: **the square** (fountain, café with tables under three plane trees), **the church** (bell gable, open door, one room with benches and light through coloured glass), **the washing place** (roofed basin at the lower hairpin), **the stairs of flowers** (bougainvillea on both sides, a cat), **the last house** (terrace over the hairpins below). Two bicycles stand at the fountain.

- [x] **Step 1: Write the failing tests**

```js
test("25 houses stand level on the ground, apart from each other and off the road", () => { /* ground under each corner within 1.6 m of y; outlines disjoint; 2.6 m from the centre line */ });
test("every front door can be reached on foot from the square", () => { /* flood fill on a 0.4 m grid with the colliders and a step of 0.45 m */ });
test("whoever stands anywhere in the village can get out of it", () => { /* every free cell between the houses belongs to that same filled region */ });
test("the lane is free through the square", () => { /* 4.6 m wide, 3.4 m high */ });
test("no two houses are alike");
test("the island never has more than five lamp lights", () => { /* add and remove owners: same light objects, nearest lamps win */ });
```

- [x] **Step 2: Run** `NODETEST test/bay/village.test.js` — FAIL
- [x] **Step 3: Implement** in this order, looking at pictures after each: square and church, houses along the road, houses above and below, stairs and walls, small things, life (washing in the wind, three cats, swallows by day)
- [x] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [x] **Step 5: Look at it** by day, at dusk and at night, riding through and on foot. Bar: the bay's harbour houses, side by side
- [x] **Step 6: Commit** `feat: Build the village on the slope`, and put pictures on PR #300

### Task 9: The island from the summit

**Files:**
- Create: `client/public/bay/src/island/farThings.js`, `client/public/bay/ground/crowns.bin`
- Modify: `client/public/bay/src/island/farForm.js`, `client/public/bay/src/world.js`, `tools/bay-ground.mjs`, `client/public/bay/src/worlds/bay/index.js`
- Test: `client/test/bay/farThings.test.js`

**Interfaces:**
- Consumes: `sowArea`, `layout.blocks`, the bay's `place()` (run by the tool in Node), `Fade`
- Produces:
  - `crowns.bin`: per finished area up to 6,000 crowns, 8 bytes each (place, height, width, tint), below 150 KB
  - `class FarThings { constructor(ctx, crowns, blocks); setNear(id, near); dispose() }`: one instanced mesh of soft crowns and one of block houses with roof colours per area
  - `restsAt(outsideM, resting): boolean`: the bay rests from 500 m beyond its edge and wakes at 380 m. Resting = its ground, plants, buildings and life are not drawn and its far form fades in; the sea, colliders and heights stay

- [x] **Step 1: Write the failing tests**

```js
test("the far crowns stand where the wood stands", () => { /* each within 6 m of a tree of its area */ });
test("a missing or broken crowns file leaves the island without crowns, not without a picture");
test("the bay rests and wakes without flapping", () => { /* walking to and fro between 390 and 490 m changes nothing */ });
test("the bay is awake before its edge comes into the near forms' reach");
```

- [x] **Step 2: Run** `NODETEST test/bay/farThings.test.js` — FAIL
- [x] **Step 3: Implement.** The baked far pictures of the finished areas take their real masks (paths, wood, rock) instead of the plain ones
- [x] **Step 4: Run** `NODETEST test/bay/*.test.js` — PASS
- [x] **Step 5: Look at it** from the summit to all four sides at noon, 17:24 and dusk; ten pictures in a row while the bay changes over. If it looks like a model, first more haze, then finer crowns, then the wall and crags turned so that the view goes to the south and east
- [x] **Step 6: Commit** `feat: See the whole island from the summit`

### Task 10: Mend what the whole ride shows

- [ ] **Step 1: Ride the whole lap** in pictures, one every 60 m, both directions, at High and with `TOUCH=1`; list every place where the eye stops for the wrong reason
- [ ] **Step 2: Walk** from the port to the summit off the road, and through every lane of the village
- [ ] **Step 3: Fix the list**, each fault that has a rule with a failing test first
- [ ] **Step 4: Commit** `fix: …` one per kind of fault

### Task 11: Proof and the owner's decision

**Files:**
- Modify: `client/public/js/bench/benchPlan.js`, `client/public/js/bench.js`, `docs/performance-bench.md`, `docs/adr/0058-the-bay-as-one-area-of-an-island.md` (finished areas, the resting bay, height steps), `docs/routes.md` (`routes/drafts/`, `make bay-routes`), this file (Findings)
- Test: `client/test/benchPlan.test.js`

**Interfaces:**
- Produces: `bayStretches(length, stretchM, at, route)`; `/bench.html?mode=bay&route=the-climb` measures the square (1,500 m), the hairpins (4,500), the way around the mountain (9,500), the summit (13,800), the descent (20,000) and, while the village is taken away and made anew, 1,000 m

- [ ] **Step 1: Write the failing tests:** the climb has its own spots and its loading stretch; a run without a route is still The Bay
- [ ] **Step 2: Run** `NODETEST test/benchPlan.test.js` — FAIL; implement; PASS
- [ ] **Step 3: Compare the bay picture by picture** with `/bay-before`, High and touch: only the view inland may differ
- [ ] **Step 4: Measure here** against `/bay-before`: ready, memory after a whole lap, download before the first ride, draw calls and triangles at the four spots, the longest step while each area is built, seconds from "wanted" to "there" against the 30 s a rider at 60 km/h leaves (500 m). Write them under Findings
- [ ] **Step 5: Final review** by one fresh reviewer, then one fixing pass
- [ ] **Step 6: Full check** (`final.sh`): lint clean, all client tests pass; `cargo test --workspace` and clippy in Docker
- [ ] **Step 7: Push,** put The Climb on the test address, update PR #300 with pictures
- [ ] **Step 8: Ask the owner** to ride The Climb, walk through the village, look around on the summit and run the bench on tablet, phone and MacBook, for `/bay-before` and for the climb. **Then the owner decides:** go on with step 4, change something first, or end the map here

## Spec coverage

| Spec, step 3 | Task |
|---|---|
| Four islands, mountain of 1,000 m, road around it | 6b, 6c |
| Height, hairpins, view from the top | 1, 2, 9 |
| Houses, square, church, lamps, cats | 7, 8 |
| Port and terraces as ground and road | 5, 6b |
| The Climb on a shared map, one marker | 3, 4 |
| Lane 4 m, stone edges, walls | 5 |
| Near in slices, far form with crowns and blocks | 6, 9 |
| Bench after step 3, decision | 11 |
| Off the public server | 3 |
| Lanes into the bay | step 4 and step 5 |

## Findings

Measured on 2026-12-25 on the dev server with software rendering, against the frozen copy of the bay alone (`/bay-before`).
Frame rates say nothing there; they wait for the owner's bench.

| | The bay alone | Now | Budget |
|---|---|---|---|
| Time until ready, high, two runs | 148, 156 s | The Bay 160, 159 s; The Climb 163, 162 s | 1.2 × |
| Download before the first ride of The Climb, packed | | 10.6 MB | 12 MB |
| Memory (page, buffers, textures), touch, medium | 626 MB | bay 564, port 819, village 821, summit 870 MB | 1.5 × |
| The same on a computer, high | 1,391 MB | bay 1,412, port 1,786, summit 2,059 MB | 1.5 × |
| Draw calls, touch / high | 34 / 60 | village 79 / 98, summit 88 / 142 | |
| Triangles, touch / high | 0.32 / 0.57 million | village 0.65 / 0.92, summit 0.47 / 0.98 million | |

- Before the last fix the summit took 1,089 MB on touch, 1.7 times the bay: what the worker had made of houses and ground
  stayed in memory after the graphics card had its copy.
- On foot, checked by a script in the real page: the square, all alleys, the terrace and the whole road to the summit can be
  walked without getting stuck. Five straight lines across the mountain end at rock faces, as they should.
- The whole lap was looked at in pictures, both ways: every 120 m at high, every 600 m on touch.
- Not measured: a real phone, tablet or computer.
