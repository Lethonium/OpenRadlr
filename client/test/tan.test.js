import { test } from "node:test";
import assert from "node:assert/strict";
import { tanSharpened, tanStep } from "../public/js/profile/riderTan.js";

const WEEK = 7 * 86_400_000;
const now = Date.UTC(2026, 11, 16);
const ride = (hours, weeks = 0) => ({ startedAt: now - weeks * WEEK, durationS: hours * 3600 });

test("recent cycling hours add up to four steps above the rider's own skin tone", () => {
  assert.equal(tanStep([], now), 0);
  assert.equal(tanStep([ride(0.5), ride(0.5)], now), 1);
  assert.equal(tanStep([ride(4)], now), 2);
  assert.equal(tanStep([ride(8)], now), 3);
  assert.equal(tanStep([ride(16)], now), 4);
  assert.equal(tanStep([ride(100)], now), 4);
});

test("the same hours fade over six weeks, losing a step after two weeks off", () => {
  const records = [ride(8)];
  assert.equal(tanStep(records, now + 2 * WEEK), 2);
  assert.equal(tanStep(records, now + 6 * WEEK - 1), 1);
  assert.equal(tanStep(records, now + 6 * WEEK), 0);
});

test("only cycling counts, including older ride records without a device", () => {
  const records = [{ ...ride(3), device: "trainer" }, ride(1), { ...ride(8), kind: "workout" }, { ...ride(8), device: "paddle" }];
  assert.equal(tanStep(records, now), 2);
});

test("bad dates, future rides and invalid durations do not affect the tan", () => {
  assert.equal(tanStep([null, {}, ride(-1), ride(NaN), ride(Infinity), ride(4, -1), ride(8, NaN), ride(1)], now), 1);
});

test("the finish notice is for the ride that crossed a threshold", () => {
  const records = [{ ...ride(3), id: "first" }, { ...ride(1), id: "second" }, { ...ride(1), id: "third" }];
  assert.ok(tanSharpened(records.slice(0, 2), "second", now));
  assert.ok(!tanSharpened(records, "third", now));
  assert.ok(!tanSharpened(records, "unsaved", now));
});
