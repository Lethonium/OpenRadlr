import { test } from "node:test";
import assert from "node:assert/strict";
import { applyDifficulty } from "../public/js/ride/difficulty.js";
import { draftInfo } from "../public/js/ride/draft.js";
import { RideSession } from "../public/js/ride/rideSession.js";
import { RiderSmoother } from "../public/js/ride/smoothing.js";
import { Emitter } from "../public/js/util/emitter.js";
import { fakeScheduler, squareRoute } from "./helpers.js";

test("difficulty scales climbs and halves descents", () => {
  assert.equal(applyDifficulty(8, 0.5), 4);
  assert.equal(applyDifficulty(8, 1), 8);
  assert.equal(applyDifficulty(8, 0), 0);
  assert.equal(applyDifficulty(-6, 1), -3);
  assert.equal(applyDifficulty(8, 7), 8);
});

test("detects a draft only close behind in the same lane", () => {
  const route = squareRoute();
  const me = { id: 1, distance: 100, lane: 1 };
  assert.equal(draftInfo(me, [me, { id: 2, distance: 103.5, lane: 1.1 }], route).savingPercent, 20);
  assert.equal(draftInfo(me, [me, { id: 2, distance: 103.5, lane: 2 }], route), null);
  assert.equal(draftInfo(me, [me, { id: 2, distance: 107, lane: 1 }], route), null);
  assert.equal(draftInfo(me, [me, { id: 2, distance: 98, lane: 1 }], route), null);
});

test("the full draft starts a bike length behind, and holds closer in", () => {
  const route = squareRoute();
  const me = { id: 1, distance: 100, lane: 1 };
  assert.equal(draftInfo(me, [me, { id: 2, distance: 102, lane: 1 }], route).savingPercent, 30);
  assert.equal(draftInfo(me, [me, { id: 2, distance: 101.2, lane: 1 }], route).savingPercent, 30);
});

test("drafting works across the start line and picks the nearest leader", () => {
  const route = squareRoute();
  const me = { id: 1, distance: 999, lane: 0 };
  const info = draftInfo(me, [me, { id: 2, distance: 3, lane: 0 }, { id: 3, distance: 1.5, lane: 0 }], route);
  assert.equal(info.leader.id, 3);
});

test("smoother extrapolates with speed and wraps at the line", () => {
  const smoother = new RiderSmoother(squareRoute(), { correctionRate: 1000 });
  smoother.update([{ id: 1, distance: 995, lane: 0, speed: 10 }], 0);
  smoother.sample(0);
  const [rider] = smoother.sample(0.5);
  assert.ok(Math.abs(rider.distance - 0) < 1e-6 || Math.abs(rider.distance - 1000) < 1e-6, `distance ${rider.distance}`);
});

test("smoother blends small corrections and snaps big jumps", () => {
  const smoother = new RiderSmoother(squareRoute(), { correctionRate: 1, maxExtrapolationS: 0 });
  smoother.update([{ id: 1, distance: 100, lane: 0, speed: 0 }], 0);
  smoother.sample(0);
  smoother.update([{ id: 1, distance: 110, lane: 0, speed: 0 }], 0.1);
  const [blended] = smoother.sample(0.1);
  assert.ok(blended.distance > 100 && blended.distance < 110);

  smoother.update([{ id: 1, distance: 600, lane: 0, speed: 0 }], 0.2);
  assert.equal(smoother.sample(0.2)[0].distance, 600);
});

test("between server updates a rider is the same object, moved on: frames make no new riders", () => {
  const smoother = new RiderSmoother(squareRoute(), { correctionRate: 1, maxExtrapolationS: 1 });
  smoother.update([{ id: 1, name: "Ana", distance: 100, lane: 0, speed: 10 }], 0);
  const [first] = smoother.sample(0);
  const [second] = smoother.sample(0.5);
  assert.equal(second, first);
  assert.ok(second.distance > 100, `moved on to ${second.distance}`);
  assert.equal(second.name, "Ana");
  smoother.update([{ id: 1, name: "Ana", distance: 106, lane: 1, speed: 10 }], 0.6);
  const [updated] = smoother.sample(0.6);
  assert.notEqual(updated, first, "a new state from the server is a new rider");
});

