import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { impostorMaterial } from "../public/js/view3d/bake/impostorMaterial.js";

const atlas = { colour: new THREE.Texture(), normal: new THREE.Texture(), layout: { grid: 8 } };
const kinds = [{ block: [0, 0, 0.1, 0.1], shape: [0, 5, 0, 6], near: 100 }];
const compiled = (options) => {
  const material = impostorMaterial({ atlas, kinds, band: 0.1, blend: true, ...options });
  const shader = { vertexShader: "#include <begin_vertex>", fragmentShader: "#include <clipping_planes_fragment>", uniforms: {} };
  material.onBeforeCompile(shader);
  return { shader, key: material.customProgramCacheKey() };
};

test("pictures can face the camera's place, as the bake saw the tree (close pictures, no cut crowns)", () => {
  const facing = compiled({ facePosition: true });
  assert.match(facing.shader.vertexShader, /#define IMPOSTOR_FACE_POSITION/);
  const plain = compiled({});
  assert.doesNotMatch(plain.shader.vertexShader, /#define IMPOSTOR_FACE_POSITION/);
  assert.notEqual(facing.key, plain.key);
});
