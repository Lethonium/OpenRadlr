import { test } from "node:test";
import assert from "node:assert/strict";

import { FrameCap } from "../public/js/view/frameCap.js";
import { QualityProbe, adjustQuality, chooseQuality, firstRunQuality, menuUses3d, rideStartLevel, canTakeOverMenuWorld, crashStepDown, nextPixelShare, slowFrameAction } from "../public/js/view3d/qualityPick.js";
import en from "../public/js/i18n/en.js";
import de from "../public/js/i18n/de.js";

const strong = { webgl2: true, deviceMemory: 8, saveData: false, coarsePointer: false };

test("no WebGL 2 picks 2D", () => {
  assert.equal(chooseQuality({ ...strong, webgl2: false }), "2d");
});

test("save-data picks low", () => {
  assert.equal(chooseQuality({ ...strong, saveData: true }), "low");
});

test("2 GB or less picks low", () => {
  assert.equal(chooseQuality({ ...strong, deviceMemory: 2 }), "low");
  assert.equal(chooseQuality({ ...strong, deviceMemory: 0.5 }), "low");
});

test("a coarse pointer starts with Low", () => {
  assert.equal(chooseQuality({ ...strong, coarsePointer: true }), "low");
});

test("4 GB or less starts with Low", () => {
  assert.equal(chooseQuality({ ...strong, deviceMemory: 4 }), "low");
});

test("a strong device picks high", () => {
  assert.equal(chooseQuality(strong), "high");
});

test("unknown device memory starts with Medium", () => {
  assert.equal(chooseQuality({ ...strong, deviceMemory: undefined }), "medium");
});

test("ultra is never picked", () => {
  for (const deviceMemory of [undefined, 1, 2, 4, 8, 64]) {
    for (const coarsePointer of [false, true]) {
      assert.notEqual(chooseQuality({ ...strong, deviceMemory, coarsePointer }), "ultra");
    }
  }
});

const frames = (ms) => Array(90).fill(ms);

test("a slow first ride steps down one level", () => {
  assert.equal(adjustQuality("high", frames(45)), "medium");
  assert.equal(adjustQuality("medium", frames(45)), "low");
});

test("a very slow ride on low goes to 2D", () => {
  assert.equal(adjustQuality("low", frames(80)), "2d");
});

test("a slow ride on low between 40 and 70 ms stays low", () => {
  assert.equal(adjustQuality("low", frames(50)), "low");
});

test("a fast ride keeps the level", () => {
  assert.equal(adjustQuality("high", frames(16)), "high");
});

test("the median decides, not single hitches", () => {
  const samples = [...frames(16).slice(0, 80), ...Array(10).fill(500)];
  assert.equal(adjustQuality("high", samples), "high");
});

test("no samples keep the level", () => {
  assert.equal(adjustQuality("high", []), "high");
});

test("the first run stores the pick and marks it automatic", () => {
  assert.deepEqual(firstRunQuality(null, { ...strong, deviceMemory: 4 }, null), { quality: "low", auto: true, view: null, notice: false });
});

test("a 2D pick also sets the view and asks for the notice", () => {
  assert.deepEqual(firstRunQuality(null, { ...strong, webgl2: false }, null), { quality: "low", auto: false, view: "map", notice: true });
});

test("a stored choice is never overwritten", () => {
  assert.equal(firstRunQuality("ultra", { ...strong, deviceMemory: 1 }, null), null);
});

test("a stored view is never overwritten", () => {
  const pick = firstRunQuality(null, { ...strong, webgl2: false }, "3d");
  assert.equal(pick.view, null);
});

test("the 2D notice is translated", () => {
  assert.equal(en["quality.picked2d"], "Your device works best with the 2D view. You can switch to 3D in the menu.");
  assert.ok(de["quality.picked2d"]);
});

/** Feeds frames at these times (seconds) on `level`; returns what the probe asked for, null where nothing. */
const feed = (probe, times, level = "high") => times.map((time) => probe.frame(time, level));

test("a hidden page's gap never reaches the decision", () => {
  const probe = new QualityProbe({ frames: 2 });
  feed(probe, [0, 0.016]);
  probe.pause();
  assert.deepEqual(feed(probe, [30, 30.016]), [null, null], "16 ms frames keep the level");
});

