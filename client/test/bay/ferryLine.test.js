/** The ferry's line and its piers (routes/maps/bay-island.json) on the islands as they are built. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { Colliders } from "../../public/bay/src/player.js";
import { boardwalk, PIECES } from "../../public/bay/src/worlds/bay/buildings-decks.js";
import { site } from "../../public/bay/src/worlds/bay/buildings-parts.js";
import { jetty } from "../../public/bay/src/worlds/bay/buildings-shore.js";
import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { AFLOAT, LIGHT, MOLE } from "../../public/bay/src/worlds/harbour/plan.js";
import { islandAreas } from "./restLand.js";

const map = JSON.parse(readFileSync(new URL("../../../routes/maps/bay-island.json", import.meta.url), "utf8"));
const [ferry] = map.ferries;
const world = ([x, y, h]) => ({ x, z: -y, y: h });
const lines = ferry.lines.map((line) => line.map(world));
const piers = ferry.ends.map(({ pier }) => pier.map(world));

const HULL = { long: 16, wide: 4.6 };
const BOULDERS = 3.4; // how far they lie before the mole's foot (worlds/port/stone.js)

/** Places every `step` metres along a line, with the direction there. */
function along(line, step) {
  const out = [];
  let left = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const [dx, dz] = [(b.x - a.x) / length, (b.z - a.z) / length];
    for (; left < length; left += step) out.push({ x: a.x + dx * left, z: a.z + dz * left, y: a.y + ((b.y - a.y) * left) / length, dx, dz });
    left -= length;
  }
  const [a, b] = line.slice(-2), length = Math.hypot(b.x - a.x, b.z - a.z);
  return [...out, { ...b, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length }];
}
/** Places round a hull that lies at `p`, and as far out as `more`. */
function round({ x, z, dx, dz }, more = 0) {
  const [l, w] = [HULL.long / 2 + more, HULL.wide / 2 + more];
  return [-1, -0.5, 0, 0.5, 1].flatMap((u) => [-1, 0, 1].map((v) => [x + dx * l * u - dz * w * v, z + dz * l * u + dx * w * v]));
}
/** Metres from a place to the side of a hull at `p`, 0 inside. */
function toHull({ x, z, dx, dz }, px, pz) {
  const [a, b] = [(px - x) * dx + (pz - z) * dz, (pz - z) * dx - (px - x) * dz];
  return Math.hypot(Math.max(0, Math.abs(a) - HULL.long / 2), Math.max(0, Math.abs(b) - HULL.wide / 2));
}
const toPolyline = (line, x, z) => Math.min(...line.slice(1).map((b, i) => BAY.segDist(x, z, ...line[i], ...b)));
const atSea = (p) => [lines[0][0], lines[0].at(-1)].every((berth) => Math.hypot(p.x - berth.x, p.z - berth.z) > 60);

