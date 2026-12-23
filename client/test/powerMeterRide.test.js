import { test } from "node:test";
import assert from "node:assert/strict";
import { RideSession } from "../public/js/ride/rideSession.js";
import { Emitter } from "../public/js/util/emitter.js";

/** A ride with a trainer and a power meter; `wait` moves the clock and runs the telemetry timer once. */
function ride() {
  let t = 0;
  let tick;
  const trainer = Object.assign(new Emitter(), { targets: [], setGrade: async () => {}, setTargetPower: async (watts) => trainer.targets.push(watts) });
  const meter = new Emitter();
  const sent = [];
  const sources = [];
  const session = new RideSession({
    connection: Object.assign(new Emitter(), { sendTelemetry: (reading) => sent.push(reading) }),
    trainer,
    powerMeter: meter,
    onPowerSource: (source) => sources.push(source),
    resistanceModel: () => ({ power: 200 }),
    now: () => t,
    setInterval: (fn) => (tick = fn),
    clearInterval: () => {},
  });
  session.start();
  const wait = (ms) => {
    t += ms;
    tick();
  };
  return { session, trainer, meter, sent, sources, wait };
}

test("the meter's power and cadence count, not the trainer's", () => {
  const { session, trainer, meter } = ride();
  trainer.emit("data", { power: 230, cadence: 85 });
  meter.emit("data", { power: 210, cadence: 88 });
  trainer.emit("data", { power: 232, cadence: 85 });
  assert.deepEqual(session.freshReading(), { power: 210, cadence: 88, heartRate: null });
});

test("the server gets the meter's power", () => {
  const { trainer, meter, sent, wait } = ride();
  trainer.emit("data", { power: 230, cadence: 85 });
  meter.emit("data", { power: 210, cadence: 88 });
  wait(250);
  assert.deepEqual(sent, [{ power: 210, cadence: 88 }]);
});

test("a meter without cadence keeps the trainer's", () => {
  const { session, trainer, meter } = ride();
  trainer.emit("data", { power: 230, cadence: 85 });
  meter.emit("data", { power: 210 });
  assert.equal(session.freshReading().cadence, 85);
});

test("a meter that reads zero while coasting beats the trainer's flywheel", () => {
  const { session, trainer, meter } = ride();
  meter.emit("data", { power: 0, cadence: 0 });
  trainer.emit("data", { power: 40, cadence: 0 });
  assert.equal(session.freshReading().power, 0);
});

test("the trainer still gets the resistance", () => {
  const { session, trainer } = ride();
  session.refreshResistance();
  assert.deepEqual(trainer.targets, [200]);
});

test("a meter that drops out hands over to the trainer at once, and says so", () => {
  const { session, trainer, meter, sources, wait } = ride();
  meter.emit("data", { power: 210, cadence: 88 });
  trainer.emit("data", { power: 230, cadence: 85 });
  meter.emit("disconnected");
  assert.deepEqual(session.freshReading(), { power: 230, cadence: 85, heartRate: null });
  wait(250);
  assert.deepEqual(sources, ["trainer"]);
});

test("a meter that goes silent hands over to the trainer too", () => {
  const { session, trainer, meter, sources, wait } = ride();
  meter.emit("data", { power: 210, cadence: 88 });
  wait(3500);
  trainer.emit("data", { power: 230, cadence: 85 });
  wait(250);
  assert.equal(session.freshReading().power, 230);
  assert.deepEqual(sources, ["trainer"]);
});

test("a meter asleep while nobody pedals is no dropout", () => {
  const { trainer, meter, sources, wait } = ride();
  meter.emit("data", { power: 210, cadence: 88 });
  trainer.emit("data", { power: 0, cadence: 0 });
  wait(60_000);
  assert.deepEqual(sources, []);
});

test("the meter counts again once it is back", () => {
  const { session, trainer, meter, sources, wait } = ride();
  meter.emit("disconnected");
  trainer.emit("data", { power: 230, cadence: 85 });
  wait(250);
  meter.emit("data", { power: 212, cadence: 88 });
  wait(250);
  assert.equal(session.freshReading().power, 212);
  assert.deepEqual(sources, ["trainer", "meter"]);
});

test("the workout counts the meter's power and cadence", () => {
  const { session, trainer, meter } = ride();
  trainer.emit("data", { power: 230, cadence: 0 });
  meter.emit("data", { power: 210, cadence: 88 });
  assert.deepEqual(session.workoutReading(), { power: 210, cadence: 88 });
});

test("a workout paused by stopping stays paused when the meter falls asleep", () => {
  const { session, trainer, meter, wait } = ride();
  meter.emit("data", { power: 0, cadence: 0 });
  wait(4000);
  trainer.emit("data", { power: 0 });
  assert.equal(session.workoutReading().cadence, 0);
  wait(60_000);
  assert.equal(session.workoutReading().cadence, 0);
});

test("a workout goes on when the trainer without cadence steps in for the meter", () => {
  const { session, trainer, meter, wait } = ride();
  meter.emit("data", { power: 0, cadence: 0 });
  wait(4000);
  trainer.emit("data", { power: 230 });
  assert.deepEqual(session.workoutReading(), { power: 230, cadence: null });
});

test("a dropout of everything keeps the workout's last reading", () => {
  const { session, trainer, meter, wait } = ride();
  trainer.emit("data", { power: 230, cadence: 85 });
  meter.emit("data", { power: 210, cadence: 88 });
  wait(6000);
  assert.deepEqual(session.workoutReading(), { power: 210, cadence: 88 });
});
