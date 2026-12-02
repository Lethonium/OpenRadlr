import assert from "node:assert/strict";
import { test } from "node:test";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { VideoTrack } from "../public/js/route/videoTrack.js";
import { VideoMode, loadVideoMode, nextViewMode, offeredViewModes, resolveViewMode, videoFileUrl } from "../public/js/view/video/videoMode.js";

const manifest = () => ({
  version: 1,
  file: "video.mp4",
  fps: 10,
  picture: [1280, 720],
  frame: [1600, 720],
  max_flow: 0.08,
  codec: "avc1.64002a",
  description: "AQID",
  points: [[0, 0], [100, 10]],
  samples: Array.from({ length: 101 }, (_, i) => [i * 10, 10, i % 30 === 0 ? 1 : 0]),
});
const route = new RouteGeometry({ id: "r", name: "r", lanes: 2, seed: 1, points: [[0, 0, 50], [2000, 0, 50], [2000, 600, 50], [0, 600, 50]] });

function mode({ frames = () => null } = {}) {
  const calls = { updates: [], asked: [], draws: 0, disposed: [] };
  const source = {
    update: (index) => calls.updates.push(index),
    frames: (index, phase) => {
      calls.asked.push({ index, phase });
      return frames(index, phase);
    },
    dispose: () => calls.disposed.push("source"),
  };
  const picture = { shown: null, draw: () => (calls.draws += 1), dispose: () => calls.disposed.push("picture") };
  return { video: new VideoMode({ track: new VideoTrack(manifest()), source, picture, route }), picture, calls };
}

test("video is shown only with footage and the 3D canvas", () => {
  assert.equal(resolveViewMode("video", { has3d: true, video: true }), "video");
  assert.equal(resolveViewMode("video", { has3d: true, video: false }), "3d");
  assert.equal(resolveViewMode("video", { has3d: false, video: true }), "2d");
  assert.equal(resolveViewMode("3d", { has3d: true, video: true }), "3d");
  assert.equal(resolveViewMode("2d", { has3d: true, video: true }), "2d");
});

test("the toggle steps through the modes on offer", () => {
  const have = { has3d: true, video: true };
  assert.deepEqual(offeredViewModes(have), ["video", "3d", "2d"]);
  assert.equal(nextViewMode("video", have), "3d");
  assert.equal(nextViewMode("3d", have), "2d");
  assert.equal(nextViewMode("2d", have), "video");
  assert.equal(nextViewMode("3d", { has3d: true, video: false }), "2d");
  assert.equal(nextViewMode("2d", { has3d: false, video: false }), "2d");
});

test("the video file lies beside its manifest", () => {
  assert.equal(videoFileUrl("/media/valley/video.json", "video.mp4"), "/media/valley/video.mp4");
});

test("each frame decodes around my distance and shows what the source holds", () => {
  const drawn = { a: 2, b: 3, phase: 0.5, interpolate: true };
  const { video, picture, calls } = mode({ frames: () => drawn });
  video.update(42.5); // 4.25 s at 10 fps
  assert.deepEqual(calls.updates, [42]);
  assert.equal(calls.asked[0].index, 42);
  assert.ok(Math.abs(calls.asked[0].phase - 0.5) < 1e-9);
  assert.equal(picture.shown, drawn);
});

test("while nothing is held the last picture stays", () => {
  let held = { a: 1, b: 1, phase: 0, interpolate: false };
  const { video, picture } = mode({ frames: () => held });
  video.update(10);
  const before = picture.shown;
  held = null;
  video.update(90);
  assert.equal(picture.shown, before);
});

test("the backdrop draws the picture and stands the camera on the route", () => {
  const { video, calls } = mode();
  const backdrop = video.backdrop();
  backdrop.draw();
  assert.equal(calls.draws, 1);
  const pose = backdrop.pose(500, 16 / 9);
  assert.ok(Math.abs(pose.eye[0] - 500) < 1e-6);
  assert.ok(Math.abs(pose.eye[1] - 51.3) < 1e-6);
});

test("disposing frees the decoder and the textures", () => {
  const { video, calls } = mode();
  video.dispose();
  assert.deepEqual(calls.disposed, ["source", "picture"]);
});

test("loading fails without the browser's decoder", async () => {
  await assert.rejects(loadVideoMode({ manifestUrl: "/media/a/video.json", gl: null, route, onError: () => {}, scope: {} }), /cannot decode/);
});

test("loading fails on a missing manifest", async () => {
  const scope = { VideoDecoder: function () {}, EncodedVideoChunk: function () {} };
  const fetchImpl = async () => ({ ok: false, status: 404 });
  await assert.rejects(loadVideoMode({ manifestUrl: "/media/a/video.json", gl: null, route, onError: () => {}, fetchImpl, scope }), /404/);
});

test("loading fails when the browser cannot decode the video's codec", async () => {
  const VideoDecoder = function () {};
  VideoDecoder.isConfigSupported = async () => ({ supported: false });
  const scope = { VideoDecoder, EncodedVideoChunk: function () {} };
  const fetchImpl = async () => ({ ok: true, json: async () => manifest() });
  await assert.rejects(loadVideoMode({ manifestUrl: "/media/a/video.json", gl: null, route, onError: () => {}, fetchImpl, scope }), /avc1/);
});

test("the manifest is revalidated on every load, so a retuned camera shows at once", async () => {
  const asked = [];
  const fetchImpl = async (url, init) => {
    asked.push([url, init?.cache]);
    return { ok: false, status: 404 };
  };
  const scope = { VideoDecoder: function () {}, EncodedVideoChunk: function () {} };
  await assert.rejects(loadVideoMode({ manifestUrl: "/media/a/video.json", gl: null, route: null, onError: () => {}, fetchImpl, scope }));
  assert.deepEqual(asked, [["/media/a/video.json", "no-cache"]]);
});

test("the backdrop says which stretch of the lap was filmed", () => {
  const backdrop = mode().video.backdrop();
  assert.equal(backdrop.covers(50), true);
  assert.equal(backdrop.covers(900), false);
  assert.equal(backdrop.covers(route.length + 50), true, "a distance counted past the lap");
});
