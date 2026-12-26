import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LeanPipeline } from "../../public/bay/src/core/lean.js";
import { Heightfield } from "../../public/bay/src/core/heightfield.js";
import { areaOf, HALF, RES } from "../../public/bay/src/island/grid.js";
import { FAR, IslandGround } from "../../public/bay/src/island/ground.js";
import { decodeHeights, sampleArea } from "../../public/bay/src/island/heightFile.js";
import { FADE_S, SeaLayers } from "../../public/bay/src/island/seaLayers.js";
import { islandSea, seaPictures } from "../../public/bay/src/island/seaMap.js";
import { FS_WATER } from "../../public/bay/src/worlds/bay/water-glsl.js";
import { FS_SIM } from "../../public/bay/src/worlds/bay/water-sim-glsl.js";
import { outOfBay } from "../../public/bay/src/island/shape.js";
import { seaPoints } from "../../public/bay/src/worlds/bay/water-maps.js";
import { asNow } from "./land.js";

const places = JSON.parse(readFileSync(new URL("./baySea.json", import.meta.url)));
const field = (id, res = RES) => Heightfield.from({ ...areaOf(id), half: HALF, res, data: sampleArea(areaOf(id), res) });
const island = Heightfield.from({ ...FAR, data: (await decodeHeights(readFileSync(new URL("../../public/bay/ground/island.bin", import.meta.url)))).heights });
const bay = { id: "bay", ...seaPictures(asNow(field("bay"))) };
const south = { id: "bay-south", ...seaPictures(field("bay-south", 865)) };
const far = seaPictures(island);
const layers = () => new SeaLayers({ far, fine: bay });

test("in the bay the sea reads as before", () => {
  const sea = layers();
  let same = 0;
  for (const [x, z, amp, d, chop] of places) {
    if (outOfBay(x, z) > -Math.abs(d) - 8) continue; // its nearest shore may be another one now
    same++;
    const now = sea.at(x, z);
    assert.ok(Math.abs(now.amp - amp) < 0.002, `swell at ${x}, ${z}: ${now.amp}, was ${amp}`);
    assert.ok(Math.abs(now.d - d) < Math.max(0.02, Math.abs(d) * 0.002), `shore at ${x}, ${z}: ${now.d}, was ${d}`);
    assert.ok(Math.abs(now.chop - chop) < 0.002, `chop at ${x}, ${z}: ${now.chop}, was ${chop}`);
  }
  assert.ok(same > 60, `${same} of ${places.length}`);
});

test("the sea has no step where fine turns to coarse", () => {
  const sea = layers();
  for (const x of [470, 520, 600, 660]) {
    let before = null;
    for (let z = 560; z < 720; z++) {
      const { amp, d } = sea.at(x, z);
      if (before && d > 8) assert.ok(Math.abs(d - before.d) < 2 && Math.abs(amp - before.amp) < 0.05, `${x}, ${z}: ${before.d} to ${d}, ${before.amp} to ${amp}`);
      before = { amp, d };
    }
  }
});

test("east of the island the sea goes on as at the bay's edge", () => {
  const sea = layers();
  const { amp, chop } = { ...sea.at(639, 0) };
  assert.ok(Math.abs(sea.at(900, 0).amp - amp) < 0.01);
  assert.ok(Math.abs(sea.at(900, 0).chop - chop) < 0.02);
});

test("open water around the island is deep and never dead calm", () => {
  for (const [x, z] of [[-3000, 2800], [2900, -2800], [-1280, -2900]]) {
    const { d, amp } = layers().at(x, z);
    assert.ok(d > 100, `shore at ${x}, ${z}: ${d}`);
    assert.ok(amp > 0.1, `swell at ${x}, ${z}: ${amp}`);
  }
});

test("the detail goes with the person, and only fades over", () => {
  const sea = layers();
  const waterOf = (id) => (id === "bay-south" ? south : null);
  const at = [-300, 1000];
  for (const ground = field("bay-south", 865); ground.heightAt(...at) > 0; ) at[0]++;
  const coarse = sea.at(...at).d;
  const seen = [];
  for (let t = 0; t < 3 * FADE_S; t += 0.05) {
    sea.update(0.05, 430, 900, waterOf);
    seen.push(sea.at(...at).d);
  }
  assert.equal(sea.id, "bay-south");
  assert.ok(seen.slice(1).every((d, i) => Math.abs(d - seen[i]) < 1), `from ${coarse}: ${seen}`);
  assert.ok(Math.abs(sea.at(...at).d) < 8, `the shore is where the land's heights have it: ${sea.at(...at).d} at ${at}`);
});

test("just over the border, inland, or before the neighbour is there the detail stays", () => {
  const sea = layers();
  for (const [x, z] of [[430, 650], [430, 900], [-900, 0]]) for (let t = 0; t < 3; t += 0.1) sea.update(0.1, x, z, () => null);
  sea.update(5, 430, 650, () => south);
  assert.equal(sea.id, "bay");
});

test("the shader reads what the page reads", () => {
  const sea = layers();
  const { data, width } = sea.uniforms.tM.value.image;
  assert.equal(data.length, 2 * width * width * 4);
  assert.deepEqual(sea.uniforms.uFine.value.toArray(), [0, 0, HALF, 1]);
  assert.ok(sea.uniforms.tHF.value.image.depth === 2);
});

test("on phones and tablets the sea is still there once the graphics card has it", () => {
  const sea = layers();
  const lean = { seen: new WeakSet(), frameN: 0 };
  for (const { value } of [sea.uniforms.tHF, sea.uniforms.tM]) {
    LeanPipeline.prototype.slimTexture.call(lean, value); // gives back what the page need not keep
    value.onUpdate?.(value);
  }
  const { amp } = sea.at(500, 0);
  assert.ok(amp > 0);
  for (let i = 0; i < 4; i++) sea.update(FADE_S / 2, 0, 1280, () => south);
  assert.equal(sea.id, "bay-south");
});

test("the water names no more than 16 pictures", () => {
  const count = (source) => [...source.matchAll(/uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?sampler\w+\s+([^;]+);/g)].flatMap(([, names]) => names.split(",")).length;
  assert.equal(count(FS_WATER), 16);
  assert.equal(count(FS_SIM), 2);
});

test("dry land without any sea needs no pictures of it", () => {
  assert.equal(seaPictures(Heightfield.from({ ...areaOf("village"), half: HALF, res: 2, data: Float32Array.of(5, 6, 7, 8) })), null);
});

test("calm water reaches into the bay as before", () => {
  assert.ok(islandSea.swell(-200, 60) < islandSea.swell(500, 0));
});

test("water is looked for every 20 m in the bay and every 40 m around the mountain", () => {
  const ground = new IslandGround({ far: island });
  const points = seaPoints(ground).filter(([, , r]) => r < 40);
  const near = (x0, x1, z0, z1) => points.filter(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1).length;
  assert.equal(near(560, 640, -600, -300), 4 * 15);
  assert.equal(near(-3200, -3120, -640, -480), 2 * 4);
  assert.equal(near(-2000, -1600, -200, 200), 0);
});
