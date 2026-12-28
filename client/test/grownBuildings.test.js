import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createGrownBuildings } from "../public/js/view3d/scene/grownBuildings.js";

const recipe = () => ({ near: [{ geometry: new THREE.BoxGeometry(1, 1, 1), material: new THREE.MeshStandardMaterial() }] });

test("grown buildings in reach wait for later frames when the budget is spent", () => {
  let t = 0;
  const now = () => t;
  const slow = () => ((t += 3), recipe()); // 3 ms a building
  const grown = createGrownBuildings({ parent: new THREE.Group(), solid: new THREE.MeshStandardMaterial(), uniforms: {}, own: (x) => x, far: 1000, name: "test", budgetMs: 4, now });
  for (const x of [10, 20, 30]) grown.add({ build: slow, at: { x, y: 0, z: 0 } });
  const frame = { camera: { position: { x: 0, z: 0 } }, t: 0 };
  grown.update(frame);
  assert.equal(grown.pending(), 1);
  grown.update(frame);
  assert.equal(grown.pending(), 0);
});

test("without a budget every building in reach is built in the first frame", () => {
  const grown = createGrownBuildings({ parent: new THREE.Group(), solid: new THREE.MeshStandardMaterial(), uniforms: {}, own: (x) => x, far: 1000, name: "test" });
  for (const x of [10, 20, 30]) grown.add({ build: recipe, at: { x, y: 0, z: 0 } });
  grown.update({ camera: { position: { x: 0, z: 0 } }, t: 0 });
  assert.equal(grown.pending(), 0);
});
