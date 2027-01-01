# Route Recipes and the Grand Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new island route is a list of roads and crossings, and the first one is the Grand Tour, with the ferry as its break.

**Architecture:** A recipe (`js/bay/recipes.js`) names roads. `tools/bay-routes.mjs` cuts the line out of today's six laps, writes the route file and a small generated module from which the app makes the same line. In the route file the line has a *gap* where the ferry
sails: two stretches that meet in one number. On the server the ferry is the route's default there; everything between the pier and the landing is the ferry as it is (#337). Whoever takes the road instead rides a fixed way round and is put back on the route behind the ferry.

**Tech Stack:** Rust (`server/crates/sim`, `server/crates/server`), plain ES modules, `tools/bay-routes.mjs` (Node), no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-31-route-recipes-design.md`

**Base:** branch `feat/route-recipes` = `feat/ferry` (on #343) + `feat/roaming-bots` (#355). The PR opens after those are merged.

## Global Constraints
- The six routes of today keep their files byte for byte (`islandRoutes.test.js`), their best times and their behaviour. A server or app without a route with a gap behaves as before.
- An app that doesn't know crossings never sees such a route and is never put onto it: not in its list, not by turning, not in `riders[].route`.
- A gap has no length. No grade, distance, heading or drawn line goes across it.
- Turning off anywhere but at the ferry leaves the route. Nothing looks for a way back.
- No bots, pace partners, races or events of its own on a route with a gap. Bots never take the ferry.
- `sim` stays pure. Protocol changes are additive and in `docs/protocol.md`; `PROTOCOL_VERSION` stays.
- Texts in en, de, fr and es. No duplicate CSS selectors. Never Prettier.
- Rust and Node in Docker, without a shared target directory; targeted tests per step, the full client suite, ESLint, `cargo fmt`, `clippy` and `cargo test --workspace` once at the end.

## Review Focus
1. The tour rides `forest-north` and `forest-head` twice the same way: everybody there is beside me, whichever time round they or I are on (Task 5).
2. The app closes or loses its connection on the pier, at sea, or on the way round by road: the ride goes on in a sensible place, and nobody is stuck (Tasks 3 and 4).
3. An old app's rider turns onto a road of the tour, or rides beside somebody who is on it (Tasks 2 and 5).
4. The rider says "by road" at the last moment, changes their mind twice, or turns off on the way round (Task 4).
5. A ride with a ferry in it: one lap, a best time without the waiting, and an exported distance that leaves out the sea (Tasks 3 and 6).

---

### Task 1: A line with a gap

**Files:** Modify `sim/src/route.rs`, `server/src/route_file.rs`, `client/public/js/route/geometry.js`. Test: the same Rust files, `client/test/geometry.test.js` (or where `RouteGeometry` is tested today).

**Interfaces (produces):**
- Route file: `"gaps": [{ "point": 4391, "ferry": "beach-ferry", "around": [["beach-west", -1], …] }]`, left out when empty. `point` is the last point before the gap.
- `pub struct Gap { pub point: usize, pub ferry: String, pub around: Vec<(String, i8)> }`; `RouteSpec::gaps: Vec<Gap>`; `Route::gaps(&self) -> &[Gap]`; `Route::gap_after(&self, step: usize) -> Option<&Gap>` (the gap between walk step `step` and the next); `RouteError::BrokenGap`.
- `RouteGeometry`: `gaps: { at: number, ferry: string, around: [string, number][] }[]` (`[]` without any), `stretches: [number, number][]` (metres, in order), `length` without the gaps.

Decisions: the segment behind `point` adds 0 to the cumulative length, and at exactly that distance one is *behind* the gap. `Route::new` moves the walk's boundary that is within 1 m onto the gap's distance; none there is `BrokenGap`, as is a gap in
the closing segment or without a walk. The grade's window is cut at a gap, on both sides of the protocol.

- [ ] **Step 1: Failing tests**
```rust
#[test] fn a_gap_adds_no_length() // points (0,0) (100,0) | (5000,0) (5100,0) back to the start is not a loop here: use a 4-point loop; length() leaves out the gap's segment
#[test] fn before_a_gap_one_is_on_this_side_and_at_it_on_the_other() // position_at(99.9).x ≈ 99.9, position_at(100.0).x == 5000.0
#[test] fn the_grade_does_not_look_across_a_gap() // flat at 0 m | flat at 50 m: grade_at(95) == grade_at(105) == 0.0
#[test] fn a_gap_must_lie_between_two_roads_of_the_walk() // BrokenGap
#[test] fn a_route_file_without_gaps_serialises_without_the_key()
```
```js
test("server and client measure a line with a gap alike")      // the same points: length, positionAt just before and at the gap
test("the grade does not look across a gap")
test("the stretches of a route without gaps are the whole lap") // [[0, length]]
```
- [ ] **Step 2:** Run them. Expected: FAIL (no field `gaps`, `stretches` undefined).
- [ ] **Step 3:** Implement the interfaces.
- [ ] **Step 4:** Run again, then both crates' route tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat: Let a route's line have a gap where a ferry sails`.