test("smoother wraps riders of other routes at their own route's line (#14)", () => {
  const short = { length: 300, wrap: (d) => ((d % 300) + 300) % 300, signedGap: (a, b) => ((((b - a) % 300) + 450) % 300) - 150 };
  const smoother = new RiderSmoother(squareRoute(), { correctionRate: 1000, routeOf: (r) => (r.route === "short" ? short : undefined) });
  smoother.update([{ id: 1, route: "short", distance: 295, lane: 0, speed: 10 }, { id: 2, distance: 295, lane: 0, speed: 10 }], 0);
  smoother.sample(0);
  const [other, mine] = smoother.sample(0.5);
  assert.ok(Math.abs(other.distance) < 1e-6 || Math.abs(other.distance - 300) < 1e-6, `other at ${other.distance}`);
  assert.ok(Math.abs(mine.distance - 300) < 1e-6, `mine at ${mine.distance}`);
});

/** A lane change from 1 to 2 at a lane per second, sent at 4 Hz and drawn at 60 fps. */
function drawLaneChange(options = {}) {
  const smoother = new RiderSmoother(squareRoute(), options);
  const laneAt = (t) => 1 + Math.min(1, Math.max(0, t - 0.5));
  const lanes = [];
  let next = 0;
  for (let frame = 0; frame <= 150; frame++) {
    const t = frame / 60;
    for (; next <= t; next += 0.25) smoother.update([{ id: 1, distance: 10 * next, lane: laneAt(next), speed: 10 }], next);
    lanes.push({ t, lane: smoother.sample(t)[0].lane });
  }
  const speeds = lanes.slice(1).map((l, i) => (l.lane - lanes[i].lane) * 60);
  return { lanes, speeds };
}

test("smoother glides a lane change instead of stepping at the update rate", () => {
  const { speeds } = drawLaneChange();
  const steepest = Math.max(...speeds.slice(1).map((v, i) => Math.abs(v - speeds[i])));
  assert.ok(steepest < 0.25, `sideways speed jumps by ${steepest.toFixed(2)} lanes/s between frames`);
  assert.ok(Math.max(...speeds) < 1.2, `never much faster than the rider moves: ${Math.max(...speeds).toFixed(2)} lanes/s`);
});

test("smoother settles a lane change in its lane, without overshooting", () => {
  const { lanes } = drawLaneChange();
  assert.ok(Math.max(...lanes.map((l) => l.lane)) <= 2 + 1e-9, "never past lane 2");
  assert.ok(lanes.find((l) => l.lane > 1.98).t <= 1.95, "in lane 2 no later than before the glide");
});

test("a rider without a lane delay override uses the configured delay", () => {
  const smoother = new RiderSmoother(squareRoute(), { laneDelayS: 0.5, laneDelayOf: () => undefined });
  smoother.update([{ id: 1, distance: 0, lane: 1, speed: 0 }], 0);
  smoother.update([{ id: 1, distance: 0, lane: 2, speed: 0 }], 1);
  // After a pause the lane snaps to the point half a second behind the latest snapshot.
  assert.equal(smoother.sample(1)[0].lane, 1.5);
});

const ownLaneChange = () => drawLaneChange({ laneDelayOf: (rider) => (rider.id === 1 ? 0 : undefined) }).lanes;
const reachedLaneTwo = (lanes) => lanes.find((l) => l.lane > 1.98).t;

test("my own rider reaches lane 2 at least 0.15 s sooner than before the glide", () => {
  // The old exponential blend (rate 6) reached lane 2 at 1.95 s.
  const reached = reachedLaneTwo(ownLaneChange());
  assert.ok(reached <= 1.95 - 0.15, `in lane 2 at ${reached.toFixed(2)} s`);
});

test("my own rider reaches lane 2 before riders with the default delay", () => {
  assert.ok(reachedLaneTwo(ownLaneChange()) < reachedLaneTwo(drawLaneChange().lanes));
});

test("my own rider never overshoots lane 2", () => {
  assert.ok(Math.max(...ownLaneChange().map((l) => l.lane)) <= 2 + 1e-9);
});

