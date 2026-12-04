import { test } from "node:test";
import assert from "node:assert/strict";
import { VIDEO_QUALITY_CHOICES, pickVideoQuality } from "../../public/js/video/quality.js";

const BIG = { shortSideCss: 1024, saveData: false, deviceMemory: 8 };

test("the choices are Auto, 720p, 1080p and 4K", () => {
  assert.deepEqual(VIDEO_QUALITY_CHOICES, ["auto", "720", "1080", "2160"]);
});

const DESKTOP_4K = { shortSideCss: 1440, pixelRatio: 2, coarsePointer: false, saveData: false, deviceMemory: 8 };

test("4K picked is played where it was recorded", () => {
  assert.equal(pickVideoQuality([720, 1080, 2160], { ...BIG, choice: "2160" }), 2160);
});

test("Auto takes 4K only on a desktop screen with 4K's pixels and plenty of memory", () => {
  assert.equal(pickVideoQuality([720, 1080, 2160], { ...DESKTOP_4K, choice: "auto" }), 2160);
  assert.equal(pickVideoQuality([720, 1080, 2160], { ...DESKTOP_4K, choice: "auto", coarsePointer: true }), 1080);
  assert.equal(pickVideoQuality([720, 1080, 2160], { ...DESKTOP_4K, choice: "auto", pixelRatio: 1 }), 1080);
  assert.equal(pickVideoQuality([720, 1080, 2160], { ...DESKTOP_4K, choice: "auto", deviceMemory: 4 }), 1080);
  assert.equal(pickVideoQuality([720, 1080], { ...DESKTOP_4K, choice: "auto" }), 1080);
});

test("a picked quality that is there wins", () => {
  assert.equal(pickVideoQuality([720, 1080], { ...BIG, choice: "720" }), 720);
});

test("Auto takes 1080p on a large screen", () => {
  assert.equal(pickVideoQuality([720, 1080], { ...BIG, choice: "auto" }), 1080);
});

test("Auto takes 720p on a phone however sharp, with data saver or little memory", () => {
  assert.equal(pickVideoQuality([720, 1080], { ...BIG, choice: "auto", shortSideCss: 390 }), 720);
  assert.equal(pickVideoQuality([720, 1080], { ...BIG, choice: "auto", saveData: true }), 720);
  assert.equal(pickVideoQuality([720, 1080], { ...BIG, choice: "auto", deviceMemory: 3 }), 720);
});

test("a quality that isn't there falls back to the nearest one", () => {
  assert.equal(pickVideoQuality([720], { ...BIG, choice: "1080" }), 720);
  assert.equal(pickVideoQuality([1080], { ...BIG, choice: "auto", saveData: true }), 1080);
  assert.equal(pickVideoQuality([720, 1080], { ...BIG, choice: "bogus" }), 1080);
});
