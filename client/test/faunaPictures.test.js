/** Far animals as baked pictures (ADR 0038): one draw call for all of them, 3D only near the camera. */
import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { atlasLayout } from "../public/js/view3d/bake/atlasLayout.js";
import { createImpostorBake } from "../public/js/view3d/bake/impostorBake.js";
import { QUALITY_LEVELS, qualitySettings } from "../public/js/view3d/quality.js";
import { createFaunaLayer, faunaKinds } from "../public/js/view3d/scene/faunaLayer.js";
import { PICTURE_GRID, PICTURE_TILE, pictureAssets, pictureKey } from "../public/js/view3d/scene/faunaPictures.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { buildGroundGrids, groundExtent } from "../public/js/view3d/world.js";
import { environmentAt, resolvePreset } from "../public/js/world/daylight.js";
import { fakeRenderer } from "./support/fakeRenderer.js";
import { planOf, valleyWorld } from "./support/planFixture.js";

const world = valleyWorld();
const plan = planOf(world);
const ground = buildGroundGrids(world.terrain, groundExtent(world.terrain), { season: "summer", long: false, regions: world.regions, masks: plan.masks });
const day = environmentAt(resolvePreset("day"), "summer");
const night = environmentAt(resolvePreset("night"), "summer");
const rain = environmentAt(resolvePreset("day"), "summer", { weather: { kind: "rain", strength: 1 }, precipitation: 1 });

/** An atlas as the bake leaves it, without textures that hold anything: every animal's height 2 m, centre 1 m up. */
function fakeAtlas(kinds = faunaKinds(plan.fauna)) {
  const layout = atlasLayout(kinds, { grid: 2, tile: 8 });
  for (const entry of layout.kinds.values()) Object.assign(entry, { radius: 1.5, center: [0, 1, 0], height: 2 });
  return { colour: new THREE.Texture(), normal: new THREE.Texture(), layout };
}
const make = (level = "high", { atlas = fakeAtlas(), settings = qualitySettings(level), track = createTracker().track } = {}) =>
  createFaunaLayer(plan, { season: "summer", settings, uniforms: createSharedUniforms(), track, ground, atlas });
const frameAt = (x, z, extra = {}) => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(x, 30, z);
  camera.updateMatrixWorld();
  return { dt: 0.016, t: 1, camera, focus: [x, 0, z], ...extra };
};
const instancedMeshes = (layer) => layer.object.children.filter((child) => child.isInstancedMesh);
const scaleOf = (layer, i) => layer.pictures.geometry.getAttribute("impostorYawScale").array[i * 2 + 1];
const footOf = (layer, i) => new THREE.Vector3().fromBufferAttribute(layer.pictures.geometry.getAttribute("impostorFoot"), i);

test("the levels switch to pictures at 120, 150, 200 and 250 m and draw them to 1.5, 2.5, 4 and 6 km", () => {
  assert.deepEqual(QUALITY_LEVELS.map((level) => qualitySettings(level).animals.pictureFrom), [120, 150, 200, 250]);
  assert.deepEqual(QUALITY_LEVELS.map((level) => qualitySettings(level).animals.pictureReach), [1500, 2500, 4000, 6000]);
});

test("every level draws 3D animals up to where the picture has fully taken over, and not beyond the old reach", () => {
  for (const level of QUALITY_LEVELS) {
    const { animals, impostors } = qualitySettings(level);
    const layer = make(level);
    assert.ok(Math.abs(layer.reach3d - animals.pictureFrom * (1 + impostors.band)) < 1e-9, level);
    assert.ok(layer.reach3d <= animals.drawReach, level);
    assert.ok(animals.pictureReach > layer.reach3d, level);
    layer.dispose();
  }
});

test("where the sun casts shadows an animal stays 3D inside the shadow box", () => {
  for (const level of QUALITY_LEVELS) {
    const settings = qualitySettings(level);
    if (settings.shadows) assert.ok(settings.animals.pictureFrom >= 130, level);
  }
});

