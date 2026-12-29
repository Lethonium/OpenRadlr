import { test } from "node:test";
import assert from "node:assert/strict";
import { heartZoneTimes } from "../public/js/ride/powerAnalysis.js";
import { heartZoneCaption, zoneRows } from "../public/js/view/zoneTimes.js";

const stream = (...rates) => rates.map((heartRate, i) => ({ t: i * 1000, heartRate }));
test("heart zones require a maximum and usable recorded intervals", () => {
  for (const max of [0, undefined, 256, NaN]) assert.equal(heartZoneTimes(stream(140, 150), [], max), null);
  assert.equal(heartZoneTimes(stream(null, undefined, NaN, 0, 255, 150), [], 180), null);
  assert.equal(heartZoneTimes([{ t: 0, heartRate: 160 }, { t: 60000 }], [], 180), null);
});
test("boundary readings count towards the higher zone and durations use elapsed time", () => {
  const samples = stream(90, 120, 140, 160, 180, 210, 0);
  samples.at(-1).t += 500;
  const times = heartZoneTimes(samples, [], 200);
  assert.deepEqual(times, [1, 1, 1, 1, 2.5]);
  assert.deepEqual(zoneRows(times, 200, "bpm").map((r) => r.range),
    ["< 120 bpm", "120–139 bpm", "140–159 bpm", "160–179 bpm", "≥ 180 bpm"]);
});
test("heart zones exclude pauses", () => assert.equal(heartZoneTimes(stream(99, 130), [{ from: 100, to: 900 }], 180), null));

test("the chart identifies the current maximum used for the zones", () => {
  assert.equal(heartZoneCaption(185), "Based on your current maximum of 185 bpm");
});
