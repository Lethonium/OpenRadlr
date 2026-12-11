/** `yardPath` and `edgeParts`: a grown house's path to its door, and its plot's edges. */
import assert from "node:assert/strict";
import test from "node:test";
import { PATH_WIDTH, edgeParts, yardPath } from "../public/js/view3d/assets/buildings/cinematic/yard.js";

const flat = () => 0;
const boxOf = (geometry) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox;
};

test("a path runs from a front door straight out to the pavement, 1.2 m wide", () => {
  const box = boxOf(yardPath({ door: { x: 1, z: 4, nx: 0, nz: 1 }, reach: 8.5, ground: flat }));
  assert.ok(Math.abs(box.min.z - 4) < 0.05 && Math.abs(box.max.z - 8.5) < 0.05, `${box.min.z} ${box.max.z}`);
  assert.ok(Math.abs(box.max.x - box.min.x - PATH_WIDTH) < 0.01 && Math.abs((box.max.x + box.min.x) / 2 - 1) < 0.01);
  assert.equal(PATH_WIDTH, 1.2);
});

test("a path follows the ground down from the door, and is closed below", () => {
  const box = boxOf(yardPath({ door: { x: 1, z: 4, nx: 0, nz: 1 }, reach: 8.5, ground: (_x, z) => -(z - 4) * 0.2 }));
  assert.ok(box.max.y > 0 && box.max.y < 0.1, `top at the door ${box.max.y}`);
  assert.ok(box.min.y < -1, `reaches below the ground at the pavement ${box.min.y}`);
});

test("a side door's path leaves the door sideways, then runs along the house out to the pavement", () => {
  const path = yardPath({ door: { x: 4, z: -1, nx: 1, nz: 0 }, reach: 8, ground: flat });
  const box = boxOf(path);
  assert.ok(box.min.x >= 4 - 0.05 && box.max.x > 4 + 1.2, `out from the wall ${box.min.x} ${box.max.x}`);
  assert.ok(box.min.z < -1 + 0.7 && Math.abs(box.max.z - 8) < 0.05, `along the side to the pavement ${box.min.z} ${box.max.z}`);
  return path;
});

const plot = { width: 10, depth: 12 };
test("an open plot with no side edge has no edge", () => {
  assert.equal(edgeParts({ ...plot, front: "open", side: "open", sideOn: 1, gate: 0, ground: flat }), null);
});

test("a front edge runs along the plot's street edge, round a gate at the path", () => {
  for (const kind of ["fence", "hedge", "wall"]) {
    const edge = edgeParts({ ...plot, front: kind, side: "open", sideOn: 1, gate: 1, ground: flat });
    const box = boxOf(edge);
    assert.ok(box.min.x >= -5.01 && box.max.x <= 5.01, kind);
    assert.ok(box.max.z <= 6 + 1e-6 && box.min.z >= 6 - 0.7, `${kind} just inside the street edge ${box.min.z} ${box.max.z}`);
    const p = edge.getAttribute("position");
    for (let i = 0; i < p.count; i += 1) assert.ok(Math.abs(p.getX(i) - 1) >= PATH_WIDTH / 2 + 0.2 - 1e-6, `${kind} in the gate at x ${p.getX(i)}`);
  }
});

test("a side edge runs along one side of the plot, from its back to its street edge", () => {
  const box = boxOf(edgeParts({ ...plot, front: "open", side: "hedge", sideOn: -1, gate: 1, ground: flat }));
  assert.ok(box.min.x >= -5.01 && box.max.x <= -5 + 0.7, `on the -x side ${box.min.x} ${box.max.x}`);
  assert.ok(box.min.z <= -6 + 0.1 && box.max.z >= 6 - 0.1, `back to front ${box.min.z} ${box.max.z}`);
});

