import { test } from "node:test";
import assert from "node:assert/strict";
import { adventDoors } from "../public/js/profile/advent.js";
import { adventStrip } from "../public/js/view/adventView.js";
import { formatDistanceWithUnit } from "../public/js/util/format.js";

const at = (m, d, h = 18) => new Date(m === 1 ? 2027 : 2026, m - 1, d, h).getTime();
const ALL = new Set(["rolling-hills", "riverside-flats", "forge-circuit", "velodrome", "balcony-road", "cape-loop", "herne-hill", "herne-hill-clockwise", "col-de-la-forge", "island-tour"]);
const NAMES = new Map([
  ["rolling-hills", "Rolling Hills"],
  ["riverside-flats", "Riverside Flats"],
  ["forge-circuit", "Forge Circuit"],
]);
const ride = (routeId, km, startedAt) => ({ routeId, distanceM: km * 1000, startedAt });
const strip = (records, nowMs, { offered = ALL, earned = {} } = {}) => adventStrip({ doors: adventDoors(records, nowMs), nowMs, offered, names: NAMES, earned });

test("today's line names the day, its route and distance", () => {
  assert.equal(strip([], at(12, 3)).line, `Day 3: Forge Circuit, ${formatDistanceWithUnit(5000, 1)}`);
});

test("the progress counts the doors done", () => {
  assert.equal(strip([ride("rolling-hills", 5, at(12, 1))], at(12, 3)).progress, "1 of 24 doors");
});

test("doors: done, open, today and shut", () => {
  const { doors } = strip([ride("rolling-hills", 5, at(12, 1))], at(12, 3));
  assert.deepEqual(
    doors.slice(0, 4).map((d) => d.state),
    ["done", "open", "today", "shut"],
  );
});

test("a shut door does not tell its route", () => {
  const door = strip([], at(12, 3)).doors[3];
  assert.equal(door.route, null);
  assert.equal(door.pickable, false);
});

test("a door whose route the server doesn't offer can't be picked", () => {
  const { doors } = strip([], at(12, 3), { offered: new Set(["forge-circuit"]) });
  assert.equal(doors[0].pickable, false);
  assert.equal(doors[2].pickable, true);
});

test("a done door can still be picked to ride again", () => {
  assert.equal(strip([ride("rolling-hills", 5, at(12, 1))], at(12, 3)).doors[0].pickable, true);
});

test("the button picks today's route while its door is still shut", () => {
  assert.deepEqual(strip([], at(12, 3)).action, { label: "Choose today's route", routeId: "forge-circuit", day: 3 });
});

test("with today's door done, the button picks the earliest missed door's route", () => {
  const records = [ride("forge-circuit", 5, at(12, 3))];
  const { action, line, missed } = strip(records, at(12, 3));
  assert.deepEqual(action, { label: "Choose day 1's route", routeId: "rolling-hills", day: 1 });
  assert.equal(line, "Day 3 is done. The next door opens tomorrow.");
  assert.equal(missed, "2 missed doors to catch up until New Year");
});

test("with every open door done there is no button", () => {
  const records = [ride("rolling-hills", 5, at(12, 1)), ride("riverside-flats", 5, at(12, 2)), ride("forge-circuit", 5, at(12, 3))];
  const result = strip(records, at(12, 3));
  assert.equal(result.action, null);
  assert.equal(result.missed, "");
});

test("the rewards show their look piece, what earns it, and whether it's earned", () => {
  const { rewards } = strip([], at(12, 3), { earned: { advent6: at(12, 6) } });
  assert.deepEqual(
    rewards.map((r) => [r.id, r.name, r.condition, r.earned]),
    [
      ["advent6", "Santa hat", "Door 6", true],
      ["advent10", "Snowflake jumper", "10 doors in a row", false],
      ["advent20", "Reindeer antlers", "20 doors in a row", false],
      ["advent", "Sleigh bike, Advent Rider pin", "All 24 doors", false],
    ],
  );
});

test("a door on a route the server doesn't offer is named from the calendar, not its id", () => {
  const { doors } = strip([], at(12, 7), { offered: new Set(["rolling-hills"]) });
  assert.equal(doors[5].route, "Cape Loop");
});
