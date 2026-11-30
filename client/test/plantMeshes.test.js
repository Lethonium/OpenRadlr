// The forest on InstancedMesh2 (bench trial `?off=im2`, scene/plantMeshes.js): what it builds per kind and part, how
// its levels and shadows are set, what it frees. The library culls while drawing, so the per-instance culling is run
// here directly (`performFrustumCulling`) with a renderer that only hands out buffers: no WebGL.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import * as lib from "../public/js/instancedMesh2.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { NATURE } from "../public/js/view3d/assets/nature/index.js";
import { createForestLayer } from "../public/js/view3d/scene/forestLayer.js";
import { createPlantChunks } from "../public/js/view3d/scene/plantChunks.js";
import { createPlantMeshes } from "../public/js/view3d/scene/plantMeshes.js";
import { createOwner, createTracker } from "../public/js/view3d/scene/tracker.js";
import { loadInstancedMesh2, instancedMesh2 } from "../public/js/view3d/scene/plantMeshLibrary.js";
import { qualitySettings, setQualityOff, switchDistance } from "../public/js/view3d/quality.js";
import { planOf, tinyWorld } from "./support/planFixture.js";

const high = qualitySettings("high");
const plan = planOf(tinyWorld());
const withIm2 = (settings) => ({ ...settings, plantMesh: "im2" });
const forestOptions = (settings, extra = {}) => ({ settings, uniforms: createSharedUniforms(), track: extra.track ?? createTracker().track, plantLibrary: lib, ...extra });

/** Items of a kind: x, y, z, yaw, scale each. */
const items = (id, ...at) => ({ [id]: Float32Array.from(at.flatMap(([x, z], i) => [x, 0, z, i * 0.5, 1 + i * 0.25])) });
const meshOptions = (extra = {}) => {
  const owner = createOwner(createTracker().track);
  return { lib, assets: NATURE, season: "summer", detail: true, leafShadows: true, reach: { near: 750, far: 2600 }, uniforms: createSharedUniforms(), own: owner.own, ...extra, owner };
};
const meshesOf = (object) => {
  const list = [];
  object.traverse((child) => child.isInstancedMesh2 && child.LODinfo?.objects[0] === child && list.push(child));
  return list;
};
/** The distances (metres) of a mesh's levels. */
const levelMetres = (mesh) => mesh.LODinfo.render.levels.map((level) => Math.round(Math.sqrt(level.distance)));

/** Gives a mesh and its level objects their index buffers, which the library makes on their first draw. */
function readyToCull(mesh) {
  const gl = { ARRAY_BUFFER: 1, DYNAMIC_DRAW: 2, UNSIGNED_INT: 3, createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, bufferSubData() {} };
  for (const object of mesh.LODinfo.objects) {
    object._renderer = { getContext: () => gl };
    object.initIndexAttribute();
  }
}
const cameraAt = (x, y, z) => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 10000);
  camera.position.set(x, y, z);
  camera.updateMatrixWorld();
  return camera;
};
/** How many instances each level of `mesh` draws for `camera` (and for a shadow camera). */
function counts(mesh, camera, shadowCamera = null) {
  mesh.updateMatrixWorld(true);
  if (shadowCamera) mesh.performFrustumCulling(shadowCamera, camera);
  else mesh.performFrustumCulling(camera);
  return mesh.LODinfo.render.levels.map((level) => level.object.count);
}

test("one mesh per kind and near part holds every planted item, with no chunks", () => {
  const layer = createForestLayer(plan, forestOptions(withIm2(high)));
  assert.deepEqual(layer.chunks, []);
  const meshes = meshesOf(layer.object);
  let expected = 0;
  for (const [id, data] of Object.entries(plan.trees)) {
    if (data.length === 0) continue;
    const parts = NATURE[id].parts({ season: "summer", detail: true });
    expected += parts.near.length;
    const own = meshes.filter((mesh) => mesh.name.startsWith(`${id}-`));
    assert.equal(own.length, parts.near.length, id);
    for (const mesh of own) assert.equal(mesh.instancesCount, data.length / 5, mesh.name);
  }
  assert.equal(meshes.length, expected);
  assert.deepEqual(layer.kinds.map((kind) => [kind.id, kind.count]).sort(), Object.entries(plan.trees).filter(([, data]) => data.length).map(([id, data]) => [id, data.length / 5]).sort());
  layer.dispose();
});

test("each instance sits where plantChunks.js puts it: position, yaw and scale", () => {
  const data = items("bush", [10, 20], [30, 40]);
  const { object } = createPlantMeshes(data, meshOptions());
  const chunks = createPlantChunks(data, { ...meshOptions(), reach: { near: 750, far: 2600 } });
  const mesh = meshesOf(object)[0];
  const chunkMesh = chunks.object.children[0].children[0];
  for (let i = 0; i < 2; i += 1) {
    const expected = chunkMesh.instanceMatrix.array.slice(i * 16, i * 16 + 16);
    mesh.getMatrixAt(i).toArray().forEach((value, k) => assert.ok(Math.abs(value - expected[k]) < 1e-5, `instance ${i} element ${k}`));
  }
});

test("without the trial switch, or without the loaded library, the forest is the chunks as before", () => {
  const plain = createForestLayer(plan, forestOptions(high));
  assert.ok(plain.chunks.length > 0);
  assert.deepEqual(meshesOf(plain.object), []);
  const unloaded = createForestLayer(plan, forestOptions(withIm2(high), { plantLibrary: null }));
  assert.ok(unloaded.chunks.length > 0);
  plain.dispose();
  unloaded.dispose();
});

