import { test } from "node:test";
import assert from "node:assert/strict";
import { RideCapture } from "../public/js/ride/rideCapture.js";
import { RideRecorder } from "../public/js/ride/rideRecorder.js";
import { RideSession } from "../public/js/ride/rideSession.js";
import { decodeColumns, encodeColumns } from "../public/js/ride/rideStream.js";
import { bestEfforts } from "../public/js/ride/powerAnalysis.js";
import { timelineModel } from "../public/js/view/rideCharts.js";
import { Emitter } from "../public/js/util/emitter.js";
import { fakeScheduler, fitMessages, squareRoute } from "./helpers.js";

const T0 = Date.UTC(2026, 11, 9, 18, 23, 0);

function roadFixture({ route = squareRoute(), studio = false, initialDistance = 0 } = {}) {
  const recorder = new RideRecorder();
  const trainer = new Emitter();
  trainer.setGrade = async () => {};
  const heartRateMonitor = new Emitter();
  const connection = new Emitter();
  connection.sendTelemetry = () => {};
  const scheduler = fakeScheduler();

  let nowMs = T0;
  let paused = false;
  let finished = false;
  let nativeActive = false;
  let offline = false;
  let distanceOffset = 0;
  let splits = 0;

  const session = new RideSession({
    connection,
    trainer,
    heartRateMonitor,
    flat: studio,
    now: () => nowMs,
    ...scheduler,
    onReading: () => capture.onReading(),
  });
  const capture = new RideCapture({
    recorder,
    studio,
    distance: initialDistance,
    getDistanceOffset: () => distanceOffset,
    getReading: () => session.freshReading(),
    getRoute: () => route,
    toLatLon: (x, y) => ({ lat: 39.5 + y * 1e-5, lon: 2.6 + x * 1e-5 }),
    isActive: () => !nativeActive && !finished && !paused,
    isOffline: () => offline,
    now: () => nowMs,
    onSample: () => { splits += 1; },
  });
  session.start();

  return {
    recorder,
    trainer,
    heartRateMonitor,
    session,
    capture,
    setNow: (ms) => { nowMs = ms; },
    setPaused: (v) => {
      paused = v;
      if (v) recorder.pause(nowMs);
      else recorder.resume(nowMs);
    },
    setFinished: (v) => { finished = v; },
    setNativeActive: (v) => { nativeActive = v; },
    setOffline: (v) => { offline = v; },
    setDistanceOffset: (v) => { distanceOffset = v; },
    splits: () => splits,
  };
}

test("road ride records ~1 Hz samples from data events with zero animation frames and exports a gap-free FIT file", () => {
  const f = roadFixture();
  const route = squareRoute();
  // 120 s hidden browser ride: server states arrive at 4 Hz, trainer at 2 Hz, zero rAF calls.
  for (let tick = 0; tick <= 480; tick += 1) {
    const t = T0 + tick * 250;
    f.setNow(t);
    const metres = (tick * 2.5) % route.length; // 10 m/s, wraps the 1000 m loop!
    if (tick % 2 === 0) {
      f.trainer.emit("data", { power: 180 + (tick % 40), cadence: 88 });
      f.heartRateMonitor.emit("data", { heartRate: 138 + Math.floor(tick / 120) });
    }
    f.capture.onRoadState({ id: 1, route: "balcony-road", distance: metres, speed: 10 }, route);
  }

  assert.equal(f.recorder.samples.length, 121, "one sample per second across 120 s");
  assert.equal(f.splits(), 121, "splits updated on each kept sample");
  assert.equal(Math.round(f.capture.distance), 1200, "distance accumulated across loop wrap");

  // Power curve spans the full 2 minutes (not truncated at 1 min by gaps).
  const curve = bestEfforts(f.recorder.samples, f.recorder.pauses, [5, 60, 120]);
  assert.ok(curve[120] > 180, `2-min best effort present: ${curve[120]} W`);

  // Round-trip through rideStream and export FIT: no straight-line gaps.
  const decoded = decodeColumns(encodeColumns(f.recorder, "ride-1"));
  const fit = RideRecorder.from(decoded).toFit();
  const messages = fitMessages(fit);
  const records = messages.filter((m) => m.global === 20);
  assert.equal(records.length, 121);
  for (let i = 1; i < records.length; i += 1) {
    const dt = records[i].values[253] - records[i - 1].values[253];
    assert.equal(dt, 1, `1 s between FIT records at index ${i}`);
  }
  const session = messages.find((m) => m.global === 18);
  assert.equal(session.values[6], 58, "virtual_activity sub_sport");
  assert.equal(session.values[7], 120_000, "elapsed ms");
  assert.equal(session.values[8], 120_000, "timer ms");
  assert.ok(session.values[9] >= 119_500 && session.values[9] <= 120_000, `~1200 m in cm, got ${session.values[9]}`);

  // Timeline chart matches the full duration with one unbroken line.
  const chart = timelineModel(decoded, { width: 600, height: 200 });
  assert.equal((chart.power.match(/M/g) ?? []).length, 1);
  assert.ok(chart.points.at(-1).seconds >= 115);
  f.session.stop();
});

