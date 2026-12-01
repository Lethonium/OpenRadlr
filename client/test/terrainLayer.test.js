import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { TERRAIN_LODS, createTerrainLayer, tileIndices } from "../public/js/view3d/scene/terrainLayer.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { buildSceneNow } from "../public/js/view3d/worldScene.js";
import { groundFixture } from "./support/groundFixture.js";
import { createShadeWindow } from "../public/js/view3d/scene/groundShade.js";

const make = (ground = groundFixture(), tracker = createTracker()) => ({
  tracker,
  layer: createTerrainLayer(ground, { uniforms: createSharedUniforms(), settings: qualitySettings("high"), track: tracker.track }),
});
const tiles = (layer) => layer.object.children.filter((child) => child.name === "terrain-tile");

test("the near grid becomes tiles of 64 by 64 cells, vertex coloured and receiving shadows", () => {
  const { layer } = make(groundFixture());
  assert.ok(tiles(layer).length > 0);
  for (const tile of tiles(layer)) {
    assert.equal(tile.geometry.getAttribute("position").count, 65 * 65);
    assert.ok(tile.geometry.getAttribute("color"));
    assert.ok(tile.geometry.getAttribute("normal"));
    assert.equal(tile.receiveShadow, true);
    assert.equal(tile.material.vertexColors, true);
  }
});

test("tiles under the sea are skipped", () => {
  const { layer } = make(groundFixture());
  // The fixture's grid is 2 x 2 tiles; the two on the sea side lie entirely below the water.
  assert.equal(tiles(layer).length, 2);
  for (const tile of tiles(layer)) {
    const heights = tile.geometry.getAttribute("position");
    let top = -Infinity;
    for (let i = 0; i < heights.count; i += 1) top = Math.max(top, heights.getY(i));
    assert.ok(top > -3, "some land in every tile kept");
  }
});

test("the far ground leaves a hole under the near grid", () => {
  const ground = groundFixture();
  const { layer } = make(ground);
  const far = layer.object.getObjectByName("terrain-far");
  assert.ok(far, "a far mesh");
  const { near } = ground;
  const box = { x0: near.x0, z0: near.z0, x1: near.x0 + (near.columns - 1) * near.cell, z1: near.z0 + (near.rows - 1) * near.cell };
  const position = far.geometry.getAttribute("position");
  const index = far.geometry.getIndex();
  assert.ok(index.count > 0, "the far mesh has triangles");
  for (let t = 0; t < index.count; t += 3) {
    const corners = [0, 1, 2].map((k) => index.getX(t + k));
    const x = corners.reduce((sum, i) => sum + position.getX(i), 0) / 3;
    const z = corners.reduce((sum, i) => sum + position.getZ(i), 0) / 3;
    assert.ok(!(x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1), `a far triangle centred at (${x}, ${z}) lies under the near grid`);
  }
});

test("the far ground reaches past the near grid", () => {
  const { layer } = make(groundFixture());
  const far = layer.object.getObjectByName("terrain-far");
  far.geometry.computeBoundingBox();
  assert.ok(far.geometry.boundingBox.max.x > 3000);
});

test("terrain uses grain and cloud-shadow hooks", () => {
  const { layer } = make(groundFixture());
  const { hooks } = tiles(layer)[0].material.userData;
  assert.ok(hooks.length >= 2);
});

test("a route file without a network still gets ground", () => {
  const file = JSON.parse(readFileSync(new URL("../../routes/riverside-flats.json", import.meta.url)));
  const { layer } = make(buildSceneNow(file).ground);
  assert.ok(tiles(layer).length > 0);
  assert.ok(layer.object.getObjectByName("terrain-far"));
});

test("disposing the layer disposes its geometries and materials", () => {
  const { layer, tracker } = make(groundFixture());
  assert.ok(tracker.live() > 0);
  layer.dispose();
  assert.equal(tracker.live(), 0);
});

test("the layer has the layer shape", () => {
  const { layer } = make(groundFixture());
  assert.ok(layer.object instanceof THREE.Object3D);
  for (const name of ["update", "setEnvironment", "dispose"]) assert.equal(typeof layer[name], "function");
});

test("the ground samples the land-use paint", () => {
  const paint = { x0: -1024, z0: -1024, cell: 16, columns: 128, rows: 128, rgba: new Uint8Array(128 * 128 * 4) };
  const { layer, tracker } = make({ ...groundFixture(), paint });
  const far = layer.object.getObjectByName("terrain-far");
  for (const mesh of [tiles(layer)[0], far]) {
    const hook = mesh.material.userData.hooks.find((each) => each.key === "landPaint");
    assert.ok(hook, "a landPaint hook");
    const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#include <color_fragment>" };
    hook(shader);
    const texture = Object.values(shader.uniforms).map((u) => u.value).find((v) => v?.isDataTexture);
    assert.deepEqual([texture.image.width, texture.image.height], [128, 128]);
  }
  layer.dispose();
  assert.equal(tracker.live(), 0);
});

