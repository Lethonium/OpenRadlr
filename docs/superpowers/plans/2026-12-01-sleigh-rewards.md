# Sleigh Rewards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** All 24 advent doors unlock a sleigh bike. A secret achievement (one kept ride on the sleigh bike wearing the Santa hat) unlocks a sleigh trailer that hangs behind any bike and swings through bends.

**Architecture:** Client only. Kept ride records start storing the look code they were ridden in, and a new secret achievement `sleighRide` reads it. The look catalogue gets a `sleigh` bike option and a new last slot `trailer` (`none`, `sleigh`), both appended so existing codes decode unchanged. The 3D models are a `BIKE_TYPES.sleigh` entry with runner, bell and sack builders, plus a trailer builder. `createCyclist` hangs the trailer on the bike, and `ride()` swings it from the rider's heading.

**Tech Stack:** Plain ES modules, Three.js (vendored), node:test.

**Spec:** `docs/superpowers/specs/2026-12-01-sleigh-rewards-design.md`

## Global Constraints

- No server, protocol or physics change. The look code is passed on unread.
- Look-code compatibility: `sleigh` is appended at the end of the `bike` options, and `trailer` is the **last** key of `LOOK_SLOTS`.
- UI text goes in `client/public/js/i18n/en.js` and `de.js` (ADR 0017). German for the Santa hat is "Nikolausmütze".
- Random riders never get the sleigh bike or a trailer: `BIKE_TYPES_FOR_LOOKS` stays `["road", "gravel", "city"]`.
- Classic style (`look.classic`) draws no trailer.
- Run Node tooling in Docker (see AGENTS.md / the global notes), with the repo root mounted: `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test test/<file>.test.js`.
- ESLint only, no Prettier.
- Starting geometry is on the local branch `spike/sleigh-bikes` (`bicycle.js`: `sleighRunners`, `santaSack`, `sleighTrailer`). Port it, don't copy the spike's `SPIKE` markers or the workbench `setView` hack.

## Review Focus

1. A code from an older client (no trailer character) must decode to `trailer` absent and draw no trailer. Tested in Task 2.
2. A code with the sleigh bike, read by an older catalogue (3 bike options), leaves `bike` out. Tested in Task 2.
3. A record without `look` (older rides, a rider who never chose a look: `null`) must not throw in the achievement check. Tested in Task 1.
4. The trailer's swing must stay bounded when heading jumps by ±2π (atan2 wrap) or when speed is 0. Tested in Task 4.
5. A locked trailer chip must show the secret hint, not the achievement's name. Tested in Task 2.

---

### Task 1: Rides remember their look; the secret achievement `sleighRide`

**Files:**
- Modify: `client/public/js/ride/rideHistory.js` (`rideRecord`)
- Modify: `client/public/js/main.js` (`saveFinishedRide` ~5150: pass `look: myLookCode()`)
- Modify: `client/public/js/profile/achievements.js`
- Modify: `client/public/js/view/badges.js` (art + `BADGE_SHAPES.sleighRide = "burst"`)
- Modify: `client/public/js/i18n/en.js`, `de.js`
- Test: `client/test/rideHistory.test.js`, `client/test/achievements.test.js`, `client/test/badges.test.js` (existing loops cover the new id)

**Interfaces:**
- Produces: `rideRecord({..., look = null})` → record has `look: string | null`. Achievement id `"sleighRide"` (secret, finalOnly).
- Consumes: `decodeLook(code)` from `profile/riderLook.js`.

- [ ] **Step 1: Failing tests**
  - rideHistory: `rideRecord({...base, look: "1abc"}).look === "1abc"`; without it `look === null`.
  - achievements: add `"sleighRide"` to the two id lists (all, and secret). Then:
    - `yes("sleighRide", [ride({ look: encodeLook({ bike: "sleigh", helmetStyle: "santa" }) })])`
    - `no(...)` for sleigh + `helmetStyle: "road"`, for road bike + santa, for `look: null`, for no `look` key, and for `look: "zzz"` (unreadable).
- [ ] **Step 2:** Run `node --test test/rideHistory.test.js test/achievements.test.js`. Expect FAIL.
- [ ] **Step 3: Implement.** `rideRecord` takes `look` and stores it. In `achievements.js`, after `advent`: `def("sleighRide", anyRide((r) => { const c = decodeLook(r.look); return c?.bike === "sleigh" && c?.helmetStyle === "santa"; }), true, true)`. Check that importing `decodeLook` from `riderLook.js` creates no import cycle (riderLook imports nothing from achievements). If it does, add a tiny pure decode helper instead. Badge: a sleigh drawn in the existing `LINE` style, shape `"burst"`. i18n:
  - en: `"achievement.sleighRide.name": "Ho Ho Ho"`, `"achievement.sleighRide.hint": "Ride the sleigh bike in the Santa hat."`
  - de: `"Ho ho ho"`, `"Fahre das Schlittenrad mit der Nikolausmütze."`