test("all the animals' pictures are one instanced mesh, one draw call", () => {
  const layer = make();
  const pictures = layer.object.children.filter((child) => child.name === "fauna-pictures");
  assert.equal(pictures.length, 1);
  assert.equal(layer.pictures, pictures[0]);
  assert.equal(pictures[0].geometry.instanceCount, layer.total);
  assert.ok(layer.total > 0);
  assert.equal(pictures[0].castShadow, false);
  assert.equal(pictures[0].receiveShadow, false);
  layer.dispose();
});

test("every kind and coat of the plan has its own entry in the atlas, a kind's pictures say which", () => {
  const keys = faunaKinds(plan.fauna);
  assert.ok(keys.includes(pictureKey("cow", 0)) || keys.some((key) => key.startsWith("cow:")));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every((key) => /^[a-z]+:[0-2]$/.test(key)), keys.join());
  const layer = make();
  const index = layer.pictures.geometry.getAttribute("impostorKind").array;
  assert.ok([...index].every((k) => Number.isInteger(k) && k >= 0 && k < keys.length));
  assert.equal(new Set(index).size, keys.length, "each entry is used");
  layer.dispose();
});

test("an animal near the camera is 3D, a far one is a picture only", () => {
  const layer = make();
  layer.setEnvironment(day);
  const herd = plan.fauna.herds[0];
  layer.update(frameAt(herd.x, herd.z));
  assert.ok(instancedMeshes(layer).some((mesh) => mesh.visible), "the herd is drawn in 3D");
  layer.update(frameAt(1e6, 1e6));
  assert.ok(instancedMeshes(layer).every((mesh) => !mesh.visible), "far from everything no animal is 3D");
  assert.equal(layer.pictures.visible, true, "its picture mesh is still drawn: the shader fades it by distance");
  layer.dispose();
});

test("the 3D animals fade out with the picture's switch, both from the distance to the animal", () => {
  const layer = make("medium");
  const { pictureFrom } = qualitySettings("medium").animals;
  const dither = layer.object.children.find((child) => child.isInstancedMesh).material;
  assert.ok(dither.customProgramCacheKey().includes("impostorDither"));
  const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#include <clipping_planes_fragment>" };
  dither.onBeforeCompile(shader);
  assert.equal(shader.uniforms.impostorNear.value, pictureFrom);
  assert.equal(layer.pictures.material.userData.impostor.impostorSwitch.value[0], pictureFrom);
  layer.dispose();
});

test("the pictures are not drawn past the level's reach", () => {
  const layer = make("medium");
  assert.equal(layer.pictures.material.userData.impostor.impostorReach.value, qualitySettings("medium").animals.pictureReach);
  layer.dispose();
});

test("a picture stands where its animal stands, a flyer's by its feet", () => {
  const layer = make();
  layer.setEnvironment(day);
  const herd = plan.fauna.herds[0];
  layer.update(frameAt(herd.x, herd.z, { t: 7 }));
  // The body of the first group instance is the herd's first animal; its picture is the same slot as in the plan's order.
  const body = instancedMeshes(layer).find((mesh) => mesh.name.endsWith("body") && mesh.name.startsWith(herd.kind) && mesh.visible);
  const m = new THREE.Matrix4();
  body.getMatrixAt(0, m);
  const at = new THREE.Vector3().setFromMatrixPosition(m);
  const near = [...Array(layer.total).keys()].some((i) => footOf(layer, i).distanceTo(at) < 1e-4);
  assert.ok(near, "one of the pictures is at the body's feet");
  layer.dispose();
});

test("a dolphin's picture stands below its centre by the picture's centre height", () => {
  const layer = make();
  layer.setEnvironment(day);
  const { total } = layer;
  const dolphins = instancedMeshes(layer).filter((mesh) => mesh.name.startsWith("dolphin") && mesh.name.endsWith("body"));
  assert.ok(dolphins.length > 0);
  const m = new THREE.Matrix4();
  dolphins[0].getMatrixAt(0, m);
  const at = new THREE.Vector3().setFromMatrixPosition(m);
  const lifted = [...Array(total).keys()].some((i) => Math.abs(footOf(layer, i).x - at.x) < 1e-4 && Math.abs(footOf(layer, i).y - (at.y - 1)) < 1e-4);
  assert.ok(lifted);
  layer.dispose();
});