test("the trial's switch is `im2` and its level setting is read by the forest", () => {
  assert.equal(qualitySettings("medium").plantMesh, "chunks");
  setQualityOff(["im2"]);
  try {
    assert.equal(qualitySettings("medium").plantMesh, "im2");
    assert.equal(qualitySettings("low").plantMesh, "im2");
  } finally {
    setQualityOff([]);
  }
  assert.equal(qualitySettings("medium").plantMesh, "chunks");
});

test("the library loads on demand, once", async () => {
  assert.equal(instancedMesh2(), null);
  const loaded = await loadInstancedMesh2();
  assert.equal(typeof loaded.InstancedMesh2, "function");
  assert.equal(instancedMesh2(), loaded);
  assert.equal(await loadInstancedMesh2(), loaded);
});

test("bodies cast shadows, leaf cards only with leaf shadows, and a far hull never", () => {
  for (const leafShadows of [true, false]) {
    const { object } = createPlantMeshes(items("bush", [0, -50]), meshOptions({ leafShadows }));
    const [body, cards] = meshesOf(object);
    assert.equal(body.castShadow, true);
    assert.equal(cards.castShadow, leafShadows, `leafShadows ${leafShadows}`);
    assert.ok(cards.customDepthMaterial, "the cards cut their shadow with their own depth material");
    for (const mesh of [body, cards]) {
      for (const level of mesh.LODinfo.objects.filter((each) => each !== mesh)) assert.equal(level.castShadow, false);
      for (const level of mesh.LODinfo.objects) assert.equal(level.receiveShadow, true);
    }
  }
});

test("the body shows its near part to `cards`, the hull to `hulls`, then nothing; the cards end at `cards`", () => {
  const { object } = createPlantMeshes(items("bush", [0, -50]), meshOptions());
  const [body, cards] = meshesOf(object);
  assert.deepEqual(levelMetres(body), [0, 750, 2600]);
  assert.deepEqual(levelMetres(cards), [0, 750]);
  const [near, hull, nothing] = body.LODinfo.render.levels.map((level) => level.object);
  assert.equal(near, body);
  assert.equal(hull.geometry.attributes.position.count > 0, true);
  assert.equal(nothing.geometry.attributes.position.count, 0, "past the hulls the level has no vertices");
  assert.equal(cards.LODinfo.render.levels[1].object.geometry.attributes.position.count, 0);
});

test("an impostor kind has no far part: its near parts dither out and end at the switch with its band", () => {
  const band = 0.1;
  const switchAt = switchDistance(high, 9);
  const { object } = createPlantMeshes(items("olive", [0, -50]), meshOptions({ impostorKinds: new Set(["olive"]), switchFor: () => switchDistance(high, 9), band }));
  const meshes = meshesOf(object);
  assert.equal(meshes.length, 2);
  for (const mesh of meshes) {
    assert.deepEqual(levelMetres(mesh), [0, Math.round(switchAt * (1 + band))], mesh.name);
    assert.equal(mesh.LODinfo.objects.length, 2, "no far hull level");
    assert.match(mesh.material.userData.hookKey, /impostorDither/);
  }
});

test("per instance: the ones in view are drawn at their level, those behind the camera and past the hulls are not", () => {
  const data = items("bush", [0, -100], [0, -1000], [0, -3000], [0, 100]);
  const { object } = createPlantMeshes(data, meshOptions());
  const [body, cards] = meshesOf(object);
  readyToCull(body);
  readyToCull(cards);
  const camera = cameraAt(0, 2, 0);
  assert.deepEqual(counts(body, camera), [1, 1, 1], "near, hull, nothing: the one behind is culled");
  assert.deepEqual(counts(cards, camera), [1, 2], "the cards' second level holds what is beyond them, drawn as nothing");
});

test("with a BVH the same instances are drawn; without, the linear cull agrees", () => {
  const data = items("bush", [0, -100], [0, -1000], [0, -3000], [0, 100], [300, -400]);
  const results = [true, false].map((bvh) => {
    const { object } = createPlantMeshes(data, meshOptions({ bvh }));
    const [body] = meshesOf(object);
    assert.equal(Boolean(body.bvh), bvh);
    readyToCull(body);
    return counts(body, cameraAt(0, 2, 0));
  });
  assert.deepEqual(results[0], results[1]);
});

test("the shadow pass culls against the shadow camera: only the trees inside the sun's box cast", () => {
  const data = items("bush", [0, -100], [0, -1000], [900, -100]);
  const { object } = createPlantMeshes(data, meshOptions());
  const [body] = meshesOf(object);
  readyToCull(body);
  const sun = new THREE.OrthographicCamera(-130, 130, 130, -130, 0.5, 800);
  sun.position.set(0, 300, -60);
  sun.lookAt(0, 0, -60);
  sun.updateMatrixWorld();
  sun.updateProjectionMatrix();
  const camera = cameraAt(0, 2, 0);
  const [castFromNear] = counts(body, camera, sun);
  assert.equal(castFromNear, 1, "the tree at 100 m is in the box, the ones at 1000 m and 900 m aside are not");
});

test("disposing the layer frees every geometry, material and mesh it made", () => {
  const tracker = createTracker();
  const layer = createForestLayer(plan, forestOptions(withIm2(high), { track: tracker.track }));
  assert.ok(tracker.live() > 0);
  layer.dispose();
  assert.equal(tracker.live(), 0);
});

test("the layer exposes the same interface as the chunked forest", () => {
  const layer = createForestLayer(plan, forestOptions(withIm2(high)));
  for (const name of ["object", "chunks", "update", "setEnvironment", "dispose"]) assert.ok(name in layer, name);
  layer.update({ dt: 0.016, t: 1, camera: cameraAt(0, 30, 0), focus: [0, 0, 0] });
  assert.equal(layer.object.name, "forest");
  layer.dispose();
});
