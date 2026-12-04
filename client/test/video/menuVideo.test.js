import { test } from "node:test";
import assert from "node:assert/strict";
import { menuVideoWanted, mountMenuVideo, objectPosition } from "../../public/js/video/menuVideo.js";

const VIDEOS = { menu: true, routes: [] };

test("the island video shows where the live island doesn't", () => {
  assert.equal(menuVideoWanted({ use3d: false, saveData: false, videos: VIDEOS }), true);
  assert.equal(menuVideoWanted({ use3d: true, saveData: false, videos: VIDEOS }), false);
});

test("no island video with data saver on", () => {
  assert.equal(menuVideoWanted({ use3d: false, saveData: true, videos: VIDEOS }), false);
});

test("no island video from a server without one, or one that doesn't know videos", () => {
  assert.equal(menuVideoWanted({ use3d: false, saveData: false, videos: { menu: false, routes: [] } }), false);
  assert.equal(menuVideoWanted({ use3d: false, saveData: false, videos: undefined }), false);
});

test("the picture is centred when the stage is", () => {
  assert.equal(objectPosition([0, 0]), "50% 50%");
});

test("the picture follows the stage, within the frame", () => {
  const [x, y] = objectPosition([0.85, -0.85]).split(" ").map(parseFloat);
  assert.ok(x > 50 && x <= 100, `x ${x}`);
  assert.ok(y > 50 && y <= 100, `y ${y}`);
});

/** A stand-in for a <video>: events fired by hand, `play()` resolving or refusing. */
function fakeVideo({ playFails = false } = {}) {
  const listeners = {};
  return {
    hidden: true,
    poster: "",
    src: "",
    style: {},
    removed: [],
    loads: 0,
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
    removeEventListener(type, fn) {
      listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn);
    },
    fire(type) {
      for (const fn of listeners[type] ?? []) fn({ type });
    },
    play() {
      return playFails ? Promise.reject(new Error("NotAllowedError")) : Promise.resolve();
    },
    pause() {},
    removeAttribute(name) {
      this.removed.push(name);
      this[name] = "";
    },
    load() {
      this.loads += 1;
    },
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a refused play keeps the still picture up", async () => {
  const video = fakeVideo({ playFails: true });
  let failed = 0;
  let shown = 0;
  mountMenuVideo(video, { src: "/v.mp4", poster: "/v.jpg", onShown: () => (shown += 1), onFail: () => (failed += 1) });
  await settle();
  assert.equal(video.hidden, false);
  assert.equal(video.poster, "/v.jpg");
  assert.deepEqual([shown, failed], [1, 0]);
});

test("a video that can't load goes away and says so once", async () => {
  const video = fakeVideo();
  let failed = 0;
  mountMenuVideo(video, { src: "/v.mp4", poster: null, onFail: () => (failed += 1) });
  video.fire("error");
  video.fire("error");
  await settle();
  assert.equal(video.hidden, true);
  assert.equal(failed, 1);
});

test("the video shows once it plays", async () => {
  const video = fakeVideo();
  let shown = 0;
  mountMenuVideo(video, { src: "/v.mp4", poster: null, onShown: () => (shown += 1) });
  video.fire("playing");
  assert.deepEqual([video.hidden, video.src, shown], [false, "/v.mp4", 1]);
});

test("putting it away stops the download", () => {
  const video = fakeVideo();
  const mounted = mountMenuVideo(video, { src: "/v.mp4", poster: null });
  mounted.dispose();
  assert.deepEqual([video.hidden, video.removed.includes("src"), video.loads], [true, true, 1]);
});

test("the picture's position is set as the stage moves", () => {
  const video = fakeVideo();
  mountMenuVideo(video, { src: "/v.mp4", poster: null }).setOffset([0, 0]);
  assert.equal(video.style.objectPosition, "50% 50%");
});

test("after the video failed once the menu doesn't fetch it again", () => {
  assert.equal(menuVideoWanted({ use3d: false, saveData: false, videos: VIDEOS, failed: true }), false);
});
