import assert from "node:assert/strict";
import test from "node:test";
import { PelotonTrainer } from "../public/js/native/pelotonTrainer.js";
import { RideSession } from "../public/js/ride/rideSession.js";
import { Emitter } from "../public/js/util/emitter.js";

function fixture() {
  let time = 1000, callback, timer, calls = 0;
  const closed = [];
  const plugin = {
    async addListener(name, listener) {
      assert.equal(name, "reading");
      callback = listener;
      return { remove: async () => { closed.push("listener"); } };
    },
    async connect({ id }) { assert.equal(id, "bike"); },
    async disconnect({ id }) { closed.push(id); },
  };
  const connect = () => PelotonTrainer.connect(plugin, {
    makeId: () => calls++ === 0 ? "bike" : `lease-${calls}`,
    now: () => time,
    schedule: (fn) => { timer = fn; return 1; },
    cancel: () => { timer = null; },
  });
  return {
    plugin, connect, closed,
    receive: (value = {}) => callback({ id: "bike", power: 125, cadence: 80, resistance: 37, expiresAt: 1500, ...value }),
    advance: (next) => { time = next; },
    expire: () => timer(),
  };
}

test("the bike supplies actual resistance and keeps zero readings", async () => {
  const bike = fixture();
  const trainer = await bike.connect();
  const readings = [];
  trainer.on("data", (reading) => readings.push(reading));
  bike.receive({ power: 0, cadence: 0, resistance: 0 });
  bike.receive({ resistance: null });
  assert.deepEqual(readings, [{ power: 0, cadence: 0, resistance: 0 }]);
  assert.equal(trainer.canControlResistance, false);
  await trainer.setGrade(7);
});

test("the ride uses current Bike+ watts and cadence and never sends an expired sample", async () => {
  const bike = fixture();
  const trainer = await bike.connect();
  const connection = new Emitter();
  const sent = [];
  connection.sendTelemetry = (reading) => sent.push(reading);
  let tick;
  const session = new RideSession({ trainer, connection, setInterval: (fn) => { tick = fn; } });
  session.start();
  bike.receive();
  tick();
  bike.advance(1500);
  tick();
  assert.deepEqual(sent, [{ power: 125, cadence: 80 }, { power: 0, cadence: null }]);
});

test("expiry or an offline event clears the sample and fresh data resumes the same trainer", async () => {
  const bike = fixture();
  const trainer = await bike.connect();
  const states = [];
  trainer.on("disconnected", () => states.push("offline"));
  trainer.on("reconnected", () => states.push("online"));
  bike.receive();
  bike.advance(1500);
  bike.expire();
  assert.equal(trainer.currentReading(), null);
  bike.receive();
  bike.receive({ expiresAt: 2000 });
  bike.receive({ offline: true });
  assert.equal(trainer.currentReading(), null);
  assert.deepEqual(states, ["offline", "online", "offline"]);
});

test("disconnect removes the listener, closes its subscription and ignores queued readings", async () => {
  const bike = fixture();
  const trainer = await bike.connect();
  trainer.disconnect();
  bike.receive();
  assert.equal(trainer.currentReading(), null);
  assert.deepEqual(bike.closed, ["listener", "bike"]);
});

test("a failed connection removes its listener", async () => {
  const bike = fixture();
  bike.plugin.connect = async () => { throw new Error("Unavailable"); };
  await assert.rejects(bike.connect(), /Unavailable/);
  assert.deepEqual(bike.closed, ["listener", "bike"]);
});

const road = { grade: 8, intensity: 1, profile: { weightKg: 76 }, speed: 8, dragFactor: 1 };

async function controlFixture() {
  const bike = fixture();
  const commands = [], released = [];
  bike.plugin.connect = async () => ({ controlSupported: true });
  bike.plugin.requestResistancePermission = async () => ({ granted: true });
  bike.plugin.beginResistance = async () => ({ baseline: 37 });
  bike.plugin.followResistance = async (command) => commands.push(command);
  bike.plugin.releaseResistance = async (lease) => released.push(lease);
  const trainer = await bike.connect();
  bike.receive({ targetResistance: 37 });
  return { bike, trainer, commands, released };
}

test("only an explicitly armed rider starts slope commands, without enabling ERG", async () => {
  const { trainer, commands } = await controlFixture();
  await trainer.followSlope(road);
  assert.deepEqual(commands, []);
  assert.equal(await trainer.enableSlopeControl(road), true);
  await trainer.followSlope(road);
  assert.ok(commands[0].target > 37);
  assert.equal(trainer.canControlResistance, false);
});

test("denying Android permission leaves resistance under manual control", async () => {
  const { bike, trainer, commands } = await controlFixture();
  bike.plugin.requestResistancePermission = async () => ({ granted: false });
  bike.plugin.beginResistance = async () => assert.fail("Permission was denied");
  assert.equal(await trainer.enableSlopeControl(road), false);
  await trainer.followSlope(road);
  assert.deepEqual(commands, []);
});

test("an overridden lease stays off when telemetry resumes", async () => {
  const { bike, trainer, commands } = await controlFixture();
  await trainer.enableSlopeControl(road);
  await trainer.followSlope(road);
  bike.receive({ released: commands[0].token, reason: "override" });
  bike.receive({ targetResistance: 39 });
  await trainer.followSlope(road);
  assert.equal(trainer.slopeState, "off");
  assert.equal(commands.length, 1);
});

