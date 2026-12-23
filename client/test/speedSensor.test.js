import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpeedCadence, savedSetup, speedPower } from "../public/js/ble/speedSensor.js";

const view = (...bytes) => new DataView(Uint8Array.from(bytes).buffer);

test("a speed and cadence packet has wheel and crank turns", () => {
  assert.deepEqual(parseSpeedCadence(view(0x03, 0x10, 0x27, 0x01, 0x00, 0x00, 0x04, 0x2c, 0x01, 0x00, 0x08)), {
    wheelRevolutions: 75536, wheelEventTime: 1024, crankRevolutions: 300, crankEventTime: 2048,
  });
});

test("a cadence sensor sends no wheel turns", () => {
  assert.deepEqual(parseSpeedCadence(view(0x02, 0x2c, 0x01, 0x00, 0x08)), { crankRevolutions: 300, crankEventTime: 2048 });
});

test("every kind of trainer takes the rider's own watts at 30 km/h", () => {
  for (const type of ["fluid", "magnetic", "wind"]) assert.equal(speedPower(30, { type, wattsAt30: 210 }), 210);
});

test("a magnetic trainer grows with speed, fluid and wind ones much faster", () => {
  const at = (type) => speedPower(45, { type, wattsAt30: 200 });
  assert.equal(at("magnetic"), 300);
  assert.ok(at("fluid") > at("magnetic"));
  assert.ok(at("wind") > at("fluid"));
});

test("a still wheel is 0 W", () => {
  assert.equal(speedPower(0, { type: "fluid", wattsAt30: 225 }), 0);
});

test("a saved trainer comes back, and damaged values become the usual ones", () => {
  const setup = { type: "wind", wattsAt30: 240, wheelMm: 2096 };
  assert.deepEqual(savedSetup(JSON.stringify(setup)), setup);
  assert.deepEqual(savedSetup("{broken"), { type: "fluid", wattsAt30: 225, wheelMm: 2105 });
  assert.deepEqual(savedSetup(JSON.stringify({ type: "toString", wattsAt30: 9000, wheelMm: null })), { type: "fluid", wattsAt30: 225, wheelMm: 2105 });
});
