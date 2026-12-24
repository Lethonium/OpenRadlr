import { test } from "node:test";
import assert from "node:assert/strict";
import { trainingForm } from "../public/js/profile/trainingForm.js";

const NOW = new Date(2026, 11, 22, 18).getTime();
/** Local noon `daysAgo` days before NOW. */
const daysAgo = (n) => new Date(2026, 11, 22 - n, 12).getTime();
const ride = (n, load = 50, extra = {}) => ({ startedAt: daysAgo(n), load, device: "trainer", ...extra });
/** A ride of `load` on every day from `from` to `to` days ago. */
const daily = (from, to, load) => Array.from({ length: from - to + 1 }, (_, i) => ride(from - i, load));
const last = (records) => trainingForm(records, NOW).days.at(-1);

test("the same load every day settles on that load for both averages", () => {
  const { fitness, fatigue } = last(daily(60, 0, 40));
  assert.ok(Math.abs(fitness - 40) < 1e-6);
  assert.ok(Math.abs(fatigue - 40) < 1e-6);
});

test("a week off lowers fatigue much faster than fitness", () => {
  const { fitness, fatigue } = last(daily(90, 7, 40));
  assert.ok(fitness > 30 && fitness < 40, `fitness ${fitness}`);
  assert.ok(fatigue > 10 && fatigue < 16, `fatigue ${fatigue}`);
});

test("several rides on one local day add up", () => {
  const base = daily(60, 1, 40);
  assert.deepEqual(last([...base, ride(0, 30), { ...ride(0, 20), startedAt: NOW - 1000 }]), last([...base, ride(0, 50)]));
});

test("the order of the history doesn't matter", () => {
  const records = daily(40, 0, 40).map((r, i) => ({ ...r, load: 20 + i }));
  assert.deepEqual(trainingForm([...records].reverse(), NOW), trainingForm(records, NOW));
});

test("there is one point per calendar day, also over the clock changes", () => {
  const spring = new Date(2026, 3, 20, 18).getTime();
  const records = Array.from({ length: 60 }, (_, i) => ({ startedAt: new Date(2026, 3, 20 - i, 12).getTime(), load: 40 }));
  const { days } = trainingForm(records, spring);
  assert.equal(new Set(days.map(({ t }) => new Date(t).toDateString())).size, days.length);
  assert.ok(days.every(({ t }) => new Date(t).getHours() === 0));
  assert.equal(days.at(-1).t, new Date(2026, 3, 20).getTime());
});

test("the chart shows the last twelve weeks at most", () => {
  assert.equal(trainingForm(daily(300, 0, 40), NOW).days.length, 84);
});

test("the first week, too short for a usual load, is left out", () => {
  assert.equal(trainingForm(daily(30, 0, 40), NOW).days[0].t, new Date(2026, 11, 22 - 23).getTime());
});

test("there is nothing to show before three weeks of history or with too few rides", () => {
  assert.equal(trainingForm([], NOW), null);
  assert.equal(trainingForm(daily(20, 0, 40), NOW), null);
  assert.equal(trainingForm([ride(40), ride(2)], NOW), null);
  assert.notEqual(trainingForm([ride(21), ride(10), ride(2)], NOW), null);
});

test("rides of long ago alone show nothing", () => {
  assert.equal(trainingForm(daily(200, 100, 40), NOW), null);
});

test("estimated, paddled and simulated power, workouts and future rides don't count", () => {
  const records = daily(40, 0, 40);
  const ignored = [ride(1, 500, { device: "hr" }), ride(1, 500, { device: "paddle" }), ride(1, 500, { device: "sim" }), ride(1, 500, { kind: "workout" }), ride(-1, 500), ride(1, null), ride(1, NaN)];
  assert.deepEqual(trainingForm([...records, ...ignored], NOW), trainingForm(records, NOW));
});

test("a record without a stored load gets it from its power and FTP", () => {
  const old = daily(40, 0, 50).map(({ startedAt }) => ({ startedAt, weightedPower: 200, durationS: 1800, ftp: 200 }));
  assert.ok(Math.abs(last(old).fitness - 50) < 1e-6);
});

test("the state follows how the last week compares with the usual load", () => {
  const usual = daily(90, 7, 40);
  assert.equal(trainingForm([...usual, ...daily(6, 0, 40)], NOW).state, "steady");
  assert.equal(trainingForm([...usual, ...daily(6, 0, 90)], NOW).state, "tired");
  assert.equal(trainingForm([...usual, ...daily(6, 0, 20)], NOW).state, "fresh");
  assert.equal(trainingForm(daily(90, 14, 40), NOW).state, "resting");
});
