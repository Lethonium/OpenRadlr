import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { CLIMB, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { HUT, OLIVES, STEPS_AT, WALL_LINES } from "../../public/bay/src/island/terraceLines.js";
import { inTerraces, stripAt, wallAt } from "../../public/bay/src/island/terraces.js";
import { fieldOf } from "./land.js";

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
});
