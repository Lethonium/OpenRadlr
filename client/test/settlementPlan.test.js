/** `planSettlements`: map towns and route-file villages as data, stamped on the built mask. */
import assert from "node:assert/strict";
import test from "node:test";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { RIVER } from "../public/js/world/rivers.js";
import { VERGE, terrainModel, waterLevel, roadHalfWidth } from "../public/js/world/roads.js";
import { groundExtent } from "../public/js/view3d/world.js";
import { MASK, buildMasks, maskAt, roadGapAt } from "../public/js/world/plan/masks.js";
import { SETTLEMENT_STYLE } from "../public/js/world/plan/settlements/styles.js";
import { FRONT_GAP, doorGround, gardenOf, lowestGround, planSettlements } from "../public/js/world/plan/settlements/plan.js";
import { tinyWorld } from "./support/planFixture.js";
import { bakeGrassClear, grassClearAt } from "../public/js/view3d/scene/grassField.js";

let cachedTiny;
const tiny = () => (cachedTiny ??= tinyWorld());

/** `planSettlements` on a fixture world with fresh masks. */
function plan(world, settlements, routes = []) {
  const masks = buildMasks({ roads: world.roads, rivers: world.rivers, bounds: world.bounds });
  const water = waterLevel(world.roads);
  const result = planSettlements({ settlements, routes, terrain: world.terrain, roads: world.roads, regions: world.regions, seed: world.seed, masks, water });
  return { result, masks, water };
}

const riverPoint = (world) => {
  const points = world.rivers[0].points;
  const p = points[Math.floor(points.length / 2)];
  return [p.x, p.z];
};

test("every settlement's plots, streets and square are stamped built", () => {
  const world = tiny();
  const { result, masks } = plan(world, [{ id: "a", kind: "town", center: [150, 300], radius: 300, seed: 11 }]);
  const [town] = result;
  assert.ok(town.plots.length > 5, `plots ${town.plots.length}`);
  for (const p of town.plots) assert.equal(maskAt(masks, p.x, p.z), MASK.built);
  for (const street of town.streets.filter((s) => !s.existing)) {
    for (const [x, z] of street.points) assert.notEqual(maskAt(masks, x, z), MASK.free, `street ${street.id} at ${x},${z}`);
  }
  if (town.square) assert.equal(maskAt(masks, town.square.center[0], town.square.center[1]), MASK.built);
});

test("no plot lies within a road's half width plus pavement, in a river, or below water + 2", () => {
  const world = tiny();
  const center = riverPoint(world);
  const { result, water } = plan(world, [{ id: "river-town", kind: "town", center, radius: 300, seed: 3 }]);
  const [town] = result;
  assert.ok(town.plots.length > 3, `plots ${town.plots.length}`);
  for (const p of town.plots) {
    const reach = Math.hypot(p.width, p.depth) / 2;
    assert.ok(world.terrain.riverDistance(p.x, p.z) > RIVER.halfWidth, `plot ${p.x},${p.z} is in the river`);
    assert.ok(world.terrain.height(p.x, p.z) >= water + 2, `plot ${p.x},${p.z} is below water`);
    const near = world.roads.nearest(p.x, p.z, 3);
    if (near) assert.ok(near.distance > roadHalfWidth(near.sample.route.lanes) + SETTLEMENT_STYLE.town.pavement, `plot ${p.x},${p.z} is on the road (reach ${reach})`);
  }
});

test("a town founds each house on its lowest ground", () => {
  const world = tiny();
  const { result } = plan(world, [{ id: "a", kind: "town", center: [150, 300], radius: 300, seed: 11 }]);
  const [town] = result;
  assert.equal(town.ground.length, town.plots.length);
  town.plots.forEach((p, i) => assert.ok(town.ground[i] <= world.terrain.height(p.x, p.z) + 1e-4, `plot ${i}`));
});

/** A 3 km straight road with a village zone from 1000 to 1400. */
function zoneWorld() {
  const route = new RouteGeometry({ id: "zr", name: "Zone", lanes: 2, seed: 5, closed: false, markers: [], zones: [{ type: "village", from: 1000, to: 1400 }], points: [[0, 0, 30], [3000, 0, 30]] });
  const terrain = terrainModel(route);
  return { route, terrain, roads: terrain.index, rivers: [], regions: [], seed: terrain.seed, bounds: groundExtent(terrain).bounds };
}

