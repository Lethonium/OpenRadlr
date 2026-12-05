import { test } from "node:test";
import assert from "node:assert/strict";
import { createRideVideo } from "../../public/js/video/rideVideo.js";

const TRACK = { route: "rolling-hills", length: 7797.5, fps: 30, frames: Array.from({ length: 15595 }, (_, i) => [i * 0.5, 0, 0, 0, 0, 0, 1]) };

const okFetch = (body = TRACK) => async (url) => ({ ok: true, status: 200, url, json: async () => body });
const missing = async () => ({ ok: false, status: 404, json: async () => ({}) });

/** A stand-in <video>: seeks and plays are recorded, events and presented frames fired by hand. */
function fakeVideo({ rateThrows = false } = {}) {
  const listeners = {};
  let frameCallback = null;
  let rate = 1;
  return {
    src: "",
    duration: 15595 / 30,
    currentTime: 0,
    paused: true,
    seeks: [],
    plays: 0,
    pauses: 0,
    get playbackRate() {
      return rate;
    },
    set playbackRate(value) {
      if (rateThrows && value > 2) throw new DOMException("NotSupportedError");
      rate = value;
    },
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
    removeEventListener() {},
    fire(type) {
      for (const fn of listeners[type] ?? []) fn({ type });
    },
    play() {
      this.plays += 1;
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.pauses += 1;
      this.paused = true;
    },
    requestVideoFrameCallback(fn) {
      frameCallback = fn;
      return 1;
    },
    cancelVideoFrameCallback() {},
    present(mediaTime) {
      const fn = frameCallback;
      frameCallback = null;
      fn(0, { mediaTime });
    },
    removeAttribute(name) {
      this[name] = "";
    },
    load() {},
  };
}

test("without its track the video doesn't start, and says why", async () => {
  const video = fakeVideo();
  const fails = [];
  const ride = await createRideVideo({ video, fetch: missing, routeId: "rolling-hills", onFail: (why) => fails.push(why) });
  assert.equal(ride, null);
  assert.deepEqual([fails, video.src], [["track"], ""]);
});

test("a recording of a route that has changed since is refused, as without a track", async () => {
  const video = fakeVideo();
  const fails = [];
  const ride = await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills", routeLength: 7850, onFail: (why) => fails.push(why) });
  assert.equal(ride, null);
  assert.deepEqual([fails, video.src], [["track"], ""]);
});

test("a recording of the route as it is starts", async () => {
  const video = fakeVideo();
  const ride = await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills", routeLength: 7797.9 });
  assert.notEqual(ride, null);
});

test("a video that can't play says so once", async () => {
  const video = fakeVideo();
  const fails = [];
  await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills", quality: 1080, onFail: (why) => fails.push(why) });
  assert.equal(video.src, "/video/routes/rolling-hills/video-1080.mp4");
  video.fire("error");
  video.fire("error");
  assert.deepEqual(fails, ["video"]);
});

test("far off, it jumps once and then plays on", async () => {
  const video = fakeVideo();
  const ride = await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills" });
  ride.update({ distance: 300, speed: 10 });
  ride.update({ distance: 300, speed: 10 });
  assert.equal(video.currentTime, 20);
  assert.equal(video.seeks?.length ?? 0, 0);
  assert.equal(video.paused, false);
});

test("standing still pauses it", async () => {
  const video = fakeVideo();
  const ride = await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills" });
  video.currentTime = 20;
  ride.update({ distance: 300, speed: 0 });
  assert.equal(video.paused, true);
});

test("a rate the browser refuses doesn't stop the ride", async () => {
  const video = fakeVideo({ rateThrows: true });
  const ride = await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills" });
  video.currentTime = 20;
  assert.doesNotThrow(() => ride.update({ distance: 300, speed: 50 }));
  assert.ok(video.playbackRate <= 2);
});

test("the overlay can draw on every ride frame: the last shown frame stays current", async () => {
  const video = fakeVideo();
  const ride = await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills" });
  video.currentTime = 1;
  assert.deepEqual([ride.current().frame, ride.current().shown], [30, 15]);
  video.present(2);
  video.currentTime = 2.2;
  assert.deepEqual([ride.current().frame, ride.current().shown], [60, 30]);
});

test("a browser that can't tell shown frames fails the view instead of leaving it black", async () => {
  const video = fakeVideo();
  delete video.requestVideoFrameCallback;
  video.requestVideoFrameCallback = undefined;
  const fails = [];
  const ride = await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills", onFail: (why) => fails.push(why) });
  assert.deepEqual([ride, fails], [null, ["video"]]);
});

test("a video whose length doesn't fit its track is refused, as one that can't play", async () => {
  const video = fakeVideo();
  const fails = [];
  await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills", onFail: (why) => fails.push(why) });
  video.duration = 15000 / 30;
  video.fire("loadedmetadata");
  assert.deepEqual(fails, ["video"]);
});

test("a video as long as its track plays on", async () => {
  const video = fakeVideo();
  const fails = [];
  await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills", onFail: (why) => fails.push(why) });
  video.fire("loadedmetadata");
  assert.deepEqual(fails, []);
});

test("the video loads from where I am, not from its start", async () => {
  const video = fakeVideo();
  await createRideVideo({ video, fetch: okFetch(), routeId: "rolling-hills", startDistance: 300 });
  assert.equal(video.src, "/video/routes/rolling-hills/video-720.mp4#t=20.00");
});