test("at night the walkers' pictures are hidden with them, the dolphins' are not", () => {
  const layer = make();
  layer.setEnvironment(day);
  const shown = [...Array(layer.total).keys()].filter((i) => scaleOf(layer, i) > 0).length;
  assert.equal(shown, layer.total);
  layer.setEnvironment(night);
  const left = [...Array(layer.total).keys()].filter((i) => scaleOf(layer, i) > 0).length;
  assert.equal(left, plan.fauna.dolphins.length * 3, "only the pods");
  layer.setEnvironment(day);
  assert.equal([...Array(layer.total).keys()].filter((i) => scaleOf(layer, i) > 0).length, layer.total, "back at day");
  layer.dispose();
});

test("in rain the birds' and butterflies' pictures shelter, the cows' stay", () => {
  const layer = make();
  layer.setEnvironment(rain);
  const keys = faunaKinds(plan.fauna);
  const kinds = layer.pictures.geometry.getAttribute("impostorKind").array;
  const hidden = new Set();
  const shown = new Set();
  kinds.forEach((k, i) => (scaleOf(layer, i) > 0 ? shown : hidden).add(keys[k].split(":")[0]));
  assert.ok(hidden.has("bird"), "birds shelter");
  assert.ok([...hidden].every((kind) => kind === "bird" || kind === "butterfly"), [...hidden].join());
  assert.ok(shown.has("cow") || shown.has("sheep"));
  layer.dispose();
});

test("without an atlas, or with no picture reach, nothing is drawn as picture and 3D goes on to drawReach", () => {
  for (const layer of [make("high", { atlas: null }), make("high", { settings: { ...qualitySettings("high"), animals: { ...qualitySettings("high").animals, pictureReach: 0 } } })]) {
    assert.equal(layer.pictures, null);
    assert.equal(layer.atlas, null);
    assert.equal(layer.reach3d, qualitySettings("high").animals.drawReach);
    assert.ok(!layer.object.children.some((child) => child.name === "fauna-pictures"));
    layer.dispose();
  }
});

test("the layer's draw calls are the 3D groups near the camera plus the one for the pictures", () => {
  const layer = make();
  layer.setEnvironment(day);
  const herd = plan.fauna.herds[0];
  layer.update(frameAt(herd.x, herd.z));
  const drawn = layer.object.children.filter((child) => child.visible);
  const nearGroups = drawn.filter((child) => child.isInstancedMesh);
  assert.ok(nearGroups.length < instancedMeshes(layer).length, "not every group");
  assert.equal(drawn.length, nearGroups.length + 1);
  layer.dispose();
});

test("the layer frees everything it made, pictures included", () => {
  const tracker = createTracker();
  const layer = make("high", { track: tracker.track });
  layer.dispose();
  assert.equal(tracker.live(), 0);
});

test("the pictures are baked from the kind's own asset and coat, in the 3D animals' seed", () => {
  assert.deepEqual(pictureAssets(true)("cow:2"), { id: "cow", options: { detail: true, seed: 3 } });
  assert.deepEqual(pictureAssets(false)("fox:0"), { id: "fox", options: { detail: false, seed: 1 } });
});

test("the animals bake into their own atlas: one block per kind and coat", () => {
  const renderer = fakeRenderer();
  const keys = faunaKinds(plan.fauna);
  const bake = createImpostorBake({ renderer, season: "summer", kinds: keys, grid: PICTURE_GRID, tile: PICTURE_TILE, assets: pictureAssets(true), budgetMs: 1e9 });
  assert.equal(bake.step(), true);
  const { layout } = bake.result();
  assert.deepEqual([...layout.kinds.keys()], keys);
  for (const [key, entry] of layout.kinds) assert.ok(entry.height > 0 && entry.radius > 0, key);
  assert.ok(layout.width <= 4096 && layout.height <= 4096);
  bake.dispose();
});
