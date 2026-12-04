import { test } from "node:test";
import assert from "node:assert/strict";
import { VIDEO_QUALITY_CHOICES, pickVideoQuality } from "../../public/js/video/quality.js";

const BIG = { shortSideCss: 1024, saveData: false, deviceMemory: 8 };

test("the choices are Auto, 720p and 1080p", () => {
  assert.deepEqual(VIDEO_QUALITY_CHOICES, ["auto", "720", "1080"]);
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
