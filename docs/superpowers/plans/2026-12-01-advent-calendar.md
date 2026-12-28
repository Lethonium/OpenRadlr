# Advent Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A 24-door advent calendar in the start menu: a route and distance per December day, done by a kept ride, catch-up until New Year, an "Advent" pin for all 24.

**Architecture:** A pure module `profile/advent.js` (day table + progress from ride records + clock) feeds a small view `view/adventView.js` rendered from `renderStartMenu()` in `main.js`; the pin is one more entry in `ACHIEVEMENTS`.

**Tech Stack:** Plain ES modules, `node --test`, i18n in `js/i18n/en.js` + `de.js`.

**Spec:** `docs/superpowers/specs/2026-12-01-advent-calendar-design.md`

> **As built (differs from the plan below; the code and the spec are the reference):** the doors are
> shorter (3–15 km, see `ADVENT_DAYS` in `profile/advent.js`); the calendar comes back every December,
> so `adventDone(records, year)` takes the year (`adventYear(nowMs)`); rides are shared out over the
> doors by a maximum matching rather than greedily; `adventStrip({doors, nowMs, offered, names, earned})`
> takes one object and also lists the rewards; `renderAdvent` uses `drawWhenChanged` from `view/dom.js`;
> there are four advent achievements (`advent6`, `advent10`, `advent20`, `advent`), placed after
> `classicRider` and decided by the kept ride only (`finalOnly`).

## Global Constraints

- Client only; no server, protocol or storage change.
- Dates are the rider's local dates (`new Date(y, m, d)`), like `achievements.js`.
- Calendar shows from 1 Dec 2026 00:00 to 2 Jan 2027 00:00 local; doors count rides started before 2 Jan 2027.
- Every UI string in both `en.js` and `de.js`; no duplicate CSS rules in `styles.css`.

## Review Focus

