import { test } from "node:test";
import assert from "node:assert/strict";
import { islandCamera } from "../../public/js/video/islandCamera.js";
import { wayOf } from "../../public/js/bay/ways.js";

const way = wayOf("bay");
const at = (s, options) => islandCamera(way, s, { lane: 1, groundAt: (x, z, near) => near, ...options });
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("the camera is behind and above the rider and looks ahead past them", () => {
  for (const s of [50, 900, 2400]) {
    const { eye, target } = at(s);
    const { x, z, dx, dz } = way.placeAt(s);
    assert.ok((eye[0] - x) * dx + (eye[2] - z) * dz < -3, `${s}: not behind`);
    assert.ok((target[0] - x) * dx + (target[2] - z) * dz > 2, `${s}: does not look ahead`);
    assert.ok(eye[1] > way.heightAt(s) + 1.2, `${s}: too low`);
  }
});

test("over the whole lap it glides: no jump from one 10 cm to the next", () => {
  let last = at(way.length - 0.1);
  let longest = 0;
  for (let s = 0; s < way.length; s += 0.1) {
    const next = at(s);
    longest = Math.max(longest, apart(next.eye, last.eye));
    last = next;
  }
  assert.ok(longest < 0.35, `${longest} m`);
});

test("on a slope behind the rider it stays above the ground", () => {
  const { eye } = at(900, { groundAt: (x, z, near) => near + 4 });
  assert.ok(eye[1] >= way.heightAt(900) + 4 + 0.6);
});
