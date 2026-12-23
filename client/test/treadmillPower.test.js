import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTreadmillData } from "../public/js/ble/ftms.js";
import { treadmillPower } from "../public/js/ble/treadmillPower.js";
import { dataView } from "./helpers.js";

const wkg = (speedKmh, inclinePercent = 0) => treadmillPower({ speedKmh, inclinePercent, weightKg: 100 }) / 100;

test("running at 10 km/h on the flat is about 2.8 W/kg on a bike", () => {
  // VO2 = 3.5 + 0.2 * 166.7 = 36.8; (36.8 - 7) / 10.8
  assert.equal(wkg(10), 2.76);
});

test("walking costs less than the running equation says", () => {
  // VO2 = 3.5 + 0.1 * 83.3 + 1.8 * 83.3 * 0.1 = 26.8
  assert.equal(wkg(5, 10), 1.84);
});

test("from walking to running the power has no jump", () => {
  for (let speed = 6; speed < 9; speed += 0.05) assert.ok(wkg(speed + 0.05) - wkg(speed) < 0.1, `${speed} km/h`);
});

test("a slow walk is never negative, and a stopped belt is nothing", () => {
  assert.equal(wkg(1, -3), 0);
  assert.equal(wkg(0, 15), 0);
});

test("reads speed and incline behind average speed and distance", () => {
  // flags: average speed, distance, incline; 12.00 km/h; average 11.50; 1234 m; -1.5 %, ramp 0
  const view = dataView([0x0e, 0x00, 0xb0, 0x04, 0x7e, 0x04, 0xd2, 0x04, 0x00, 0xf1, 0xff, 0x00, 0x00]);
  assert.deepEqual(parseTreadmillData(view), { speedKmh: 12, inclinePercent: -1.5 });
});

test("an incline the treadmill doesn't know is left out", () => {
  assert.deepEqual(parseTreadmillData(dataView([0x08, 0x00, 0xe8, 0x03, 0xff, 0x7f, 0xff, 0x7f])), { speedKmh: 10 });
});