- [ ] **Step 4:** In `saveFinishedRide`, pass `look: myLookCode()`.
- [ ] **Step 5:** The same tests plus `test/badges.test.js` and `test/achievementsView.test.js`. Expect PASS.
- [ ] **Step 6: Commit** `feat(client): Remember the look a ride was ridden in, for a secret sleigh achievement`

### Task 2: Look catalogue: sleigh bike and trailer slot

**Files:**
- Modify: `client/public/js/profile/riderLook.js` (`LOOK_SLOTS`, `lookFromChoice`)
- Modify: `client/public/js/view3d/assets/riders/look.js` (`RiderLook` typedef: `trailer?: "sleigh" | null`)
- Modify: `client/public/js/view/adventView.js` (`REWARDS` "advent" entry names the bike and the pin)
- Modify: `client/public/js/i18n/en.js`, `de.js`
- Test: `client/test/riderLook.test.js`, `client/test/riderLookChoice.test.js`, `client/test/lookPage.test.js`, `client/test/adventView.test.js`

**Interfaces:**
- Produces: `LOOK_SLOTS.bike.options` ends with `earned("sleigh", "advent")`. `LOOK_SLOTS.trailer = { group: "bike", options: [...free("none"), earned("sleigh", "sleighRide")] }` as the last key. `lookFromChoice` sets `look.trailer = choice.trailer === "sleigh" ? "sleigh" : null`.

- [ ] **Step 1: Failing tests**
  - `unlockOf("bike", "sleigh") === "advent"`, `unlockOf("trailer", "sleigh") === "sleighRide"`.
  - `Object.keys(LOOK_SLOTS).at(-1) === "trailer"`.
  - Round trip: `decodeLook(encodeLook({ bike: "sleigh", trailer: "sleigh" }))` keeps both.
  - Old client: `decodeLook(encodeLook(choice).slice(0, -1))` has no `trailer` key, and `lookFromChoice` of that gives `trailer === null`.
  - Old catalogue: a code with bike index 3, decoded against a slot copy with 3 bike options, leaves `bike` out. Test through a small exported helper or by stubbing; pick whichever needs no production-only hook.
  - `lookPage`: the locked trailer `sleigh` chip's hint equals `t("look.unlockSecret")`. The locked bike `sleigh` chip's hint names "Advent Rider".
  - `adventView`: the "advent" reward's `name` equals `"Sleigh bike, Advent Rider pin"` (en).
- [ ] **Step 2:** Run them. Expect FAIL.
- [ ] **Step 3: Implement** as in Interfaces. i18n:
  - en: `look.slot.trailer` "Trailer", `look.option.bike.sleigh` "Sleigh", `look.option.trailer.none` "None", `look.option.trailer.sleigh` "Sleigh of presents", `advent.reward.all24` "Sleigh bike, Advent Rider pin"
  - de: "Anhänger", "Schlitten", "Keiner", "Geschenkeschlitten", "Schlittenrad, Adventsradler-Anstecker"
  - The REWARDS entry uses the new key in place of `advent.reward.pin`. Drop `advent.reward.pin` if nothing else uses it.
- [ ] **Step 4:** Run the same tests plus `test/riderLooks.test.js` and `test/lookTurntable.test.js`. Expect PASS.
- [ ] **Step 5: Commit** `feat(client): Offer a sleigh bike for all 24 advent doors and a trailer slot in the look`

### Task 3: The sleigh bike model

**Files:**
- Create: `client/public/js/view3d/assets/riders/sleigh.js`: `sleighRunners(parts, fit, helpers)`, `santaSack(parts, fit, T, helpers)`, `sleighBells(steerParts, fit, helpers)`, and the colours `SLEIGH_GOLD`, `SLEIGH_GOLD_DARK`, `SANTA_RED`.
- Modify: `client/public/js/view3d/assets/riders/bicycle.js` (`BIKE_TYPES.sleigh`, calls from `createBike`; export `rodTo`/`tubeTo`/`painted` or pass them in as `helpers`, whichever is less churn)
- Test: `client/test/cyclist.test.js` (or a new `client/test/sleighBike.test.js`)

**Interfaces:**
- Produces: `BIKE_TYPES.sleigh` = the road entry plus `{ rack: true, runners: true, bells: true, sack: true }`. `createBike({ type: "sleigh" })` returns the usual `Bike`.