test("a route-file village becomes a settlement on its stretch", () => {
  const world = zoneWorld();
  const { result } = plan(world, [], [world.route]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "zr:village:0");
  assert.equal(result[0].kind, "village");
  assert.ok(Math.abs(result[0].center[0] - 1200) < 5, `centre ${result[0].center}`);
  assert.equal(result[0].radius, 250);
});

test("a zone village inside a map town is dropped", () => {
  const world = zoneWorld();
  const { result } = plan(world, [{ id: "map-town", kind: "town", center: [1200, 20], radius: 300, seed: 9 }], [world.route]);
  assert.deepEqual(result.map((s) => s.id), ["map-town"]);
});

test("no grass grows on the main street's pavements, and the grass line is their outer edge", () => {
  const world = zoneWorld();
  const { result, masks } = plan(world, [], [world.route]);
  const [village] = result;
  const main = village.streets.find((s) => s.existing);
  assert.ok(main, "the village has a main street on the road");
  const inner = roadHalfWidth(main.route?.lanes ?? 4) + VERGE;
  const outer = inner + (main.pavement ?? village.pavement);
  const clear = bakeGrassClear(masks);
  // The road runs along x at z = 0; sample the middle of the village, between plots.
  for (const x of [1150, 1200, 1250]) {
    for (const side of [-1, 1]) {
      for (const across of [inner + 0.3, (inner + outer) / 2, outer - 0.3]) assert.equal(grassClearAt(clear, x, side * across), 0, `pavement at ${x}, ${side * across}`);
      // The grass line is the pavement's outer edge: a cell's middle reads its distance from there.
      const [ci, cj] = [Math.floor((x - masks.x0) / masks.cell), Math.floor((side * (outer + 2) - masks.z0) / masks.cell)];
      // At the cross street the pavement continues past the main street's edge.
      if (x === 1200) {
        assert.ok(roadGapAt(masks, ci, cj) < 0, "the side street stays clear on both sides");
        continue;
      }
      const middle = Math.abs(masks.z0 + (cj + 0.5) * masks.cell);
      assert.ok(Math.abs(roadGapAt(masks, ci, cj) - (middle - outer)) < 0.2, `grass line at ${x}, side ${side}`);
    }
  }
});

test("a town takes its region's house style", () => {
  const world = tiny();
  const { result } = plan(world, [
    { id: "olive-town", kind: "village", center: world.centers.olives, radius: 150, seed: 4 },
    { id: "meadow-town", kind: "village", center: world.centers.meadow, radius: 150, seed: 5 },
  ]);
  assert.equal(result[0].houses, "whitewashed");
  assert.equal(result[1].houses, "cottage");
});


/** A plot facing +z (its street), 8 m wide and 10 m deep, on ground that changes height `rise` m from front to back. */
const slopePlot = { x: 0, z: 0, facing: [0, 1], width: 8, depth: 10 };
const slope = (rise) => ({ height: (_x, z) => ((5 - z) / 10) * rise });

test("a house's door stands on the ground at its front, and its plinth reaches the lowest corner", () => {
  const terrain = slope(2);
  assert.ok(Math.abs(doorGround(terrain, slopePlot) - terrain.height(0, 5 - FRONT_GAP)) < 1e-9);
  assert.ok(Math.abs(lowestGround(terrain, slopePlot) - 0) < 1e-9);
});

test("on a plot facing downhill the door is the front's ground and the back is the lowest", () => {
  const terrain = slope(-2);
  assert.ok(Math.abs(doorGround(terrain, slopePlot) - terrain.height(0, 5 - FRONT_GAP)) < 1e-9);
  assert.ok(Math.abs(lowestGround(terrain, slopePlot) - -2) < 1e-9);
});

test("every settlement carries a door height per plot", () => {
  const world = zoneWorld();
  const { result } = plan(world, [], [world.route]);
  const [village] = result;
  assert.equal(village.door.length, village.plots.length);
  village.plots.forEach((p, i) => assert.ok(village.door[i] >= village.ground[i] - 1e-4, `plot ${i}`));
});

test("a front garden is lawn from the plot out to the pavement, so a long path stays clear of grass", () => {
  const world = zoneWorld();
  const { result, masks } = plan(world, [], [world.route]);
  const [village] = result;
  let checked = 0;
  village.plots.forEach((plot) => {
    const garden = gardenOf(village, plot);
    if (garden < 3) return;
    checked += 1;
    const out = plot.depth / 2 + garden / 2;
    assert.equal(maskAt(masks, plot.x + plot.facing[0] * out, plot.z + plot.facing[1] * out), MASK.built, `garden of the plot at ${plot.x}, ${plot.z}`);
  });
  assert.ok(checked > 0, "some garden is deep");
});
