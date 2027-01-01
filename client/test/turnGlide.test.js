import { test } from "node:test";
import assert from "node:assert/strict";
import { TurnGlide } from "../public/js/view3d/turnGlide.js";

/** A rider riding north (−z) at 10 m/s, `t` seconds after z = 0, `x` metres to the side. */
const at = (t, route, x = 0, id = 1) => ({ rider: { id, route, speed: 10 }, position: [x, 2, -10 * t], forward: [0, 0, -1] });

/** Rides 1 s on route a, then on route b whose line lies `step` metres to the side. */
function turned(glide, step) {
  glide.place(at(0.9, "a"), 0.9);
  return glide.place(at(1, "b", step), 1);
}

test("a rider changing route is drawn where they were at first", () => {
  const drawn = turned(new TurnGlide(), 4);
  assert.ok(Math.abs(drawn.position[0]) < 1e-9, `${drawn.position}`);
  assert.ok(Math.abs(drawn.position[2] - -10) < 1e-9, "and keeps moving on");
});

test("a rider changing route is halfway over after a second", () => {
  const glide = new TurnGlide();
  turned(glide, 4);
  assert.ok(Math.abs(glide.place(at(2, "b", 4), 2).position[0] - 2) < 1e-9);
});

test("a rider changing route rides the new line after two seconds", () => {
  const glide = new TurnGlide();
  turned(glide, 4);
  const there = at(3, "b", 4);
  assert.equal(glide.place(there, 3), there);
});

test("a step too small to see is not glided over", () => {
  const glide = new TurnGlide();
  glide.place(at(0.9, "a"), 0.9);
  const next = at(1, "b", 0.1);
  assert.equal(glide.place(next, 1), next);
});

test("a rider put somewhere else is there at once", () => {
  const glide = new TurnGlide();
  glide.place(at(0.9, "a"), 0.9);
  const next = at(1, "b", 30);
  assert.equal(glide.place(next, 1), next);
});

test("a rider staying on their route is left alone", () => {
  const glide = new TurnGlide();
  glide.place(at(0.9, "a"), 0.9);
  const next = at(1, "a", 4);
  assert.equal(glide.place(next, 1), next);
});

test("a second turn starts from where the rider is drawn", () => {
  const glide = new TurnGlide();
  turned(glide, 4);
  glide.place(at(1.9, "b", 4), 1.9);
  const before = glide.place(at(2, "b", 4), 2).position[0];
  const after = glide.place(at(2.1, "c", 7), 2.1).position[0];
  assert.ok(Math.abs(after - before) < 1e-9, `${before} to ${after}`);
});

test("a rider who left is forgotten", () => {
  const glide = new TurnGlide();
  glide.place(at(0.9, "a"), 0.9);
  glide.forget(new Set([2]));
  const next = at(1, "b", 4);
  assert.equal(glide.place(next, 1), next);
});
