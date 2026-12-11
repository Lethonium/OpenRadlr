/** `yardParts`: a grown house's path to its door and its front edge at the street. */
import assert from "node:assert/strict";
import test from "node:test";
import { yardParts, PATH_WIDTH } from "../public/js/view3d/assets/buildings/cinematic/yard.js";

/** A house whose front wall is at z = 4 and door at x = 1, on a plot 10 m wide whose street edge is 1.5 m out. */
const base = { door: { x: 1, z: 4 }, front: 4, edge: 5.5, reach: 8.5, across: [-5, 5], ground: () => 0, scale: 1 };
const boxOf = (geometry) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox;
};

test("a path runs from the door straight out to the pavement, 1.2 m wide", () => {
  const { path } = yardParts({ ...base, kind: "open" });
  const box = boxOf(path);
  assert.ok(Math.abs(box.min.z - 4) < 0.05 && Math.abs(box.max.z - 8.5) < 0.05, `${box.min.z} ${box.max.z}`);
  assert.ok(Math.abs(box.max.x - box.min.x - PATH_WIDTH) < 0.01 && Math.abs((box.max.x + box.min.x) / 2 - 1) < 0.01);
  assert.equal(PATH_WIDTH, 1.2);
});

test("a path follows the ground down from the door, and is closed below", () => {
  const { path } = yardParts({ ...base, kind: "open", ground: (_x, z) => -(z - 4) * 0.2 });
  const box = boxOf(path);
  assert.ok(box.max.y > 0 && box.max.y < 0.1, `top at the door ${box.max.y}`);
  assert.ok(box.min.y < -0.9 - 0.1, `reaches below the ground at the pavement ${box.min.y}`);
});

test("an open plot has no edge; a fence, hedge or wall runs along the street edge round a gap at the path", () => {
  assert.equal(yardParts({ ...base, kind: "open" }).edge, null);
  for (const kind of ["fence", "hedge", "wall"]) {
    const { edge } = yardParts({ ...base, kind });
    const box = boxOf(edge);
    assert.ok(box.min.x >= -5.01 && box.max.x <= 5.01, kind);
    assert.ok(box.max.z <= 5.5 + 1e-6 && box.min.z >= 5.5 - 0.7, `${kind} just inside the street edge ${box.min.z} ${box.max.z}`);
    // Nothing of the edge stands in the gate: the path's width round the door's line.
    const p = edge.getAttribute("position");
    for (let i = 0; i < p.count; i += 1) assert.ok(Math.abs(p.getX(i) - 1) >= PATH_WIDTH / 2 + 0.2 - 1e-6 || p.getY(i) < 0, `${kind} in the gate at x ${p.getX(i)}`);
  }
});

test("a hedge stands taller than a wall, a wall than a fence's rails are thick", () => {
  const height = (kind) => boxOf(yardParts({ ...base, kind }).edge).max.y;
  assert.ok(height("hedge") > height("wall") && height("wall") > 0.4 && height("fence") > 0.6);
});

test("a grown house gets its path to the pavement, and its edge unless its plot is open", async () => {
  const { withYard } = await import("../public/js/view3d/scene/settlementLayer.js");
  const { fitHouse, grownHouse } = await import("../public/js/view3d/assets/buildings/cinematic/kit.js");
  const { FRONT_GAP } = await import("../public/js/world/plan/settlements/plan.js");
  const plot = { x: 0, z: 0, facing: [0, 1], width: 10, depth: 12, yaw: Math.PI };
  const fit = fitHouse("cottage", { width: plot.width, depth: plot.depth - FRONT_GAP }, 5);
  const yard = (kind) => withYard(grownHouse("cottage", fit), { plot, fit, at: { x: 0, y: 3, z: 0, yaw: 0, scale: fit.scale }, floor: 3, heightOf: () => 3, garden: 2, kind, seed: 1 }, (r) => r);
  const bare = grownHouse("cottage", fit).near.length;
  assert.equal(yard("open").near.length, bare + 1, "a path");
  assert.equal(yard("hedge").near.length, bare + 2, "a path and a hedge");
  const path = yard("open").near.at(-1).geometry;
  path.computeBoundingBox();
  assert.ok(Math.abs(path.boundingBox.max.z - (fit.box.z1 + (FRONT_GAP + 2) / fit.scale)) < 0.05, `the path reaches the pavement ${path.boundingBox.max.z}`);
});
