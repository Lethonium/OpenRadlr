import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { makeArea } from "../../public/bay/src/island/areaMaker.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { CLIMB, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { HUT, OLIVES, STEPS_AT, WALL_LINES } from "../../public/bay/src/island/terraceLines.js";
import { inTerraces, stripAt, wallAt, wildness } from "../../public/bay/src/island/terraces.js";
import { Colliders } from "../../public/bay/src/player.js";
import { site } from "../../public/bay/src/worlds/bay/buildings-parts.js";
import { faceOf, terraceSites } from "../../public/bay/src/worlds/terraces/walls.js";
import { fieldOf, readGround } from "./land.js";

const FIELDS = { village: await fieldOf("village"), terraces: await fieldOf("terraces") };
const heightAt = (x, z) => FIELDS[z < 640 ? "village" : "terraces"].heightAt(x, z);
const distance = ([x, z], [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const toWall = (p) => Math.min(...WALL_LINES.map(({ line }) => Math.min(...line.slice(1).map((b, i) => distance(p, line[i], b)))));

describe("the olive terraces", () => {
  test("the road runs through them at the height it had before", () => {
    for (const p of CLIMB.points.filter(({ s }) => s > 60 && s < 520))
      assert.ok(Math.abs(islandShape(p.x, p.z) - p.y) < 0.02, `${p.s} m: ${islandShape(p.x, p.z) - p.y}`);
  });

  test("a wall holds a strip that lies 1.2 to 2 m above the one in front of it", () => {
    let seen = 0;
    for (const { k, line } of WALL_LINES) {
      const mid = line[line.length >> 1], next = line[(line.length >> 1) - 1] ?? line[1], l = Math.hypot(mid[0] - next[0], mid[1] - next[1]), n = [-(mid[1] - next[1]) / l, (mid[0] - next[0]) / l];
      const [up, down] = [-1, 1].map((e) => [mid[0] + n[0] * 1.8 * e, mid[1] + n[1] * 1.8 * e]);
      if ([up, down].some(([x, z]) => inTerraces(x, z) < 0.99) || STEPS_AT.some(([x, z]) => Math.hypot(x - mid[0], z - mid[1]) < 6)) continue;
      const rise = heightAt(...up) - heightAt(...down);
      assert.ok(rise > 1.2 && rise < 2, `strip ${k} at ${mid}: ${rise.toFixed(2)} m`);
      seen++;
    }
    assert.ok(seen > 80, `${seen} walls looked at`);
  });

  test("a strip has the same height on both sides of the border between the two areas", () => {
    for (let x = -1680; x < -1300; x += 3)
      assert.ok(Math.abs(FIELDS.village.heightAt(x, 640) - FIELDS.terraces.heightAt(x, 640)) < 0.01, `x ${x}`);
  });

  test("the ground as it is drawn, also from further away, does not climb over a wall's foot", async () => {
    // Drawn with fewer triangles the step can become a slope that shows as a wedge of earth in front of the wall.
    const { tiles } = await makeArea("terraces", { readFile: readGround, detail: 0.35, veg: 0.5 }), cell = 4, key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`, spots = new Map();
    for (const { line } of WALL_LINES) for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2 - ((b[1] - a[1]) / l) * 1.2, z = (a[1] + b[1]) / 2 + ((b[0] - a[0]) / l) * 1.2;
      if (z < 645 || inTerraces(x, z) < 0.99 || STEPS_AT.some(([u, v]) => Math.hypot(x - u, z - v) < 6)) continue;
      spots.set(key(x, z), [...(spots.get(key(x, z)) ?? []), { x, z, y: heightAt(x, z) }]);
    }
    assert.ok(spots.size > 100);
    for (const [level, most] of [[0, 0.35], [1, 0.35], [2, 0.45]]) {
      const over = [];
      for (const { levels } of tiles) {
        const { position: p, index } = levels[level];
        for (let t = 0; t < index.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((e) => index[t + e] * 3), [ax, bx, cx, az, bz, cz] = [p[a], p[b], p[c], p[a + 2], p[b + 2], p[c + 2]], area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
          if (Math.abs(area) < 1e-6) continue; // a skirt
          for (let u = Math.floor(Math.min(ax, bx, cx) / cell); u <= Math.max(ax, bx, cx) / cell; u++) for (let v = Math.floor(Math.min(az, bz, cz) / cell); v <= Math.max(az, bz, cz) / cell; v++) for (const { x, z, y } of spots.get(`${u},${v}`) ?? []) {
            const f = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area, g = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
            if (f < 0 || g < 0 || f + g > 1) continue;
            const drawn = p[a + 1] + (p[b + 1] - p[a + 1]) * f + (p[c + 1] - p[a + 1]) * g;
            if (drawn > y + most) over.push(`${(drawn - y).toFixed(2)} m at ${x.toFixed(0)}, ${z.toFixed(0)}`);
          }
        }
      }
      assert.deepEqual(over.slice(0, 5), [], `level ${level}: ${over.length} places`);
    }
  });

  test("the ground steps down behind a wall's face, not in front of it", () => {
    const out = [];
    for (const { line } of WALL_LINES) {
      const face = faceOf(line);
      for (let i = 1; i < face.length; i++) {
        const [a, b] = [face[i - 1], face[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        for (let u = 0; u < l; u += 0.4) {
          const x = a[0] + ((b[0] - a[0]) * u) / l, z = a[1] + ((b[1] - a[1]) * u) / l;
          if (inTerraces(x, z) < 0.7 || STEPS_AT.some(([p, q]) => Math.hypot(x - p, z - q) < 3)) continue;
          const over = heightAt(x - n[0] * 0.07, z - n[1] * 0.07) - heightAt(x + n[0] * 1.2, z + n[1] * 1.2); // where its stones lean back to
          if (over > 0.35) out.push(`${over.toFixed(2)} m at ${x.toFixed(0)}, ${z.toFixed(0)}`);
        }
      }
    }
    assert.deepEqual(out.slice(0, 5), [], `${out.length} places`);
  });

  test("on foot one gets from every strip to the next", () => {
    // Walk the ground on a grid of half a metre: up at most 0.45 m per step of 0.5 m, and never through a wall.
    const cell = 0.5, X0 = -1690, Z0 = 465, W = 840, H = 570, blocked = new Uint8Array(W * H), seen = new Uint8Array(W * H);
    for (const { line } of WALL_LINES) for (let i = 1; i < line.length; i++) for (let t = 0; t < 1; t += 0.1) {
      const u = Math.round((line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t - X0) / cell), v = Math.round((line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t - Z0) / cell);
      if (u > 0 && v > 0 && u < W && v < H) blocked[v * W + u] = 1;
    }
    const height = Float32Array.from({ length: W * H }, (_, n) => heightAt(X0 + (n % W) * cell, Z0 + Math.floor(n / W) * cell));
    const start = CLIMB.points.find((p) => p.s > 200), stack = [Math.round((start.z - Z0) / cell) * W + Math.round((start.x - X0) / cell)];
    while (stack.length) {
      const n = stack.pop(); if (seen[n]) continue; seen[n] = 1; const i = n % W, j = Math.floor(n / W); if (!i || !j || i === W - 1 || j === H - 1) continue;
      for (const m of [n - 1, n + 1, n - W, n + W]) if (!seen[m] && !blocked[m] && Math.abs(height[m] - height[n]) < 0.45) stack.push(m);
    }
    const cut = OLIVES.filter(([, x, z]) => !seen[Math.round((z - Z0) / cell) * W + Math.round((x - X0) / cell)]);
    assert.deepEqual(cut, [], "trees that nobody gets to");
  });

  test("no tree stands in a wall, on the steps, in the hut or on the road", () => {
    for (const [, x, z] of OLIVES) {
      assert.ok(toWall([x, z]) > 1, `in a wall at ${x}, ${z}`);
      assert.ok(nearRoad(x, z, 6) === null, `on the road at ${x}, ${z}`);
      assert.ok(STEPS_AT.every(([a, b]) => Math.hypot(x - a, z - b) > 2) && Math.hypot(x - HUT.x, z - HUT.z) > 4, `in the way at ${x}, ${z}`);
    }
  });

  test("no wall stands on the road", () => {
    for (const { line } of WALL_LINES) for (const [x, z] of line) assert.ok(nearRoad(x, z, 4) === null, `${x}, ${z}`);
  });

  test("where the olives are looked after nothing else grows between them", () => {
    for (const id of ["village", "terraces"]) {
      const own = LAYOUTS[id].trees, wild = sowArea(LAYOUTS[id], FIELDS[id]).trees.filter((t) => inTerraces(t.x, t.z) > 0.99 && LAYOUTS[id].wood(t.x, t.z, t.y) === 0 && !own.some((o) => o.x === t.x && o.z === t.z));
      assert.equal(wild.length, 0, id);
    }
  });

  test("the strips are counted from the sea and their walls agree with the ground", () => {
    for (const [, x, z] of OLIVES) {
      const k = stripAt(x, z), low = wallAt(k).top, high = wallAt(k + 1).foot;
      if (inTerraces(x, z) > 0.99) assert.ok(heightAt(x, z) > low - 0.1 && heightAt(x, z) < high + 0.1, `${x}, ${z}`);
    }
  });

  test("from far away a wall still shows its coping as a pale line, not one wall behind the other as a single face", () => {
    for (const [name, seed, make, own] of terraceSites(() => true).filter(([name]) => name.startsWith("terrace-wall-"))) {
      if (own.line.some(([x, z]) => wildness(x, z) > 0)) continue; // it has come down in places
      const K = site({ quality: { detail: 0 }, heightfield: { heightAt } }, name, seed), length = own.line.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - own.line[i][0], z - own.line[i][1]), 0);
      make(K, { quality: { detail: 0 }, heightfield: { heightAt } }, own);
      const { attributes: { position: at, normal }, index } = K.c.geometry();
      let edge = 0; // metres of upright strips of 12 cm: from, to, to above, from above
      for (let t = 0; t < index.count; t += 6) {
        const q = Math.min(...Array.from({ length: 6 }, (_, e) => index.getX(t + e)));
        if (Math.abs(normal.getY(q)) < 0.3 && Math.abs(at.getY(q + 3) - at.getY(q) - 0.12) < 0.001) edge += Math.hypot(at.getX(q + 1) - at.getX(q), at.getZ(q + 1) - at.getZ(q));
      }
      assert.ok(edge > length * 0.95, `${name}: ${edge.toFixed(1)} of ${length.toFixed(1)} m`);
    }
  });

  describe("on foot behind the walls", () => {
    /** Whatever carries or stops a walker there: the walls as they are built. */
    const solid = new Colliders(
      terraceSites(() => true).flatMap(([name, seed, make, own]) => {
        const ctx = { quality: { detail: 0 }, heightfield: { heightAt } }, K = site(ctx, name, seed);
        make(K, ctx, own);
        return K.s.cols;
      }),
    );
    /** Every metre of every wall: the wall's middle line there and the way up the slope. */
    const metres = WALL_LINES.flatMap(({ k, line }) =>
      line.slice(1).flatMap((b, i) => {
        const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), up = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
        return Array.from({ length: Math.floor(l) }, (_, n) => ({ k, x: a[0] + ((b[0] - a[0]) * (n + 0.5)) / l, z: a[1] + ((b[1] - a[1]) * (n + 0.5)) / l, up }));
      }),
    ).filter(({ x, z }) => STEPS_AT.every(([a, b]) => Math.hypot(x - a, z - b) > 5));
    const carried = (x, z, from) => Math.max(heightAt(x, z), solid.topAt(x, z, from + 0.48).y);

    test("nobody sinks into the earth between a wall's coping and the strip", () => {
      const sunk = []; // whoever is lower than this gets back up with a step (player.js: 0.48 m)
      for (const { k, x, z, up } of metres) {
        if (wildness(x, z) > 0 || inTerraces(x, z) < 0.99) continue;
        const { top } = wallAt(k);
        for (let off = 0.1; off < 2.05; off += 0.1) {
          const y = carried(x + up[0] * off, z + up[1] * off, top);
          if (y < top - 0.45) { sunk.push(`${x.toFixed(1)}, ${z.toFixed(1)}: ${(y - top).toFixed(2)} m, ${off.toFixed(1)} m behind the face`); break; }
        }
      }
      assert.deepEqual(sunk.slice(0, 5), [], `${sunk.length} of ${metres.length} places`);
    });

    test("where a wall has come down one stands on what is left of it", () => {
      const wild = metres.filter(({ x, z }) => wildness(x, z) > 0.9), low = wild.filter(({ k, x, z, up }) => carried(x + up[0] * 0.3, z + up[1] * 0.3, wallAt(k).top) < wallAt(k).top - 0.35);
      assert.ok(low.length > wild.length / 6, `${low.length} of ${wild.length} metres are low`);
    });
  });
});
