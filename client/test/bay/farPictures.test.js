import assert from "node:assert/strict";
import { test } from "node:test";

import { PerspectiveCamera, Vector2, Vector3 } from "../../public/bay/lib/three.module.min.js";
import { distantWood, farMaterials, farWood } from "../../public/bay/src/worlds/bay/vegetation-far.js";
import { pineMaterials, SPECS } from "../../public/bay/src/worlds/bay/vegetation-pines.js";
import { getQuality } from "../../public/bay/src/core/quality.js";

/** A pattern of dots on the screen: only a picture that is smoothed over several frames hides it. */
const DOTS = "gl_FragCoord";
const CHUNKS = ["common", "map_fragment", "color_fragment", "alphatest_fragment", "normal_fragment_begin", "lights_fragment_begin", "aomap_fragment"];

const pen = new Proxy({}, { get: (_, name) => (name === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : name === "measureText" ? () => ({ width: 1 }) : () => pen), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => pen }) };

function context(level) {
  const quality = getQuality(level);
  return { quality, uniforms: { uTime: { value: 0 }, uGust: { value: 0 }, uWind: { value: new Vector3() } } };
}
/** What the graphics card is given to draw a material's pixels with, of the parts that are the bay's own. */
function pixels(material) {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: CHUNKS.map((name) => `#include <${name}>`).join("\n") };
  material.onBeforeCompile(shader);
  return shader.fragmentShader;
}
const pictures = { colour: { texture: null }, shape: { texture: null }, unit: new Vector2(1, 1) };
const farAt = (level) => farMaterials(context(level), { uFr: { value: 0 } }, pictures).mat;
const SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** The lines that count where edges are softened by the samples of a pixel. */
const softened = (source) => source.replace(/#ifndef ALPHA_TO_COVERAGE[\s\S]*?(#else|#endif)/g, "").replace(/(#ifdef ALPHA_TO_COVERAGE[\s\S]*?)#else[\s\S]*?#endif/g, "$1");

test("on a phone far trees are mixed from their pictures without a pattern of dots", () => {
  const far = farAt("mobile");
  assert.equal(far.alphaToCoverage, true);
  assert.ok(!pixels(far).includes(DOTS));
});

test("on a computer, where frames are smoothed, the dots stay", () => {
  const far = farAt("high");
  assert.equal(far.alphaToCoverage, false);
  assert.ok(pixels(far).includes(DOTS));
});

test("on a phone near trees change their shape without a pattern of dots", () => {
  assert.ok(!softened(pixels(pineMaterials(context("mobile")).mat)).includes(DOTS));
});

/** Woods that share one material, as the bay's and those of the other islands do. */
function woods() {
  const ctx = { ...context("mobile"), camera: new PerspectiveCamera(), mirror: { camera: new PerspectiveCamera(), crop: null }, renderer: { initTexture() {} } };
  const far = farMaterials(ctx, { uFr: { value: 0 } }, { ...pictures, frames: SPECS.map(() => ({ R: 5, near: SQUARE, far: SQUARE })) });
  const trees = [{ v: 0, x: 0, y: 0, z: -80, yaw: 0, s: 1, col: [1, 1, 1] }];
  let step;
  const growing = farWood(ctx, trees, [], far, 50, 46);
  do step = growing.next(); while (!step.done);
  return { ctx, far, around: step.value, distant: distantWood(ctx, trees, far) };
}

test("a distant wood drawn first does not leave the pictures of near trees switched on after a reflection", () => {
  const { ctx, far, around, distant } = woods();
  around.onBeforeRender(ctx.renderer, null, ctx.mirror.camera);
  assert.equal(far.uOpen.value, 1);
  distant.onBeforeRender(ctx.renderer, null, ctx.camera);
  assert.equal(far.uOpen.value, 0);
});
