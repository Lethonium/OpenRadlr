/** The drone over a ride on the islands: how it flies after the rider. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { DroneCamera } from "../../public/js/bay/droneCamera.js";
import { crownHides, leavesBetween } from "../../public/js/bay/droneSight.js";
import { skeleton } from "../../public/bay/src/worlds/bay/vegetation-pines.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { wayOf } from "../../public/js/bay/ways.js";
import { fieldOf } from "./land.js";

const STEP = 1 / 30;
const flat = { sees: () => true, floorAt: () => 0 };
const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Rides for some seconds; `rider(t)` says where. @returns every step's `{eye, target, rider}` */
function fly(drone, seconds, rider, from = 0) {
  const steps = [];
  for (let t = from; t < from + seconds; t += STEP) {
    const at = rider(t);
    drone.update(at, STEP);
    steps.push({ eye: { ...drone.eye }, target: { ...drone.target }, rider: at });
  }
  return steps;
}
/** Straight ahead (towards -z) at a speed. */
const straight = (speed) => (t) => ({ x: 0, y: 0, z: -speed * t, yaw: 0, speed });
const angle = ({ eye, rider }) => Math.atan2(eye.x - rider.x, eye.z - rider.z);

test("it flies higher than most trees beside the road", () => {
  for (const { eye } of fly(new DroneCamera(flat), 120, straight(9))) assert.ok(eye.y > 12, `${eye.y.toFixed(1)} m`);
});

test("it stays near enough to see the rider", () => {
  for (const { eye, rider } of fly(new DroneCamera(flat), 120, straight(16))) assert.ok(away(eye, rider) < 34, `${away(eye, rider).toFixed(1)} m`);
});

test("it drifts from side to side instead of hanging behind the rider", () => {
  const angles = fly(new DroneCamera(flat), 90, straight(9)).map(angle);
  assert.ok(Math.max(...angles) > 0.25 && Math.min(...angles) < -0.25, `${Math.min(...angles).toFixed(2)} to ${Math.max(...angles).toFixed(2)}`);
});

test("with reduced motion it keeps its place behind the rider", () => {
  const angles = fly(new DroneCamera({ ...flat, still: true }), 90, straight(9)).map(angle);
  assert.ok(Math.max(...angles.map(Math.abs)) < 0.02);
});

test("when the rider sprints it falls back first and then catches up", () => {
  const drone = new DroneCamera({ ...flat, still: true });
  const before = fly(drone, 20, straight(6)).at(-1);
  const gap = ({ eye, rider }) => eye.z - rider.z;
  const sprint = (t) => ({ x: 0, y: 0, z: -120 - 12 * (t - 20), yaw: 0, speed: 12 });
  const gaps = fly(drone, 20, sprint, 20).map(gap);
  assert.ok(Math.max(...gaps) > gap(before) + 3, `${gap(before).toFixed(1)} → ${Math.max(...gaps).toFixed(1)} m`);
  assert.ok(gaps.at(-1) < Math.max(...gaps) - 0.8);
});

test("it swings wide through a bend: no jerk when the road turns at once", () => {
  const drone = new DroneCamera({ ...flat, still: true });
  fly(drone, 10, straight(8));
  const steps = fly(drone, 12, (t) => ({ x: 8 * (t - 10), y: 0, z: -80, yaw: -Math.PI / 2, speed: 8 }), 10);
  const speeds = steps.slice(1).map(({ eye }, i) => ({ x: (eye.x - steps[i].eye.x) / STEP, y: (eye.y - steps[i].eye.y) / STEP, z: (eye.z - steps[i].eye.z) / STEP }));
  for (let i = 1; i < speeds.length; i++) assert.ok(away(speeds[i], speeds[i - 1]) / STEP < 9, `${(away(speeds[i], speeds[i - 1]) / STEP).toFixed(1)} m/s²`);
  assert.ok(Math.abs(angle(steps.at(-1)) + Math.PI / 2) < 0.2, "in the end it is behind the rider again");
});

test("the rider stays well inside the picture", () => {
  const drone = new DroneCamera(flat);
  for (const { eye, target, rider } of fly(drone, 60, (t) => ({ x: 60 * Math.sin(t / 7), y: 0, z: -9 * t, yaw: 0, speed: 11 })).slice(30)) {
    const a = [target.x - eye.x, target.y - eye.y, target.z - eye.z], b = [rider.x - eye.x, rider.y + 1 - eye.y, rider.z - eye.z];
    const off = Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)));
    assert.ok(off < 0.35, `${((off * 180) / Math.PI).toFixed(0)}° off`);
  }
});

test("the rider is not behind the power gauge at the bottom of the picture", () => {
  const GAUGE = (14 * Math.PI) / 180; // it begins this far under the middle
  const down = (eye, { x, y, z }) => Math.atan2(eye.y - y, Math.hypot(eye.x - x, eye.z - z));
  const under = fly(new DroneCamera(flat), 120, straight(9)).map(({ eye, target, rider }) => down(eye, rider) - down(eye, target));
  assert.ok(Math.max(...under) < GAUGE, `${((Math.max(...under) * 180) / Math.PI).toFixed(0)}° under the middle`);
});

