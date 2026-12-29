/** What people have built in an area, on its way from the worker to the graphics card. */
import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, DataUtils, MeshBasicMaterial } from "../../public/bay/lib/three.module.min.js";
import { batch } from "../../public/bay/src/assets/lod.js";
import { siteGeometry } from "../../public/bay/src/island/areaSites.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { siteLevels } from "../../public/bay/src/worlds/bay/buildings-levels.js";
import { site } from "../../public/bay/src/worlds/bay/buildings-parts.js";
import { fieldOf } from "./land.js";

const heightfield = { heightAt: () => 0 };
/** A block of stone and a lit pane, whose numbers cover all that a site has. */
const build = (K) => {
  K.frame(0, 0, 0, 0, 0);
  K.s.stone(0, 0.5, 0, 1, 1, 1, 0.3, { color: [0.5, 0.4, 0.3] });
  K.s.log([0, 0, 2], [0, 2, 2], 0.1, 0.1, 8, { ch: "misc", color: [0.1, 0.1, 0.1], aux: [0.35, 0.85, 0, 0] });
};
const made = makeSites({ sites: [["block", 5, build]] }, heightfield, 1).sites[0];
const [arrays] = made.levels;
const plain = (() => { const K = site({ quality: { detail: 1 }, heightfield }, "block", 5); build(K); return siteLevels(K)[0].attributes; })();

test("a corner of a building takes no more than 44 bytes", () => {
  const bytes = Object.entries(arrays).reduce((sum, [name, { array }]) => sum + (name === "index" ? 0 : array.byteLength), 0);
  assert.ok(bytes / plain.position.count <= 44, `${bytes / plain.position.count} bytes`);
});

test("what its material and its light are is still what was built", () => {
  const geometry = siteGeometry(arrays, made.sphere);
  for (const name of ["glow", "aux"]) for (let i = 0; i < plain.position.count; i++) for (let k = 0; k < 4; k++) {
    const [is, was] = [DataUtils.fromHalfFloat(geometry.attributes[name].array[i * 4 + k]), plain[name].array[i * 4 + k]];
    assert.ok(Math.abs(is - was) < 0.01, `${name} ${is} instead of ${was}`);
  }
});

test("the graphics card is told which numbers are halves", () => {
  const ctx = { quality: { lean: false }, camera: { position: { x: 0, y: 0, z: 0 } } };
  const mesh = batch(ctx, [{ levels: [siteGeometry(arrays, made.sphere)] }], new MeshBasicMaterial(), { dist: [1e9] });
  const marked = Object.keys(mesh.geometry.attributes).filter((name) => mesh.geometry.attributes[name].isFloat16BufferAttribute);
  assert.deepEqual(marked.sort(), ["aux", "glow"]);
  const whole = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3)).setIndex([0, 1, 2]);
  assert.ok(!batch(ctx, [{ levels: [whole] }], new MeshBasicMaterial(), { dist: [1e9] }).geometry.attributes.position.isFloat16BufferAttribute);
});

test("every corner of every building has real numbers: one that is none spreads over the whole picture as a glare", async () => {
  for (const id of Object.keys(LAYOUTS)) for (const { name, levels } of makeSites(LAYOUTS[id], await fieldOf(id), 1).sites) for (const level of levels) for (const kind of ["position", "uv"]) assert.ok(level[kind].array.every(Number.isFinite), `${name}: ${kind}`);
});
