import { test } from "node:test";
import assert from "node:assert/strict";
import { hemiOctEncode, hemiOctDecode, viewDirections, cellFor, OCTAHEDRAL_GLSL } from "../public/js/view3d/bake/octahedral.js";

const normalize = (v) => {
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
};
const assertClose = (a, b, eps) => a.forEach((c, i) => assert.ok(Math.abs(c - b[i]) < eps, `${a} vs ${b}`));

test("encode and decode are inverse over the upper hemisphere", () => {
  for (const dir of [[0, 1, 0], [1, 0, 0], [0, 0.2, -0.98], [0.5, 0.5, 0.707], [-0.3, 0.1, 0.6]]) {
    const n = normalize(dir);
    assertClose(hemiOctDecode(...hemiOctEncode(n)), n, 1e-6);
  }
});

test("straight down maps to the centre cell", () => {
  const { x, y } = cellFor([0, 1, 0], 7);
  assert.deepEqual({ x, y }, { x: 3, y: 3 });
});

test("every view direction falls in its own cell", () => {
  viewDirections(8).forEach((dir, i) => {
    const cell = cellFor(dir, 8);
    assert.deepEqual([cell.x, cell.y], [i % 8, Math.floor(i / 8)]);
  });
});

test("blend weights are three cells summing to one", () => {
  const { weights } = cellFor(normalize([0.3, 0.4, -0.2]), 8);
  assert.equal(weights.length, 3);
  assert.ok(Math.abs(weights.reduce((a, w) => a + w.w, 0) - 1) < 1e-9);
  for (const w of weights) assert.ok(w.x >= 0 && w.x < 8 && w.y >= 0 && w.y < 8 && w.w >= 0);
});

test("a view direction blends fully with its own cell", () => {
  const dir = viewDirections(8)[19];
  const top = cellFor(dir, 8).weights.reduce((a, b) => (b.w > a.w ? b : a));
  assert.deepEqual([top.x, top.y, Math.round(top.w * 1e6) / 1e6], [3, 2, 1]);
});

test("a direction below the horizon is treated as on it, never NaN", () => {
  const [u, v] = hemiOctEncode([0, -1, 0]);
  assert.ok(Number.isFinite(u) && Number.isFinite(v));
  const [u2, v2] = hemiOctEncode([0.6, -0.8, 0]);
  assert.ok(Number.isFinite(u2) && Number.isFinite(v2));
});

test("the shader chunk defines the same two functions", () => {
  assert.match(OCTAHEDRAL_GLSL, /vec2 hemiOctEncode\(vec3/);
  assert.match(OCTAHEDRAL_GLSL, /vec3 hemiOctDecode\(vec2/);
});