### Task 2: The recipe, its files and who may see them

**Files:** Create `client/public/js/bay/recipes.js`, `client/public/js/bay/recipeLines.js` (generated), `client/public/js/bay/recipeWay.js`, `routes/grand-tour.json` (generated). Modify `tools/bay-routes.mjs`, `js/bay/ways.js`, `bayRoute.js`, `restSpots.js`, `rail.js` (`headingAt`), `server/src/http.rs`, `app.rs`, the join code
in `game.rs`, `events_file.rs`, `view/startMenu.js` (`routesOf`). Test: `client/test/bay/recipes.test.js`, `islandRoutes.test.js`, `restSpots.test.js`, `http.rs`, `tests/` of the server.

**Interfaces (produces):**
- `RECIPES: { id, seed, roads: string }[]`, with the Grand Tour's list from the spec; `readRecipe(roads) → ({ edge, dir } | { ferry })[]`.
- `cutLine(steps, { map, routes }) → { pieces, walk, gaps, rests, climbs }` in the tool. It throws `"<road> ends at <place>, but <road> begins at <place>"`.
- A piece: `{ at, to, route, from, until }` (own metres `at`–`to` are `route`'s metres `from`–`until`, which may run over its start line) or `{ at, to, corner: [a, meet, b] }`. `RECIPE_LINES: Record<id, { length, pieces, rests, gaps: number[] }>`.
- `recipeWay(line, wayOf) → Way` with the same members as every way, plus `stretch(s) → [from, to]`. Its metres are the route file's: nothing has to be scaled, so nobody lands on the wrong side of the gap.
- `/api/info`: `crossing_routes: RouteSummary[]`, left out when empty; `routes` never has one. `routesOf(info)` returns both, those last.

Decisions: for two neighbouring roads that some route rides in that order the cut runs through on that route's line; else a corner with `lap.js`' `corner`, 7 m before to 7 m behind the place, with the kind of the road it comes from. The way round is the shortest from the gap's first place to its second over roads and directions that one of today's routes rides, without
turning round at either end. Climbs are marked on roads once, in a table in the tool. `restStops` of a recipe comes from the spots of today's routes on the same roads. `join` without `"ferry"` in `features` gets today's error for an unknown route. `has_bots` is false for a route with a gap. An event planned on one is skipped with a warning, as a broken one is.

- [ ] **Step 1: Failing tests**
```js
test("a recipe whose roads don't meet says where")            // "climb-port timber-bridge" → /climb-port ends at fork, but timber-bridge begins at bay-lane/
test("the Grand Tour is 33.7 km long with 600 m to climb, and its ferry sails after 17.6 km") // ±0.3 km, ±30 m, ±0.2 km
test("its line has no step and no kink but at the ferry")     // every metre: next place ≤ 1.2 m away, heading turns < 0.5 rad within 3 m; only the gap is longer than 100 m
test("on every road it is on the line of the routes that ride it") // ≤ 0.05 m, 15 m and more from a new corner
test("riders' metres are the same in the file and on the line")   // positionAt(d) of routes/grand-tour.json within 0.3 m of placeAt(d), every 50 m and 1 m before and behind the gap
test("the way round the ferry is 3.75 km over the stone bridges") // ±0.1 km; begins with beach-west −1, its end leads onto bay-shore 1
test("the heading at the harbour doesn't look across the sea")
test("its rest spots are those of the roads it rides")        // ridge, cape, ridge, summit, rising metres
```
```rust
#[test] fn a_route_with_a_crossing_is_listed_apart()          // http.rs: not in `routes`, in `crossing_routes`
#[test] fn an_app_that_does_not_know_the_ferry_cannot_join_it() // e2e: error, and with the feature a welcome
#[test] fn no_bots_start_on_it_and_no_race_or_event()         // start_race refused; population of the islands unchanged by the file: still 74
```
- [ ] **Step 2:** Run. Expected: FAIL (modules missing; the route listed among the others).
- [ ] **Step 3:** Implement; `make bay-routes`; `git diff --stat routes/` shows only `grand-tour.json` and its walk in `maps/bay-island.json`.
- [ ] **Step 4:** Run again with `test/bay/*`, `preload.mjs` if the module graph changed. Expected: PASS.
- [ ] **Step 5:** Commit `feat: Make a route from the roads we have, and the Grand Tour from a recipe`.

### Task 3: The ferry as the route's own way

**Files:** Modify `sim/src/world.rs` (`default_next`, `advance`, `enter`), `sim/src/world/ferry.rs` (`turn_corner`). Test: `world/ferry.rs`, `server/tests/grand_tour.rs` (new, like `ferry_on_the_bay.rs`).

**Interfaces:** Consumes `Route::gap_after`. Produces `Roads::crossing(&self, rider) -> Option<Crossing>` with `Crossing { pier: RoadKey, around: Vec<RoadKey>, onto: usize }` (the gap at the end of the rider's road, resolved once in `World::with_network`; `onto`: the walk step behind it); `Rider::bound: Option<Bound>`, `Bound { route: RouteIndex, onto: usize }`, where the ferry
or the way round leads back to.

Decisions: at the gap `default_next` is the pier, so `road.next` names it and a locked phone takes it. `turn_corner` uses that default too. Entering the pier sets `bound`; `enter` puts a bound rider on step `onto` when they come onto its road, and forgets `bound` on any road that isn't on the way there. A rider who may not take the ferry (a bot, a seat) goes round by road. Else `enter` looks for the road on the
rider's own route from the step after theirs onwards, and among other routes only on those without a gap.

- [ ] **Step 1: Failing tests**
```rust
#[test] fn at_the_gap_the_ferry_is_the_way_without_a_pick()
#[test] fn after_landing_one_is_on_the_route_behind_the_gap()     // distance == walk[onto].from + the metres since the pier
#[test] fn a_rider_back_on_an_own_road_goes_on_at_the_next_time_it_is_ridden()
#[test] fn nobody_is_put_on_a_route_with_a_crossing_by_turning()
#[test] fn a_reconnected_rider_lands_on_the_route_too()
// grand_tour.rs, 180 W, boats by the clock:
#[test] fn the_grand_tour_is_ridden_road_by_road_with_one_ferry() // the roads in the recipe's order, one boat, odometer == length ± 1 %, then the first road again
```
- [ ] **Step 2:** Run. Expected: FAIL (the rider steps over the sea to the jetty).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run again, then the sim crate and `ferry_on_the_bay`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(server): Take the ferry by itself where the route does`.

### Task 4: By road instead

**Files:** Modify `sim/src/world.rs`, `world/ferry.rs`, `server/src/protocol.rs` (`RoadState`). Test: `world/ferry.rs`, `grand_tour.rs`, `protocol.rs`.

**Interfaces:** Consumes `Crossing`, `Bound`. Produces on the viewer's own `road`: `bound: Option<String>`, the id of the route the way leads back to, left out otherwise.

Decisions: picking `around[0]` at the gap sets `bound` as the pier does. While bound on a road of `around`, `default_next` is the next one of them, then the road of step `onto`. The rider meanwhile is on whatever route rides those roads, so drafting and lists work as everywhere.

- [ ] **Step 1: Failing tests**
```rust
#[test] fn who_takes_the_road_is_led_round_to_the_far_side()   // grand_tour.rs: next_road_of at each of the five junctions, back on the tour at the jetty, 3.75 km later
#[test] fn who_turns_off_on_the_way_round_has_left_the_route() // bound None, and the jetty is passed like any junction
#[test] fn the_pick_can_change_until_the_turn()                // road, ferry, road: the last one counts
#[test] fn the_own_road_says_where_the_way_leads_back_to()     // protocol.rs: bound only for the viewer
```
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run with the sim crate. Expected: PASS.
- [ ] **Step 5:** Commit `feat(server): Lead round by road whoever passes up the route's ferry`.

### Task 5: Everybody on my road

**Files:** Modify `world/roam.rs` (`place_on`, `seen_on`, company), `world.rs` (`Field::gap_to`, `Slot`), `protocol.rs`. Test: `roam.rs`, `protocol.rs`.

**Interfaces:** `place_on(&self, route: RouteIndex, near: f64, rider: &Rider) -> Option<f64>` and `seen_on(&self, viewer: &Rider, rider: &Rider) -> Option<(RouteIndex, f64)>`, for people too where bots roam; `near` picks the one nearest along the lap among the times the route rides the road.

Decisions: never for the viewer themselves, for race entrants or for riders in an event. Two riders of one route on the same road but different times round measure their gap on the road (`Slot.twice`). People on a route with a gap get company like others: `company_humans` lays them on the first route with bots that rides their road.

- [ ] **Step 1: Failing tests**
```rust
#[test] fn a_person_on_my_road_is_on_my_route_for_me()
#[test] fn a_racer_stays_on_their_own_route_for_everybody()
#[test] fn on_a_road_ridden_twice_one_is_seen_beside_me()      // both times round, both ways
#[test] fn two_riders_of_one_route_draft_on_a_road_it_rides_twice()
#[test] fn bots_keep_a_rider_of_the_grand_tour_company()       // map_file.rs, real islands, 12 minutes: 6 within 1500 m
```
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run with the workspace. Expected: PASS; the tick in release with 459 bots stays within 5 % of before (run by hand, number in the ledger).
- [ ] **Step 5:** Commit `feat(server): Show everybody on my road as riding with me on the islands`.

### Task 6: The ride in the app

**Files:** Modify `main.js` (`renderJunction`, `followMyRoad`, `switchRoute`, `startGhostLap`), `ride/ferryPlan.js`, `ride/junction.js`, `ride/ghostLap.js`, `view/minimapView.js`, `view/bayPreview.js`, `i18n/{en,de,fr,es}.js`; create `client/public/bay/tour.jpg`. Test: `ferryPlan`, `junction`, `ghostLap`, `minimapView`, `bayPreview` tests, i18n tests.

**Interfaces:** `FerryPlan.update({ …, planned: boolean })`: a planned ferry is offered whatever was offered before. `junctionAhead(…, { around: { road: [string, number], metres: number } | null })`: that option has `around: metres`. `LapRun.update({ …, held: boolean })`: while held nothing ends the lap and nothing is recorded; the next place may be anywhere. `strokeRoute(ctx, route, project)` draws one line for each stretch, shared by mini map and menu.

Decisions: the card's labels are *Ferry to …* with its departure, and *By road* with the distance; on the way round the planned option says *Back to Grand Tour*, and the HUD keeps the tour's name. The lap is held from the turn onto the route's own pier to the first place behind the gap; the clock is the ride's, which rests on the ferry already. Going round by road ends the lap. Best times, ghost and goals then
work as on every loop. The sea is drawn dashed by `drawFerry`. The menu's picture is made with the nightshift's `baymap.sh`, as the other five were: its middle and edge hold the whole tour with 150 m to spare. The race button is hidden on such a route.

- [ ] **Step 1: Failing tests**
```js
test("a ferry of the route is offered though one was offered a kilometre ago")
test("the other road says that it goes round, and how far")
test("a lap goes on behind the ferry")                 // one "lap" event, duration without the crossing
test("a lap ends where one takes the road instead")
test("the mini map and the menu draw no line over the sea") // a fake context: one moveTo per stretch
test("the tour lies in its picture")
test("every language has the tour's name, description and the new labels")
```
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run with the files' neighbours. Expected: PASS.
- [ ] **Step 5:** Commit `feat(client): Ride the Grand Tour, with the ferry on its card, its maps and its lap`.

### Task 7: Docs and a real ride

**Files:** `docs/routes.md` (the islands' list; "A new route from the roads we have"), `docs/protocol.md` (`gaps`, `crossing_routes`, `road.bound`, whose route a rider is sent with), `docs/adr/0064-routes-from-recipes.md`, a line in 0062 and 0063, `docs/app.md` if it lists features.

- [ ] **Step 1:** Write them.
- [ ] **Step 2:** In the real app with the simulated trainer, one browser at a time: the three new corners; the card 200 m before the harbour; on board; the landing; the jetty after the way round; the start menu. Desktop and 390 px wide, the card also in German. Look at every picture.
- [ ] **Step 3:** Export the ride with the ferry: the FIT and GPX distance is the ridden one, within 1 %.
- [ ] **Step 4:** Commit `docs: Say how to make a route from the roads we have`.

After the last task: the whole suite once, one independent review of the branch, its findings worked in with a test each, then the PR `feat: Ride the Grand Tour round all the Bay Islands, with the ferry as your break` once #343, the ferry and #355 are merged.

## Left for later
The summit plane and The Climb ×2, ×3, ×5 (next plan), riders' own recipes, the video mode for the tour (#330), races on routes with a crossing.
