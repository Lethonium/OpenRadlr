# Roaming Bots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the Bay Islands bots belong to the roads: they are spread by kilometre, choose their way at junctions, and mostly go the way of the human they ride near.

**Architecture:** A roaming bot is always on some route (`rider.route`, `rider.position`), and a pick sets `rider.turn` like a human's, so `Roads::advance` and `Roads::enter` do the turning.
A new file `world/roam.rs` holds which roads bots ride, the picks, and where a bot is on another route. The population code works on a *pool* of routes: one route as today, or the whole map when roaming.

**Tech Stack:** Rust (`server/crates/sim`, no dependencies), a little of `server/crates/server`, plain ES modules in `client/public/js/view3d`.

**Spec:** `docs/superpowers/specs/2027-01-01-roaming-bots-design.md`

## Global Constraints
- `SimConfig::bots_roam` defaults to `false`; with it off every world behaves exactly as today. On only for the map `bay-island`.
- `target_riders` for every 8 km of ridden road and direction, rounded; `0` means no bots.
- Picks: 60 m before the junction; a mate's pick first; a human's way with a chance of 2 in 3; else every way equally likely.
- No turn whose two lines lie more than 5 m apart.
- Pacers, buddies, seated bots, race entrants, group-ride bots and riders with locked turns never pick.
- `sim` stays pure: randomness only from `self.rng`, no clock, no I/O. No protocol change, no new setting, no new text.
- Rust in Docker from the worktree root, without a shared target directory: `docker run --rm -v "$PWD":/w -v openradlr-cargo-registry:/usr/local/cargo/registry -w /w/server rust:1 cargo test -p openradlr-sim <filter>` (or `openradlr-server`). Client tests in `node:22`. Never Prettier.

## Review Focus
1. A race is announced while a bot has already picked another road: it must stay on the race's route (Task 4).
2. More humans than the target: no bots are added, none vanish in view, the tick doesn't loop (Task 4).
3. A group is spread across a junction when it starts or splits: nobody waits for ever, whoever is over 300 m away rides alone (Task 2).
4. A human turns round the same small loop again and again: company is refilled and never grows past six per human and the map's target (Task 4).
5. A bot passes from my route to another one right beside me: it leaves my list and does not jump on the road (Tasks 5 and 6).

---

### Task 1: The roads bots ride

**Files:**
- Create: `server/crates/sim/src/world/roam.rs`
- Modify: `server/crates/sim/src/world.rs` (`mod roam`, `SimConfig::bots_roam: bool`, `World` field `ridden: Option<Ridden>` built in `with_network`, `None` without the switch or a network)
- Test: `roam.rs`; `server/crates/server/src/map_file.rs` (the real island, beside its `bay-island` test)

**Interfaces:**
- Produces: `pub struct Ridden { roads: Vec<(RoadKey, f64)>, onto: BTreeMap<RoadKey, Vec<RoadKey>> }`, `pub fn Ridden::length_m(&self) -> f64`, `pub fn Ridden::ways_on(&self, from: RoadKey) -> &[RoadKey]`, `pub fn World::ridden_roads(&self) -> Option<&Ridden>`,
  `pub fn World::place_on(&self, route: RouteIndex, rider: &Rider) -> Option<f64>`; test helper `roaming_world(target_riders: usize) -> World` (the square and triangle of `junction_world`, `bots_roam: true`).
- `roads` holds each road and direction once, from routes with bots (`has_bots`) only. `onto[from]` is `network.onward(from)`, kept if it is in `roads` and, for every route that rides `from` and the route `Roads::enter` would choose for the next road, the end of the one line and the start of the other are at most `MAX_STEP_M = 5.0` apart.
- `place_on`: the rider's own position if they are on that route; else, for a bot of a roaming world, the same share of the same road on the first step of `route` that rides it; else `None`.

- [ ] **Step 1: Write the failing tests**

