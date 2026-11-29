import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createPlantChunks } from "../public/js/view3d/scene/plantChunks.js";
import { switchDistance, qualitySettings } from "../public/js/view3d/quality.js";
import { SUN } from "../public/js/view3d/scene/worldScene.js";

/** A plant of one 10 m box near and one far. */
const tenMetres = () => ({
  parts: () => ({
    near: [{ geometry: new THREE.BoxGeometry(1, 10, 1).translate(0, 5, 0), material: new THREE.MeshStandardMaterial() }],
    far: [{ geometry: new THREE.BoxGeometry(1, 10, 1).translate(0, 5, 0), material: new THREE.MeshStandardMaterial() }],
  }),
});

const frameAt = (x) => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(x, 2, 0);
  return { camera };
};

const chunksOf = (extra = {}) =>
  createPlantChunks({ tree: new Float32Array([0, 0, 0, 0, 1]) }, { assets: { tree: tenMetres() }, season: "summer", detail: true, leafShadows: false, reach: { near: 500, far: 2000 }, uniforms: createSharedUniforms(), own: (r) => r, ...extra });

const impostorOptions = (heights = []) => ({
  impostorKinds: new Set(["tree"]),
  switchFor: (id, height) => {
    heights.push([id, height]);
    return 100;
  },
  band: 0.1,
});

test("impostor kinds get no far parts and stop at their switch distance", () => {
  const plants = chunksOf(impostorOptions());
  const [chunk] = plants.chunks;
  assert.equal(chunk.far.children.length, 0);
  plants.update(frameAt(105));
  assert.equal(chunk.near.visible, true, "inside the fade band");
  plants.update(frameAt(115));
  assert.equal(chunk.near.visible, false, "past the band the picture has it");
  assert.equal(chunk.far.visible, false);
});

test("the switch is asked with the kind's height from its near parts", () => {
  const heights = [];
  chunksOf(impostorOptions(heights));
  assert.equal(heights.length, 1);
  assert.equal(heights[0][0], "tree");
  assert.ok(Math.abs(heights[0][1] - 10) < 1e-6);
});

test("the near parts of an impostor kind dither out across the band", () => {
  const plants = chunksOf(impostorOptions());
  const material = plants.chunks[0].near.children[0].material;
  assert.match(material.customProgramCacheKey(), /impostorDither/);
  const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#include <clipping_planes_fragment>" };
  material.onBeforeCompile(shader);
  assert.deepEqual([shader.uniforms.impostorNear.value, shader.uniforms.impostorBand.value], [100, 0.1]);
});

test("a kind without the flag keeps near and far as before", () => {
  const plants = chunksOf();
  const [chunk] = plants.chunks;
  assert.equal(chunk.far.children.length, 1);
  plants.update(frameAt(600));
  assert.deepEqual([chunk.near.visible, chunk.far.visible], [false, true]);
  assert.doesNotMatch(chunk.near.children[0].material.customProgramCacheKey?.() ?? "", /impostorDither/);
});

test("the switch's shadow floor is the sun's shadow box", () => {
  assert.equal(switchDistance(qualitySettings("medium"), 0.1), SUN.shadowHalf);
});

test("the eight tree kinds are drawn as impostors, nothing else yet", async () => {
  const { NATURE } = await import("../public/js/view3d/assets/nature/index.js");
  const kinds = Object.values(NATURE).filter((asset) => asset.impostor).map((asset) => asset.meta.id).sort();
  assert.deepEqual(kinds, ["almond", "birch", "broadleaf", "cypress", "olive", "pine", "poplar", "umbrellaPine"]);
});