- A ride before 1 Dec, or on/after 2 Jan, counts for nothing.
- One ride long enough for several open doors on the same route fills only one (the earliest still open).
- A ride on day N cannot fill door N+1 (door's date is in the future at ride time).
- Records with missing `routeId`/`distanceM`/`startedAt`, and workouts (`kind: "workout"`), are ignored, never throw.
- A door whose route the server doesn't offer renders but its pick button is disabled.

---

### Task 1: The calendar logic

**Files:**
- Create: `client/public/js/profile/advent.js`
- Test: `client/test/advent.test.js`

**Interfaces:**
- Produces:
  - `ADVENT_DAYS: readonly {day: number, routeId: string, distanceM: number}[]` (24 entries, the table below)
  - `adventOpen(nowMs: number): boolean` — the strip shows (1 Dec 2026 ≤ now < 2 Jan 2027, local)
  - `adventToday(nowMs: number): number` — the highest open door, 0 before Dec 1, 24 from Dec 24 on
  - `adventDone(records: object[]): Set<number>` — door numbers done
  - `adventDoors(records, nowMs): {day, routeId, distanceM, open: boolean, done: boolean}[]`

Day table (route id, km): 1 rolling-hills 7 · 2 riverside-flats 8 · 3 forge-circuit 9 · 4 velodrome 5 · 5 balcony-road 12 · 6 cape-loop 20 · 7 rolling-hills 10 · 8 herne-hill 5 · 9 riverside-flats 10 · 10 col-de-la-forge 12 · 11 forge-circuit 9 · 12 island-tour 25 · 13 cape-loop 20 · 14 rolling-hills 12 · 15 herne-hill-clockwise 6 · 16 balcony-road 12 · 17 riverside-flats 12 · 18 forge-circuit 10 · 19 col-de-la-forge 12 · 20 island-tour 30 · 21 rolling-hills 15 · 22 velodrome 8 · 23 cape-loop 20 · 24 island-tour 34.

Matching (greedy, deterministic): sort valid rides by `startedAt`; for each ride, give it the lowest-numbered not-yet-done door with the same `routeId`, `distanceM >= door.distanceM`, and `startedAt >= door's local midnight`, and `startedAt < 2 Jan 2027`.

- [ ] **Step 1: Write the failing tests** in `client/test/advent.test.js` (helper `at(y,m,d,h=18)` as in `achievements.test.js`):
  - `ADVENT_DAYS` has 24 entries, days 1..24, every `routeId` is a file in `routes/`.
  - `adventOpen`: false 30 Nov 23:59, true 1 Dec 00:00, true 1 Jan 23:59, false 2 Jan 00:00.
  - `adventToday`: 0 on 30 Nov, 1 on 1 Dec, 7 on 7 Dec, 24 on 28 Dec.
  - day-1 door: rolling-hills 7000 m on 1 Dec → `{1}`; 6999 m → empty; other route → empty; 30 Nov → empty.
  - catch-up: riverside-flats 8 km on 5 Dec fills door 2; rolling-hills on 1 Jan 2027 fills door 1; on 2 Jan 2027 fills nothing.
  - future door: rolling-hills 10 km on 1 Dec fills door 1 only, not door 7.
  - one ride one door: two rolling-hills 12 km rides on 14 Dec → `{1, 7}`.
  - junk: `[{}, {kind: "workout", routeId: "rolling-hills", distanceM: 9e9, startedAt: at(2026,12,1)}, null]` → empty, no throw.
  - `adventDoors(records, at(2026,12,3))`: doors 1–3 `open`, 4 not; `done` mirrors `adventDone`.
- [ ] **Step 2:** `cd client && node --test test/advent.test.js` → FAIL (module missing).
- [ ] **Step 3:** Implement the exports above in `profile/advent.js` (header comment pointing at the spec).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(client): Work out the advent calendar's doors from the kept rides`.

### Task 2: The Advent pin

**Files:**
- Modify: `client/public/js/profile/achievements.js` (`ACHIEVEMENTS`), `client/public/js/view/badges.js` (drawing + shape map), `client/public/js/i18n/en.js`, `de.js`
- Test: `client/test/achievements.test.js`

**Interfaces:** Consumes `adventDone(records)` from Task 1. Produces achievement id `"advent"`, not secret, placed after `"newYear"`.

- [ ] **Step 1:** Tests: add `"advent"` to the two id-list tests where it belongs (all ids; not in secret list); `advent: all 24 doors earns it` (24 rides built from `ADVENT_DAYS`, each on its day at 18:00, distance = door's); `advent: 23 doors is not enough`.
- [ ] **Step 2:** `node --test test/achievements.test.js` → FAIL.
- [ ] **Step 3:** `def("advent", (f) => adventDone(f.rides).size === ADVENT_DAYS.length)`; a pin drawing in `badges.js` (a small wrapped present or a door with "24", `burst` or `ticket` shape); texts: en name "Advent Rider", hint "Open all 24 doors of the advent calendar."; de "Adventsradler", "Öffne alle 24 Türchen des Adventskalenders.". Check any badges test that asserts every achievement has a drawing still passes.
- [ ] **Step 4:** `node --test test/achievements.test.js test/badges*.test.js` → PASS.
- [ ] **Step 5:** Commit `feat(client): Award an Advent Rider pin for all 24 doors`.

### Task 3: The calendar in the start menu

**Files:**
- Create: `client/public/js/view/adventView.js`; test `client/test/adventView.test.js`
- Modify: `client/public/index.html` (a `<section id="advent" class="advent card" hidden>` right after `#unfinished`, before `#activity-panel`), `client/public/styles.css`, `client/public/js/main.js` (`renderStartMenu` + loading records), `en.js`, `de.js`

**Interfaces:**
- Consumes: `adventOpen`, `adventToday`, `adventDoors` (Task 1); `routesOf(app.info)`; `app.history.list()` → records.
- Produces:
  - `adventStrip(doors, today, offeredIds: Set<string>, routeNames: Map<string,string>)` → `{title, todayLine, count, doors: {day, label, title, state: "done"|"open"|"shut", pickable: boolean, routeId}[]}`; pure, uses `t()` and `formatDistanceWithUnit`.
  - `renderAdvent(section, strip, onPick: (routeId) => void)` — `<details>`: summary shows title, today's line, "3/24" and a "Ride today" button; body a 6×4 grid of door buttons (done ✓, shut shows number only and is disabled, unpickable ones disabled with title "Not on this server"). Uses `drawWhenChanged` like `renderRoutes`.

- [ ] **Step 1:** Tests for `adventStrip`: today's line names the route and distance ("Day 3 · Forge Circuit · 9 km"); count "1/24" with one done door; shut doors have no route in the label; a door whose route is not in `offeredIds` is `pickable: false`; a done door stays pickable (riding again is allowed).
- [ ] **Step 2:** `node --test test/adventView.test.js` → FAIL.
- [ ] **Step 3:** Implement `adventView.js`; add HTML section and CSS (doors as small square buttons in a grid, festive accent consistent with existing card colours). In `main.js`: keep `app.adventRecords` (null until known), filled from `app.history.list()` when the start menu is first shown and after a ride is saved (where `reconcileAchievements` is called); in `renderStartMenu`, `$("advent").hidden = !adventOpen(Date.now())`, and when shown render with `onPick = (id) => { app.activity = "ride"; app.routeId = id; writeSetting(ROUTE_KEY, id); renderStartMenu(); }`. i18n keys `advent.title` ("Advent calendar"/"Adventskalender"), `advent.today` ("Day {day} · {route} · {distance}"/"Tag {day} · …"), `advent.count`, `advent.rideToday` ("Ride today"/"Heute fahren"), `advent.notOffered`, `advent.door` (aria label).
- [ ] **Step 4:** `node --test test/adventView.test.js` → PASS; then `make check` (via Docker as in memory) → green.
- [ ] **Step 5:** Run `make dev` and take a screenshot of the start menu (1×) with the strip open; fix anything that looks off.
- [ ] **Step 6:** Commit `feat(client): Show the advent calendar in the start menu`.

### Finish

- [ ] Push `feat/advent-calendar`, open one PR titled `feat(client): Ride a December advent calendar: a route a day, catch up until New Year`, assign RalfLeonFasler, screenshot via the pr-screenshots branch.
