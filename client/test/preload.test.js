import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { UploadQueue, uploadCandidates } from "../public/js/view3d/engine/preload.js";
import { qualitySettings } from "../public/js/view3d/quality.js";

const item = (name, x, bytes) => ({ object: { name }, center: [x, 0, 0], radius: 1, bytes });
const names = (list) => list.map((c) => c.object.name);

test("the queue hands out the nearest objects first, within the frame's byte budget", () => {
  const queue = new UploadQueue({ budgetBytes: 100, maxObjects: 10 });
  queue.reset([item("far", 900, 40), item("near", 10, 40), item("mid", 300, 40)]);
  assert.deepEqual(names(queue.next([0, 0, 0])), ["near", "mid"]);
  assert.deepEqual(names(queue.next([0, 0, 0])), ["far"]);
  assert.deepEqual(queue.next([0, 0, 0]), [], "each object once");
});

test("an object bigger than the budget still goes, alone", () => {
  const queue = new UploadQueue({ budgetBytes: 100, maxObjects: 10 });
  queue.reset([item("huge", 10, 5000), item("small", 20, 10)]);
  assert.deepEqual(names(queue.next([0, 0, 0])), ["huge"]);
});

test("the order follows the camera as it moves on", () => {
  const queue = new UploadQueue({ budgetBytes: 10, maxObjects: 1, resortEvery: 1 });
  queue.reset([item("west", -500, 1), item("east", 500, 1), item("home", 0, 1)]);
  assert.deepEqual(names(queue.next([0, 0, 0])), ["home"]);
  assert.deepEqual(names(queue.next([480, 0, 0])), ["east"]);
});

test("at most so many objects a frame, however small", () => {
  const queue = new UploadQueue({ budgetBytes: 1e9, maxObjects: 2 });
  queue.reset([item("a", 1, 1), item("b", 2, 1), item("c", 3, 1)]);
  assert.equal(queue.next([0, 0, 0]).length, 2);
});

test("candidates are the drawable objects with their place, size and bytes; shared geometry counts once", () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const material = new THREE.MeshBasicMaterial();
  const a = new THREE.Mesh(geometry, material);
  a.position.set(100, 0, 0);
  const b = new THREE.Mesh(geometry, material);
  b.position.set(-100, 0, 0);
  const hidden = new THREE.Group();
  hidden.visible = false;
  hidden.add(b);
  scene.add(a, hidden, new THREE.DirectionalLight());
  scene.updateMatrixWorld(true);
  const list = uploadCandidates(scene);
  assert.equal(list.length, 2, "hidden ones too: they are drawn later");
  const first = list.find((c) => c.object === a);
  assert.deepEqual(first.center.map(Math.round), [100, 0, 0]);
  assert.ok(first.bytes > 0);
  assert.equal(list.find((c) => c.object === b).bytes, 0, "its geometry is counted with the first");
});

test("only objects within reach are handed out; the rest wait until the camera comes near", () => {
  const queue = new UploadQueue({ budgetBytes: 1e9, maxObjects: 10, resortEvery: 1, reach: 1000 });
  queue.reset([item("near", 500, 1), item("far", 3000, 1)]);
  assert.deepEqual(names(queue.next([0, 0, 0])), ["near"]);
  assert.deepEqual(queue.next([0, 0, 0]), []);
  assert.deepEqual(names(queue.next([2500, 0, 0])), ["far"]);
});

test("every level preloads within a reach, farther the higher the level", () => {
  const reach = ["low", "medium", "high", "ultra"].map((level) => qualitySettings(level).preloadReach);
  for (let i = 1; i < reach.length; i += 1) assert.ok(reach[i] > reach[i - 1], String(reach));
});
