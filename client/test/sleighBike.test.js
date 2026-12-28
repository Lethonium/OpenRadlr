import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { bikeGeometry, createBike } from "../public/js/view3d/assets/riders/bicycle.js";
import { BIKE_TYPES_FOR_LOOKS } from "../public/js/view3d/assets/riders/look.js";

const trianglesOf = (object) => {
  let count = 0;
  object.traverse((child) => {
    if (child.geometry) count += (child.geometry.index ? child.geometry.index.count : child.geometry.attributes.position.count) / 3;
  });
  return count;
};
const boxOf = (object) => new THREE.Box3().setFromObject(object);

test("the sleigh bike fits the rider as the road bike does", () => {
  const road = bikeGeometry("road");
  const sleigh = bikeGeometry("sleigh");
  for (const key of ["saddle", "front", "rear"]) assert.deepEqual(sleigh[key].toArray(), road[key].toArray(), key);
});

test("the sleigh bike's runners reach at least 0.3 m beyond the road bike's length, and nothing hangs below the road", () => {
  const road = boxOf(createBike({ type: "road" }).object);
  const sleigh = boxOf(createBike({ type: "sleigh" }).object);
  assert.ok(sleigh.getSize(new THREE.Vector3()).x >= road.getSize(new THREE.Vector3()).x + 0.3);
  assert.ok(sleigh.min.y >= -0.001, `min y ${sleigh.min.y}`);
});

test("the sleigh bike costs under twice the road bike's triangles", () => {
  const road = trianglesOf(createBike({ type: "road" }).object);
  const sleigh = trianglesOf(createBike({ type: "sleigh" }).object);
  assert.ok(sleigh < road * 2, `${sleigh} vs ${road}`);
});

test("the sack stays clear of the rider's saddle", () => {
  const { saddle } = bikeGeometry("sleigh");
  const bare = boxOf(createBike({ type: "road" }).object);
  const sleigh = createBike({ type: "sleigh" });
  // sack pieces are the rubber meshes behind the rear axle; none may reach forward of the saddle
  let front = -Infinity;
  const rearX = bikeGeometry("sleigh").rear.x;
  sleigh.object.traverse((child) => {
    if (!child.geometry) return;
    const b = new THREE.Box3().setFromObject(child);
    if (b.max.x < rearX + 0.25 && b.min.x > rearX - 0.6 && b.min.y > 0.5) front = Math.max(front, b.max.x);
  });
  assert.ok(bare.max.x > 0);
  assert.ok(front <= saddle.x - 0.1, `sack reaches x ${front}, saddle ${saddle.x}`);
});

test("random riders never get the sleigh bike", () => {
  assert.ok(!BIKE_TYPES_FOR_LOOKS.includes("sleigh"));
});
