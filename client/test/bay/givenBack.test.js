import assert from "node:assert/strict";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import { makeArea } from "../../public/bay/src/island/areaMaker.js";
import { FarForm } from "../../public/bay/src/island/farForm.js";
import { Object3D } from "../../public/bay/lib/three.module.min.js";
import { areaOf } from "../../public/bay/src/island/grid.js";
import { buildFinished } from "../../public/bay/src/island/buildArea.js";
import { buildPlain } from "../../public/bay/src/worlds/plain/index.js";

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc");

/** As much of a renderer and of the world's context as building ground asks for; nothing is drawn. */
function context() {
  const renderer = {
    autoClear: true, shadowMap: { autoUpdate: true }, capabilities: { getMaxAnisotropy: () => 1 },
    getRenderTarget: () => null, setRenderTarget() {}, render() {}, clear() {}, readRenderTargetPixels() {},
    getContext: () => ({ getExtension: () => null, getParameter: () => "", RENDERER: 1 }),
    made: [], compile(object) { object.traverse(({ name }) => this.made.push(name)); },
  };
  return { renderer, pipeline: {}, quality: { detail: 1 }, uniforms: { uSunCol: { value: null } } };
}
/** A canvas that takes every stroke and keeps none, for the letters on the signs. */
const pen = new Proxy({}, { get: (_, name) => (name === "measureText" ? () => ({ width: 1 }) : name === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => pen), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => pen }) };
const finish = (steps) => { for (;;) { const { done, value } = steps.next(); if (done) return value; } };
/** How many of the arrays an area came with are still held, once the caller has let go of them. */
async function stillHeld(refs) {
  for (let i = 0; i < 5; i++) { await new Promise((resolve) => setImmediate(resolve)); gc(); }
  return Object.entries(refs).filter(([, list]) => list.some((ref) => ref.deref())).map(([name]) => name);
}
const refsOf = ({ coarse, mask, trod, tiles }) => ({
  tiles: tiles.map(({ levels }) => new WeakRef(levels[0].position)),
  pictures: [coarse, mask, trod].filter(Boolean).map((array) => new WeakRef(array)),
});

test("a built area gives back the raw ground and what its pictures were drawn from", async () => {
  const build = async () => {
    const made = await makeArea("forest", { res: 128, readFile: () => Promise.reject(new Error("none")) });
    return [refsOf(made), finish(buildPlain(context(), areaOf("forest"), made))];
  };
  const [refs, part] = await build();
  assert.deepEqual(await stillHeld(refs), []);
  assert.ok(part.object.children.length > 0);
});

test("so does the far form of the islands", async () => {
  const build = async () => {
    const made = await makeArea("island", { readFile: () => Promise.reject(new Error("none")) });
    return [refsOf(made), new FarForm(context(), made)];
  };
  const [refs, far] = await build();
  assert.deepEqual(await stillHeld(refs), []);
  assert.ok(far.object.children.length > 0);
});

test("a finished area gives back its houses as they came from the worker", async () => {
  const parts = {
    vegetation: { *grow() { yield; return { object: new Object3D(), setOn() {}, update() {}, dispose() {} }; } },
    terrain: { *stones() { yield; return Object.assign(new Object3D(), { levels: { update() {} }, dispose() {} }); } },
  };
  const build = async () => {
    const made = await makeArea("village", { res: 128, readFile: () => Promise.reject(new Error("none")) });
    const houses = made.sites.map(({ levels }) => new WeakRef(levels[0].position.array));
    return [{ ...refsOf(made), houses }, finish(buildFinished(context(), areaOf("village"), made, parts))];
  };
  const [refs, part] = await build();
  assert.ok(refs.houses.length > 0);
  assert.deepEqual(await stillHeld(refs), []);
  part.setNear(1);
  part.dispose();
});

test("the shaders of what lives in an area are made while it is built, not when somebody first sees it", async () => {
  const parts = {
    vegetation: { *grow() { yield; return { object: new Object3D(), setOn() {}, update() {}, dispose() {} }; } },
    terrain: { *stones() { yield; return Object.assign(new Object3D(), { levels: { update() {} }, dispose() {} }); } },
  };
  const made = await makeArea("beach", { res: 128, readFile: () => Promise.reject(new Error("none")) });
  const ctx = context();
  finish(buildFinished(ctx, areaOf("beach"), made, parts));
  assert.ok(ctx.renderer.made.includes("farm-wheel"));
});

test("so are the shaders of its lane", async () => {
  const made = await makeArea("village", { res: 128, readFile: () => Promise.reject(new Error("none")) });
  const ctx = context();
  finish(buildPlain(ctx, areaOf("village"), made));
  assert.ok(ctx.renderer.made.includes("lane-asphalt"));
});
