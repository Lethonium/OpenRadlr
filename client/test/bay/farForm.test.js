import assert from "node:assert/strict";
import { test } from "node:test";

import { Fade } from "../../public/bay/src/island/fade.js";
import { GRID, HALF, sampleAt } from "../../public/bay/src/island/grid.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { farGeometry } from "../../public/bay/src/worlds/bay/terrain-maps.js";

const backdrop = farGeometry({ at: (x, z) => islandShape(Math.min(x, sampleAt(1727)), z) });
const points = [];
for (let i = 0, p = backdrop.attributes.position.array; i < p.length; i += 3) points.push([p[i], p[i + 1], p[i + 2]]);

test("the backdrop has no land where the island is", () => {
  const inside = points.filter(([x, , z]) => x > GRID.x0 && x < HALF - 1 && Math.abs(z) < GRID.z1);
  assert.ok(inside.length > 100);
  for (const [x, y, z] of inside) assert.ok(y < -20, `${y} at ${x}, ${z}`);
});

test("the ranges across the sea stay", () => {
  const top = points.reduce((a, b) => (b[1] > a[1] ? b : a));
  assert.ok(top[1] > 100 && top[0] > 1000, `${top}`);
});

test("the sea bed runs on from the bay's eastern edge", () => {
  const edge = points.filter(([x, , z]) => Math.abs(x - HALF) < 0.01 && Math.abs(z) < 300);
  assert.ok(edge.length > 10);
  for (const [x, y, z] of edge) assert.ok(Math.abs(y - islandShape(x - 0.01, z)) < 0.5, `${y} at ${z}`);
});

test("an area comes in over its time, and is all there at the end", () => {
  const fade = new Fade({ seconds: 0.8 });
  fade.show("village", true);
  assert.equal(fade.near("village"), 0);
  fade.step(0.4);
  assert.equal(fade.near("village"), 0.5);
  fade.step(5);
  assert.equal(fade.near("village"), 1);
});

test("an area nobody showed is only there from afar", () => assert.equal(new Fade().near("coves"), 0));

test("turned round half way, a fade goes back from where it is", () => {
  const fade = new Fade({ seconds: 1 });
  fade.show("village", true);
  fade.step(0.6);
  fade.show("village", false);
  fade.step(0.2);
  assert.ok(Math.abs(fade.near("village") - 0.4) < 1e-9);
});

test("whoever hides an area hears when it is gone", async () => {
  const fade = new Fade({ seconds: 1 });
  fade.show("village", true);
  fade.step(1);
  let gone = false;
  fade.show("village", false).then(() => (gone = true));
  fade.step(0.5);
  await Promise.resolve();
  assert.equal(gone, false);
  fade.step(0.5);
  await Promise.resolve();
  assert.equal(gone, true);
});

test("what changes is told once a step, and nothing when all is still", () => {
  const told = [];
  const fade = new Fade({ seconds: 1, onChange: (id, near) => told.push([id, near]) });
  fade.show("village", true);
  fade.step(0.5);
  fade.step(0.5);
  fade.step(0.5);
  assert.deepEqual(told, [["village", 0.5], ["village", 1]]);
});