for (const [i, line] of lines.entries()) {
  test(`the water is deep enough all along line ${i}`, () => {
    for (const p of along(line, 5)) for (const [x, z] of round(p)) assert.ok(islandShape(x, z) < -2.2, `${islandShape(x, z).toFixed(1)} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  });

  test(`line ${i} keeps 6 m off every shore out at sea`, () => {
    for (const p of along(line, 5).filter(atSea)) for (const [x, z] of round(p, 6)) assert.ok(islandShape(x, z) < -1, `${x.toFixed(0)}, ${z.toFixed(0)}`);
  });

  test(`no boat and no buoy lies in the way of line ${i}`, () => {
    const boats = [...BAY.MOORED, ...AFLOAT].map(({ kind, x, z }) => ({ x, z, r: kind === "sloop" ? 5 : 3.5 }));
    const others = [...BAY.BUOYS.map(([x, z]) => ({ x, z, r: 1 })), { ...BAY.CAT_SPAWN, r: 4 }];
    for (const p of along(line, 2)) for (const { x, z, r } of [...boats, ...others]) assert.ok(toHull(p, x, z) > r + 2, `${toHull(p, x, z).toFixed(1)} m to the boat at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  });

  test(`line ${i} touches neither the jetty, nor the old ship at it, nor the mole and its boulders`, () => {
    const { yaw, ...middle } = BAY.SHIP_SPAWN, old = { ...middle, dx: -Math.sin(yaw), dz: -Math.cos(yaw) };
    for (const p of along(line, 1)) for (const [px, pz] of round(p)) {
      assert.ok(toJetty(px, pz) > 0.5, `the jetty: ${toJetty(px, pz).toFixed(2)} m`);
      assert.ok(toHull(old, px, pz) > 0.8, "the old ship");
      assert.ok(toPolyline(MOLE.line, px, pz) > MOLE.half + BOULDERS + 0.2, "the mole");
    }
  });

  test(`no bend of line ${i} is tighter than 12 m`, () => {
    line.slice(1, -1).forEach((b, k) => {
      const [a, c] = [line[k], line[k + 2]];
      const [u, v] = [[b.x - a.x, b.z - a.z], [c.x - b.x, c.z - b.z]];
      const turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
      const radius = (Math.hypot(...u) + Math.hypot(...v)) / 2 / turn;
      assert.ok(turn < 1e-3 || radius > 11.4, // the map is in whole centimetres
        `${radius.toFixed(1)} m at ${b.x}, ${b.z}`);
    });
  });
}

/** Metres beyond the jetty's sides or its end, 0 on it. */
function toJetty(x, z) {
  const { yaw, width, length } = BAY.JETTY, [a, b] = [x - BAY.JETTY.x, z - BAY.JETTY.z];
  const d = -(a * Math.sin(yaw) + b * Math.cos(yaw)), side = a * Math.cos(yaw) - b * Math.sin(yaw);
  return Math.hypot(Math.max(0, Math.abs(side) - width / 2), Math.max(0, d - length, -d));
}

test("the boats meet at least 16 m apart", () => {
  const [there, back] = lines.map((line) => along(line, 5).filter(({ x }) => x > 300 && x < 1200));
  for (const p of there) assert.ok(Math.min(...back.map(({ x, z }) => Math.hypot(x - p.x, z - p.z))) > 16, `at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
});

test("a boat comes to rest as it leaves again", () => {
  for (const side of [0, 1]) {
    const [arrives, leaves] = [along(lines[1 - side], 1).at(-1), along(lines[side], 1)[0]];
    assert.ok(Math.hypot(arrives.x - leaves.x, arrives.z - leaves.z) < 0.1);
    assert.ok(arrives.dx * leaves.dx + arrives.dz * leaves.dz > Math.cos((5 * Math.PI) / 180), "turned round while it lies there");
  }
});

test("both ways across are as long, within 5 %", () => {
  const [there, back] = lines.map((line) => line.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - line[i].x, b.z - line[i].z), 0));
  assert.ok(Math.abs(there / back - 1) < 0.05, `${there.toFixed(0)} m and ${back.toFixed(0)} m`);
});

test("a pier begins at its place on the road", () => {
  for (const { place, onto, pier } of ferry.ends) {
    const node = map.nodes.find(({ id }) => id === place);
    assert.deepEqual(pier[0], [node.x, node.y, node.elevation]);
    const road = map.edges.find(({ id }) => id === onto);
    assert.ok([road.from, road.to].includes(place), onto);
  }
});

test("a pier leaves the road that it leads back to as a side road does, not back the way one came", () => {
  for (const { place, onto, pier, shared } of ferry.ends) {
    const road = map.edges.find(({ id }) => id === onto), points = (road.from === place ? road.points : [...road.points].reverse()).map(world);
    const at = (line, s) => along(line, 0.25)[Math.round(s / 0.25)];
    const [a, b] = [at(points, shared), at(pier.map(world), shared)];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.6, `${place}: ${Math.hypot(a.x - b.x, a.z - b.z).toFixed(2)} m beside the road`);
    const down = at(pier.map(world), shared + 1.5), turn = Math.acos(a.dx * down.dx + a.dz * down.dz);
    assert.ok(turn < (115 * Math.PI) / 180 && turn > (65 * Math.PI) / 180, `${place}: ${((turn * 180) / Math.PI).toFixed(0)} degrees`);
  }
});

test("no pier is steeper than 18 %", () => {
  for (const pier of piers) pier.slice(1).forEach((b, i) => {
    const a = pier[i];
    assert.ok(Math.abs(b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z) < 0.18, `at ${b.x}, ${b.z}`);
  });
});

test("riders stop on the jetty and on the mole, close to their boat", () => {
  const [bay, beach] = piers.map((pier) => pier.at(-1));
  assert.equal(toJetty(bay.x, bay.z), 0);
  assert.ok(toPolyline(MOLE.line, beach.x, beach.z) < 1 && Math.hypot(beach.x - LIGHT.x, beach.z - LIGHT.z) > 3);
  [bay, beach].forEach((p, side) => assert.ok(Math.hypot(p.x - lines[side][0].x, p.z - lines[side][0].z) < 14, `side ${side}`));
});

test("the way down each pier lies on solid ground, and nothing stands on it", async () => {
  const { solid: harbour, ground } = await islandAreas(piers.flat());
  const ctx = { quality: { detail: 1 }, heightfield: { heightAt: (x, z) => ground(x, z, 3) }, layout: BAY };
  const built = [["jetty", 21, jetty], ...PIECES.filter(({ id }) => id === "ferry").map((piece, i) => [`ferry${i}`, 700 + i, boardwalk, piece])].map(([name, seed, build, ...rest]) => {
    const K = site(ctx, name, seed);
    build(K, ctx, ...rest);
    return K.s.cols;
  });
  const bay = new Colliders(built.flat());
  piers.forEach((pier, side) => {
    for (const p of along(pier, 0.5)) {
      const stand = side ? ground(p.x, p.z, p.y) : Math.max(islandShape(p.x, p.z), bay.topAt(p.x, p.z, p.y + 0.48).y);
      assert.ok(Math.abs(stand - p.y) < 0.35, `side ${side}: ${(stand - p.y).toFixed(2)} m off at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      for (const solid of side ? [harbour] : [harbour, bay]) assert.ok(!solid.push({ x: p.x, y: p.y, z: p.z }, 0.6, p.y + 0.48, p.y + 1.9), `side ${side}: something stands at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    }
  });
});
