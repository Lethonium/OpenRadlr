import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { asphaltTexture, kindColors } from "../public/js/view3d/assets/road.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { createRiverLayer } from "../public/js/view3d/scene/riverLayer.js";
import { createRoadLayer } from "../public/js/view3d/scene/roadLayer.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { createWorldScene } from "../public/js/view3d/scene/worldScene.js";
import { resolveBiome } from "../public/js/view3d/biomes/index.js";
import { buildBridges } from "../public/js/view3d/bridges.js";
import { roadStyle } from "../public/js/view3d/roadStyle.js";
import { environmentAt, resolvePreset } from "../public/js/world/daylight.js";
import { ROAD_LIFT, VERGE, roadHalfWidth } from "../public/js/world/roads.js";
import { riverStrips } from "../public/js/world/plan/riverStrips.js";
import { ROAD_KIND, roadStrips } from "../public/js/world/plan/roadStrips.js";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { squareRoute } from "./helpers.js";
import { streetStrips } from "../public/js/world/plan/streetStrips.js";
import { planOf, tinyWorld, valleyWorld } from "./support/planFixture.js";
import { createShadeWindow } from "../public/js/view3d/scene/groundShade.js";
import { heightSampler } from "../public/js/view3d/scene/grassField.js";
import { groundExtent } from "../public/js/view3d/world.js";

const high = qualitySettings("high");
const biome = resolveBiome("temperate");
const world = tinyWorld();
const roads = () => ({ strips: roadStrips(squareRoute(), { lift: ROAD_LIFT.ridden }), style: roadStyle(biome), posts: null });
const rivers = (b = biome) => ({ strips: riverStrips(world.rivers), bridges: buildBridges(world.rivers, world.terrain, b), style: { ...b.river, color: b.river?.color ?? [0.22, 0.45, 0.6] } });
const options = (track) => ({ settings: high, uniforms: createSharedUniforms(), track });

test("textures are data textures, never a canvas", () => {
  const texture = asphaltTexture();
  assert.ok(texture.isDataTexture);
  assert.ok(texture.image.data instanceof Uint8Array);
  assert.equal(texture.wrapS, THREE.RepeatWrapping);
  assert.deepEqual(Array.from(asphaltTexture().image.data.slice(0, 64)), Array.from(texture.image.data.slice(0, 64)), "deterministic");
  texture.dispose();
});

test("the road is cut into chunks, markings drawn on top of the asphalt", () => {
  const tracker = createTracker();
  const layer = createRoadLayer(roads(), options(tracker.track));
  assert.ok(layer.object.children.length > 2, "several chunks");
  const meshes = layer.object.children;
  const surface = meshes.find((m) => m.name === "road-surface");
  const marks = meshes.find((m) => m.name === "road-marks");
  assert.ok(surface.receiveShadow && marks.material.polygonOffsetUnits < surface.material.polygonOffsetUnits);
  assert.ok(surface.material.map.isDataTexture);
  const quads = meshes.reduce((sum, m) => sum + m.geometry.index.count / 6, 0);
  assert.equal(quads, roads().strips.indices.length / 6, "every quad is in exactly one chunk");
  layer.dispose();
  assert.equal(tracker.live(), 0);
});