test("pausing, stopping and losing the grade release and require another opt-in", async () => {
  const { trainer, commands, released } = await controlFixture();
  const connection = new Emitter();
  connection.sendTelemetry = () => {};
  let tick;
  const ride = new RideSession({ trainer, connection, setInterval: (fn) => { tick = fn; },
    onRoadGrade: (grade) => trainer.followSlope(grade === null ? null : { ...road, grade }) });
  ride.start();
  connection.emit("resistance", { grade_percent: 8 });
  await trainer.enableSlopeControl(road);
  tick();
  await Promise.resolve();
  assert.equal(commands.length, 1);
  await trainer.followSlope(null); // The production ride passes null while paused or offline.
  assert.equal(released.length, 1);
  tick();
  assert.equal(commands.length, 1);
  await trainer.enableSlopeControl(road);
  ride.stop();
  assert.equal(released.length, 2);
  assert.equal(trainer.slopeState, "off");
});

test("stale telemetry or a sensor disconnect releases the native lease", async () => {
  const { bike, trainer, released } = await controlFixture();
  await trainer.enableSlopeControl(road);
  bike.advance(1500);
  await trainer.followSlope(road);
  assert.equal(released.length, 1);
  bike.receive({ expiresAt: 2000, targetResistance: 37 });
  await trainer.enableSlopeControl(road);
  bike.receive({ offline: true });
  assert.equal(released.length, 2);
});

test("disabling the switch during a pending arm also releases its late native reply", async () => {
  const { bike, trainer, released, commands } = await controlFixture();
  let resolve;
  bike.plugin.beginResistance = () => new Promise((cb) => { resolve = cb; });
  const enabling = trainer.enableSlopeControl(road);
  await Promise.resolve();
  trainer.releaseResistance();
  resolve({ baseline: 37 });
  assert.equal(await enabling, false);
  await trainer.followSlope(road);
  assert.equal(released.length, 2);
  assert.deepEqual(commands, []);
});

test("a rider already above 20 rpm sees the actual provider rejection at arming", async () => {
  const { bike, trainer, commands } = await controlFixture();
  bike.plugin.beginResistance = async () => ({ reason: "provider" });
  const reasons = [];
  trainer.on("slope", (reason) => { if (reason) reasons.push(reason); });
  assert.equal(await trainer.enableSlopeControl(road), false);
  await trainer.followSlope(road);
  assert.deepEqual(reasons, ["provider"]);
  assert.deepEqual(commands, []);
});

test("a command reply preserves the native reason when it arrives before the release event", async () => {
  const { bike, trainer } = await controlFixture();
  bike.plugin.followResistance = async () => ({ reason: "stale" });
  const reasons = [];
  trainer.on("slope", (reason) => { if (reason) reasons.push(reason); });
  await trainer.enableSlopeControl(road);
  await trainer.followSlope(road);
  assert.equal(trainer.slopeState, "off");
  assert.deepEqual(reasons, ["stale"]);
});

test("the G700 keeps live readings and explains the known provider restriction before arming", async () => {
  const bike = fixture();
  let permissionRequests = 0;
  bike.plugin.connect = async () => ({ controlSupported: true, controlBlock: "grupettoG700" });
  bike.plugin.requestResistancePermission = async () => { permissionRequests++; return { granted: false }; };
  bike.plugin.releaseResistance = async () => {};
  const trainer = await bike.connect();
  bike.receive({ targetResistance: 37 });
  const reasons = [];
  trainer.on("slope", (reason) => { if (reason) reasons.push(reason); });
  assert.equal(await trainer.enableSlopeControl(road), false);
  assert.equal(permissionRequests, 0);
  assert.deepEqual(reasons, ["grupettoG700"]);
  assert.equal(trainer.currentReading().power, 125);
});

test("DirCon sends signed FTMS grades through the explicit slope lease", async () => {
  const bike = fixture();
  const commands = [];
  bike.plugin.connect = async () => ({ controlSupported: true, controlTransport: "dircon" });
  bike.plugin.requestResistancePermission = async () => ({ granted: true });
  bike.plugin.beginResistance = async () => ({ baseline: 37, transport: "dircon" });
  bike.plugin.followSimulation = async ({ parameters }) => commands.push(parameters);
  bike.plugin.releaseResistance = async () => {};
  const trainer = await bike.connect();
  bike.receive({ targetResistance: 37 });
  await trainer.followSlope(road);
  assert.deepEqual(commands, []);
  await trainer.enableSlopeControl(road);
  await trainer.followSlope({ ...road, grade: 1 });
  await trainer.followSlope({ ...road, grade: 1, intensity: 0.5 });
  await trainer.followSlope({ ...road, grade: -1 });
  const grades = commands.map(bytes => new DataView(Uint8Array.from(bytes).buffer).getInt16(3, true));
  assert.ok(grades[0] > grades[1] && grades[1] > 0 && grades[2] < 0);
  assert.equal(trainer.canControlResistance, false);
  assert.equal(trainer.currentReading().resistance, 37);
});

test("DirCon connection loss leaves the bike manual when AfferFree data resumes", async () => {
  const bike = fixture();
  const commands = [];
  let armed;
  bike.plugin.connect = async () => ({ controlSupported: true, controlTransport: "dircon" });
  bike.plugin.requestResistancePermission = async () => ({ granted: true });
  bike.plugin.beginResistance = async ({ token }) => {
    armed = token;
    return { baseline: 37, transport: "dircon" };
  };
  bike.plugin.followSimulation = async (command) => commands.push(command);
  bike.plugin.releaseResistance = async () => {};
  const trainer = await bike.connect();
  bike.receive({ targetResistance: 37 });
  await trainer.enableSlopeControl(road);
  await trainer.followSlope(road);
  bike.receive({ released: armed, reason: "dirConConnection" });
  bike.receive({ offline: true });
  bike.receive({ power: 130, targetResistance: 38 });
  await trainer.followSlope(road);
  assert.equal(trainer.slopeState, "off");
  assert.equal(trainer.currentReading().power, 130);
  assert.equal(commands.length, 1);
});
