import assert from "node:assert/strict";
import { test } from "node:test";

import { Heightfield } from "../../public/bay/src/core/heightfield.js";
import { areaHeights } from "../../public/bay/src/island/areaHeights.js";
import { areaOf } from "../../public/bay/src/island/grid.js";
import { FAR, IslandGround } from "../../public/bay/src/island/ground.js";
import { encodeHeights, sampleArea } from "../../public/bay/src/island/heightFile.js";
import { SEA_BED } from "../../public/bay/src/island/shape.js";
import { asNow } from "./land.js";

const RES = 33;
const far = () => Heightfield.from({ ...FAR, res: 4, data: new Float32Array(16).fill(5) });
const area = (id) => Heightfield.from({ ...areaOf(id), half: 640, res: RES, data: sampleArea(areaOf(id), RES) });
const level = (id, height) => Heightfield.from({ ...areaOf(id), half: 640, res: 2, data: new Float32Array(4).fill(height) });

test("a height field answers around its own middle", () => {
  const field = Heightfield.from({ x: -1280, z: 1280, half: 640, res: 2, data: Float32Array.of(0, 10, 0, 10) });
  assert.equal(field.heightAt(-1920, 1280), 0);
  assert.equal(field.heightAt(-1280, 1280), 5);
  assert.equal(field.heightAt(-640, 1280), 10);
});

test("a held area answers with its own heights, the rest from the far grid", () => {
  const ground = new IslandGround({ far: far() });
  ground.add("village", level("village", 42));
  assert.equal(ground.heightAt(-1000, 0), 42);
  assert.equal(ground.heightAt(-1000, 1000), 5);
  assert.ok(ground.has("village"));
});

test("on the border between two held areas both sides give the same height, but for their rounding", () => {
  const [bay, village] = [asNow(area("bay")), area("village")];
  for (let z = -640; z <= 640; z += 25) assert.ok(Math.abs(bay.heightAt(-640, z) - village.heightAt(-640, z)) < 0.0025, `${z}`);
});

test("beyond the island the sea is deep", () => {
  const ground = new IslandGround({ far: far() });
  assert.equal(ground.heightAt(3300, 0), SEA_BED);
  assert.equal(ground.heightAt(-9000, 9000), SEA_BED);
});

test("removing an area falls back to the far grid", () => {
  const ground = new IslandGround({ far: far() });
  ground.add("village", level("village", 42));
  ground.remove("village");
  assert.equal(ground.heightAt(-1000, 0), 5);
  assert.equal(ground.has("village"), false);
});

test("the slope is read across a border", () => {
  const ground = new IslandGround({ far: far() });
  ground.add("village", level("village", 6));
  ground.add("bay", level("bay", 5));
  assert.ok(ground.normalAt(-640, 0).x > 0.5, "falls to the east");
  assert.equal(ground.slopeAt(-1000, 0), 0);
});

test("a finished area is read from its file", async () => {
  const heights = Float32Array.of(1, 2, 3, 4);
  assert.deepEqual(await areaHeights("bay", { readFile: () => encodeHeights(heights, 2), res: 2 }), heights);
});

for (const [name, readFile] of [
  ["missing", () => Promise.reject(new Error("404"))],
  ["broken", async () => new Uint8Array(40)],
  ["of another size", () => encodeHeights(new Float32Array(9), 3)],
])
  test(`with its file ${name} an area is computed`, async () => {
    assert.deepEqual(await areaHeights("bay", { readFile, res: 9 }), sampleArea(areaOf("bay"), 9));
  });

test("an unfinished area asks for no file", async () => {
  const readFile = () => assert.fail("asked for a file");
  assert.deepEqual(await areaHeights("harbour", { readFile, res: 9 }), sampleArea(areaOf("harbour"), 9));
});