test("the road is drawn in area-sized pieces: one road-marks mesh per 500 m cell the marks touch, no triangle lost", () => {
  const CELL = 500;
  const route = new RouteGeometry({
    id: "long",
    name: "Long",
    lanes: 4,
    seed: 1,
    points: [[0, 0, 100], [1500, 0, 100], [1500, 1500, 110], [0, 1500, 110]],
    markers: [{ type: "start_finish", distance: 0 }],
  });
  const strips = roadStrips(route, { lift: ROAD_LIFT.ridden });
  const layer = createRoadLayer({ strips, style: roadStyle(biome), posts: null }, options(createTracker().track));
  const marked = new Set([ROAD_KIND.marking, ROAD_KIND.edge, ROAD_KIND.rut]);
  const cells = new Set();
  const surfaceCells = new Set();
  for (let q = 0; q < strips.kinds.length / 4; q += 1) {
    let x = 0;
    let z = 0;
    for (let k = 0; k < 4; k += 1) {
      x += strips.positions[(q * 4 + k) * 3] / 4;
      z += strips.positions[(q * 4 + k) * 3 + 2] / 4;
    }
    (marked.has(strips.kinds[q * 4]) ? cells : surfaceCells).add(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  }
  const meshes = layer.object.children;
  assert.ok(cells.size > 4, "the marks cover several cells");
  assert.equal(meshes.filter((m) => m.name === "road-marks").length, cells.size);
  assert.equal(meshes.filter((m) => m.name === "road-surface").length, surfaceCells.size);
  const triangles = meshes.reduce((sum, m) => sum + m.geometry.index.count / 3, 0);
  assert.equal(triangles, strips.indices.length / 3, "every triangle is drawn once");
  for (const mesh of meshes) assert.ok(mesh.geometry.boundingSphere.radius > 0, "culled by its sphere");
  layer.dispose();
});

test("the river is blended and after the opaque; ice is opaque", () => {
  const tracker = createTracker();
  const layer = createRiverLayer(rivers(), options(tracker.track));
  layer.setEnvironment(environmentAt(resolvePreset("day"), "summer"));
  const water = layer.object.getObjectByName("river-water");
  assert.ok(water.material.transparent && !water.material.depthWrite);
  assert.ok(layer.object.getObjectByName("river-bridges"));
  layer.update({ dt: 0.016, t: 1, camera: new THREE.PerspectiveCamera(), focus: [0, 0, 0] });
  layer.dispose();
  assert.equal(tracker.live(), 0);
  const winter = resolveBiome("winter");
  const frozen = createRiverLayer(rivers(winter), options(createTracker().track));
  assert.equal(frozen.object.getObjectByName("river-water").material.transparent, false);
  frozen.dispose();
});

test("the world scene draws roads and rivers and frees them", () => {
  const tracker = createTracker();
  const scene = createWorldScene({ roads: roads(), rivers: rivers(), season: "summer" }, { settings: high, track: tracker.track });
  scene.setEnvironment(environmentAt(resolvePreset("day"), "summer"));
  assert.ok(scene.scene.getObjectByName("roads") && scene.scene.getObjectByName("rivers"));
  scene.dispose();
  assert.equal(tracker.live(), 0);
});

// Town streets (new world, part 3)
const valley = (() => {
  let cached;
  return () => {
    if (!cached) {
      const w = valleyWorld();
      cached = { world: w, plan: planOf(w) };
    }
    return cached;
  };
})();
const quadsOfKind = (strips, kind) => {
  const list = [];
  for (let q = 0; q < strips.kinds.length / 4; q += 1) {
    if (strips.kinds[q * 4] !== kind) continue;
    const corners = [0, 1, 2, 3].map((k) => Array.from(strips.positions.subarray((q * 4 + k) * 3, (q * 4 + k) * 3 + 3)));
    list.push({ corners, mid: [0, 1, 2].map((a) => corners.reduce((s, c) => s + c[a], 0) / 4) });
  }
  return list;
};
const distToLine = (points, [x, z]) => {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [ax, az] = points[i];
    const [dx, dz] = [points[i + 1][0] - ax, points[i + 1][1] - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};

/** The near ground mesh's grid (16 m cells from the extent's corner) and its height where drawn, by `heightSampler`. */
const drawnGround = (terrain) => {
  const { bounds } = groundExtent(terrain);
  const cell = 16;
  const at = (x, z) => {
    const [i, j] = [Math.floor((x - bounds.x0) / cell), Math.floor((z - bounds.z0) / cell)];
    const [x0, z0] = [bounds.x0 + i * cell, bounds.z0 + j * cell];
    const heights = Float32Array.from([[0, 0], [1, 0], [0, 1], [1, 1]], ([a, b]) => terrain.height(x0 + a * cell, z0 + b * cell));
    return heightSampler({ x0, z0, cell, columns: 2, rows: 2, heights })(x, z);
  };
  return { grid: { x0: bounds.x0, z0: bounds.z0, cell }, at };
};
/** Quads of `kind` whose face points up (the walking surface), or sideways (kerb faces). */
const upward = (q) => {
  const [a, b, c] = q.corners;
  const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  return Math.abs(n[1]) / Math.hypot(...n) > 0.7;
};

test("a town street sits a few centimetres over the terrain and the drawn ground, whichever is higher", () => {
  const { world, plan } = valley();
  const drawn = drawnGround(world.terrain);
  const strips = streetStrips(plan.settlements, world.terrain, { ground: drawn.grid });
  assert.ok(strips.kinds.length > 0);
  assert.ok(quadsOfKind(strips, ROAD_KIND.asphalt).length > 0, "streets are laid in asphalt");
  for (const q of quadsOfKind(strips, ROAD_KIND.asphalt)) {
    for (const [x, y, z] of q.corners) {
      const lift = y - Math.max(world.terrain.height(x, z), drawn.at(x, z));
      assert.ok(lift > 0.01 && lift < 0.12, `lift ${lift}`);
    }
  }
});

test("a pavement's kerb stands a steady height over the street, and its back edge over the drawn ground", () => {
  const { world, plan } = valley();
  const drawn = drawnGround(world.terrain);
  // Squares left out: they are paved higher, as one surface.
  // The main street's pavements go by the road's height: the next test.
  const strips = streetStrips(plan.settlements.map((each) => ({ ...each, square: null, streets: each.streets.map((s) => (s.existing ? { ...s, route: undefined } : s)) })), world.terrain, { ground: drawn.grid });
  const tops = quadsOfKind(strips, ROAD_KIND.pavement).filter(upward);
  assert.ok(tops.length > 0);
  for (const { corners } of tops) {
    // Corners 0 and 3 lie on one edge, 1 and 2 on the other: one is the kerb, the other the back edge.
    const kerb = (c) => c[1] - world.terrain.height(c[0], c[2]);
    // Side streets follow the higher of the terrain and the visible ground mesh.
    const isKerb = (edge) => edge.every(([x, y, z]) => Math.abs(y - Math.max(world.terrain.height(x, z), drawn.at(x, z)) - 0.18) < 0.01);
    const isBack = (edge) => edge.every((c) => c[1] - drawn.at(c[0], c[2]) > 0.05 && kerb(c) > 0.05);
    const [edgeA, edgeB] = [[corners[0], corners[3]], [corners[1], corners[2]]];
    assert.ok((isKerb(edgeA) && isBack(edgeB)) || (isKerb(edgeB) && isBack(edgeA)), `kerb ${[...edgeA, ...edgeB].map(kerb)} over the drawn ground ${[...edgeA, ...edgeB].map((c) => c[1] - drawn.at(c[0], c[2]))}`);
  }
});

test("a main street's kerb stands a step over its road, all along it", () => {
  const { world, plan } = valley();
  const drawn = drawnGround(world.terrain);
  let checked = 0;
  for (const settlement of plan.settlements) {
    const main = settlement.streets.find((s) => s.existing);
    if (!main) continue;
    const strips = streetStrips([{ ...settlement, square: null, streets: [main] }], world.terrain, { ground: drawn.grid });
    const inner = roadHalfWidth(main.route.lanes) + VERGE;
    const beside = Array.from({ length: Math.ceil(main.to - main.from) }, (_, i) => ({ ...main.route.positionAt(main.from + i), elevation: main.route.elevationAt(main.from + i) }));
    for (const { corners } of quadsOfKind(strips, ROAD_KIND.pavement).filter(upward)) {
      for (const [x, y, z] of corners) {
        if (distToLine(main.points, [x, z]) > inner + 0.05) continue;
        const road = beside.reduce((best, at) => (Math.hypot(at.x - x, -at.y - z) < Math.hypot(best.x - x, -best.y - z) ? at : best)).elevation;
        assert.ok(y - road > 0.05 && y - road < 0.3, `kerb ${(y - road).toFixed(2)} m over the road`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 50);
});

test("a pavement has kerb faces down into the ground along both edges", () => {
  const { world, plan } = valley();
  const drawn = drawnGround(world.terrain);
  const strips = streetStrips(plan.settlements, world.terrain, { ground: drawn.grid });
  const pavement = quadsOfKind(strips, ROAD_KIND.pavement);
  const faces = pavement.filter((q) => !upward(q));
  const tops = pavement.filter(upward).length;
  assert.ok(faces.length >= tops * 1.5, `${faces.length} kerb faces for ${tops} pavement quads`);
  for (const { corners } of faces) {
    const low = Math.min(...corners.map((c) => c[1] - Math.min(world.terrain.height(c[0], c[2]), drawn.at(c[0], c[2]))));
    assert.ok(low < 0, `a kerb face reaches into the ground (${low})`);
  }
});

test("the main street gets pavements but no second asphalt", () => {
  const { world, plan } = valley();
  const strips = streetStrips(plan.settlements, world.terrain, {});
  let checked = 0;
  for (const settlement of plan.settlements) {
    const main = settlement.streets.find((s) => s.existing);
    if (!main) continue;
    const inner = roadHalfWidth(main.route.lanes) + VERGE;
    for (const { corners, mid } of quadsOfKind(strips, ROAD_KIND.pavement)) {
      const near = distToLine(main.points, [mid[0], mid[2]]);
      if (near > inner + 6) continue;
      checked += 1;
      for (const c of corners) assert.ok(distToLine(main.points, [c[0], c[2]]) > inner - 0.3, `pavement stays off the road ${distToLine(main.points, [c[0], c[2]])} ${inner}`);
    }
    for (const { mid } of quadsOfKind(strips, ROAD_KIND.asphalt)) {
      if (distToLine(main.points, [mid[0], mid[2]]) < 20) assert.ok(distToLine(main.points, [mid[0], mid[2]]) >= roadHalfWidth(main.route.lanes) - 0.1, "no asphalt over the road");
    }
  }
  assert.ok(checked > 0, "the main street has pavements");
});

test("a farm's drive is gravel and the square is paved", () => {
  const { world, plan } = valley();
  const none = streetStrips(plan.settlements, world.terrain, {});
  const withFarms = streetStrips(plan.settlements, world.terrain, { farms: plan.farms });
  assert.ok(plan.farms.length > 0);
  assert.ok(quadsOfKind(withFarms, ROAD_KIND.verge).length > 0);
  assert.equal(quadsOfKind(none, ROAD_KIND.verge).length, 0);
  assert.ok(plan.settlements.some((s) => s.square), "a town has a square");
  assert.ok(quadsOfKind(none, ROAD_KIND.pavement).length > 0);
});

test("the pavement kind has its own colour", () => {
  const colors = kindColors(roadStyle(biome));
  const pavement = colors[ROAD_KIND.pavement];
  assert.equal(pavement.length, 3);
  for (const other of [ROAD_KIND.asphalt, ROAD_KIND.verge]) assert.notDeepEqual(pavement, colors[other]);
});

test("lane markings are drawn only within the level's reach, the asphalt at any distance", () => {
  const low = qualitySettings("low");
  const layer = createRoadLayer(roads(), { ...options(createTracker().track), settings: low });
  const camera = new THREE.PerspectiveCamera();
  const at = (x, z) => {
    camera.position.set(x, 30, z);
    layer.update({ dt: 0.016, t: 1, camera, focus: [x, 0, z] });
  };
  const shown = (name) => layer.object.children.filter((mesh) => mesh.name === name && mesh.visible).length;
  at(0, 0);
  assert.ok(shown("road-marks") > 0, "markings near the camera");
  at(low.roadDetail.marks * 20, 0);
  assert.equal(shown("road-marks"), 0, "none far away (sub-pixel there, a draw call each)");
  assert.ok(shown("road-surface") > 0, "the asphalt stays");
  layer.setQuality(qualitySettings("ultra"));
  at(0, 0);
  assert.ok(shown("road-marks") > 0);
  layer.dispose();
});

test("every level reaches farther with road detail than the one below", () => {
  const reach = ["low", "medium", "high", "ultra"].map((level) => qualitySettings(level).roadDetail);
  for (let i = 1; i < reach.length; i += 1) assert.ok(reach[i].marks > reach[i - 1].marks && reach[i].posts > reach[i - 1].posts);
});

test("with the ground's shade the road is darkened under the verge's crowns", () => {
  const shade = createShadeWindow([[0, 0, 4, 0.4]]);
  const layer = createRoadLayer(roads(), { ...options(createTracker().track), shade });
  for (const name of ["road-surface", "road-marks"]) {
    const mesh = layer.object.children.find((child) => child.name === name);
    assert.ok(mesh.material.userData.hooks.some((hook) => hook.key === "groundShade"), name);
  }
});

test("the plain ground trial lights the road by Lambert, without cloud shadows", () => {
  const layer = createRoadLayer(roads(), { ...options(createTracker().track), settings: { ...qualitySettings("low"), groundClouds: false, groundLambert: true } });
  const surface = layer.object.children.find((child) => child.name === "road-surface");
  assert.equal(surface.material.type, "MeshLambertMaterial");
  assert.ok(!surface.material.userData.hooks.some((hook) => hook.key === "cloud"));
});

test("the asphalt tile has no large dark blotches when seen from a distance", () => {
  const texture = asphaltTexture();
  const { data, width } = texture.image;
  const means = [];
  for (let y = 0; y < width; y += 16) {
    for (let x = 0; x < width; x += 16) {
      let sum = 0;
      for (let j = y; j < y + 16; j++) {
        for (let i = x; i < x + 16; i++) sum += data[4 * (j * width + i)];
      }
      means.push(sum / 256);
    }
  }
  texture.dispose();
  const spread = Math.max(...means) - Math.min(...means);
  assert.ok(spread < 20, `block brightness varies by ${spread}`);
});

test("in winter the road separates the white edge paint from the darker tracks", () => {
  const { surface, edge, rut } = roadStyle(resolveBiome("winter"));
  assert.ok(surface.every((v, i) => edge[i] > v * 1.8 && v > rut.color[i] * 1.2));
});

test("town pavements have their own tiled surface and stay visible beyond marking range", () => {
  const { world, plan } = valley();
  const layer = createRoadLayer({ ...roads(), strips: streetStrips(plan.settlements, world.terrain) }, options(createTracker().track));
  const paving = layer.object.getObjectByName("pavement");
  const asphalt = layer.object.getObjectByName("road-surface");
  assert.ok(paving?.material.map.isDataTexture);
  assert.notEqual(paving.material.map, asphalt.material.map);
  layer.setEnvironment({ wetness: 1 });
  assert.equal(paving.material.roughness, asphalt.material.roughness);
  layer.update({ camera: { position: { x: 90000, y: 0, z: 0 } } });
  assert.ok(paving.visible);
  layer.dispose();
});

test("side streets follow a terrain ridge across the width of the street", () => {
  const town = { streets: [{ points: [[0, 0], [20, 0]], width: 6 }], pavement: 2 };
  const terrain = { height: (x, z) => -Math.abs(z) * 0.15 };
  const streets = streetStrips([town], terrain);
  for (const { mid } of quadsOfKind(streets, ROAD_KIND.asphalt)) {
    assert.ok(mid[1] > terrain.height(mid[0], mid[2]));
  }
});
