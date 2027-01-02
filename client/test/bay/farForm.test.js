import assert from "node:assert/strict";
import { test } from "node:test";

import { Fade } from "../../public/bay/src/island/fade.js";
import { GRID } from "../../public/bay/src/island/grid.js";
import { SEA_BED } from "../../public/bay/src/island/shape.js";
import { farGeometry } from "../../public/bay/src/worlds/bay/terrain-maps.js";

test("beyond the map there is only sea bed, all around and without a hole at its edge", () => {
  const { position, normal } = farGeometry().attributes;
  const points = Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)]);
  const inner = points.filter(([x, , z]) => Math.max(Math.abs(x), Math.abs(z)) === GRID.x1);
  assert.equal(inner.length, 4);
  for (const [x, y, z] of points) assert.ok(y < SEA_BED && y > SEA_BED - 3 && Math.max(Math.abs(x), Math.abs(z)) >= GRID.x1);
  assert.ok(points.some(([x]) => x > 6000) && normal.getY(0) === 1);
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

test("an area nobody showed is only there from afar", () => assert.equal(new Fade().near("harbour"), 0));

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
