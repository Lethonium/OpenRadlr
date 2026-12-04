import { test } from "node:test";
import assert from "node:assert/strict";
import { RATE_MAX, frameOf, overlayDistances, overlayShift, shownDistance, steer, videoTimeOf } from "../../public/js/video/playback.js";

const TRACK = { length: 7797.5, metresPerFrame: 0.5, fps: 30 };
const DURATION = 15595 / 30;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("the video's time for a distance wraps around the loop", () => {
  near(videoTimeOf(TRACK.length + 15, TRACK), 1);
});

test("the shown frame and the road it shows", () => {
  assert.equal(frameOf(2, 30, 15595), 60);
  assert.equal(frameOf(DURATION + 1, 30, 15595), 15594);
  assert.equal(shownDistance(60, 0.5), 30);
});

test("on time at 36 km/h the video plays at two thirds", () => {
  const s = steer({ distance: 300, speed: 10, currentTime: 20, duration: DURATION }, TRACK);
  assert.deepEqual({ pause: s.pause, seekTo: s.seekTo }, { pause: false, seekTo: null });
  near(s.rate, 10 / 15);
});

test("a little behind, it plays a little faster to catch up", () => {
  const s = steer({ distance: 300, speed: 10, currentTime: 19.5, duration: DURATION }, TRACK);
  assert.ok(s.rate > 10 / 15 && s.seekTo === null, JSON.stringify(s));
});

test("far behind, it jumps", () => {
  const s = steer({ distance: 300, speed: 10, currentTime: 17, duration: DURATION }, TRACK);
  near(s.seekTo, 20);
});

test("just over the loop's seam the video is a little behind, not a whole lap", () => {
  const s = steer({ distance: 3, speed: 10, currentTime: DURATION - 0.1, duration: DURATION }, TRACK);
  assert.equal(s.seekTo, null);
  assert.ok(s.rate > 10 / 15, JSON.stringify(s));
});

test("standing still on time, it pauses", () => {
  assert.equal(steer({ distance: 300, speed: 0, currentTime: 20, duration: DURATION }, TRACK).pause, true);
});

test("never faster than the browser plays", () => {
  assert.equal(steer({ distance: 300, speed: 80, currentTime: 20, duration: DURATION }, TRACK).rate, RATE_MAX);
});

test("my rider sits on the shown road, the others keep their gaps to me", () => {
  const riders = [
    { id: 1, distance: 7790 },
    { id: 2, distance: 5 },
  ];
  const out = overlayDistances(riders, 1, 7792, TRACK.length);
  assert.equal(out[0].distance, 7792);
  near(out[1].distance, 7);
  assert.equal(riders[0].distance, 7790);
});

test("lemons and riders move by the same shift onto the shown road, over the seam too", () => {
  near(overlayShift([{ id: 1, distance: 7790 }], 1, 7792, TRACK.length), 2);
  near(overlayShift([{ id: 1, distance: 7796 }], 1, 2, TRACK.length), 3.5);
  assert.equal(overlayShift([], 1, 5, TRACK.length), 0);
});
