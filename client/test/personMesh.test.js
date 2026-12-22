import { test } from "node:test";
import assert from "node:assert/strict";

import { cutAlong, liftCloth, toVertices } from "../../tools/person/mesh.mjs";

const square = () => ({
  layers: [[[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]],
  perPoint: { weights: [[["a", 1]], [["b", 1]], [["b", 1]], [["a", 1]]] },
  triangles: [[0, 1, 2], [0, 2, 3]].map((corners) => ({ corners: corners.map((point) => ({ point, u: point % 3 ? 1 : 0, v: point > 1 ? 1 : 0 })), flags: {} })),
});
const X = [-0.5, 0.5, 0.5, -0.5];

test("a cut leaves no triangle across the line", () => {
  const mesh = square();
  cutAlong(mesh, "right", X);
  for (const { corners, flags } of mesh.triangles) {
    const xs = corners.map(({ point }) => mesh.layers[0][point][0]);
    assert.ok(flags.right ? Math.min(...xs) >= 0.5 : Math.max(...xs) <= 0.5);
  }
});

test("a cut keeps the area and blends what the points carry", () => {
  const mesh = square();
  cutAlong(mesh, "right", X);
  const area = mesh.triangles.reduce((sum, { corners }) => {
    const [a, b, c] = corners.map(({ point }) => mesh.layers[0][point]);
    return sum + ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  }, 0);
  assert.ok(Math.abs(area - 1) < 1e-9);
  assert.deepEqual(Object.fromEntries(mesh.perPoint.weights[4]), { a: 0.5, b: 0.5 });
});

test("lifted cloth stands off the skin and a band closes the step", () => {
  const mesh = square();
  cutAlong(mesh, "right", X);
  const flat = toVertices(mesh, ({ flags }) => (flags.right ? "cloth" : "skin"));
  const up = mesh.layers[0].map(() => [0, 0, 1]);
  const lifted = liftCloth(flat, mesh.layers, [up], { cloth: 0.1 });
  const heights = (part) => new Set(lifted.vertices.flatMap((vertex, i) => (i < flat.vertices.length && vertex.part === part ? [lifted.positions[0][i][2]] : [])));
  assert.deepEqual([...heights("cloth")], [0.1]);
  assert.deepEqual([...heights("skin")], [0]);
  assert.ok(lifted.index.length > flat.index.length);
  const uses = new Map();
  for (let i = 0; i < lifted.index.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const key = [lifted.index[i + k], lifted.index[i + ((k + 1) % 3)]].map((v) => lifted.vertices[v].point).sort((a, b) => a - b).join();
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  // Along the hem, not its two ends: those lie on the square's own rim.
  const count = mesh.layers[0].length;
  const middle = [...uses].filter(([key]) => {
    const [a, b] = key.split(",").map(Number);
    return a % count >= 4 && b % count >= 4 && Math.floor(a / count) === Math.floor(b / count);
  });
  assert.ok(middle.length > 0 && middle.every(([, count]) => count === 2), "the hem is closed");
});

test("only a face with no way out is hidden", async () => {
  const { hiddenFaces } = await import("../../tools/person/hidden.mjs");
  // A closed box of twelve triangles facing out, and a small triangle inside it.
  const points = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1, (i >> 1) & 1, i >> 2]);
  const triangles = [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]];
  points.push([0.4, 0.4, 0.5], [0.6, 0.4, 0.5], [0.5, 0.6, 0.5]);
  triangles.push([8, 9, 10]);
  assert.deepEqual([...hiddenFaces(points, triangles.map((_, i) => i), triangles)], [12]);
});