test("studio ride records ~1 Hz samples while hidden and preserves rejoin distance offset", () => {
  const f = roadFixture({ studio: true });
  for (let s = 0; s <= 60; s += 1) {
    f.setNow(T0 + s * 1000);
    if (s === 31) f.setDistanceOffset(f.capture.distance);
    const serverDistance = s <= 30 ? s * 8 : (s - 30) * 8;
    f.capture.onStudioState({ id: 1, distance: serverDistance, speed: 8 });
    f.trainer.emit("data", { power: 200, cadence: 90 });
  }
  assert.equal(f.recorder.samples.length, 61);
  assert.equal(f.recorder.samples.at(-1).distance, 480);
  assert.equal(f.recorder.samples[0].elevation, null);

  const messages = fitMessages(f.recorder.toFit({ indoor: true }));
  assert.equal(messages.find((m) => m.global === 18).values[6], 6, "indoor cycling sub_sport");
  assert.equal(messages.filter((m) => m.global === 20).length, 61);
  f.session.stop();
});

test("paused, finished and native-recorded rides do not record JS samples", () => {
  const f = roadFixture();
  const route = squareRoute();
  const tick = (s, metres) => {
    f.setNow(T0 + s * 1000);
    f.trainer.emit("data", { power: 210, cadence: 85 });
    f.capture.onRoadState({ id: 1, route: "r", distance: metres, speed: 8 }, route);
  };

  // 0..10 s: active
  for (let s = 0; s <= 10; s += 1) tick(s, s * 8);
  assert.equal(f.recorder.samples.length, 11);

  // 10..40 s: paused (data still arrives, no samples added)
  f.setPaused(true);
  for (let s = 11; s <= 39; s += 1) tick(s, 80);
  assert.equal(f.recorder.samples.length, 11);

  // 40..50 s: resumed
  f.setNow(T0 + 40_000);
  f.setPaused(false);
  for (let s = 40; s <= 50; s += 1) tick(s, 80 + (s - 40) * 8);
  assert.equal(f.recorder.samples.length, 22);

  // 51..60 s: native Android recording owns samples
  f.setNativeActive(true);
  for (let s = 51; s <= 60; s += 1) tick(s, 160 + (s - 50) * 8);
  assert.equal(f.recorder.samples.length, 22);

  // 61..70 s: finished
  f.setNativeActive(false);
  f.setFinished(true);
  for (let s = 61; s <= 70; s += 1) tick(s, 240);
  assert.equal(f.recorder.samples.length, 22);

  // Export FIT: timer events are monotonic and leave out the 30 s pause.
  const messages = fitMessages(f.recorder.toFit());
  const timed = messages.filter((m) => m.global === 20 || m.global === 21);
  for (let i = 1; i < timed.length; i += 1) {
    assert.ok(timed[i].values[253] >= timed[i - 1].values[253], "monotonic FIT timestamps across pause");
  }
  const session = messages.find((m) => m.global === 18);
  assert.equal(session.values[7], 50_000, "elapsed 50 s");
  assert.equal(session.values[8], 20_000, "riding timer 20 s");
  f.session.stop();
});

