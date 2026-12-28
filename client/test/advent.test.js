import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import en from "../public/js/i18n/en.js";
import { ADVENT_DAYS, adventDone, adventRun, adventDoors, adventOpen, adventToday, adventYear } from "../public/js/profile/advent.js";

const at = (y, m, d, h = 18, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const ride = (routeId, distanceM, startedAt) => ({ routeId, distanceM, startedAt, durationS: 1800 });
const done = (records, year = 2026) => [...adventDone(records, year)].sort((a, b) => a - b);

test("the table has a door for each of the 24 days, each on a bundled route", () => {
  const routes = new Set(readdirSync(new URL("../../routes/", import.meta.url)).map((f) => f.replace(/\.json$/, "")));
  assert.deepEqual(
    ADVENT_DAYS.map((d) => d.day),
    Array.from({ length: 24 }, (_, i) => i + 1),
  );
  for (const door of ADVENT_DAYS) {
    assert.ok(routes.has(door.routeId), door.routeId);
    const bundled = JSON.parse(readFileSync(new URL(`../../routes/${door.routeId}.json`, import.meta.url), "utf8"));
    assert.equal(en[`route.${door.routeId}.name`], bundled.name, door.routeId);
    assert.ok(door.distanceM > 0);
  }
});

test("adventOpen: from 1 December until New Year's Day ends", () => {
  assert.equal(adventOpen(at(2026, 11, 30, 23, 59)), false);
  assert.equal(adventOpen(at(2026, 12, 1, 0, 0)), true);
  assert.equal(adventOpen(at(2027, 1, 1, 23, 59)), true);
  assert.equal(adventOpen(at(2027, 1, 2, 0, 0)), false);
});

test("adventToday: the newest open door", () => {
  assert.equal(adventToday(at(2026, 11, 30)), 0);
  assert.equal(adventToday(at(2026, 12, 1, 0, 0)), 1);
  assert.equal(adventToday(at(2026, 12, 7)), 7);
  assert.equal(adventToday(at(2026, 12, 28)), 24);
});

test("door 1 is done by its route and distance on its day", () => {
  assert.deepEqual(done([ride("rolling-hills", 5000, at(2026, 12, 1))]), [1]);
});

test("a ride short of the door's distance does not open it", () => {
  assert.deepEqual(done([ride("rolling-hills", 4999, at(2026, 12, 1))]), []);
});

test("a ride on another route does not open the door", () => {
  assert.deepEqual(done([ride("cape-loop", 30_000, at(2026, 12, 1))]), []);
});

test("a ride before December counts for nothing", () => {
  assert.deepEqual(done([ride("rolling-hills", 5000, at(2026, 11, 30))]), []);
});

test("missed doors can be caught up until New Year's Day", () => {
  assert.deepEqual(done([ride("riverside-flats", 5000, at(2026, 12, 5))]), [2]);
  assert.deepEqual(done([ride("rolling-hills", 5000, at(2027, 1, 1))]), [1]);
  assert.deepEqual(done([ride("rolling-hills", 5000, at(2027, 1, 2, 0, 1))]), []);
});

test("a ride cannot open a door whose day has not come", () => {
  assert.deepEqual(done([ride("rolling-hills", 10_000, at(2026, 12, 1))]), [1]);
});

test("a ride opens its own day's door first, then the earliest missed one", () => {
  assert.deepEqual(done([ride("rolling-hills", 12_000, at(2026, 12, 14))]), [14]);
  assert.deepEqual(done([ride("rolling-hills", 12_000, at(2026, 12, 14)), ride("rolling-hills", 12_000, at(2026, 12, 14, 19))]), [1, 14]);
});

test("workouts and unreadable records are ignored", () => {
  assert.deepEqual(done([{}, null, { kind: "workout", routeId: "rolling-hills", distanceM: 9e9, startedAt: at(2026, 12, 1) }, ride("rolling-hills", Number.NaN, at(2026, 12, 1))]), []);
});

test("adventDoors: open up to today, done where a ride opened it", () => {
  const doors = adventDoors([ride("rolling-hills", 7000, at(2026, 12, 2))], at(2026, 12, 3));
  assert.equal(doors.length, 24);
  assert.deepEqual(
    doors.slice(0, 4).map((d) => [d.day, d.open, d.done]),
    [
      [1, true, true],
      [2, true, false],
      [3, true, false],
      [4, false, false],
    ],
  );
  assert.equal(doors[2].routeId, "forge-circuit");
});

test("the doors are easy: weekdays up to 8 km, weekends and Christmas Eve up to 15 km", () => {
  for (const door of ADVENT_DAYS) {
    const weekday = new Date(2026, 11, door.day).getDay() % 6 !== 0 && door.day !== 24;
    assert.ok(door.distanceM <= (weekday ? 8000 : 15_000), `door ${door.day}`);
  }
});

test("adventRun: the longest run of doors done one after another", () => {
  assert.equal(adventRun(new Set()), 0);
  assert.equal(adventRun(new Set([1, 2, 3, 5, 6])), 3);
  assert.equal(adventRun(new Set(Array.from({ length: 10 }, (_, i) => i + 8))), 10);
});

test("rides are shared out so that as many doors as possible are done", () => {
  // The 8 km ride could do door 1 or 7, the 5 km ride only door 1: both doors are done.
  assert.deepEqual(done([ride("rolling-hills", 8000, at(2026, 12, 8)), ride("rolling-hills", 5000, at(2026, 12, 8, 19))]), [1, 7]);
});

test("the calendar comes back every December", () => {
  assert.equal(adventOpen(at(2027, 11, 30, 23, 59)), false);
  assert.equal(adventOpen(at(2027, 12, 1, 0, 0)), true);
  assert.equal(adventOpen(at(2028, 1, 1, 23, 59)), true);
  assert.equal(adventToday(at(2027, 12, 6)), 6);
  assert.equal(adventToday(at(2028, 1, 1)), 24);
  assert.equal(adventToday(at(2027, 6, 1)), 0);
});

test("adventYear: the December whose calendar is up (or next), New Year's Day belonging to the one before", () => {
  assert.equal(adventYear(at(2026, 12, 1)), 2026);
  assert.equal(adventYear(at(2027, 1, 1)), 2026);
  assert.equal(adventYear(at(2027, 6, 1)), 2027);
});

test("each December is a calendar of its own", () => {
  const rides = [ride("rolling-hills", 5000, at(2026, 12, 1)), ride("riverside-flats", 5000, at(2027, 12, 2))];
  assert.deepEqual(done(rides, 2026), [1]);
  assert.deepEqual(done(rides, 2027), [2]);
  assert.deepEqual(
    adventDoors(rides, at(2027, 12, 3)).filter((d) => d.done).map((d) => d.day),
    [2],
  );
});

test("estimated power opens no door", () => assert.deepEqual(done([{ ...ride("rolling-hills", 5000, at(2026, 12, 1)), device: "hr" }]), []));

test("a paddle ride opens no door", () => assert.deepEqual(done([{ ...ride("rolling-hills", 5000, at(2026, 12, 1)), device: "paddle" }]), []));

test("simulator rides and older rides without a device still open doors", () => {
  assert.deepEqual(done([{ ...ride("rolling-hills", 5000, at(2026, 12, 1)), device: "sim" }, ride("riverside-flats", 5000, at(2026, 12, 2))]), [1, 2]);
});
