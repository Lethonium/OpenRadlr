import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createNearShadows } from "../public/js/view3d/scene/nearShadows.js";

/** An instanced box at each x (z 0). */
function row(xs, material = new THREE.MeshStandardMaterial()) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, xs.length);
  const matrix = new THREE.Matrix4();
  xs.forEach((x, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, 0, 0)));
  mesh.castShadow = true;
  return mesh;
}

const xsOf = (mesh) => Array.from({ length: mesh.count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12]);

test("only the instances within reach of the focus cast, from a copy of their own", () => {
  const shadows = createNearShadows();
  const source = row([0, 50, 150, 400]);
  const copy = shadows.add(source);
  shadows.update([0, 0, 0], 200);
  assert.deepEqual(xsOf(copy), [0, 50, 150]);
  assert.equal(copy.castShadow, true);
  assert.equal(source.castShadow, false, "the drawn instances no longer cast");
});

test("the copy draws nothing on screen", () => {
  const shadows = createNearShadows();
  const copy = shadows.add(row([0]));
  assert.equal(copy.receiveShadow, false);
  assert.equal(copy.material.customProgramCacheKey(), "shadow-only");
  assert.equal(copy.material.colorWrite, false);
});

test("the copy cuts its shadow like the source (leaf cards)", () => {
  const map = new THREE.Texture();
  const depth = new THREE.MeshDepthMaterial();
  const source = row([0], new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide }));
  source.customDepthMaterial = depth;
  const copy = createNearShadows().add(source);
  assert.equal(copy.material.map, map);
  assert.equal(copy.material.alphaTest, 0.4);
  assert.equal(copy.material.side, THREE.DoubleSide);
  assert.equal(copy.customDepthMaterial, depth);
});

test("the copy is gathered again only once the focus has moved a step", () => {
  const shadows = createNearShadows({ step: 15 });
  const copy = shadows.add(row([0, 120]));
  shadows.update([0, 0, 0], 100);
  assert.deepEqual(xsOf(copy), [0]);
  shadows.update([10, 0, 0], 100);
  assert.deepEqual(xsOf(copy), [0], "10 m is less than a step");
  shadows.update([30, 0, 0], 100);
  assert.deepEqual(xsOf(copy), [0, 120]);
});

test("a reach of 0 casts nothing", () => {
  const shadows = createNearShadows();
  const copy = shadows.add(row([0]));
  shadows.update([0, 0, 0], 0);
  assert.equal(copy.count, 0);
  assert.equal(copy.castShadow, false);
});

test("a change of reach gathers again at once", () => {
  const shadows = createNearShadows();
  const copy = shadows.add(row([0, 150]));
  shadows.update([0, 0, 0], 100);
  shadows.update([0, 0, 0], 200);
  assert.deepEqual(xsOf(copy), [0, 150]);
});

test("one copy casts for several sources of the same part (every chunk of a plant)", () => {
  const shadows = createNearShadows();
  const parent = new THREE.Group();
  const a = row([0, 500]);
  const b = row([20]);
  const copy = shadows.add([a, b], parent);
  shadows.update([0, 0, 0], 100);
  assert.deepEqual(xsOf(copy), [0, 20]);
  assert.equal(copy.parent, parent);
  assert.deepEqual([a.castShadow, b.castShadow], [false, false]);
});
