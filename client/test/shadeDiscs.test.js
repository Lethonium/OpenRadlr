/** The soft shade under trees and round houses on the level without sun shadows. */
import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { TREE_CAPACITY, TREE_REACH, createTreeShade, houseShade } from "../public/js/view3d/scene/shadeDiscs.js";
import { createSettlementLayer } from "../public/js/view3d/scene/settlementLayer.js";
import { createWorldScene } from "../public/js/view3d/scene/worldScene.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { planOf, valleyWorld } from "./support/planFixture.js";
import { buildGroundGrids, groundExtent } from "../public/js/view3d/world.js";

/** A 20 m grid over ±400 m rising 0.1 m a metre along x. */
const slope = () => {
  const [columns, rows, cell] = [41, 41, 20];
  const heights = new Float32Array(columns * rows).map((_, k) => ((k % columns) * cell - 400) * 0.1);
  return { near: { x0: -400, z0: -400, cell, columns, rows, heights } };
};
const list = (...trees) => new Float32Array(trees.flatMap(([x, z, scale = 1]) => [x, 0, z, 0, scale]));
const shade = (plan, extra = {}) => createTreeShade(plan, { ground: slope(), track: createTracker().track, ...extra });
const mesh = (layer) => layer.object.children[0];
const placed = (layer, slot = 0) => {
  const matrix = new THREE.Matrix4();
  mesh(layer).getMatrixAt(slot, matrix);
  return matrix;
};

test("the trees within reach of the rider get a patch, the ones beyond do not", () => {
  const layer = shade({ trees: { broadleaf: list([10, 0], [TREE_REACH + 40, 0]) }, roadside: { pine: list([0, 12]) } });
  layer.update({ focus: [0, 0, 0] });
  assert.equal(mesh(layer).count, 2);
});

test("the patches follow the rider", () => {
  const layer = shade({ trees: { broadleaf: list([10, 0], [300, 0]) } });
  layer.update({ focus: [0, 0, 0] });
  layer.update({ focus: [300, 0, 0] });
  assert.ok(Math.abs(placed(layer).elements[12] - 300) < 1e-3);
});

test("a patch lies on its slope", () => {
  const layer = shade({ trees: { broadleaf: list([50, 0]) } });
  layer.update({ focus: [0, 0, 0] });
  const rim = new THREE.Vector3(1, 0, 0).applyMatrix4(placed(layer));
  assert.ok(Math.abs(rim.y - rim.x * 0.1) < 0.1, `rim ${rim.y} on ground ${rim.x * 0.1}`);
});

test("a patch faces up", () => {
  const { geometry } = mesh(shade({ trees: {} }));
  const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, geometry.index.getX(i)));
  assert.ok(b.sub(a).cross(c.sub(a)).y > 0);
});

test("a bare winter tree shades less ground than a leafy one", () => {
  const size = (season) => {
    const layer = shade({ trees: { broadleaf: list([10, 0]) } }, { season });
    layer.update({ focus: [0, 0, 0] });
    return placed(layer).elements[0];
  };
  assert.ok(size("winter") < size("summer") * 0.8);
});

test("a tree left out beside a house leaves no patch behind", () => {
  const plots = [{ x: 10, z: 0, width: 10, depth: 10, facing: [0, 1] }];
  const layer = shade({ trees: { broadleaf: list([10, 0]) }, roadside: { broadleaf: list([11, 1], [80, 0]) }, settlements: [{ plots }] });
  layer.update({ focus: [0, 0, 0] });
  assert.equal(mesh(layer).count, 1);
});

test("a dense wood keeps its nearest patches", () => {
  const many = Array.from({ length: TREE_CAPACITY + 50 }, (_, i) => [100 - i * 0.12, 0]);
  const layer = shade({ trees: { broadleaf: list(...many) } });
  layer.update({ focus: [0, 0, 0] });
  let furthest = 0;
  for (let k = 0; k < mesh(layer).count; k += 1) furthest = Math.max(furthest, Math.abs(placed(layer, k).elements[12]));
  assert.ok(furthest < 97, `${furthest}`);
});

test("the shade is weaker at night", () => {
  const layer = shade({ trees: {} });
  layer.setEnvironment({ night: 0 });
  const day = mesh(layer).material.opacity;
  layer.setEnvironment({ night: 1 });
  assert.ok(mesh(layer).material.opacity < day);
});

test("a house's shade is dark at its wall and gone at its rim, facing up", () => {
  const { geometry } = houseShade([{ x: 5, z: 5, width: 10, depth: 8, yaw: 0.4 }], { heightOf: () => 2, own: (r) => r });
  const { position, color } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const d = Math.hypot(position.getX(i) - 5, position.getZ(i) - 5);
    assert.equal(color.getW(i), i < 8 ? 1 : 0);
    assert.ok(i < 8 ? d < 6.4 : d > 5, `${i} ${d}`);
  }
  const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(position, geometry.index.getX(i)));
  assert.ok(b.sub(a).cross(c.sub(a)).y > 0);
});

const world = valleyWorld();
const plan = planOf(world);
const ground = buildGroundGrids(world.terrain, groundExtent(world.terrain), { season: "summer", long: false, regions: world.regions, masks: plan.masks });

test("only a level without sun shadows draws the houses' shade", () => {
  const has = (level) => Boolean(createSettlementLayer(plan, { settings: qualitySettings(level), uniforms: createSharedUniforms(), track: createTracker().track, ground }).object.getObjectByName("house-shade"));
  assert.deepEqual([has("low"), has("medium")], [true, false]);
});

test("only a level without sun shadows draws the trees' shade", () => {
  const scene = createWorldScene({ ground, plan }, { settings: qualitySettings("low"), track: createTracker().track });
  const has = () => Boolean(scene.scene.getObjectByName("tree-shade"));
  const low = has();
  scene.setQuality(qualitySettings("medium"));
  assert.deepEqual([low, has()], [true, false]);
});