```rust
#[test] fn bots_ride_each_road_in_the_directions_the_routes_do() {
    let world = roaming_world(0);
    let ridden = world.ridden_roads().unwrap();
    assert_eq!(ridden.roads.len(), 5); // ab, bc, cd, da, bd
    assert!((ridden.length_m() - (4000.0 + 1000.0 * 2f64.sqrt())).abs() < 1.0);
    assert_eq!(names(&world, ridden.ways_on(key(&world, "ab", 1))), ["bc", "bd"]);
    assert_eq!(names(&world, ridden.ways_on(key(&world, "cd", 1))), ["da"]); // nobody rides bd towards b
}
#[test] fn a_bot_on_a_shared_road_has_a_place_on_both_routes() // triangle bot 400 m into da: place_on(0) == Some(3400.0); on bd: place_on(0) == None
#[test] fn without_the_switch_there_are_no_ridden_roads_and_no_places_on_other_routes()
```
In `map_file.rs`, with the six real routes and the real network:
```rust
#[test] fn bots_find_a_way_on_from_every_road_of_the_bay_islands()
// length_m within 48_000..50_500; every road in `roads` has a non-empty ways_on;
// ways_on(forest-gorge, -1) does not contain (forest-north, -1); every road of the network is ridden at least one way
```

- [ ] **Step 2:** Run `cargo test -p openradlr-sim roam` and the `map_file` test. Expected: FAIL to compile, `ridden_roads` not found.
- [ ] **Step 3:** Implement the interfaces above.
- [ ] **Step 4:** Run both again, then the sim crate's tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(server): Know which roads of a map its routes ride`.

### Task 2: Bots pick a way, groups together

**Files:**
- Modify: `world/roam.rs`, `world.rs` (`tick` calls `self.pick_ways()` before the slots are taken)
- Test: `roam.rs`

**Interfaces:**
- Consumes: `Ridden::ways_on`, `free_bot`, `BotBrain::group()`.
- Produces: `pub(super) fn World::pick_ways(&mut self)`, `pub(super) fn World::roams(&self, r: &Rider) -> bool` (`ridden` is some, `free_bot(r)`, not `turns_locked`, on a route), `World::ways: BTreeMap<RiderId, Way>` with
  `struct Way { nth: u32, road: RoadKey, picked: bool, picks: VecDeque<(u32, RoadKey, RoadKey)> }` (junctions so far, the road it is on, the last four picks as junction, from, onto). Entries of riders who left are dropped in `pick_ways`.
- A mate's pick counts when `from` is the same and `nth` differs by at most 1 (a group may start across a junction). That way a group that comes by again decides afresh.

- [ ] **Step 1: Write the failing tests**

```rust
#[test] fn bots_take_every_way_on_at_a_junction()       // 40 lone bots, 200 m before b, ridden 60 s: some on bc, some on bd, nobody off route
#[test] fn a_group_turns_together()                      // 20 seeds, a group of 4 before b: all four on the same road after it, both roads seen over the seeds
#[test] fn a_group_decides_afresh_on_every_lap()         // one group, 1 h: both bc and bd ridden
#[test] fn a_group_started_across_a_junction_does_not_wait_for_ever() // two mates on bc, two still on ab: after 10 min nobody stands below 2 m/s
#[test] fn bots_in_a_race_or_a_group_ride_and_pacers_keep_their_route() // three cases, 20 min each: route unchanged
#[test] fn without_the_switch_bots_keep_their_route()    // junction world with 12 bots per route, 20 min: no bot changed route
```

- [ ] **Step 2:** Run `cargo test roam`. Expected: FAIL, the bots stay on their route.
- [ ] **Step 3:** Implement `pick_ways`: on a new road raise `nth`; within `PICK_M = 60.0` of its end and not `picked`, take the mate's pick or a random one of `ways_on`, store it and set `rider.turn`. No ways: leave the route's own.
- [ ] **Step 4:** Run the sim crate's tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(server): Let bots choose their way at junctions, groups together`.

### Task 3: Most go my way

**Files:** Modify and test: `world/roam.rs`

