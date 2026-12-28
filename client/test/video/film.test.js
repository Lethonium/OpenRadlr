import { test } from "node:test";
import assert from "node:assert/strict";
import { SPACING, encoderConfig, filmDefaults, filmParts, frameDistances, isKeyFrame, menuFrameCount, steadySpeed, trackRow } from "../../public/js/video/film.js";

test("a 200 W rider rides about 33 km/h on the flat", () => {
  assert.ok(Math.abs(steadySpeed(0) - 9.2) < 0.6, String(steadySpeed(0)));
});

test("the rider is slower uphill and faster downhill", () => {
  assert.ok(steadySpeed(8) < steadySpeed(0) && steadySpeed(0) < steadySpeed(-5));
});

const fakeRoute = (length, gradeAt) => ({ length, gradeAt });
const gaps = (d) => Array.from(d.slice(1), (v, i) => v - d[i]);

test("a flat route gets a frame every 12.5 cm, from 0 and never at its end", () => {
  const d = frameDistances(fakeRoute(1000, () => 0));
  assert.ok(Math.abs(d.length - 8000) <= 80, String(d.length));
  assert.equal(d[0], 0);
  assert.ok(d[d.length - 1] < 1000);
  assert.ok(Math.max(...gaps(d)) - Math.min(...gaps(d)) < 1e-9);
});

test("frames are denser uphill than downhill, the total kept", () => {
  const d = frameDistances(fakeRoute(1000, (x) => (x < 500 ? 6 : -6)));
  assert.ok(Math.abs(d.length - 8000) <= 80, String(d.length));
  const up = d.filter((x) => x < 500).length;
  assert.ok(up > 2 * (d.length - up), `${up} of ${d.length}`);
});

test("no two frames are closer than 4 cm or further than 50 cm apart", () => {
  const d = frameDistances(fakeRoute(2000, (x) => (x < 1000 ? 20 : -20)), { budget: 6000 });
  assert.ok(Math.min(...gaps(d)) >= SPACING.min - 1e-9 && Math.max(...gaps(d)) <= SPACING.max + 1e-9);
});

test("the menu orbit is one full circle at 30 fps", () => {
  assert.equal(menuFrameCount(0.025), 7540);
});

test("frames split into parts, the last one shorter", () => {
  assert.deepEqual(filmParts(2000, 900), [
    { index: 0, from: 0, count: 900 },
    { index: 1, from: 900, count: 900 },
    { index: 2, from: 1800, count: 200 },
  ]);
});

test("parts already recorded are left out", () => {
  assert.deepEqual(filmParts(2000, 900, [0, 2]), [{ index: 1, from: 900, count: 900 }]);
});

test("a camera row is the frame's distance, eye and target to the centimetre", () => {
  assert.deepEqual(trackRow(10.126, [1.234, 2, 3], [4, 5.678, 6]), [10.13, 1.23, 2, 3, 4, 5.68, 6]);
  assert.deepEqual(trackRow(1, [0, 0, 0], [0, 0, 1], [4, 7]), [1, 0, 0, 0, 0, 0, 1, 4, 7]);
});

test("every part starts with a key frame, then one a second", () => {
  assert.deepEqual([isKeyFrame(0), isKeyFrame(29), isKeyFrame(30)], [true, false, true]);
  assert.deepEqual([isKeyFrame(30, 60), isKeyFrame(60, 60)], [false, true]);
});

test("1080p at 60 fps is labelled level 4.2, 4K at 60 level 5.2", () => {
  assert.equal(encoderConfig({ width: 1920, height: 1080, bitrate: 12e6, fps: 60 }).codec, "avc1.64002A");
  assert.equal(encoderConfig({ width: 3840, height: 2160, bitrate: 40e6, fps: 60 }).codec, "avc1.640034");
});

test("the encoder writes plain H.264 the dev machine can join", () => {
  const config = encoderConfig({ width: 1280, height: 720, bitrate: 4e6 });
  assert.deepEqual(config, { codec: "avc1.640028", width: 1280, height: 720, bitrate: 4e6, framerate: 30, avc: { format: "annexb" }, latencyMode: "quality" });
});

test("a 4K recording draws each pixel once at 40 Mbit/s in parts of 200 frames, under the relay's 32 MB", () => {
  assert.deepEqual(filmDefaults(2160), { partSize: 200, bitrate: 40_000_000, renderScale: 1 });
  assert.deepEqual(filmDefaults(1080), { partSize: 600, bitrate: 12_000_000, renderScale: 2 });
});