test("long stalls of a visible page count", () => {
  const probe = new QualityProbe({ frames: 2 });
  assert.deepEqual(feed(probe, [0, 1.5, 3]), [null, null, "medium"]);
});

test("a fast window keeps listening, and a later slow one steps down", () => {
  const probe = new QualityProbe({ frames: 2 });
  assert.deepEqual(feed(probe, [0, 0.016, 0.032]), [null, null, null]);
  assert.deepEqual(feed(probe, [0.1, 0.2]), [null, "medium"]);
});

test("after a step the probe waits out a cooldown, then may step down again", () => {
  const probe = new QualityProbe({ frames: 2, cooldownS: 10 });
  assert.equal(feed(probe, [0, 0.1, 0.2]).at(-1), "medium");
  // Slow frames while the new level settles in do not count.
  assert.deepEqual(feed(probe, [0.3, 0.4, 0.5, 9], "medium"), [null, null, null, null]);
  assert.deepEqual(feed(probe, [10.3, 10.4, 10.5], "medium"), [null, null, "low"]);
});

/** The times (s) of the first `count` frames a 30 fps limit draws on a `hz` screen. */
const limitedFrames = (hz, count) => {
  const cap = new FrameCap(30);
  const times = [];
  for (let i = 0; times.length < count; i += 1) if (cap.due((i * 1000) / hz)) times.push(i / hz);
  return times;
};

test("the gaps a 30 fps limit makes are no slow frames, on a screen it doesn't divide", () => {
  for (const hz of [48, 74.97]) {
    const probe = new QualityProbe({ frames: 30 });
    const asked = limitedFrames(hz, 300).map((time) => probe.frame(time, "high", 30));
    assert.deepEqual(asked.filter(Boolean), [], `${hz} Hz`);
  }
});

test("under a frame rate limit, frames slower than it still step down", () => {
  const probe = new QualityProbe({ frames: 2 });
  assert.deepEqual([0, 0.06, 0.12].map((time) => probe.frame(time, "high", 30)), [null, null, "medium"]);
});

test("under a 30 fps limit, a device that reaches only 20 fps still steps down", () => {
  const probe = new QualityProbe({ frames: 2 });
  assert.deepEqual([0, 0.05, 0.1].map((time) => probe.frame(time, "high", 30)), [null, null, "medium"]);
});

test("a limit of 60 fps leaves the probe's threshold as it is", () => {
  const probe = new QualityProbe({ frames: 2 });
  assert.deepEqual([0, 0.045, 0.09].map((time) => probe.frame(time, "high", 60)), [null, null, "medium"]);
});

test("a reset drops the partial window and the frame baseline", () => {
  const probe = new QualityProbe({ frames: 2 });
  feed(probe, [0, 0.5]);
  probe.reset();
  assert.deepEqual(feed(probe, [5, 5.016, 5.032]), [null, null, null]);
});


test("the start screen shows the 3D island by default, on any level above Low", () => {
  assert.equal(menuUses3d(null, strong), true, "a first visit on a desktop");
  assert.equal(menuUses3d(null, { ...strong, deviceMemory: undefined }), true, "a browser that hides its memory (Medium)");
  assert.equal(menuUses3d("high", strong), true, "picked automatically or by hand alike");
  assert.equal(menuUses3d("medium", strong), true);
  assert.equal(menuUses3d("ultra", strong), true);
});

test("a stored Low shows no island in the menu", () => {
  assert.equal(menuUses3d("low", strong), false, "chosen, or stepped down to by the automatic level");
  assert.equal(menuUses3d("low", { ...strong, coarsePointer: true }), false, "a phone that rides in 3D");
});

test("the start screen stays on the light map without WebGL 2, when saving data, in the 2D view, or on a phone's first visit", () => {
  assert.equal(menuUses3d(null, { ...strong, coarsePointer: true }), false, "a first visit on a phone");
  assert.equal(menuUses3d(null, { ...strong, webgl2: false }), false);
  assert.equal(menuUses3d("high", { ...strong, webgl2: false }), false);
  assert.equal(menuUses3d("high", { ...strong, saveData: true }), false);
  assert.equal(menuUses3d("high", strong, "2d"), false, "the rider rides in 2D");
  assert.equal(menuUses3d("high", strong, "3d"), true);
});

