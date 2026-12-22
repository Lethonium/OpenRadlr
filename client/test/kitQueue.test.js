/** Riders' kits: a small one at once, the sharp ones painted a few milliseconds a frame, nearest first. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { BODY } from "../public/js/view3d/assets/riders/person/body.js";
import { paintPerson, startPainting } from "../public/js/view3d/assets/riders/person/kit.js";
import { FIRST_KIT, createKitQueue, createWardrobe } from "../public/js/view3d/scene/kitQueue.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

/** A clock that moves on by `step` ms each time it is read. */
const clock = (step) => {
  let t = 0;
  return () => (t += step);
};
const drain = (queue, most = 1e5) => {
  let frames = 0;
  while (queue.waiting() && frames < most) {
    queue.step();
    frames += 1;
  }
  return frames;
};

test("a frame paints only as long as its budget", () => {
  const queue = createKitQueue({ now: clock(0.1), budgetMs: 4 });
  let done = null;
  queue.add(lookOf(1), 128, { onDone: (pixels) => (done = pixels) });
  queue.step();
  assert.equal(done, null, "not in one frame");
  assert.ok(drain(queue) > 5);
  assert.deepEqual(done, paintPerson(lookOf(1), 128), "the same picture as in one go");
});

test("my rider first, then the nearest, and small kits before sharp ones", () => {
  const queue = createKitQueue({ now: clock(1), budgetMs: 4 });
  const order = [];
  const add = (name, size, rank) => queue.add(lookOf(1), size, { rank: () => rank, onDone: () => order.push(name) });
  add("far", 64, 50);
  add("near", 64, 5);
  add("near sharp", 128, 5);
  add("me", 64, -1);
  drain(queue);
  assert.deepEqual(order, ["me", "near", "far", "near sharp"]);
});

test("a rider who leaves mid-painting is not painted on", () => {
  const queue = createKitQueue({ now: clock(0.1), budgetMs: 4 });
  let done = 0;
  const ticket = queue.add(lookOf(1), 256, { onDone: () => (done += 1) });
  queue.step();
  queue.cancel(ticket);
  assert.equal(queue.waiting(), 0);
  queue.step();
  assert.equal(done, 0);
});

test("a wardrobe shows a small kit at once and the level's own later, without leaking", () => {
  const tracker = createTracker();
  const wardrobe = createWardrobe({ track: tracker.track, size: 512, now: clock(0.01) });
  const worn = [];
  const outfit = wardrobe.dress(lookOf(1), { wear: (texture) => worn.push(texture.image.width), rank: () => 0 });
  assert.deepEqual(worn, [FIRST_KIT]);
  for (let i = 0; i < 1e5 && wardrobe.waiting(); i += 1) wardrobe.step();
  assert.deepEqual(worn, [FIRST_KIT, 256, 512]);
  assert.equal(tracker.live(), 1, "only the kit worn is kept");
  outfit.dispose();
  assert.equal(tracker.live(), 0);
});

test("an outfit put away while being painted leaves nothing behind", () => {
  const tracker = createTracker();
  const wardrobe = createWardrobe({ track: tracker.track, size: 1024, now: clock(0.1) });
  const worn = [];
  const outfit = wardrobe.dress(lookOf(1), { wear: (texture) => worn.push(texture) });
  wardrobe.step();
  outfit.dispose();
  for (let i = 0; i < 50; i += 1) wardrobe.step();
  assert.equal(worn.length, 1);
  assert.equal(tracker.live(), 0);
});

test("filling the gaps of a picture stops at the budget too, the first time and after", () => {
  for (const time of ["first", "second"]) {
    const painting = startPainting(lookOf(1), 768);
    let looks = 0;
    while (!painting.step(() => (looks += 1) > 0));
    const triangles = BODY.index.length / 3;
    assert.ok(looks > triangles + 20, `${time}: ${looks - triangles} looks at the clock after the last triangle`);
  }
});

test("a newcomer's small kit goes before a sharp one already begun", () => {
  const queue = createKitQueue({ now: clock(0.5), budgetMs: 4 });
  const order = [];
  queue.add(lookOf(1), 256, { rank: () => -1, onDone: () => order.push("sharp") });
  queue.step();
  queue.add(lookOf(2), 64, { rank: () => 100, onDone: () => order.push("newcomer") });
  drain(queue);
  assert.deepEqual(order, ["newcomer", "sharp"]);
});