test("the horizon is in the picture on the flat", () => {
  const HALF_VIEW = (29 * Math.PI) / 180; // the bay's lens, up and down
  const steps = fly(new DroneCamera({ ...flat, still: true }), 30, straight(9));
  const { eye, target } = steps.at(-1);
  assert.ok(Math.atan2(eye.y - target.y, Math.hypot(eye.x - target.x, eye.z - target.z)) < HALF_VIEW);
});

test("over a hillside it keeps clear of the ground", () => {
  const floorAt = (x, z) => Math.max(0, z * 1.2 + 10); // the hill rises behind the rider
  const drone = new DroneCamera({ sees: () => true, floorAt: (x, z) => floorAt(x, z) });
  for (const { eye } of fly(drone, 30, () => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 }))) assert.ok(eye.y >= floorAt(eye.x, eye.z) + 2, `${(eye.y - floorAt(eye.x, eye.z)).toFixed(1)} m`);
});

test("after a jump to another place it is there at once", () => {
  const drone = new DroneCamera(flat);
  fly(drone, 5, straight(8));
  const rider = { x: 900, y: 40, z: 300, yaw: 1, speed: 8 };
  drone.update(rider, STEP);
  assert.ok(away(drone.eye, rider) < 34);
});

test("it takes off from where the camera was before", () => {
  const drone = new DroneCamera(flat);
  drone.takeOff({ x: 0, y: 2, z: 4.4 });
  const steps = fly(drone, 12, straight(0));
  assert.ok(away(steps[0].eye, { x: 0, y: 2, z: 4.4 }) < 0.2);
  assert.ok(steps.at(-1).eye.y > 12);
});

test("when a tree hides the rider it looks for another angle", () => {
  // a wall of leaves on the left and behind; free from the right
  const drone = new DroneCamera({ still: true, floorAt: () => 0, sees: (eye, rider) => eye.x - rider.x > 6 });
  const { eye, rider } = fly(drone, 15, straight(0)).at(-1);
  assert.ok(eye.x - rider.x > 6, `${(eye.x - rider.x).toFixed(1)} m to the right`);
});

test("a crown hides what is behind it, and nothing beside it", () => {
  const tree = { v: 0, x: 0, y: 0, z: 0, s: 1, yaw: 0.7 };
  const middle = skeleton(0).puffs.reduce((sum, { c }) => sum + c.y / skeleton(0).puffs.length, 0);
  assert.equal(crownHides(tree, { x: 0, y: middle, z: 20 }, { x: 0, y: middle, z: -20 }), true);
  assert.equal(crownHides(tree, { x: 15, y: middle, z: 20 }, { x: 15, y: middle, z: -20 }), false);
  assert.equal(crownHides(tree, { x: 0, y: middle, z: 40 }, { x: 0, y: middle, z: 20 }), false);
});

const CELL = 24;
const cellOf = (x, z) => Math.floor(x / CELL) * 8192 + Math.floor(z / CELL);
test("it keeps its lens out of the leaves", () => {
  const tree = { v: 0, x: 0, y: 0, z: 0, s: 1, yaw: 0 };
  const top = Math.max(...skeleton(0).puffs.map(({ c, r }) => c.y + r.y));
  const { c } = skeleton(0).puffs.reduce((a, b) => (b.c.y + b.r.y > a.c.y + a.r.y ? b : a));
  const eye = { x: c.x, y: top + 1.5, z: c.z }, rider = { x: c.x, y: top + 8, z: 30 };
  assert.equal(crownHides(tree, eye, rider), false);
  assert.equal(leavesBetween(tree, eye, rider), true);
});

test("through the thickest wood of the islands the rider is in sight most of the way", async () => {
  const wood = new Map();
  for (const layout of Object.values(LAYOUTS))
    for (const tree of sowArea(layout, await fieldOf(layout.id), { veg: 1 }).trees) {
      const key = cellOf(tree.x, tree.z);
      wood.set(key, [...(wood.get(key) ?? []), tree]);
    }
  const some = ({ x, z }, asks) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (wood.get(cellOf(x + i * CELL, z + j * CELL))?.some(asks)) return true;
    return false;
  };
  const sees = (eye, rider) => !some(rider, (tree) => leavesBetween(tree, eye, rider));
  const way = wayOf("forest-round"), speed = 9;
  const drone = new DroneCamera({ sees, floorAt: () => -50 });
  const steps = fly(drone, way.length / speed, (t) => {
    const { dx, dz } = way.placeAt(speed * t);
    const ahead = (s) => ({ x: way.placeAt(speed * (t + s)).x, y: way.heightAt(speed * (t + s)), z: way.placeAt(speed * (t + s)).z });
    return { ...ahead(0), yaw: Math.atan2(-dx, -dz), speed, ahead };
  });
  const hidden = steps.filter(({ eye, rider }) => some(rider, (tree) => crownHides(tree, eye, { ...rider, y: rider.y + 1 }, 0))).length / steps.length;
  // from a fixed angle at this height it is more than a quarter
  assert.ok(hidden < 0.12, `hidden ${(hidden * 100).toFixed(1)} % of the way`);
});
