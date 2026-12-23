// The rider picks a heart rate; the trainer's power follows it, slowly and never without fresh data (#262).
import { test } from "node:test";
import assert from "node:assert/strict";
import { HeartRateHold } from "../public/js/ride/heartRateHold.js";
import { TrainingControl } from "../public/js/ride/trainingControl.js";

const FTP = 200;
const pedalling = { power: 100, cadence: 85 };

/** A heart that follows the power late: it moves towards its steady rate with a time constant of a minute. */
function ride({ target, minutes, hold = new HeartRateHold({ ftp: FTP, power: 100 }), rest = 60, perWatt = 0.45, tauS = 60, bpm = 90, from = 0, reading = () => pedalling, lost = () => false }) {
  const log = [];
  for (let s = from; s < from + minutes * 60; s += 1) {
    const watts = hold.update(s, { ...reading(s), heartRate: lost(s) ? null : Math.round(bpm), target });
    bpm += (rest + perWatt * watts - bpm) / tauS;
    log.push({ s, bpm, watts });
  }
  return { log, hold, bpm, last: log.at(-1) };
}

test("the heart rate settles on the target without swinging around it", () => {
  for (const [target, perWatt, tauS] of [[125, 0.45, 60], [125, 0.45, 100], [140, 0.6, 40], [115, 0.35, 80]]) {
    const { log } = ride({ target, minutes: 40, perWatt, tauS });
    const settled = log.slice(20 * 60);
    const spread = [Math.min(...settled.map((l) => l.bpm)), Math.max(...settled.map((l) => l.bpm))];
    assert.ok(spread[0] > target - 4 && spread[1] < target + 4, `${target} bpm: ${spread.map(Math.round)}`);
    assert.ok(Math.max(...log.map((l) => l.bpm)) < target + 6, `${target} bpm: overshoot`);
  }
});

test("a target out of reach never pushes the power over 90 % of FTP", () => {
  const { log, last } = ride({ target: 180, minutes: 60 });
  assert.ok(Math.max(...log.map((l) => l.watts)) <= 0.9 * FTP);
  assert.equal(last.watts, 0.9 * FTP);
});

test("power rises by at most 20 W a minute and comes down faster", () => {
  const minute = (options) => { const { log } = ride({ minutes: 1.05, hold: new HeartRateHold({ ftp: FTP, power: 130 }), ...options }); return log.at(-1).watts - log[0].watts; };
  const up = minute({ target: 180 });
  const down = minute({ target: 80, bpm: 150 });
  assert.ok(up > 0 && up <= 20, `up ${up} W`);
  assert.ok(-down > up, `down ${down} W`);
});

test("without fresh heart rate the power is held, then lowered, never raised", () => {
  const { log } = ride({ target: 180, minutes: 6, lost: (s) => s >= 120 });
  const lost = log.slice(120).map((l) => l.watts);
  assert.equal(lost[10], lost[0]);
  assert.ok(lost.every((watts, i) => i === 0 || watts <= lost[i - 1]));
  assert.equal(lost.at(-1), 0.5 * FTP);
});

test("a strap without skin contact, sending 0, counts as no signal", () => {
  const hold = new HeartRateHold({ ftp: FTP, power: 120 });
  const watts = [];
  for (let s = 0; s < 300; s += 1) watts.push(hold.update(s, { ...pedalling, heartRate: 0, target: 130 }));
  assert.ok(watts.every((w) => w <= watts[0]), `rose to ${Math.max(...watts)} W`);
  assert.equal(watts.at(-1), 0.5 * FTP);
});

test("a signal lost at an easy power does not raise it to the fallback", () => {
  const hold = new HeartRateHold({ ftp: FTP, power: 70 });
  assert.equal(ride({ target: 180, minutes: 5, hold, lost: () => true }).last.watts, 80);
});

test("a rider who stops pedalling gets no more power for it", () => {
  const { log } = ride({ target: 180, minutes: 5, reading: (s) => (s >= 60 ? { power: 0, cadence: 0 } : pedalling) });
  const stopped = log.slice(60).map((l) => l.watts);
  assert.ok(stopped.every((watts) => watts <= stopped[0]));
});

test("a trainer without cadence counts as pedalled while it reports power", () => {
  const rises = (power) => { const { log } = ride({ target: 180, minutes: 3, reading: () => ({ power, cadence: null }) }); return log.at(-1).watts > log[0].watts; };
  assert.deepEqual([rises(100), rises(0)], [true, false]);
});

test("a long gap, like a screen that slept, is no reason to jump", () => {
  const hold = new HeartRateHold({ ftp: FTP, power: 100 });
  const first = ride({ target: 180, minutes: 2, hold }).last.watts;
  const next = hold.update(3600, { ...pedalling, heartRate: 100, target: 180 });
  assert.ok(Math.abs(next - first) <= 5);
});

test("the start power is kept to an easy range", () => {
  const start = (power) => new HeartRateHold({ ftp: FTP, power }).watts;
  assert.deepEqual([start(0), start(110), start(400)], [80, 110, 130]);
});

test("the heart-rate mode needs a trainer that can be controlled and a strap", () => {
  const mode = (options) => new TrainingControl({ ftp: FTP, ...options }).setMode("heart");
  assert.equal(mode({ canControl: true, hasHeartRate: () => true }), true);
  assert.equal(mode({ canControl: true, hasHeartRate: () => false }), false);
  assert.equal(mode({ canControl: true }), false);
  assert.equal(mode({ canControl: false, hasHeartRate: () => true }), false);
});

test("in heart-rate mode + and − move the target rate and the trainer holds the power", () => {
  const training = new TrainingControl({ ftp: FTP, hasHeartRate: () => true });
  training.setMode("heart");
  const before = training.heartTarget;
  training.adjust(+1);
  assert.equal(training.heartTarget, before + 2);
  for (let i = 0; i < 100; i += 1) training.adjust(-1);
  assert.equal(training.heartTarget, 90);
  training.holdHeartRate(0, { ...pedalling, heartRate: 100 });
  assert.deepEqual(training.command(() => 3), { power: training.targetWatts() });
  assert.ok(training.targetWatts() >= 80);
  assert.equal(training.holdsPower, true);
});

test("a paused ride does not raise the power", () => {
  const training = new TrainingControl({ ftp: FTP, hasHeartRate: () => true });
  training.setMode("heart");
  training.held = true;
  const watts = [];
  for (let s = 0; s < 120; s += 1) { training.holdHeartRate(s, { ...pedalling, heartRate: 80 }); watts.push(training.targetWatts()); }
  assert.equal(new Set(watts).size, 1);
});

test("a workout started in heart-rate mode takes over, and road mode ends it", () => {
  const training = new TrainingControl({ ftp: FTP, hasHeartRate: () => true });
  training.setMode("heart");
  training.startWorkout({ name: "x", segments: [{ durationS: 60, from: 0.5, to: 0.5 }] });
  assert.equal(training.mode, "erg");
  training.setMode("heart");
  assert.equal(training.workout, null);
  training.setMode("sim");
  assert.equal(training.targetWatts(), null);
});
