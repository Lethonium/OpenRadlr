import { test } from "node:test";
import assert from "node:assert/strict";
import { PowerMeter, SmartTrainer } from "../public/js/ble/devices.js";
import { supportsSpinDown, supportsZeroOffset } from "../public/js/ble/calibration.js";
import { dataView } from "./helpers.js";
import { fakeTrainer } from "./fakeBluetooth.js";

const FTMS = 0x1826, BIKE_DATA = 0x2ad2, CONTROL = 0x2ad9, FEATURE = 0x2acc, STATUS = 0x2ada;
const CPS = 0x1818, POWER = 0x2a63, CPS_FEATURE = 0x2a65, CPS_CONTROL = 0x2a66;

/** Fitness Machine Feature whose target settings have only the spin down bit (15). */
const SPIN_DOWN_FEATURE = [0, 0, 0, 0, 0x00, 0x80, 0, 0];
const OFFSET_FEATURE = [0x00, 0x02, 0, 0];

/** Accepts every command; a spin down with the speeds it measures between (28 and 36 km/h). */
const trainerAnswer = (bytes, cp) => cp.notify(bytes[0] === 0x13 ? [0x80, 0x13, 0x01, 0xf0, 0x0a, 0x10, 0x0e] : [0x80, bytes[0], 0x01]);

/** Timers that only run when the test says so. */
function fakeTimers() {
  let next = 1;
  const pending = new Map();
  return {
    setTimeout: (fn) => { pending.set(next, fn); return next++; },
    clearTimeout: (id) => pending.delete(id),
    runAll: () => { for (const [id, fn] of [...pending]) { pending.delete(id); fn(); } },
    get waiting() { return pending.size; },
  };
}

const spinDownTrainer = (control = { onWrite: trainerAnswer }) => fakeTrainer({ services: { [FTMS]: { [BIKE_DATA]: {}, [CONTROL]: control, [FEATURE]: { value: SPIN_DOWN_FEATURE }, [STATUS]: {} } } });
const offsetMeter = (control) => fakeTrainer({ services: { [CPS]: { [POWER]: {}, [CPS_FEATURE]: { value: OFFSET_FEATURE }, [CPS_CONTROL]: control } } });

async function startSpinDown(fake, { timers, signal } = {}) {
  const trainer = await SmartTrainer.connect(fake.bluetooth);
  const steps = [];
  const result = trainer.calibrate({ onStep: (step) => steps.push(step), signal, timers });
  result.catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { trainer, steps, result, status: fake.characteristics[STATUS], bike: fake.characteristics[BIKE_DATA] };
}

test("the features say whether a device can be calibrated", () => {
  assert.equal(supportsSpinDown(dataView(SPIN_DOWN_FEATURE)), true);
  assert.equal(supportsSpinDown(dataView([0, 0x80, 0, 0, 0xff, 0x7f, 0, 0])), false);
  assert.equal(supportsZeroOffset(dataView(OFFSET_FEATURE)), true);
  assert.equal(supportsZeroOffset(dataView([0xff, 0x01, 0, 0])), false);
});

test("a trainer offers a spin down only when it reports support", async () => {
  const able = await SmartTrainer.connect(spinDownTrainer().bluetooth);
  assert.equal(able.calibration, "spinDown");
  const plain = fakeTrainer({ services: { [FTMS]: { [BIKE_DATA]: {}, [CONTROL]: { onWrite: trainerAnswer } } } });
  assert.equal((await SmartTrainer.connect(plain.bluetooth)).calibration, null);
});

test("a spin down names the speed, says when to stop pedalling and ends with the trainer's word", async () => {
  const { steps, result, status } = await startSpinDown(spinDownTrainer());
  assert.deepEqual(steps, [{ step: "accelerate", speedKmh: 36 }]);
  status.notify([0x14, 0x04]);
  assert.deepEqual(steps.at(-1), { step: "coast" });
  status.notify([0x14, 0x02]);
  await result;
});

test("a trainer that never says stop pedalling: reaching the speed does", async () => {
  const { steps, bike, status, result } = await startSpinDown(spinDownTrainer());
  const speed = (kmh) => bike.notify([0x00, 0x00, (kmh * 100) & 0xff, (kmh * 100) >> 8]);
  speed(30);
  assert.equal(steps.length, 1);
  speed(37);
  speed(38);
  assert.deepEqual(steps.slice(1), [{ step: "coast" }]);
  status.notify([0x14, 0x02]);
  await result;
});

test("a failed spin down says so", async () => {
  const { result, status } = await startSpinDown(spinDownTrainer());
  status.notify([0x14, 0x03]);
  await assert.rejects(result, { code: "failed" });
});

test("a trainer that refuses the spin down says so", async () => {
  const { result } = await startSpinDown(spinDownTrainer({ onWrite: (bytes, cp) => cp.notify([0x80, bytes[0], bytes[0] === 0x13 ? 0x04 : 0x01]) }));
  await assert.rejects(result, { code: "refused" });
});

test("a trainer that goes silent ends in a timeout", async () => {
  const timers = fakeTimers();
  const { result } = await startSpinDown(spinDownTrainer(), { timers });
  timers.runAll();
  await assert.rejects(result, { code: "timeout" });
  assert.equal(timers.waiting, 0);
});

test("the rider can cancel, and later messages change nothing", async () => {
  const cancel = new AbortController();
  const { result, status, steps } = await startSpinDown(spinDownTrainer(), { signal: cancel.signal });
  cancel.abort();
  await assert.rejects(result, { code: "cancelled" });
  status.notify([0x14, 0x04]);
  assert.equal(steps.length, 1);
});

test("a power meter's zero offset ends with the number it reports", async () => {
  const fake = offsetMeter({ onWrite: (bytes, cp) => cp.notify([0x20, bytes[0], 0x01, 0xf4, 0xff]) });
  const meter = await PowerMeter.connect(fake.bluetooth);
  assert.equal(meter.calibration, "zeroOffset");
  assert.deepEqual(await meter.calibrate({}), { offset: -12 });
  assert.deepEqual(fake.characteristics[CPS_CONTROL].writes, [[0x0c]]);
});

test("a power meter that can't zero itself says so", async () => {
  const fake = offsetMeter({ onWrite: (bytes, cp) => cp.notify([0x20, bytes[0], 0x04]) });
  const meter = await PowerMeter.connect(fake.bluetooth);
  await assert.rejects(meter.calibrate({}), { code: "failed" });
});

test("a power meter picked as the trainer can be zeroed too", async () => {
  const trainer = await SmartTrainer.connect(offsetMeter({}).bluetooth);
  assert.equal(trainer.calibration, "zeroOffset");
});

test("a feature that can't be read costs the calibration, not the connection", async () => {
  const fake = fakeTrainer({ services: { [CPS]: { [POWER]: {}, [CPS_FEATURE]: { failRead: true }, [CPS_CONTROL]: {} } } });
  const meter = await PowerMeter.connect(fake.bluetooth);
  assert.equal(meter.connected, true);
  assert.equal(meter.calibration, null);
});
