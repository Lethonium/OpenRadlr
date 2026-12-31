import assert from "node:assert/strict";
import { test } from "node:test";

import { AREAS, areaAt, HALF } from "../../public/bay/src/island/grid.js";
import { IslandGround } from "../../public/bay/src/island/ground.js";
import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { GRASS_M, Seabed, SquareRing } from "../../public/bay/src/worlds/bay/seabed.js";
import { fieldOf } from "./land.js";

/** The ground with these areas held in full. */
async function groundOf(...ids) {
  const fields = await Promise.all(ids.map(fieldOf)), ground = new IslandGround({ far: fields[0] });
  ids.forEach((id, i) => ground.add(id, fields[i]));
  return ground;
}

test("the seagrass in the bay stands where it always stood", async () => {
  const seabed = new Seabed(await groundOf("bay"), BAY), n = (2 * HALF) / GRASS_M;
  let count = 0, sum = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const density = Math.floor(seabed.grass((i + 0.5) * GRASS_M - HALF, (j + 0.5) * GRASS_M - HALF) * 255);
    if (density) { count++; sum = (Math.imul(sum, 31) + density * 7 + j * n + i) | 0; }
  }
  assert.deepEqual([count, sum], [30783, 2041125848]);
});

for (const id of ["village", "terraces", "bay-south", "harbour", "beach", "forest", "bird-island"]) {
  test(`seagrass grows off the coast of ${id}`, async () => {
    const seabed = new Seabed(await groundOf(id), BAY), { x: X, z: Z } = AREAS.find((area) => area.id === id);
    let grown = 0;
    for (let z = Z - HALF + 5; z < Z + HALF; z += 10) for (let x = X - HALF + 5; x < X + HALF; x += 10) if (seabed.grass(x, z) > 0.3) grown++;
    assert.ok(grown * 100 > 10000, `${grown * 100} square metres`);
  });
}

test("nothing is known about the sea bed of an area that is not there in full", async () => {
  const seabed = new Seabed(await groundOf("bay"), BAY);
  assert.equal(areaAt(1278, 1236).id, "harbour");
  assert.equal(seabed.held(1278, 1236), false);
  assert.equal(seabed.held(0, 0), true);
  assert.equal(seabed.held(1e5, 0), false);
});

test("squares are worked out once, and again after others took their place", () => {
  const asked = [], ring = new SquareRing(4, (i, j) => { asked.push(`${i},${j}`); return { density: i, y: j }; });
  assert.deepEqual([ring.at(-1, 2), ring.density, ring.y], [true, -1, 2]);
  ring.at(-1, 2);
  assert.deepEqual(asked, ["-1,2"]);
  ring.at(3, 2);
  assert.equal(ring.density, 3);
  ring.at(-1, 2);
  assert.deepEqual([ring.density, ...asked], [-1, "-1,2", "3,2", "-1,2"]);
});

test("a square that cannot be known yet is asked for again", () => {
  let known = false;
  const ring = new SquareRing(4, () => (known ? { density: 0.5, y: -4 } : null));
  assert.equal(ring.at(1, 1), false);
  known = true;
  assert.equal(ring.at(1, 1), true);
  assert.equal(ring.y, -4);
});