/** The triangles of an index list over a grid `width` vertices wide, as [x, z] corners. */
const corners = (indices, width) => {
  const triangles = [];
  for (let t = 0; t < indices.length; t += 3) triangles.push([0, 1, 2].map((k) => [indices[t + k] % width, Math.floor(indices[t + k] / width)]));
  return triangles;
};
/** Twice the triangle's area seen from above, positive when it faces up (the terrain's winding). */
const upArea = ([a, b, c]) => (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);

test("a tile's full detail has two triangles a cell", () => {
  assert.equal(tileIndices(64, 64, 1).length, 64 * 64 * 6);
});

for (const stride of [2, 4]) {
  for (const [cellsX, cellsZ] of [[64, 64], [37, 5], [1, 9]]) {
    test(`a coarser tile (every ${stride}th vertex, ${cellsX} x ${cellsZ} cells) covers the tile with upward triangles`, () => {
      const triangles = corners(tileIndices(cellsX, cellsZ, stride), cellsX + 1);
      assert.ok(triangles.every((triangle) => upArea(triangle) >= 0), "no triangle faces down");
      assert.equal(triangles.reduce((sum, triangle) => sum + upArea(triangle), 0), 2 * cellsX * cellsZ);
    });

    test(`a coarser tile (every ${stride}th vertex, ${cellsX} x ${cellsZ} cells) keeps every vertex of its border, so it meets any neighbour without a crack`, () => {
      const edges = new Set();
      for (const triangle of corners(tileIndices(cellsX, cellsZ, stride), cellsX + 1)) {
        for (let k = 0; k < 3; k += 1) {
          const [a, b] = [triangle[k], triangle[(k + 1) % 3]].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
          edges.add(`${a}-${b}`);
        }
      }
      for (let i = 0; i < cellsX; i += 1) for (const j of [0, cellsZ]) assert.ok(edges.has(`${i},${j}-${i + 1},${j}`), `edge at (${i}, ${j})`);
      for (let j = 0; j < cellsZ; j += 1) for (const i of [0, cellsX]) assert.ok(edges.has(`${i},${j}-${i},${j + 1}`), `edge at (${i}, ${j})`);
    });
  }
}

test("a coarser tile draws far fewer triangles", () => {
  assert.ok(tileIndices(64, 64, 4).length < tileIndices(64, 64, 1).length / 6);
});

/** A camera standing at (x, z), 2 m up. */
const cameraAt = (x, z) => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(x, 2, z);
  camera.updateMatrixWorld();
  return camera;
};
/** The stride a tile is drawn with now. */
const strideOf = (tile) => TERRAIN_LODS[tile.geometry.userData.lods.findIndex((lod) => lod.start === tile.geometry.drawRange.start)].stride;

test("tiles near the camera keep their full detail, far ones draw coarser", () => {
  const { layer } = make(groundFixture());
  const [tile] = tiles(layer);
  tile.geometry.computeBoundingBox();
  const { min, max } = tile.geometry.boundingBox;
  layer.update({ camera: cameraAt((min.x + max.x) / 2, (min.z + max.z) / 2) });
  assert.equal(strideOf(tile), 1);
  layer.update({ camera: cameraAt(max.x + 5000, max.z) });
  assert.equal(strideOf(tile), TERRAIN_LODS.at(-1).stride);
});

test("with the ground's shade the near ground is darkened under the crowns", () => {
  const shade = createShadeWindow([[0, 0, 4, 0.4]]);
  const shaded = createTerrainLayer(groundFixture(), { uniforms: createSharedUniforms(), settings: qualitySettings("low"), track: createTracker().track, shade });
  const keys = (layer) => tiles(layer)[0].material.userData.hooks.map((hook) => hook.key);
  assert.ok(keys(shaded).includes("groundShade"));
  assert.ok(!keys(make().layer).includes("groundShade"), "none without it");
});

test("the plain ground trial lights the ground by Lambert, without grain, cloud shadows or grass floor", () => {
  const plain = createTerrainLayer(groundFixture(), { uniforms: createSharedUniforms(), settings: { ...qualitySettings("low"), groundGrain: false, groundClouds: false, groundGrass: false, groundLambert: true }, track: createTracker().track });
  const material = tiles(plain)[0].material;
  assert.equal(material.type, "MeshLambertMaterial");
  assert.deepEqual(material.userData.hooks.map((hook) => hook.key).filter((key) => /^g\d|cloud|gfloor/.test(key)), []);
  const full = tiles(make().layer)[0].material;
  assert.equal(full.type, "MeshStandardMaterial");
  assert.equal(full.userData.hooks.filter((hook) => /^g\d|cloud|gfloor/.test(hook.key)).length, 3);
});
