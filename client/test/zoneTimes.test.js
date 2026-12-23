import { test } from "node:test";
import assert from "node:assert/strict";
import { timeInZones } from "../public/js/ride/powerAnalysis.js";
import { zoneRows } from "../public/js/view/zoneTimes.js";

const T0 = Date.UTC(2026, 11, 22, 9);
/** 1 Hz samples: `[watts, seconds]` stretches, then one closing sample at the last power. */
function ride(...stretches) {
  const powers = stretches.flatMap(([watts, seconds]) => Array(seconds).fill(watts));
  return [...powers, powers.at(-1)].map((power, i) => ({ t: T0 + i * 1000, power }));
}

test("each second counts in the zone its power falls in", () => {
  assert.deepEqual(timeInZones(ride([100, 60], [130, 50], [170, 40], [200, 30], [230, 20], [300, 10]), [], 200), [60, 50, 40, 30, 20, 10]);
});

test("pauses and dropouts of the recording count nowhere", () => {
  const samples = ride([200, 100]).filter((_, i) => i <= 40 || i >= 70);
  assert.deepEqual(timeInZones(samples, [], 200), [0, 0, 0, 70, 0, 0]);
  assert.deepEqual(timeInZones(ride([200, 100]), [{ from: T0 + 40_000, to: T0 + 41_000 }], 200), [0, 0, 0, 99, 0, 0]);
});

test("coasting counts as the easiest zone, a missing power value as none", () => {
  const samples = ride([0, 10], [200, 10]).map((s, i) => (i === 15 ? { ...s, power: null } : s));
  assert.deepEqual(timeInZones(samples, [], 200), [10, 0, 0, 9, 0, 0]);
});

test("there are no zones without an FTP or without recorded time", () => {
  assert.equal(timeInZones(ride([200, 10]), [], null), null);
  assert.equal(timeInZones(ride([200, 10]), [], 0), null);
  assert.equal(timeInZones([], [], 200), null);
  assert.equal(timeInZones([{ t: T0, power: 200 }], [], 200), null);
});

test("zoneRows: watts, time and a bar as long as the zone's share of the longest", () => {
  const rows = zoneRows([600, 1200, 0, 300, 0, 45], 200);
  assert.deepEqual(rows.map((row) => row.zone), ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"]);
  assert.deepEqual(rows.map((row) => row.range), ["< 112 W", "112–151 W", "152–181 W", "182–211 W", "212–241 W", "≥ 242 W"]);
  assert.deepEqual(rows.map((row) => row.time), ["10:00", "20:00", "0:00", "5:00", "0:00", "0:45"]);
  assert.deepEqual(rows.map((row) => row.length), [0.5, 1, 0, 0.25, 0, 0.0375]);
});
