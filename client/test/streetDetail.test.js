import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "../public/js/three.js";
import { fitHouse, grownHouse } from "../public/js/view3d/assets/buildings/cinematic/kit.js";
import { edgeParts, yardPath } from "../public/js/view3d/assets/buildings/cinematic/yard.js";
import { createNightLights } from "../public/js/view3d/scene/nightLights.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { ROAD_KIND, roadStrips } from "../public/js/world/plan/roadStrips.js";
import { streetStrips } from "../public/js/world/plan/streetStrips.js";
import { squareRoute } from "./helpers.js";

const fit = fitHouse("cottage", { width: 13, depth: 12 }, 23);
test("each window is consistently lit or dark across all six vertices", () => {
  const lighting = () => grownHouse("cottage", fit).near.find((p) => p.geometry.attributes.roomLight).geometry.attributes.roomLight.array;
  const values = lighting();
  assert.ok(values.some((v) => v > 0) && values.includes(0));
  for (let i = 0; i < values.length; i++) assert.equal(values[i], values[i - i % 6]);
  assert.deepEqual(values, lighting());
});

test("the distant shell follows the fitted walls and chimney heights", () => {
  const { plan } = grownHouse("cottage", fit);
  const points = fit.shell.attributes.position;
  const vertices = Array.from({ length: points.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(points, i));
  for (const w of plan.walls) {
    const top = w.P(0, w.top(0));
    assert.ok(vertices.some((v) => v.distanceTo(top) < 0.001));
  }
  for (const chimney of plan.chimneys) assert.ok(vertices.some((v) => Math.abs(v.y - chimney.top) < 0.001));
});

test("a paved drive keeps its world width at a small house", () => {
  const path = yardPath({ door: { x: 0, z: 1, nx: 0 }, reach: 7, scale: 0.7, ground: () => 0, width: 2.4 });
  path.computeBoundingBox();
  assert.ok(Math.abs(path.boundingBox.max.x * 0.7 - 1.2) < 0.01);
});

test("a planted front edge leaves the full driveway open", () => {
  const edge = edgeParts({ width: 12, depth: 14, front: "fence", side: "open", gate: 0, ground: () => 0, driveWidth: 2.4, planted: true });
  const p = edge.attributes.position;
  assert.ok(Array.from({ length: p.count }, (_, i) => p.getZ(i)).some((z) => z > 7.2));
  for (let i = 0; i < p.count; i++) assert.ok(Math.abs(p.getX(i)) >= 1.2);
});

const town = { pavement: 2, frame: { u: [1, 0], v: [0, 1] }, streets: [
  { width: 6, points: [[-30, 0], [30, 0]] }, { width: 6, points: [[0, -30], [0, 30]] },
], junctions: [{ x: 0, z: 0 }] };
const strips = streetStrips([town], { height: () => 0 });
test("crosswalk paint stays on asphalt outside the intersection", () => {
  const paint = [...strips.kinds.keys()].filter((i) => strips.kinds[i] === ROAD_KIND.marking);
  assert.ok(paint.length >= 16);
  for (const i of paint) {
    const x = Math.abs(strips.positions[i * 3]), z = Math.abs(strips.positions[i * 3 + 2]);
    assert.ok(Math.min(x, z) < 3 && Math.max(x, z) > 4);
  }
});
test("local junction kerbs turn through a rounded corner", () => {
  assert.ok(strips.kinds.some((k, i) => {
    const x = strips.positions[3 * i], z = strips.positions[3 * i + 2];
    return k === ROAD_KIND.pavement && x > 3 && x < 4 && z > 3 && z < 4;
  }));
});
for (const [kind, label] of [[ROAD_KIND.marking, "faded paint"], [ROAD_KIND.asphalt, "resurfaced patches"]]) {
  test(label + " vary along a road and repeat on reload", () => {
    const road = roadStrips(squareRoute());
    const shades = road.shades.filter((_, i) => road.kinds[i] === kind);
    assert.ok(Math.min(...shades) < 0.93 && Math.max(...shades) > 0.96);
    assert.deepEqual(road.shades, roadStrips(squareRoute()).shades);
  });
}
test("a lamp pool climbs the hill instead of cutting through it", () => {
  const near = { x0: -10, z0: -10, cell: 20, rows: 2, columns: 2, heights: [-1, 1, -1, 1] };
  const layer = createNightLights({ settlements: [{ lamps: [{ x: 1.65, z: 0 }] }] }, { settings: { lampLights: 0 }, track: createTracker().track, ground: { near } });
  const p = layer.object.getObjectByName("lamp-pools").geometry.attributes.position;
  for (let i = 0; i < p.count; i++) assert.ok(Math.abs(p.getY(i) - p.getX(i) / 10 - 0.12) < 0.001);
  layer.dispose();
});