test("smoother forgets riders that left", () => {
  const smoother = new RiderSmoother(squareRoute());
  smoother.update([{ id: 1, distance: 0, lane: 0, speed: 0 }, { id: 2, distance: 5, lane: 0, speed: 0 }], 0);
  smoother.update([{ id: 2, distance: 5, lane: 0, speed: 0 }], 0.25);
  assert.deepEqual(smoother.sample(0.25).map((r) => r.id), [2]);
});

class FakeTrainer extends Emitter {
  grades = [];
  options = [];
  async setGrade(grade, options) {
    this.grades.push(grade);
    this.options.push(options);
  }
}

class FakeConnection extends Emitter {
  telemetry = [];
  sendTelemetry(reading) {
    this.telemetry.push(reading);
  }
}

test("ride session sends telemetry and applies resistance with difficulty", async () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const connection = new FakeConnection();
  let difficulty = 0.5;
  const session = new RideSession({ connection, trainer, getDifficulty: () => difficulty, ...scheduler });
  session.start();

  trainer.emit("data", { power: 240, cadence: 92, heartRate: 150 });
  scheduler.fire();
  assert.deepEqual(connection.telemetry, [{ power: 240, cadence: 92 }]);
  assert.equal(session.latest.heartRate, 150);

  connection.emit("resistance", { grade_percent: 6 });
  difficulty = 1;
  session.refreshResistance();
  await Promise.resolve();
  assert.deepEqual(trainer.grades, [3, 6]);

  session.stop();
  assert.equal(scheduler.active, 0);
  trainer.emit("data", { power: 999 });
  assert.equal(session.latest.power, 240);
});

test("a change of grade is eased into the trainer, not passed on as a jolt", async () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const connection = new FakeConnection();
  const session = new RideSession({ connection, trainer, getDifficulty: () => 1, ...scheduler });
  session.start();
  connection.emit("resistance", { grade_percent: 0 });
  assert.deepEqual(trainer.grades, [0], "the first grade applies at once");

  connection.emit("resistance", { grade_percent: 6 });
  assert.deepEqual(trainer.grades, [0], "later ones wait for the next tick");
  const seconds = (s) => {
    for (let i = 0; i < s * 4; i += 1) scheduler.fire();
  };
  seconds(1);
  const afterOne = trainer.grades.at(-1);
  assert.ok(afterOne > 0.5 && afterOne <= 1.5, `1.5 %/s at most: ${afterOne} %`);
  const steps = trainer.grades.slice(1).map((g, i) => g - trainer.grades[i]);
  assert.ok(Math.max(...steps) <= 0.4, `small steps: ${steps}`);
  seconds(10);
  assert.equal(trainer.grades.at(-1), 6, "and arrives");

  connection.emit("resistance", { grade_percent: 5.8 });
  seconds(3);
  assert.equal(trainer.grades.at(-1), 5.8, "small changes settle within seconds");
});

test("on a flat ride (the studio) the trainer gets its first command at once, ERG or not (#41)", () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  trainer.powers = [];
  trainer.setTargetPower = async (watts) => trainer.powers.push(watts);
  const connection = new FakeConnection();
  let erg = true;
  const session = new RideSession({ connection, trainer, flat: true, resistanceModel: (grade) => (erg ? { power: 150 } : { grade }), ...scheduler });
  session.start();
  assert.deepEqual(trainer.powers, [150], "the ERG target, without any grade from the server");

  scheduler.fire();
  assert.deepEqual(trainer.powers, [150], "and not again while it holds");
  erg = false;
  scheduler.fire();
  assert.deepEqual(trainer.grades, [0], "switching to the flat road is sent too");
});

test("a heart rate strap wins over the trainer's heart rate", () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const strap = new Emitter();
  const session = new RideSession({ connection: new FakeConnection(), trainer, heartRateMonitor: strap, getDifficulty: () => 1, ...scheduler });
  session.start();
  strap.emit("data", { heartRate: 130 });
  trainer.emit("data", { power: 200, heartRate: 90 });
  assert.equal(session.latest.heartRate, 130);
});

test("trainer errors are reported, not thrown", async () => {
  const errors = [];
  const trainer = { on: () => () => {}, setGrade: () => Promise.reject(new Error("gatt busy")) };
  const session = new RideSession({ connection: new FakeConnection(), trainer, getDifficulty: () => 1, onError: (e) => errors.push(e.message), ...fakeScheduler() });
  session.refreshResistance();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(errors, ["gatt busy"]);
});