- [ ] **Step 1: Failing tests**
  - `bikeGeometry("sleigh")` has the same `saddle`, `front` and `rear` as `bikeGeometry("road")`, so the rider fits as on a road bike.
  - The `createBike({ type: "sleigh" })` box is at least 0.3 m longer in x than road's (the runners) and its min y ≥ -0.001 (nothing below the road).
  - Its triangle count is < 2× road's.
  - `BIKE_TYPES_FOR_LOOKS` does not include `"sleigh"`.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3: Implement.** Port the spike's runners (rail on posts, curls, stays to the dropouts, BB and head tube) and bells. The sack is the spike's v4: a lathe profile deformed by lumps, a lean to one side, a flopped neck, a drawstring with two hanging ends, and spilled presents. Smooth it: ≥ 48 radial segments, `computeVertexNormals` after the deformation, no flat shading. Make the candy cane striped: alternating red and white tube segments. Keep it clear of the rider: the sack's max x stays behind `saddle.x - 0.1`.
- [ ] **Step 4:** Run. Expect PASS.
- [ ] **Step 5: Workbench check.** Serve `client/public`, shoot `workbench.html?asset=cyclist` with `type: "sleigh"`, side and 3/4. Compare with `pr-screenshots/advent-sleigh/sleigh-side-v4.png`. It should be smooth, lopsided and stuffed. Stop at "good enough".
- [ ] **Step 6: Commit** `feat(client): Build the sleigh bike with runners, bells and a stuffed sack`

### Task 4: The sleigh trailer, swinging behind the bike

**Files:**
- Create: `client/public/js/view3d/assets/riders/trailer.js`: `createSleighTrailer(fit, kit)` → `{ object, hitch: Vector3 }`, and the pure `towedYaw(trailerYaw, bikeYaw, metres, towLength)`.
- Modify: `client/public/js/view3d/assets/riders/cyclist.js` (build the trailer when `look.trailer === "sleigh" && !look.classic`; `ride(dt, {..., heading})` swings it; workbench option `trailer: select ["none", "sleigh"]`)
- Modify: `client/public/js/view3d/scene/riderLayer.js:468` (pass `heading` from `rider.forward`: `Math.atan2(-forward[2], forward[0])`, as in `orient`)
- Test: `client/test/trailer.test.js`, `client/test/cyclist.test.js`

**Interfaces:**
- Consumes: `BikeFit` (`rear`, `T.R`), `bike.object`.
- Produces: `towedYaw` returns the trailer's new world yaw. `cyclist.trailer` is the trailer object or null.

- [ ] **Step 1: Failing tests (trailer.test.js)**
  - `towedYaw(0, 0, 5, 1.1) === 0`; with `metres = 0` it returns `trailerYaw` unchanged.
  - Bike turned by 0.3 rad: after 0.5 m the result lies strictly between 0 and 0.3. After 20 m (repeated small steps) it is within 1e-3 of 0.3.
  - Wrap: `towedYaw(3.1, -3.1, 0.5, 1.1)` moves towards -3.1 the short way (|result| > 3.1), never through 0.
  - A cyclist with `{ ...look, trailer: "sleigh" }` has `cyclist.trailer !== null`. With `classic: true` or no trailer it is null.
  - After `ride(dt, { speed: 8, heading: h })` steps through a 90° turn, the trailer's local yaw relative to the bike is ≠ 0 mid-turn and back to |·| < 0.01 rad after 30 m straight.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3: Implement.** `towedYaw`: difference wrapped to (-π, π], then `trailerYaw + diff * (1 - exp(-metres / towLength))`. Tow length 1.1 m (hitch to sleigh middle). The trailer group's pivot is the hitch at the left rear dropout. The sleigh is the spike's version with the five-layer present heap (about 1 m high), sized 0.8 m. In `ride`: the first call sets `trailerYaw = heading`, then each frame `trailerYaw = towedYaw(trailerYaw, heading, speed * dt, 1.1)` and `trailer.rotation.y = trailerYaw - heading`. Without `heading` the trailer stays straight (workbench, look preview, 2D bake).
- [ ] **Step 4:** Run. Expect PASS. Also run `test/riderLayer.test.js` and `test/look2d.test.js`.
- [ ] **Step 5: 2D check.** Confirm the sprite bake (`view3d/bake/spriteBake.js`) frames the cyclist by its bounding box, so the longer rider isn't cut off. If the frame is fixed, widen it for a cyclist with a trailer. Shoot a 2D side view on the devPage or workbench.
- [ ] **Step 6: Workbench check.** `trailer: "sleigh"`, side and from behind. Compare with `trailer-side-v2.png`.
- [ ] **Step 7: Commit** `feat(client): Tow a sleigh of presents behind the bike, swinging through bends`

### Task 5: Finish

- [ ] **Step 1:** `make check` (or the client tests with the repo root mounted, plus `make lint`). Everything passes.
- [ ] **Step 2:** Upload the final workbench shots to `pr-screenshots/advent-sleigh/` (gh contents API). Update PR #165's title and body: a `feat` title that covers both, the template headings, and the shots.
- [ ] **Step 3:** Push `fix/advent-button-label`.
