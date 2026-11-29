import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { NATURE } from "../public/js/view3d/assets/nature/index.js";
import { atlasLayout } from "../public/js/view3d/bake/atlasLayout.js";
import { createImpostorLayer, IMPOSTOR_CELL } from "../public/js/view3d/scene/impostorLayer.js";
import { STRIDE } from "../public/js/view3d/scene/plantChunks.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { planOf, tinyWorld } from "./support/planFixture.js";

const plan = planOf(tinyWorld());
const KINDS = Object.values(NATURE).filter((asset) => asset.impostor).map((asset) => asset.meta.id);
const medium = qualitySettings("medium");

/** An atlas as the bake leaves it, without textures that hold anything. */
function fakeAtlas(kinds = KINDS) {
  const layout = atlasLayout(kinds, { grid: 2, tile: 8 });
  for (const entry of layout.kinds.values()) Object.assign(entry, { radius: 4, center: [0, 5, 0], height: 9 });
  return { colour: new THREE.Texture(), normal: new THREE.Texture(), layout };
}

const count = (items) => Math.floor((items?.length ?? 0) / STRIDE);
const expected = (kinds = KINDS) => kinds.reduce((sum, id) => sum + count(plan.trees[id]) + count(plan.roadside[id]), 0);
const instancesOf = (layer) => layer.cells.reduce((sum, cell) => sum + cell.count, 0);
const options = (extra = {}) => ({ settings: medium, uniforms: createSharedUniforms(), track: createTracker().track, ...extra });

test("the fixture has trees of impostor kinds and plants of other kinds", () => {
  assert.ok(expected() > 0);
  assert.ok(Object.keys(plan.roadside).some((id) => !KINDS.includes(id) && count(plan.roadside[id]) > 0));
});

test("every tree of an impostor kind is one instance, others none", () => {
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas() }));
  assert.equal(instancesOf(layer), expected());
  layer.dispose();
});

test("a kind the atlas lacks gets no instances", () => {
  const some = KINDS.filter((id) => count(plan.trees[id]) > 0).slice(0, 1);
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas(some) }));
  assert.equal(instancesOf(layer), expected(some));
  layer.dispose();
});

test("instances are split into cells and each cell's bounds hold its trees", () => {
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas() }));
  for (const cell of layer.cells) {
    assert.ok(cell.x1 - cell.x0 <= IMPOSTOR_CELL && cell.z1 - cell.z0 <= IMPOSTOR_CELL);
    const feet = cell.mesh.geometry.getAttribute("impostorFoot");
    const sphere = cell.mesh.geometry.boundingSphere;
    for (let i = 0; i < feet.count; i += 1) {
      const foot = new THREE.Vector3().fromBufferAttribute(feet, i);
      assert.ok(foot.x >= cell.x0 && foot.x <= cell.x1 && foot.z >= cell.z0 && foot.z <= cell.z1);
      assert.ok(sphere.distanceToPoint(foot) <= 0, "the bounding sphere holds the foot");
    }
  }
  layer.dispose();
});

test("per instance six numbers: position, yaw, scale and kind", () => {
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas() }));
  const { geometry } = layer.cells[0].mesh;
  const sizes = ["impostorFoot", "impostorYawScale", "impostorKind"].map((name) => geometry.getAttribute(name).itemSize);
  assert.deepEqual(sizes, [3, 2, 1]);
  assert.equal(geometry.instanceCount, layer.cells[0].count);
  const kinds = geometry.getAttribute("impostorKind").array;
  assert.ok([...kinds].every((k) => Number.isInteger(k) && k >= 0 && k < KINDS.length));
  layer.dispose();
});

test("the layer draws nothing until it has an atlas", () => {
  const layer = createImpostorLayer(plan, options());
  assert.equal(layer.ready, false);
  assert.equal(layer.object.children.length, 0);
  assert.equal(layer.object.name, "impostors");
  layer.setAtlas(fakeAtlas());
  assert.equal(layer.ready, true);
  assert.ok(layer.object.children.length > 0);
  layer.dispose();
});

test("the material compiles with the world hooks", () => {
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas() }));
  const key = layer.cells[0].mesh.material.customProgramCacheKey();
  assert.match(key, /impostor/);
  assert.match(key, /cloud/);
  assert.match(key, /hfog/);
  layer.dispose();
});

test("a kind's switch on the picture side is the level's for the kind's height", () => {
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas() }));
  const switches = layer.cells[0].mesh.material.userData.impostor.impostorSwitch.value;
  assert.ok(switches.every((near) => near === Math.max(130, medium.impostors.near * 0.9)));
  layer.dispose();
});

test("cells beyond the reach or wholly inside the switch are hidden", () => {
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas() }));
  const camera = new THREE.PerspectiveCamera();
  const cell = layer.cells[0];
  camera.position.set((cell.x0 + cell.x1) / 2, 50, (cell.z0 + cell.z1) / 2);
  layer.update({ camera });
  const tiny = cell.x1 - cell.x0 < 100 && cell.z1 - cell.z0 < 100;
  if (tiny) assert.equal(cell.mesh.visible, false, "all its trees are 3D");
  camera.position.set(cell.x0 - medium.impostors.reach - 10, 50, cell.z0);
  layer.update({ camera });
  assert.equal(cell.mesh.visible, false);
  camera.position.set(cell.x0 - 1000, 50, cell.z0);
  layer.update({ camera });
  assert.equal(cell.mesh.visible, true);
  layer.dispose();
});

test("a new atlas replaces the old cells and material", () => {
  const tracker = createTracker();
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas(), track: tracker.track }));
  const live = tracker.live();
  layer.setAtlas(fakeAtlas());
  assert.equal(tracker.live(), live);
  layer.dispose();
  assert.equal(tracker.live(), 0);
});

test("dispose frees everything", () => {
  const tracker = createTracker();
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas(), track: tracker.track }));
  assert.ok(tracker.live() > 0);
  layer.dispose();
  assert.equal(tracker.live(), 0);
  assert.equal(layer.object.children.length, 0);
});

test("far pictures keep their outline: alpha is boosted by the mip level, sampled with gradients from outside any branch", () => {
  const layer = createImpostorLayer(plan, options({ atlas: fakeAtlas() }));
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>\n#include <project_vertex>", fragmentShader: "#include <clipping_planes_fragment>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <color_fragment>\n#include <fog_fragment>" };
  layer.cells[0].mesh.material.onBeforeCompile(shader);
  const take = shader.fragmentShader.slice(shader.fragmentShader.indexOf("void impostorTake"), shader.fragmentShader.indexOf("void main") > 0 ? undefined : undefined);
  assert.match(take, /textureGrad\(impostorNormal/);
  assert.doesNotMatch(take.slice(0, take.indexOf("}") + 1), /texture2D|\breturn\b/, "no early return before sampling, no implicit-derivative sampling");
  assert.match(shader.fragmentShader, /impostorLod/);
  layer.dispose();
});