test("set connection moves telemetry and resistance to the new connection", () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const first = new FakeConnection();
  const second = new FakeConnection();
  const session = new RideSession({ connection: first, trainer, getDifficulty: () => 1, ...scheduler });
  session.start();
  first.emit("resistance", { grade_percent: 2 });
  session.setConnection(second);

  trainer.emit("data", { power: 200, cadence: 90 });
  scheduler.fire();
  assert.deepEqual(first.telemetry, []);
  assert.deepEqual(second.telemetry, [{ power: 200, cadence: 90 }]);
  first.emit("resistance", { grade_percent: 9 });
  assert.equal(session.serverGrade, 2);
  second.emit("resistance", { grade_percent: 4 });
  assert.equal(session.serverGrade, 4);
  session.stop();
});

test("passes crr to the trainer with the grade", async () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const session = new RideSession({
    connection: new FakeConnection(),
    trainer,
    resistanceModel: () => ({ grade: 2, cw: 0, crr: 0.005 }),
    ...scheduler,
  });
  session.start();
  session.connection.emit("resistance", { grade_percent: 2 });
  await Promise.resolve();
  assert.deepEqual(trainer.options.at(-1), { cw: 0, crr: 0.005 });
});

test("a command without cw or crr sends no trainer options", async () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const session = new RideSession({ connection: new FakeConnection(), trainer, resistanceModel: () => ({ grade: 2 }), ...scheduler });
  session.start();
  session.connection.emit("resistance", { grade_percent: 2 });
  await Promise.resolve();
  assert.deepEqual(trainer.options.at(-1), {});
});

test("ride session notifies onReading for trainer and heart-rate data", () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const strap = new Emitter();
  const seen = [];
  const session = new RideSession({
    connection: new FakeConnection(),
    trainer,
    heartRateMonitor: strap,
    onReading: (latest) => seen.push({ ...latest }),
    ...scheduler,
  });
  session.start();
  trainer.emit("data", { power: 210, cadence: 88 });
  strap.emit("data", { heartRate: 142 });
  assert.deepEqual(seen, [
    { power: 210, cadence: 88, heartRate: null },
    { power: 210, cadence: 88, heartRate: 142 },
  ]);
  session.stop();
});

test("freshReading expires power, cadence and HR independently and clears on disconnect", () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const strap = new Emitter();
  let t = 10_000;
  const session = new RideSession({
    connection: new FakeConnection(),
    trainer,
    heartRateMonitor: strap,
    now: () => t,
    staleMs: 5000,
    ...scheduler,
  });
  session.start();
  trainer.emit("data", { power: 200, cadence: 90 });
  strap.emit("data", { heartRate: 140 });
  assert.deepEqual(session.freshReading(), { power: 200, cadence: 90, heartRate: 140 });

  t += 6000;
  strap.emit("data", { heartRate: 145 });
  assert.deepEqual(session.freshReading(), { power: 0, cadence: null, heartRate: 145 });

  trainer.emit("data", { power: 190, cadence: 85 });
  trainer.emit("disconnected");
  assert.deepEqual(session.freshReading(), { power: 0, cadence: null, heartRate: 145 });
  strap.emit("disconnected");
  assert.deepEqual(session.freshReading(), { power: 0, cadence: null, heartRate: null });
  session.stop();
});

test("telemetry stops sending stale trainer power and cadence after disconnect", () => {
  const scheduler = fakeScheduler();
  const trainer = new FakeTrainer();
  const connection = new FakeConnection();
  const t = 10_000;
  const session = new RideSession({ connection, trainer, now: () => t, staleMs: 5000, ...scheduler });
  session.start();

  trainer.emit("data", { power: 180, cadence: 85 });
  scheduler.fire();
  assert.deepEqual(connection.telemetry.at(-1), { power: 180, cadence: 85 });

  trainer.emit("disconnected");
  scheduler.fire();
  assert.deepEqual(connection.telemetry.at(-1), { power: 0, cadence: null });
  session.stop();
});
