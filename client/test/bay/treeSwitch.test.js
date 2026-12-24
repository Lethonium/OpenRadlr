import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../public/bay/lib/three.module.min.js";
import { CARD } from "../../public/bay/src/worlds/bay/vegetation-far.js";
import { NearWood } from "../../public/bay/src/worlds/bay/vegetation-forest.js";
import { buildPine, NEAR_LEVELS, skeleton } from "../../public/bay/src/worlds/bay/vegetation-pines.js";

/** Trees turn from meshes into flat pictures this far away (metres). */
const SWAP = 50;
const ROUND_CROWN = 4;

/** One tree in front of a camera that rides away from it or towards it. */
function oneTree(lod) {
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
  const ctx = { camera, quality: { lod }, renderer: { initTexture() {} } };
  const shapes = Array.from({ length: NEAR_LEVELS }, (_, level) => buildPine(ROUND_CROWN, level));
  const tree = { v: ROUND_CROWN, x: 0, y: 0, z: 0, yaw: 0, s: 1, col: [1, 1, 1] };
  const wood = new NearWood(ctx, [tree], (v, level) => shapes[level], { mat: new THREE.MeshBasicMaterial(), uFr: { value: 0 } }, SWAP);
  const { mid } = skeleton(ROUND_CROWN);
  return {
    /** How many shapes of the tree are drawn from `d` metres away, `dt` seconds after the last look. */
    meshesAt(d, dt) {
      camera.position.set(mid.x, mid.y, mid.z + d);
      camera.updateMatrixWorld();
      wood.levels.update(dt);
      return wood.levels.lists[0].n;
    },
  };
}

for (const lod of [0.4, 0.55, 0.7, 1]) {
  test(`with trees simplified by ${lod}, one is never missing between its mesh and its picture`, () => {
    const tree = oneTree(lod);
    const away = Array.from({ length: 70 }, (_, i) => 20 + i);
    for (const d of [...away, ...away.toReversed()]) {
      const pictureWhole = d >= SWAP * CARD[1];
      assert.ok(tree.meshesAt(d, 0.14) > 0 || pictureWhole, `nothing at ${d} m`);
    }
  });
}

test("a mesh fades out over its picture instead of vanishing at once", () => {
  const tree = oneTree(1);
  tree.meshesAt(SWAP, 1);
  assert.equal(tree.meshesAt(SWAP * 1.06, 0.1), 1);
  assert.equal(tree.meshesAt(SWAP * 1.06, 1), 0);
});
