import { test } from "node:test";
import assert from "node:assert/strict";
import { heartPower, validCalibration, savedAnchors } from "../public/js/ride/heartPower.js";
import { HeartRateTrainer, canExportRide, deviceKind, hasRealPowerSource } from "../public/js/ble/devices.js";
import { RideSession } from "../public/js/ride/rideSession.js";
import { Emitter } from "../public/js/util/emitter.js";

const calibration = { rest: 55, threshold: 155, ftp: 240 };

test("rest is zero, threshold is FTP and the slope belongs to this rider", () => {
  const watts = (hr) => heartPower(calibration, hr, 0).power;
  assert.equal(watts(50), 0);
  assert.equal(watts(55), 0);
  assert.equal(watts(105), 120);
  assert.equal(watts(155), 240);
  assert.equal(watts(165), 264);
  assert.equal(heartPower({ ...calibration, ftp: 180 }, 105, 0).power, 90);
});

test("a short spike is smoothed, rising HR leads the filtered signal and falling HR trails it", () => {
  const start = Object.freeze(heartPower(calibration, 105, 0));
  const rise = heartPower(calibration, 155, 1000, start);
  assert.ok(rise.power > (rise.bpm - 55) * 2.4 && rise.power < 180);
  const fall = heartPower(calibration, 90, 2000, rise);
  assert.ok(fall.power < (fall.bpm - 55) * 2.4);
  assert.equal(heartPower(calibration, 55, 8000, rise).power, 0);
});

test("bad calibration and invalid strap readings cannot generate power", () => {
  assert.ok(validCalibration(calibration));
  for (const threshold of [null, 54, 56, 250, Infinity]) assert.ok(!validCalibration({ ...calibration, threshold }));
  for (const bpm of [0, -1, NaN, 255, Infinity]) assert.equal(heartPower(calibration, bpm, 0), null);
});

test("a strap alone drives a ride, goes silent, recovers and disconnects without sending bpm or invented cadence", () => {
  const strap = new Emitter();
  let ms = 0;
  const now = () => ms;
  const trainer = new HeartRateTrainer({ ...calibration, now });
  trainer.pair(strap);
  const sent = [];
  let tick;
  const connection = Object.assign(new Emitter(), { sendTelemetry: (data) => sent.push(data) });
  const session = new RideSession({ trainer, heartRateMonitor: strap, connection, now, setInterval: (fn) => { tick = fn; }, clearInterval: () => {} });
  session.start();
  strap.emit("data", { heartRate: 105 });
  tick();
  assert.deepEqual(sent.pop(), { power: 120, cadence: null });
  assert.equal(session.freshReading().heartRate, 105);
  ms += 5100;
  tick();
  assert.equal(sent.pop().power, 0);
  assert.equal(trainer.currentBpm(), null);
  strap.emit("data", { heartRate: 155 });
  tick();
  assert.equal(sent.pop().power, 240);
  strap.emit("disconnected");
  tick();
  assert.equal(sent.pop().power, 0);
  assert.equal(trainer.currentBpm(), null);
  trainer.disconnect();
  strap.emit("data", { heartRate: 130 });
  tick();
  assert.equal(sent.pop().power, 0);
  session.stop();
});

test("heart rate estimates are unmeasured and not exportable", () => {
  const trainer = new HeartRateTrainer(calibration);
  assert.equal(deviceKind(trainer), "hr");
  assert.equal(hasRealPowerSource(trainer), false);
  assert.equal(canExportRide(trainer), false);
  assert.equal(trainer.canControlResistance, false);
});

test("calibration saves only fresh anchors and rejects an unusable span", () => {
  let ms = 0;
  const trainer = new HeartRateTrainer({ ...calibration, now: () => ms });
  const strap = new Emitter();
  trainer.pair(strap);
  assert.equal(trainer.calibrate("rest"), false);
  strap.emit("data", { heartRate: 64 });
  assert.ok(trainer.calibrate("rest"));
  assert.equal(trainer.calibrate("threshold"), false);
  ms += 6000;
  assert.equal(trainer.calibrate("rest"), false);
  strap.emit("data", { heartRate: 168 });
  assert.ok(trainer.calibrate("threshold"));
  assert.deepEqual(savedAnchors(JSON.stringify(trainer.anchors)), { rest: 64, threshold: 168 });
  assert.deepEqual(savedAnchors("{"), savedAnchors('{"rest":92,"threshold":90}'));
});