test("offline stretch keeps recording power, cadence and HR from trainer readings with zero speed", () => {
  const f = roadFixture();
  const route = squareRoute();
  f.setNow(T0);
  f.trainer.emit("data", { power: 200, cadence: 90 });
  f.capture.onRoadState({ id: 1, route: "r", distance: 100, speed: 9 }, route);

  f.setOffline(true);
  for (let s = 1; s <= 15; s += 1) {
    f.setNow(T0 + s * 1000);
    f.trainer.emit("data", { power: 220, cadence: 92 });
  }
  assert.equal(f.recorder.samples.length, 16);
  assert.equal(f.recorder.samples[0].speed, 9);
  assert.equal(f.recorder.samples[5].speed, 0);
  assert.equal(f.recorder.samples[5].power, 220);
  f.session.stop();
});

test("resetRoutePosition prevents a route switch jump from inflating distance", () => {
  const f = roadFixture();
  const route = squareRoute();
  f.setNow(T0);
  f.capture.onRoadState({ id: 1, route: "a", distance: 100, speed: 8 }, route);
  f.setNow(T0 + 1000);
  f.capture.onRoadState({ id: 1, route: "a", distance: 110, speed: 8 }, route);
  assert.equal(f.capture.distance, 10);

  f.capture.resetRoutePosition();
  f.setNow(T0 + 2000);
  f.capture.onRoadState({ id: 1, route: "b", distance: 400, speed: 8 }, route);
  assert.equal(f.capture.distance, 10, "jump to another road is not counted as ridden");
  f.setNow(T0 + 3000);
  f.capture.onRoadState({ id: 1, route: "b", distance: 408, speed: 8 }, route);
  assert.equal(f.capture.distance, 18);
  f.session.stop();
});

test("disconnected or silent trainer stops recording stale watts while server state and HR continue", () => {
  const f = roadFixture();
  const route = squareRoute();
  f.setNow(T0);
  f.trainer.emit("data", { power: 180, cadence: 85 });
  f.heartRateMonitor.emit("data", { heartRate: 135 });
  f.capture.onRoadState({ id: 1, route: "r", distance: 100, speed: 8 }, route);
  assert.equal(f.recorder.samples[0].power, 180);

  // Trainer disconnects; server state and HR strap keep arriving for 60 s.
  f.trainer.emit("disconnected");
  for (let s = 1; s <= 60; s += 1) {
    f.setNow(T0 + s * 1000);
    f.heartRateMonitor.emit("data", { heartRate: 130 });
    f.capture.onRoadState({ id: 1, route: "r", distance: 100 + s * 2, speed: 2 }, route);
  }
  assert.equal(f.recorder.samples.length, 61);
  assert.ok(f.recorder.samples.slice(1).every((s) => s.power === 0 && s.cadence === null), "no fake 180 W samples after disconnect");
  assert.ok(f.recorder.samples.slice(1).every((s) => s.heartRate === 130), "live HR strap still recorded");
  f.session.stop();
});

