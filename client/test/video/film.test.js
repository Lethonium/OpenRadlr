import { test } from "node:test";
import assert from "node:assert/strict";
import { encoderConfig, filmParts, isKeyFrame, menuFrameCount, routeFrameCount, trackRow } from "../../public/js/video/film.js";

test("a route has a frame every half metre, the loop's end not repeating its start", () => {
  assert.equal(routeFrameCount(7797.5), 15595);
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

test("a camera row is eye and target to the centimetre", () => {
  assert.deepEqual(trackRow([1.234, 2, 3], [4, 5.678, 6]), [1.23, 2, 3, 4, 5.68, 6]);
});

test("every part starts with a key frame, then one a second", () => {
  assert.deepEqual([isKeyFrame(0), isKeyFrame(29), isKeyFrame(30)], [true, false, true]);
});

test("the encoder writes plain H.264 the dev machine can join", () => {
  const config = encoderConfig({ width: 1280, height: 720, bitrate: 4e6 });
  assert.deepEqual(config, { codec: "avc1.640028", width: 1280, height: 720, bitrate: 4e6, framerate: 30, avc: { format: "annexb" }, latencyMode: "quality" });
});
