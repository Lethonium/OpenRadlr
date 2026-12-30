import { test } from "node:test";
import assert from "node:assert/strict";
import { categoriesFrom, categoryOf, nameWithCategory, raceOfMyWave } from "../public/js/ride/raceCategory.js";
import { eventBanner, eventResultRows, eventRows } from "../public/js/view/events.js";
import { raceStanding } from "../public/js/view/hud.js";
import { ClientMessages } from "../public/js/net/protocol.js";

test("the category follows the server's bands (sim/src/category.rs)", () => {
  assert.deepEqual([4.1, 4, 3.2, 3.19, 2.5, 2.49].map((wkg) => categoryOf(wkg * 70, 70)), ["A", "B", "B", "C", "C", "D"]);
});

test("a rider can enter their own category or a stronger one", () => {
  assert.deepEqual(categoriesFrom("C"), ["C", "B", "A"]);
  assert.deepEqual(categoriesFrom("A"), ["A"]);
});

test("name tags carry the letter only during a race with waves", () => {
  assert.equal(nameWithCategory({ name: "Anna", category: "B" }), "B · Anna");
  assert.equal(nameWithCategory({ name: "Anna" }), "Anna");
});

const event = { phase: "running", starts_in_s: -20, entered: true, kind: "race", category: "C", waves: [{ category: "B", riders: 2, starts_in_s: -20 }, { category: "C", riders: 3, starts_in_s: -5 }] };
const race = { phase: "running", laps: 1, elapsed_s: 20, results: [{ rider_id: 5, category: "B" }, { rider_id: 6, category: "C" }] };

test("a racer sees the clock and the finishers of their own wave", () => {
  assert.deepEqual(raceOfMyWave(race, event, { category: "C" }), { ...race, elapsed_s: 5, results: [race.results[1]] });
});

test("an onlooker and a race without waves see the race as it is", () => {
  assert.equal(raceOfMyWave(race, event, {}), race);
  assert.equal(raceOfMyWave(race, null, { category: undefined }), race);
});

test("my place counts the riders of my wave", () => {
  const rider = (id, distance, category) => ({ id, lap: 1, distance, category });
  const standing = raceStanding({ ...race, results: [] }, [rider(1, 100, "C"), rider(2, 400, "B"), rider(3, 200, "C")], 1, 1000);
  assert.equal(standing.position, 2);
  assert.equal(standing.total, 2);
});

test("the lobby banner names my category", () => {
  assert.equal(eventBanner({ ...event, phase: "lobby", starts_in_s: 60 }), "Race (category C) starts in 1:00 · you're in");
});

test("a held wave counts down to its own start", () => {
  const held = { ...event, waves: [event.waves[0], { ...event.waves[1], starts_in_s: 12 }] };
  assert.equal(eventBanner(held), "Category C starts in 0:12 · you're in");
  assert.equal(eventBanner({ ...held, entered: false }), null);
  assert.equal(eventBanner(event), null);
});

test("results are listed per wave, mine first", () => {
  const result = (rider_id, name, category, place) => ({ rider_id, name, is_bot: false, category, place, time_s: 60, avg_wkg: 3 });
  const lines = eventResultRows([result(1, "Anna", "B", 1), result(2, "Ben", "C", 1), result(3, "Cara", "C", 2)], "race", 3);
  assert.deepEqual(lines, ["Category C", "#1 Ben · 1:00 · 3.0 W/kg", "#2 You · 1:00 · 3.0 W/kg", "Category B", "#1 Anna · 1:00 · 3.0 W/kg"]);
});

test("a race in the list offers my category and the stronger ones", () => {
  const info = { now_s: 0, routes: [], events: [{ id: "r", kind: "race", name: "Race", route_id: "x", phase: "lobby", starts_at_s: 60, lobby_opens_at_s: 0, entrants: 3 }, { id: "g", kind: "group_ride", name: "Ride", route_id: "x", phase: "lobby", starts_at_s: 90, lobby_opens_at_s: 0, entrants: 3 }] };
  const rows = eventRows(info, 0, { category: "C" });
  assert.deepEqual(rows.map((row) => row.category), ["C", undefined]);
  assert.equal(rows[0].waves, "");
});

test("the race I am in shows its waves and the one I ride in", () => {
  const info = { now_s: 0, routes: [], events: [{ id: "r", kind: "race", name: "Race", route_id: "x", phase: "lobby", starts_at_s: 60, lobby_opens_at_s: 0, entrants: 5 }] };
  const [row] = eventRows(info, 0, { category: "D", live: { ...event, id: "r" } }, "r");
  assert.equal(row.category, "C");
  assert.equal(row.waves, "B: 2 · C: 3");
});

test("joining sends a category only when racing up", () => {
  assert.deepEqual(ClientMessages.joinEvent("r", undefined, "B"), { type: "join_event", event_id: "r", category: "B" });
  assert.deepEqual(ClientMessages.joinEvent("r"), { type: "join_event", event_id: "r" });
});