test("silent trainer without disconnect event expires after 5 s while HR stays fresh", () => {
  const f = roadFixture();
  const route = squareRoute();
  f.setNow(T0);
  f.trainer.emit("data", { power: 220, cadence: 90 });
  f.heartRateMonitor.emit("data", { heartRate: 140 });
  f.capture.onRoadState({ id: 1, route: "r", distance: 100, speed: 8 }, route);

  // 4 s later: still fresh.
  f.setNow(T0 + 4000);
  f.heartRateMonitor.emit("data", { heartRate: 141 });
  f.capture.onRoadState({ id: 1, route: "r", distance: 132, speed: 8 }, route);
  assert.equal(f.recorder.samples.at(-1).power, 220);

  // 6 s after last trainer reading: stale -> 0 W / null cadence, HR still fresh.
  f.setNow(T0 + 6000);
  f.heartRateMonitor.emit("data", { heartRate: 142 });
  f.capture.onRoadState({ id: 1, route: "r", distance: 148, speed: 8 }, route);
  assert.equal(f.recorder.samples.at(-1).power, 0);
  assert.equal(f.recorder.samples.at(-1).cadence, null);
  assert.equal(f.recorder.samples.at(-1).heartRate, 142);
  f.session.stop();
});

test("fresh reconnect reposition on the same route does not inflate distance", () => {
  const f = roadFixture();
  const route = squareRoute();
  f.setNow(T0);
  f.capture.onRoadState({ id: 1, route: "r", distance: 100, speed: 8 }, route);
  f.setNow(T0 + 1000);
  f.capture.onRoadState({ id: 1, route: "r", distance: 110, speed: 8 }, route);
  assert.equal(f.capture.distance, 10);

  // Fresh rejoin places the replacement rider 70 m farther along the same route.
  f.capture.resetRoutePosition();
  f.setNow(T0 + 2000);
  f.capture.onRoadState({ id: 2, route: "r", distance: 180, speed: 8 }, route);
  assert.equal(f.capture.distance, 10, "70 m reposition jump is not counted as ridden");
  f.session.stop();
});

test("sub-interval state ticks skip route position and elevation lookups", () => {
  const recorder = new RideRecorder();
  let lookups = 0;
  const base = squareRoute();
  const route = {
    id: base.id,
    geo: base.geo,
    signedGap: (a, b) => base.signedGap(a, b),
    positionAt: (d) => { lookups += 1; return base.positionAt(d); },
    elevationAt: (d) => { lookups += 1; return base.elevationAt(d); },
  };
  let nowMs = T0;
  const capture = new RideCapture({
    recorder,
    getRoute: () => route,
    toLatLon: () => ({ lat: 39.5, lon: 2.6 }),
    now: () => nowMs,
  });
  for (let i = 0; i < 10; i += 1) {
    nowMs = T0 + i * 100;
    capture.onRoadState({ id: 1, route: "r", distance: i * 1, speed: 10 }, route);
  }
  assert.equal(recorder.samples.length, 1);
  assert.equal(lookups, 2, "only the kept sample runs positionAt + elevationAt");
});

test("a turn counts the metres into, through and out of the temporary road exactly once", () => {
  const { capture } = roadFixture({ initialDistance: 500 });
  const state = (route, distance, odometer) => capture.onRoadState({ id: 1, route, distance, road: { odometer } });
  state("rolling-hills", 7600, 100);
  capture.resetRoutePosition({ turning: true });
  state("off-route", 2144, 102);
  capture.resetRoutePosition({ turning: true });
  state("off-route", 2320, 300);
  capture.resetRoutePosition({ turning: true });
  state("col-de-la-forge", 3384, 380);
  assert.equal(capture.distance, 780);
});

test("restoring a native recording discards the old server odometer anchor", () => {
  const { capture } = roadFixture();
  const state = (distance, odometer) => capture.onRoadState({ id: 1, distance, road: { odometer } });
  state(100, 30);
  capture.syncDistance(600, 300);
  state(302, 232);
  assert.equal(capture.distance, 602);
});

test("resetting the anchor on a same-rider reconnect drops the offline distance", () => {
  const { capture } = roadFixture({ initialDistance: 500 });
  const state = (odometer) => capture.onRoadState({ id: 1, distance: odometer, road: { odometer } });
  state(100);
  capture.resetRoutePosition();
  state(500);
  state(502);
  assert.equal(capture.distance, 502);
});
