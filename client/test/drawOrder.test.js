import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { createWorldScene } from "../public/js/view3d/scene/worldScene.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { groundFixture } from "./support/groundFixture.js";

const worldAt = (level) => createWorldScene({ ground: groundFixture("summer") }, { settings: qualitySettings(level), track: createTracker().track });
/** A world's solid meshes. */
function solids(world = worldAt("low")) {
  const found = [];
  world.scene.traverse((object) => {
    if (object.isMesh && ![object.material].flat().some((material) => material.transparent)) found.push(object);
  });
  return found;
}
const orderOf = (meshes, name) => meshes.filter((mesh) => mesh.name.startsWith(name)).map((mesh) => mesh.renderOrder);

test("on Low the sky is drawn after every solid thing, so its clouds are only worked out where they show", () => {
  const meshes = solids();
  const [sky] = orderOf(meshes, "sky");
  for (const mesh of meshes) if (mesh.name !== "sky") assert.ok(mesh.renderOrder < sky, mesh.name);
});

test("on Low the ground is drawn after what stands on it", () => {
  const meshes = solids();
  const ground = orderOf(meshes, "terrain");
  assert.ok(ground.length > 1, "near tiles and the far ground");
  for (const mesh of meshes) if (!/^(terrain|sea|sky)/.test(mesh.name)) assert.ok(mesh.renderOrder < Math.min(...ground), mesh.name);
});

test("on Low the sea is drawn after the ground, which hides most of it", () => {
  const meshes = solids();
  assert.ok(orderOf(meshes, "sea")[0] > Math.max(...orderOf(meshes, "terrain")));
});

test("no layer is a group with an order of its own, which would overrule the meshes' order", () => {
  worldAt("low").scene.traverse((object) => object instanceof THREE.Group && assert.equal(object.renderOrder, 0, object.name));
});

test("the levels above Low keep the sky first until the other order is measured there", () => {
  for (const level of ["medium", "high", "ultra"]) assert.equal(orderOf(solids(worldAt(level)), "sky")[0], -1, level);
});

test("a change of level changes the order with it", () => {
  const world = worldAt("high");
  world.setQuality(qualitySettings("low"));
  const meshes = solids(world);
  const [sky] = orderOf(meshes, "sky");
  assert.ok(sky > orderOf(meshes, "sea")[0] && orderOf(meshes, "sea")[0] > 0);
});
