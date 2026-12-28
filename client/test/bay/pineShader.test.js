import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../public/bay/lib/three.module.min.js";
import { FADE_FS } from "../../public/bay/src/assets/lod.js";
import { pineFragment } from "../../public/bay/src/worlds/bay/vegetation-pines.js";

// Once a pixel is discarded, dFdx and dFdy of the pixels beside it are undefined. On some graphics cards the bark's
// normal then came out as NaN, and whole trunks lit up white while a tree changed from one level of detail to the next.
test("a tree that fades drops its pixels only after the bark has been compared with the pixels beside it", () => {
  const shader = pineFragment(THREE.ShaderLib.standard.fragmentShader, { still: false });
  assert.ok(shader.includes(FADE_FS));
  assert.ok(shader.indexOf(FADE_FS) > shader.lastIndexOf("dFdy("));
});

test("a tree that fades drops its pixels before the light on them is worked out", () => {
  const shader = pineFragment(THREE.ShaderLib.standard.fragmentShader, { still: false });
  assert.ok(shader.indexOf(FADE_FS) < shader.indexOf("#include <lights_fragment_begin>"));
});

test("with smoothed edges a tree fades by its cover, not by dropped pixels", () => {
  assert.ok(!pineFragment(THREE.ShaderLib.standard.fragmentShader, { still: true }).includes(FADE_FS));
});
