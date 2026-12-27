import test from "node:test";
import assert from "node:assert/strict";
import { Trail, roamOf, sameRoam } from "../../public/js/bay/roam.js";

const person = (more = {}) => ({ pos: { x: 1.23456, y: 2, z: 3 }, yaw: 7, speed: 1.5, mode: "walk", ...more });

test("a walker's message is rounded to millimetres and its angle wrapped", () => {
  assert.deepEqual(roamOf(person()), { x: 1.235, y: 2, z: 3, yaw: 0.717, mode: "walk", speed: 1.5 });
});

for (const [what, more, mode, speed] of [
  ["swimming", { mode: "swim", speed: 1 }, "swim", 1],
  ["treading water", { mode: "tread", speed: 0 }, "tread", 0],
  ["paddling the kayak", { boat: { sits: "stern" }, mode: "paddle", active: true }, "paddle", 1],
  ["resting in the kayak", { boat: { sits: "stern" }, mode: "paddle", active: false }, "paddle", 0],
  ["sailing with half the sail up", { boat: { sits: "helm", sail: 0.5 }, mode: "helm" }, "sail", 0.5],
  ["climbing aboard", { boat: { sits: "helm", sail: 0 }, trans: {}, mode: "board", speed: 0 }, "stand", 0],
  ["waving", { mode: "stand", speed: 0, gesture: "wave" }, "wave", 0],
  ["cycling", { mode: "ride", speed: 5 }, "ride", 5],
  ["something the others have no picture of", { mode: "climb", speed: 0 }, "stand", 0],
]) {
  test(`others see somebody ${what} as ${mode}`, () => {
    const told = roamOf(person(more));
    assert.equal(told.mode, mode);
    assert.equal(told.speed, speed);
  });
}

test("standing still is not news, a step or another mode is", () => {
  const here = roamOf(person());
  assert.equal(sameRoam(here, { ...here }), true);
  assert.equal(sameRoam(here, { ...here, x: here.x + 0.05 }), false);
  assert.equal(sameRoam(here, { ...here, mode: "run" }), false);
  assert.equal(sameRoam(null, here), false);
});

test("a trail gives the place between two messages", () => {
  const trail = new Trail();
  trail.add(0, { x: 0, y: 0, z: 0, yaw: 0 });
  trail.add(1, { x: 2, y: 0, z: 4, yaw: 1 });
  assert.deepEqual(trail.at(0.5), { x: 1, y: 0, z: 2, yaw: 0.5 });
});

test("a trail turns the short way round", () => {
  const trail = new Trail();
  trail.add(0, { x: 0, y: 0, z: 0, yaw: 3 });
  trail.add(1, { x: 0, y: 0, z: 0, yaw: -3 });
  assert.ok(trail.at(0.5).yaw > 3);
});

test("back to the jetty is a jump, nobody flies there", () => {
  const trail = new Trail();
  trail.add(0, { x: 0, y: 0, z: 0, yaw: 0 });
  trail.add(1, { x: 200, y: 0, z: 0, yaw: 0 });
  assert.equal(trail.at(0.5).x, 200);
});

test("an empty trail has no place", () => {
  assert.equal(new Trail().at(1), null);
});
