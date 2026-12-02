import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createCyclist } from "../public/js/view3d/assets/riders/cyclist.js";
import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { createBike } from "../public/js/view3d/assets/riders/bicycle.js";
import { createSleighTrailer, towedYaw } from "../public/js/view3d/assets/riders/trailer.js";

const uniforms = createSharedUniforms();
const TOW = 1.1;
const cyclistWith = (extra) => createCyclist({ ...lookOf(3), ...extra }, { uniforms, seed: 3 });
/** Rides `metres` straight at `speed`, in steps of `dt`. */
const ride = (cyclist, heading, metres, speed = 8, dt = 1 / 30) => {
  for (let m = 0; m < metres; m += speed * dt) cyclist.ride(dt, { cadence: 90, speed, heading });
};

test("towedYaw: a straight tow stays straight, and standing still changes nothing", () => {
  assert.equal(towedYaw(0, 0, 5, TOW), 0);
  assert.equal(towedYaw(0.7, 0.3, 0, TOW), 0.7);
  assert.equal(towedYaw(0.7, 0.3, -2, TOW), 0.7);
});

test("towedYaw: the trailer lags a turn and then catches up", () => {
  const early = towedYaw(0, 0.3, 0.5, TOW);
  assert.ok(early > 0 && early < 0.3, `${early}`);
  let yaw = 0;
  for (let i = 0; i < 200; i += 1) yaw = towedYaw(yaw, 0.3, 0.1, TOW);
  assert.ok(Math.abs(yaw - 0.3) < 1e-3, `${yaw}`);
});

test("towedYaw: it turns the short way across the atan2 seam", () => {
  const next = towedYaw(3.1, -3.1, 0.5, TOW);
  assert.ok(Math.abs(next) > 3.1, `${next}`);
});

test("towedYaw: a heading that jumps by a full turn moves the trailer by nothing", () => {
  assert.ok(Math.abs(towedYaw(0.2, 0.2 + 2 * Math.PI, 1, TOW) - 0.2) < 1e-9);
});

test("a look with a sleigh trailer tows one; without, or in the classic style, there is none", () => {
  assert.notEqual(cyclistWith({ trailer: "sleigh" }).trailer, null);
  assert.equal(cyclistWith({ trailer: null }).trailer, null);
  assert.equal(cyclistWith({}).trailer, null);
  assert.equal(cyclistWith({ trailer: "sleigh", classic: true }).trailer, null);
});

test("the trailer hangs behind the rear wheel, on the road, and pivots at the hitch", () => {
  const bike = createBike({ type: "road" });
  const { object, hitch } = createSleighTrailer(bike.fit, bike.kit);
  assert.deepEqual(object.position.toArray(), hitch.toArray());
  const box = new THREE.Box3().setFromObject(object);
  assert.ok(box.max.x <= bike.fit.rear.x + 0.02, `max x ${box.max.x}`);
  assert.ok(box.min.y >= -0.001, `min y ${box.min.y}`);
  assert.ok(box.max.y > 0.9 && box.max.y < 1.3, `height ${box.max.y}`);
});

test("the trailer is one mesh", () => {
  const bike = createBike({ type: "road" });
  let meshes = 0;
  createSleighTrailer(bike.fit, bike.kit).object.traverse((child) => child.isMesh && (meshes += 1));
  assert.equal(meshes, 1);
});

test("without a heading the trailer stays straight", () => {
  const cyclist = cyclistWith({ trailer: "sleigh" });
  for (let i = 0; i < 20; i += 1) cyclist.ride(1 / 30, { cadence: 90, speed: 8 });
  assert.equal(cyclist.trailer.rotation.y, 0);
});

test("through a 90 degree turn the trailer swings out, and lines up again 30 m on", () => {
  const cyclist = cyclistWith({ trailer: "sleigh" });
  ride(cyclist, 0, 5);
  assert.equal(cyclist.trailer.rotation.y, 0);
  cyclist.ride(1 / 30, { cadence: 90, speed: 8, heading: Math.PI / 2 });
  assert.ok(Math.abs(cyclist.trailer.rotation.y) > 0.1, `${cyclist.trailer.rotation.y}`);
  ride(cyclist, Math.PI / 2, 30);
  assert.ok(Math.abs(cyclist.trailer.rotation.y) < 0.01, `${cyclist.trailer.rotation.y}`);
});

test("the swing stays bounded when the heading wraps by a full turn or the bike stops", () => {
  const cyclist = cyclistWith({ trailer: "sleigh" });
  ride(cyclist, Math.PI - 0.01, 5);
  for (const heading of [-Math.PI + 0.01, Math.PI - 0.01, -Math.PI + 0.01]) {
    cyclist.ride(1 / 30, { cadence: 90, speed: 8, heading });
    assert.ok(Math.abs(cyclist.trailer.rotation.y) < 0.1, `${cyclist.trailer.rotation.y}`);
  }
  for (let i = 0; i < 10; i += 1) cyclist.ride(1 / 30, { cadence: 0, speed: 0, heading: 1 });
  assert.ok(Math.abs(cyclist.trailer.rotation.y) <= Math.PI, `${cyclist.trailer.rotation.y}`);
});

test("behind the sleigh bike the trailer's runners start well clear of the bike's runners", () => {
  const bike = createBike({ type: "sleigh", uniforms });
  const { object } = createSleighTrailer(bike.fit, bike.kit);
  object.updateMatrixWorld(true);
  let front = -Infinity;
  const v = new THREE.Vector3();
  object.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const at = mesh.geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
      if (v.y < 0.2) front = Math.max(front, v.x); // the runners, below the towbar
    }
  });
  const bikeRunnersEnd = bike.fit.rear.x - 0.44;
  assert.ok(front < bikeRunnersEnd - 0.1, `trailer runners reach ${front.toFixed(3)}, bike runners end at ${bikeRunnersEnd.toFixed(3)}`);
});
