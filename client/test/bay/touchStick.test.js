import test from "node:test";
import assert from "node:assert/strict";
import { STICK_R, TouchStick, shapeStick, stickOf } from "../../public/js/bay/touchStick.js";

const PHONE = { width: 844, height: 390 };

test("a thumb near the middle of the stick does nothing", () => {
  assert.deepEqual(stickOf(3, 3), { ax: 0, ay: 0, run: false });
});

test("pushing up walks forward, beyond the rim runs", () => {
  assert.equal(stickOf(0, -STICK_R).ay, 1);
  assert.equal(stickOf(0, -STICK_R).run, false);
  assert.equal(stickOf(0, -STICK_R * 1.1).run, true);
});

test("the left thumb walks, the right one looks around", () => {
  const touch = new TouchStick();
  touch.down(1, 100, 300, PHONE);
  touch.down(2, 700, 200, PHONE);
  touch.move(1, 100, 300 - STICK_R);
  touch.move(2, 720, 200);
  const read = touch.read();
  assert.equal(read.ay, 1);
  assert.ok(read.turn.x > 0);
  assert.equal(read.zoom, 1);
});

test("turning is told once", () => {
  const touch = new TouchStick();
  touch.down(1, 700, 200, PHONE);
  touch.move(1, 750, 200);
  touch.read();
  assert.equal(touch.read().turn.x, 0);
});

test("two fingers apart bring the camera closer", () => {
  const touch = new TouchStick();
  touch.down(1, 500, 100, PHONE);
  touch.down(2, 600, 100, PHONE);
  touch.move(2, 700, 100);
  assert.equal(touch.read().zoom, 0.5);
});

test("a lifted thumb stops the walk", () => {
  const touch = new TouchStick();
  touch.down(1, 100, 300, PHONE);
  touch.move(1, 100, 200);
  touch.up(1);
  assert.equal(touch.stick, null);
  assert.equal(touch.read().ay, 0);
});

test("a small slip sideways does not turn the kayak or change the sail", () => {
  assert.equal(shapeStick({ ax: 0.15, ay: 1, run: false }, "kayak").ax, 0);
  assert.equal(shapeStick({ ax: 1, ay: 0.4, run: false }, "sail").ay, 0);
});
