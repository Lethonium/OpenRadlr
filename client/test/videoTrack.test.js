import assert from "node:assert/strict";
import { test } from "node:test";

import { VideoTrack } from "../public/js/route/videoTrack.js";

const manifest = (over = {}) => ({
  version: 1,
  file: "video.mp4",
  fps: 10,
  picture: [1280, 720],
  frame: [1600, 720],
  max_flow: 0.08,
  codec: "avc1.64002a",
  description: "AQID",
  points: [
    [0, 1],
    [100, 3],
    [300, 5],
  ],
  samples: Array.from({ length: 61 }, (_, i) => [i * 10, 10, i % 30 === 0 ? 1 : 0]),
  ...over,
});

test("video time is interpolated between the table's points", () => {
  const track = new VideoTrack(manifest());
  assert.equal(track.timeAt(50), 2);
  assert.equal(track.timeAt(200), 4);
});

test("video time is clamped to the filmed stretch", () => {
  const track = new VideoTrack(manifest());
  assert.equal(track.timeAt(-20), 1);
  assert.equal(track.timeAt(900), 5);
});

test("a distance maps to a frame and the phase towards the next one", () => {
  const track = new VideoTrack(manifest());
  const { index, phase } = track.frameAt(51.25); // 2.025 s at 10 fps
  assert.equal(index, 20);
  assert.ok(Math.abs(phase - 0.25) < 1e-9, String(phase));
});

test("the last frame has no next frame to move towards", () => {
  const track = new VideoTrack(manifest({ points: [[0, 0], [100, 60]] }));
  assert.deepEqual(track.frameAt(100), { index: 60, phase: 0 });
});

test("the picture's share of the frame leaves room for the motion strip", () => {
  assert.equal(new VideoTrack(manifest()).pictureShare, 0.8);
});

test("a camera without values gets the defaults", () => {
  const track = new VideoTrack(manifest({ camera: { height: 1.1, fov_y: "wide" } }));
  assert.deepEqual(track.camera, { height: 1.1, fov_y: 58, pitch: 0, yaw: 0, lateral: 0 });
});

test("an unknown manifest version is rejected", () => {
  assert.throws(() => new VideoTrack(manifest({ version: 2 })), /version/);
});

test("points that do not increase in distance are rejected", () => {
  assert.throws(() => new VideoTrack(manifest({ points: [[0, 0], [50, 1], [50, 2]] })), /increase/);
});

test("a video that does not start with a key frame is rejected", () => {
  const samples = manifest().samples.map(([offset, size]) => [offset, size, 0]);
  assert.throws(() => new VideoTrack(manifest({ samples })), /key frame/);
});

test("the track covers the stretch between its first and last point", () => {
  const track = new VideoTrack(manifest({ points: [[20, 1], [100, 3], [300, 5]] }));
  assert.equal(track.covers(20), true);
  assert.equal(track.covers(300), true);
  assert.equal(track.covers(19.9), false);
  assert.equal(track.covers(300.1), false);
});
