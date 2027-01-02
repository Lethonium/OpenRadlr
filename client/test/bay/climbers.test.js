import test from "node:test";
import assert from "node:assert/strict";
import { BayKit } from "../../public/bay/src/worlds/bay/buildings-kit.js";
import { bougainvillea } from "../../public/bay/src/worlds/village/climbers.js";

const SIZE = { w: 2.4, h: 3 };

/** The plant on a wall that faces south (z), drawn into the levels of a building: s all, a near, b middle, c far. */
function planted(options = SIZE) {
  const K = Object.fromEntries(["s", "a", "b", "c"].map((id, i) => [id, new BayKit(7 + i, 1)]));
  bougainvillea(K, { x: 10, y: 4, z: -20, yaw: 0 }, options);
  const triangles = (kit) => Object.values(kit.ch).reduce((sum, { i }) => sum + i.length / 3, 0);
  const points = (kit) => Object.values(kit.ch).flatMap(({ p }) => Array.from({ length: p.length / 3 }, (_, i) => p.slice(i * 3, i * 3 + 3)));
  return { K, triangles, points };
}

test("a bougainvillea is lighter from further away", () => {
  const { K, triangles } = planted();
  const [near, middle, far] = [K.a, K.b, K.c].map(triangles);
  assert.ok(near <= 3600, `${near} up close`);
  assert.ok(far > 0 && far < middle / 2 && middle < near / 2, `${near} > ${middle} > ${far}`);
});

test("it stays on its wall and does not grow through it", () => {
  const { K, points } = planted();
  for (const kit of [K.s, K.a, K.b, K.c]) {
    for (const [x, y, z] of points(kit)) {
      assert.ok(Math.abs(x - 10) < SIZE.w / 2 + 0.3, `x ${x}`);
      assert.ok(y > 3.6 && y < 4 + SIZE.h + 0.3, `y ${y}`);
      assert.ok(z > -20.12 && z < -19.2, `z ${z}`);
    }
  }
});

test("the same wall always grows the same plant", () => {
  const { K, points } = planted(), again = planted();
  assert.deepEqual(points(K.a), again.points(again.K.a));
});
