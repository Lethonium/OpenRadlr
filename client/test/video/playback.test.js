import { test } from "node:test";
import assert from "node:assert/strict";
import { RATE_MAX, frameOf, overlayDistances, overlayShift, shownDistance, steer, videoTimeOf } from "../../public/js/video/playback.js";

import { frameAt, spacingAt } from "../../public/js/video/playback.js";

// 100 m: a frame every 25 cm on the first half (a climb), every 50 cm on the second; 300 frames at 60 fps.
const row = (d) => [d, 0, 0, 0, 0, 0, 1];
const FRAMES = [...Array.from({ length: 200 }, (_, i) => row(i * 0.25)), ...Array.from({ length: 100 }, (_, i) => row(50 + i * 0.5))];
const TRACK = { length: 100, fps: 60, frames: FRAMES };
const DURATION = 300 / 60;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("a distance maps to its frame by the stored distances, between frames too", () => {
  near(frameAt(25, TRACK), 100);
  near(frameAt(75, TRACK), 250);
  near(frameAt(75.25, TRACK), 250.5);
});

test("the video's time for a distance wraps around the loop", () => {
  near(videoTimeOf(TRACK.length + 25, TRACK), 100 / 60);
});

test("past the last frame the time runs on to the loop's end, never beyond the video", () => {
  near(frameAt(99.75, TRACK), 299.5);
  assert.ok(videoTimeOf(99.99, TRACK) < DURATION);
});

test("the spacing at a frame is the gap to the next, the last one's to the loop's end", () => {
  near(spacingAt(10, TRACK), 0.25);
  near(spacingAt(250, TRACK), 0.5);
  near(spacingAt(299, TRACK), 0.5);
});

test("the shown frame and the road it shows", () => {
  assert.equal(frameOf(2, 60, 300), 120);
  assert.equal(frameOf(DURATION + 1, 60, 300), 299);
  assert.equal(shownDistance(250, TRACK), 75);
});

test("on time, the video plays at speed over the local spacing: twice as fast where frames are twice as dense", () => {
  const climb = steer({ distance: 25, speed: 7.5, currentTime: 100 / 60, duration: DURATION }, TRACK);
  const flat = steer({ distance: 75, speed: 7.5, currentTime: 250 / 60, duration: DURATION }, TRACK);
  assert.deepEqual({ pause: climb.pause, seekTo: climb.seekTo }, { pause: false, seekTo: null });
  near(climb.rate, 0.5);
  near(flat.rate, 0.25);
});

test("a little behind, it plays a little faster to catch up", () => {
  const s = steer({ distance: 75, speed: 7.5, currentTime: 250 / 60 - 0.5, duration: DURATION }, TRACK);
  assert.ok(s.rate > 0.25 && s.seekTo === null, JSON.stringify(s));
});

test("far behind, it jumps", () => {
  const s = steer({ distance: 75, speed: 7.5, currentTime: 250 / 60 - 2.5, duration: DURATION }, TRACK);
  near(s.seekTo, 250 / 60);
});

test("just over the loop's seam the video is a little behind, not a whole lap", () => {
  const s = steer({ distance: 0.5, speed: 7.5, currentTime: DURATION - 0.05, duration: DURATION }, TRACK);
  assert.equal(s.seekTo, null);
  assert.ok(s.rate > 0.5, JSON.stringify(s));
});

test("standing still on time, it pauses", () => {
  assert.equal(steer({ distance: 75, speed: 0, currentTime: 250 / 60, duration: DURATION }, TRACK).pause, true);
});

test("never faster than the browser plays", () => {
  assert.equal(steer({ distance: 75, speed: 200, currentTime: 250 / 60, duration: DURATION }, TRACK).rate, RATE_MAX);
});

test("my rider sits on the shown road, the others keep their gaps to me", () => {
  const riders = [
    { id: 1, distance: 7790 },
    { id: 2, distance: 5 },
  ];
  const out = overlayDistances(riders, 1, 7792, 7797.5);
  assert.equal(out[0].distance, 7792);
  near(out[1].distance, 7);
  assert.equal(riders[0].distance, 7790);
});

test("lemons and riders move by the same shift onto the shown road, over the seam too", () => {
  near(overlayShift([{ id: 1, distance: 7790 }], 1, 7792, 7797.5), 2);
  near(overlayShift([{ id: 1, distance: 7796 }], 1, 2, 7797.5), 3.5);
  assert.equal(overlayShift([], 1, 5, 7797.5), 0);
});