test("the start screen draws no island for a rider on the 2D map or side view", () => {
  assert.equal(menuUses3d("high", strong, "map"), false);
  assert.equal(menuUses3d("high", strong, "side"), false);
});

test("frames right after the 3D view appears are not judged, while its world compiles and settles", () => {
  const probe = new QualityProbe({ frames: 2 });
  probe.settle(100, 6);
  assert.deepEqual(feed(probe, [100, 100.5, 101, 103, 105.9]), [null, null, null, null, null], "slow warm-up frames pass");
  assert.deepEqual(feed(probe, [106, 106.016, 106.032]), [null, null, null], "fast frames after it keep the level");
  assert.deepEqual(feed(probe, [106.2, 106.4]), [null, "medium"], "slow ones after it still count");
});

test("the level a ride starts at: the stored one, else the device's first pick, and none in 2D", () => {
  assert.equal(rideStartLevel("medium", null, strong), "medium");
  assert.equal(rideStartLevel(null, null, strong), "high", "a first visit on a desktop");
  assert.equal(rideStartLevel(null, null, { ...strong, coarsePointer: true }), "low", "a first visit on a phone");
  assert.equal(rideStartLevel("high", "2d", strong), null, "riding in 2D");
  assert.equal(rideStartLevel(null, null, { ...strong, webgl2: false }), null, "no 3D at all");
});

test("a ride on the 2D map or side view builds no 3D world ahead", () => {
  assert.equal(rideStartLevel("high", "map", strong), null);
  assert.equal(rideStartLevel("high", "side", strong), null);
});

test("the menu's world is taken over at the same level on a device with more than 4 GB", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "high", rideLevel: "high", deviceMemory: 8 }), true);
});

test("a 4 GB device never takes over the menu's world", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "medium", rideLevel: "medium", deviceMemory: 4 }), false);
});

test("another level is never taken over", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "high", rideLevel: "ultra", deviceMemory: 8 }), false);
});

test("unknown memory takes over High and Ultra only", () => {
  assert.equal(canTakeOverMenuWorld({ viewLevel: "high", rideLevel: "high", deviceMemory: undefined }), true);
  assert.equal(canTakeOverMenuWorld({ viewLevel: "medium", rideLevel: "medium", deviceMemory: undefined }), false);
});

test("a crash on the automatic level steps down once", () => {
  assert.equal(crashStepDown({ marker: true, level: "medium", auto: true }), "low");
});

test("a crash at Low sends the next ride to the 2D map, picked or automatic: there is no lower level", () => {
  assert.equal(crashStepDown({ marker: true, level: "low", auto: true }), "2d");
  assert.equal(crashStepDown({ marker: true, level: "low", auto: false }), "2d");
});

test("a crash while riding in 2D leaves the 3D level alone", () => {
  assert.equal(crashStepDown({ marker: true, level: "medium", auto: true, view: "map" }), null);
  assert.equal(crashStepDown({ marker: true, level: "low", auto: true, view: "side" }), null);
});

test("a crash on a picked level keeps it", () => {
  assert.equal(crashStepDown({ marker: true, level: "medium", auto: false }), null);
});

test("no crash marker, no step", () => {
  assert.equal(crashStepDown({ marker: false, level: "high", auto: true }), null);
});

test("the pixel share drops in steps to its floor", () => {
  assert.equal(nextPixelShare(1), 0.85);
  assert.equal(nextPixelShare(0.6), 0.5);
  assert.equal(nextPixelShare(0.5), null);
});

test("slow frames above the floor draw fewer pixels", () => {
  assert.deepEqual(slowFrameAction({ level: "medium", share: 1 }), { share: 0.85 });
});

test("slow frames at the floor go to the map and the next ride one level lower", () => {
  assert.deepEqual(slowFrameAction({ level: "medium", share: 0.5 }), { map: true, nextLevel: "low" });
});

test("slow frames at the floor on Low go to the map for good", () => {
  assert.deepEqual(slowFrameAction({ level: "low", share: 0.5 }), { map: true, nextLevel: "2d" });
});

test("a stored Video view keeps the menu and the ride off the 3D world", () => {
  const signals = { webgl2: true, deviceMemory: 8, saveData: false, coarsePointer: false };
  assert.equal(menuUses3d("high", signals, "video"), false);
  assert.equal(rideStartLevel("high", "video", signals), null);
});