test("a hedge stands taller than a wall, a fence about waist high", () => {
  const height = (kind) => boxOf(edgeParts({ ...plot, front: kind, side: "open", sideOn: 1, gate: 0, ground: flat })).max.y;
  assert.ok(height("hedge") > height("wall") && height("wall") > 0.4 && height("fence") > 0.6);
});

test("a turned grown house keeps its path, and its plot's edges stay square to the street", async () => {
  const { withYard } = await import("../public/js/view3d/scene/settlementLayer.js");
  const { fitHouse, grownHouse } = await import("../public/js/view3d/assets/buildings/cinematic/kit.js");
  const { FRONT_GAP } = await import("../public/js/world/plan/settlements/plan.js");
  const street = { x: 0, z: 0, facing: [0, 1], width: 10, depth: 12, yaw: Math.PI, turn: 0.1, doorSide: 0 };
  const fit = fitHouse("cottage", { width: street.width, depth: street.depth - FRONT_GAP }, 5);
  const at = { x: 0, y: 3, z: 0, yaw: 0.1, scale: fit.scale };
  const yard = (edges) => withYard(grownHouse("cottage", fit), { plot: street, fit, at, floor: 3, heightOf: () => 3, garden: 2, edges, seed: 1 }, (r) => r);
  const bare = grownHouse("cottage", fit).near.length;
  assert.equal(yard({ front: "open", side: "open", sideOn: 1 }).near.length, bare + 1, "a path");
  const parts = yard({ front: "hedge", side: "open", sideOn: 1 }).near;
  assert.equal(parts.length, bare + 2, "a path and a hedge");
  // The hedge in the house's frame, back in the world: its line along the street edge runs straight along x.
  const hedge = parts.at(-1).geometry.getAttribute("position");
  const world = (i) => {
    const [x, z] = [hedge.getX(i) * fit.scale, hedge.getZ(i) * fit.scale];
    return [x * Math.cos(at.yaw) + z * Math.sin(at.yaw), -x * Math.sin(at.yaw) + z * Math.cos(at.yaw)];
  };
  const zs = Array.from({ length: hedge.count }, (_, i) => world(i)[1]);
  assert.ok(Math.max(...zs) <= 6.01 && Math.min(...zs) >= 6 - 0.7, `the hedge stays on the street edge ${Math.min(...zs)} ${Math.max(...zs)}`);
});

/** The colours of a geometry's upward faces. */
const topColours = (geometry) => {
  const [n, c] = [geometry.getAttribute("normal"), geometry.getAttribute("color")];
  const out = [];
  for (let i = 0; i < n.count; i += 1) if (n.getY(i) > 0.6) out.push([c.getX(i), c.getY(i), c.getZ(i)]);
  return out;
};
const whitish = ([r, g, b]) => Math.min(r, g, b) > 0.75;

test("in winter a hedge, wall or fence carries snow on top; the swept path does not", () => {
  for (const kind of ["hedge", "wall", "fence"]) {
    const winter = topColours(edgeParts({ ...plot, front: kind, side: "open", sideOn: 1, gate: 0, ground: flat, season: "winter" }));
    const summer = topColours(edgeParts({ ...plot, front: kind, side: "open", sideOn: 1, gate: 0, ground: flat, season: "summer" }));
    assert.ok(winter.length > 0 && winter.every(whitish), `${kind} snowed over`);
    assert.ok(!summer.some(whitish) || kind === "fence", `${kind} bare in summer`);
  }
  assert.ok(!topColours(yardPath({ door: { x: 1, z: 4, nx: 0, nz: 1 }, reach: 8.5, ground: flat, season: "winter" })).some(whitish));
});

test("a hedge turns a warmer green in autumn", () => {
  const green = (season) => topColours(edgeParts({ ...plot, front: "hedge", side: "open", sideOn: 1, gate: 0, ground: flat, season }))[0];
  const [summer, autumn] = [green("summer"), green("autumn")];
  assert.ok(autumn[0] > summer[0] + 0.02, `${autumn} warmer than ${summer}`);
});
