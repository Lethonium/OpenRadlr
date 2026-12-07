import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createPlantChunks, setVariedInstance, variety } from "../public/js/view3d/scene/plantChunks.js";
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

/** Item `i` of `data` through `setVariedInstance`, as a matrix. */
const varied = (data, i = 0) => {
  const array = new Float32Array(16);
  setVariedInstance(array, 0, data, i);
  return new THREE.Matrix4().fromArray(array);
};

test("a varied tree keeps the plan's height and turns only a little wider or slimmer", () => {
  const m = varied(new Float32Array([12, 3, -40, 0.7, 1.3]));
  const scale = new THREE.Vector3();
  m.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
  assert.ok(Math.abs(new THREE.Vector3(0, 1, 0).applyMatrix4(m).y - 3 - 1.3) < 1e-5);
  for (const side of [scale.x, scale.z]) assert.ok(side / 1.3 >= 0.92 - 1e-6 && side / 1.3 <= 1.08 + 1e-6, `${side}`);
});

test("the same tree varies the same way every build", () => {
  const data = new Float32Array([5, 0, 9, 1, 1]);
  assert.deepEqual(varied(data).elements, varied(data).elements);
});

test("trees vary over their whole range of widths and tints", () => {
  const list = Array.from({ length: 1000 }, (_, i) => variety(i * 7.3, i * -3.1));
  const across = list.map((v) => v.across), tint = list.map((v) => v.tint);
  assert.ok(Math.min(...across) < 0.94 && Math.max(...across) > 1.06);
  assert.ok(Math.min(...tint) < 0.96 && Math.max(...tint) > 1.04);
  assert.ok(list.filter((v) => v.across > 1).length > 400 && list.filter((v) => v.across > 1).length < 600);
});

test("varied plants get a tint per tree", () => {
  const vary = { parts: () => ({ ...tenMetres().parts(), vary: true }) };
  const chunks = createPlantChunks({ tree: new Float32Array([0, 0, 0, 0, 1, 50, 0, 50, 0, 1]) }, { assets: { tree: vary }, season: "summer", detail: true, leafShadows: false, reach: { near: 500, far: 2000 }, uniforms: createSharedUniforms(), own: (r) => r });
  const [mesh] = chunks.chunks[0].near.children;
  assert.ok(mesh.instanceColor);
});