**Interfaces:**
- Produces: `fn World::human_way(&self, bot: &Rider, from: RoadKey) -> Option<RoadKey>`, used in `pick_ways` before the random pick, with `GO_ALONG: f64 = 2.0 / 3.0`. Of the free humans (`free_human`) the nearest one counts for whom one of these holds:
  1. they ride `from` too: the road they take next (`turn`, else their route's);
  2. they are at most `company_behind_m` into one of `ways_on(from)`: that road;
  3. the bot has a place on their route that keeps them company (`keeps_company`): the road after `from` on that route.
- An answer that isn't in `ways_on(from)` counts as none.

- [ ] **Step 1: Write the failing tests**

```rust
#[test] fn most_bots_near_a_human_go_their_way() // 300 picks by lone bots 200 m ahead of a human on the square: share on bc within 0.75..0.92 (2/3 + half of 1/3)
#[test] fn bots_follow_the_turn_a_human_picked()  // the same with choose_turn("bd"): share on bd within 0.75..0.92
#[test] fn bots_behind_follow_a_human_who_has_just_turned() // human 50 m into bd, bots 60 m before b
#[test] fn bots_far_from_every_human_toss_a_coin() // human on cd: share on bc within 0.4..0.6
```

- [ ] **Step 2:** Run. Expected: FAIL, shares near 0.5.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `cargo test roam`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(server): Let most bots near a rider go the rider's way`.

### Task 4: As many bots as there are kilometres

**Files:**
- Modify: `world.rs` (`population`, `company_humans`, `bots_near`, `balance_population`, `keep_company`, `make_room`, `emptiest_position`, `spawn_group`, `start_race_on`), `world/buddy.rs` (`spawn_buddy`'s choice of the bot to replace)
- Test: `roam.rs`

**Interfaces:**
- Produces: `struct Pool { routes: Vec<RouteIndex>, target: usize }`, `fn World::pools(&self) -> Vec<Pool>`: without the switch one per route with today's target; with it one of all routes with bots, target `(target_riders as f64 * ridden.length_m() / ROAM_M).round()`, `ROAM_M = 8000.0`, and one with target 0 for each route without bots.
- The functions above take `&Pool` instead of a route; `company_humans` also returns each human's route, and `bots_near(route, at)` counts by `place_on(route, r)`. `make_room` spares a bot that keeps any of the pool's humans company.
- `emptiest_spot(&mut self, pool: &Pool) -> (RouteIndex, f64)`: one route as today (same random draws); when roaming, a point on `ridden.roads`, every metre equally likely, on the first route that rides the road.
- `start_race_on` when roaming: bots with `place_on(route)`, the nearest `target_riders` to the start line, are moved onto the route at that place and their `turn` is dropped; then the share is drawn as today.

- [ ] **Step 1: Write the failing tests**

```rust
#[test] fn the_map_gets_its_riders_by_the_kilometre()   // target 24 on 5.41 km: 16 riders in all; a third route on the same roads: still 16
#[test] fn no_target_means_no_bots()                     // roaming_world(0), 10 min: bot_count() == 0
#[test] fn bots_start_evenly_over_the_roads()            // 2000 spots: each road's share within 20 % of its share of the length
#[test] fn a_human_keeps_six_bots_around_while_bots_come_and_go() // target 60, human riding the triangle 30 min, sampled each minute: at least 4 near, population never above 41
#[test] fn bots_of_other_routes_on_my_road_count_as_company()
#[test] fn more_humans_than_the_target_bring_no_bots_and_no_endless_loop() // 30 humans, target 24: bot_count() == 0 once they are out of sight; a tick returns
#[test] fn a_race_takes_the_bots_on_its_roads_and_keeps_them_on_its_route() // bots tagged "triangle" on ab with a turn to bd picked, race on the square: entrants ride bc
#[test] fn a_buddy_replaces_a_bot_of_any_route()
```

- [ ] **Step 2:** Run. Expected: FAIL, 48 riders instead of 16.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the sim crate's tests; the per-route tests (`every_route_of_a_map_gets_its_bots` and the others) must pass unchanged. Expected: PASS.
- [ ] **Step 5:** Commit `feat(server): Spread roaming bots by the kilometre of road`.

### Task 5: Bots on my road are on my route

**Files:**
- Modify: `world.rs` (`count_on`, `bot_surroundings`), `server/crates/server/src/protocol.rs` (`rider_state`), `docs/protocol.md` (one sentence at the rider's `route`)
- Test: `roam.rs`, `protocol.rs`

**Interfaces:**
- Consumes: `World::place_on`, `World::roams`.
- Produces: `pub fn World::seen_on(&self, viewer: RouteIndex, rider: &Rider) -> Option<(RouteIndex, f64)>`: the viewer's route and the place there for a roaming bot that has one; else its own; `None` off every route. `rider_state` takes `route` and `distance` from it when the viewer is on a route.
- `count_on` counts a roaming bot on every route it has a place on. `bot_surroundings` finds the rider coming past and the nearest human through `Field::gap_to`, so riders of other routes on the same road count.

- [ ] **Step 1: Write the failing tests**

```rust
#[test] fn bots_on_a_shared_road_count_on_both_routes()
#[test] fn a_bot_notices_a_human_of_another_route_coming_past() // human_m and passer are set
// protocol.rs
#[test] fn a_bot_on_my_road_is_sent_on_my_route()        // route "square", distance 3400.0 for the triangle's bot on da
#[test] fn a_bot_on_another_road_keeps_its_own_route()   // on bd: "triangle"
#[test] fn humans_of_other_routes_keep_theirs()
```

- [ ] **Step 2:** Run. Expected: FAIL, the bot is sent on "triangle".
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `cargo test --workspace`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(server): Show bots on my road in my riders' list`.

### Task 6: Glide over where two lines meet

> Done differently after the review: the islands are drawn by `js/bay`, not `view3d`, so the glide went into `js/bay/rail.js` and `people.js`; `turnGlide.js` was removed.

**Files:**
- Create: `client/public/js/view3d/turnGlide.js`; Modify: `view3d.js` (where `#onRoute` and `#onRoad` have placed the riders); `node preload.mjs`
- Test: `client/test/turnGlide.test.js`

**Interfaces:**
- Produces: `class TurnGlide { place(id, route, [x, z], timeS) → [x, z]; forget(seenIds) }`. When a rider's `route` changes and the drawn place would step by 0.3 to 8 m, the step (new place minus the last one drawn) is kept and faded out over 1.2 s with a smoothstep; otherwise the place comes back untouched.

- [ ] **Step 1: Write the failing tests**

```js
test("a rider changing route starts where they were drawn and ends on the new line", …)   // 4 m step: 0 m off the old place at once, 2 m after 0.6 s, 0 after 1.2 s
test("a step under 30 cm or over 8 m is not smoothed", …)
test("riders staying on their route are returned as they are", …)                         // same array, no allocation
test("a second turn while gliding starts from the drawn place", …)
test("riders who left are forgotten", …)
```

- [ ] **Step 2:** Run `node --test test/turnGlide.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement and wire it up. My own rider glides too; the camera follows the drawn place.
- [ ] **Step 4:** Run it with the `view3d` tests. Expected: PASS.
- [ ] **Step 5:** Commit `fix(client): Let riders glide onto another route's line instead of jumping`.

### Task 7: Switch it on for the Bay Islands

**Files:**
- Modify: `server/crates/server/src/app.rs` (`sim_config_for`: `bots_roam` when the group's map is in `ROAMING_MAPS = ["bay-island"]`), `docs/architecture.md`, `README.md`, `.env.example` (what the setting counts), `docs/adr/0010-one-connected-world.md`, `docs/adr/0022-bots-as-characters-with-tactics.md` (a pointer each)
- Create: `docs/adr/0063-bots-belong-to-roads.md`
- Test: `app.rs`, `map_file.rs`

- [ ] **Step 1: Write the failing tests**

```rust
#[test] fn bots_roam_the_bay_islands_and_keep_their_route_elsewhere() // sim_config_for for both groups
// map_file.rs: the real island, target 75, one seed, four hours at 5 steps a second
#[test] fn every_road_of_the_bay_islands_stays_busy()
// bot_count within 440..=480; over the last three hours each ridden road over 300 m averages at least 2 bots per km; every route has bots at every sample; no bot off route
```

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement; write the ADR and the documentation.
- [ ] **Step 4:** Run `cargo test --workspace`, clippy and fmt. If the four hours take over 20 s in a debug build, cut them to one. Expected: PASS.
- [ ] **Step 5:** Measure 10,000 ticks with 450 bots in a release build, this branch against `origin/main` (a throwaway example, not committed), and write both numbers in the PR. Over 25 % slower: fix it first.
- [ ] **Step 6:** Ride it on the real server with the simulated trainer, one browser at a time: past the junction at the bay and up The Climb. Look at a group turning, the riders' list and the counter. Pictures at desktop and phone width for the PR.
- [ ] **Step 7:** Commit `feat: Let bots roam the roads of the Bay Islands`.

## After the last task
The full client suite with ESLint and the Rust workspace once, one independent review of the branch, its findings worked in, then the PR: `feat: Meet bots on every road of the Bay Islands, and let them turn off at junctions`.
