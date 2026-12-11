import { test } from "node:test";
import assert from "node:assert/strict";

import { clearOfHouses, fitTreesToPlots, grownRoadside, splitByRoad, thinTrees } from "../public/js/view3d/scene/houseClearance.js";
import { setCinematicPlants } from "../public/js/view3d/assets/nature/cinematic/kit.js";

// One 10 × 10 m plot at the origin, its street to the north (facing −z).
const plots = [{ x: 0, z: 0, width: 10, depth: 10, facing: [0, -1] }];
const tree = (x, size = 1) => [x, 0, 0, 0, size];

test("a tree with room for its crown keeps its size", () => {
  assert.deepEqual([...fitTreesToPlots(Float32Array.from(tree(20)), plots, 4)], tree(20));
});

test("a tree whose crown would reach the plot shrinks to fit the gap", () => {
  // Trunk 3 m from the plot's edge, crown 4 m × size 1: shrunk to 3/4.
  const [x, , , , size] = fitTreesToPlots(Float32Array.from(tree(8)), plots, 4);
  assert.equal(x, 8);
  assert.equal(size, 0.75);
});

test("a tree too close to fit even small is dropped", () => {
  assert.equal(fitTreesToPlots(Float32Array.from([...tree(6), ...tree(30)]), plots, 4).length, 5);
});

test("plants without a crown (bushes, rocks) are left as they are", () => {
  assert.deepEqual([...fitTreesToPlots(Float32Array.from(tree(6)), plots, null)], tree(6));
});

test("the plot's turn counts: its width runs along the street", () => {
  // Facing +x: the 4 m wide frontage runs along z, the 20 m depth along x.
  const turned = [{ x: 0, z: 0, width: 4, depth: 20, facing: [1, 0] }];
  assert.equal(fitTreesToPlots(Float32Array.from([0, 0, 7, 0, 1]), turned, 4)[4], 1);
  assert.equal(fitTreesToPlots(Float32Array.from([7, 0, 0, 0, 1]), turned, 4).length, 0);
});

test("only the grown trees are fitted round the village houses", () => {
  const plan = { settlements: [{ plots }] };
  const trees = { almond: Float32Array.from(tree(6)) };
  assert.equal(clearOfHouses(trees, plan), trees);
  setCinematicPlants(true);
  assert.equal(clearOfHouses(trees, plan).almond.length, 0);
  setCinematicPlants(false);
});

test("thinning keeps about the share asked for, the same trees every time", () => {
  const many = Float32Array.from({ length: 1000 * 5 }, (_, i) => (i % 5 === 0 ? i * 1.7 : i % 5 === 2 ? i * 0.3 : 1));
  const kept = thinTrees(many, 0.5);
  assert.ok(Math.abs(kept.length / 5 - 500) < 60);
  assert.deepEqual([...thinTrees(many, 0.5)], [...kept]);
  assert.equal(thinTrees(many, 1), many);
});

test("trees near a road are the front row, the others stand behind", () => {
  // A 100 × 100 m mask in 4 m cells with a road along x = 0…4.
  const columns = 25, rows = 25;
  const data = new Uint8Array(columns * rows);
  for (let j = 0; j < rows; j += 1) data[j * columns] = 1;
  const masks = { cell: 4, x0: 0, z0: 0, columns, rows, data };
  const { front, back } = splitByRoad(Float32Array.from([...tree(20), ...tree(60)].map((v, i) => (i % 5 === 2 ? 50 : v))), masks, 25);
  assert.deepEqual([front[0], back[0]], [20, 60]);
  assert.equal(front.length + back.length, 10);
});

test("the roadside's 3D trees and their pictures are the same fitted list (no picture of a dropped tree)", () => {
  const plan = { settlements: [{ plots }], roadside: { almond: Float32Array.from([...tree(6), ...tree(30)]) } };
  setCinematicPlants(true);
  const first = grownRoadside(plan);
  assert.equal(first.almond.length, 5);
  assert.equal(grownRoadside(plan), first);
  setCinematicPlants(false);
  assert.equal(grownRoadside(plan), plan.roadside);
});
