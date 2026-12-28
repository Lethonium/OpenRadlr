import { test } from "node:test";
import assert from "node:assert/strict";

import { convexOutline } from "../../tools/person/fabric.mjs";

test("the convex outline leaves the hollow points out", () => {
  const outline = convexOutline([[0, 0], [2, 0], [2, 2], [1, 0.5], [0, 2], [1, 1]]);
  assert.deepEqual(outline.map((p) => p.join()).sort(), ["0,0", "0,2", "2,0", "2,2"]);
});

test("cloth evens out a trunk without swelling it, wherever the spine is", async () => {
  const { dress, neighboursOf } = await import("../../tools/person/fabric.mjs");
  // An oval tube for a trunk, the spine's joint near its back.
  const [around, up] = [40, 40];
  const points = [];
  for (let k = 0; k <= up; k += 1) for (let i = 0; i < around; i += 1) points.push([Math.cos((i / around) * 2 * Math.PI) * 0.06 + 0.02, 0.5 + (k / up) * 0.36, Math.sin((i / around) * 2 * Math.PI) * 0.09]);
  const at = (k, i) => k * around + (i % around);
  const quads = [];
  for (let k = 0; k < up; k += 1) for (let i = 0; i < around; i += 1) quads.push([at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1)].map((point) => [point, 0]));
  const joints = { chest: [-0.03, 0.7, 0], neck: [0, 0.86, 0] };
  for (const side of ["L", "R"]) Object.assign(joints, { [`shoulder_${side}`]: [0, 0.8, 0.1], [`elbow_${side}`]: [0, 0.6, 0.2], [`hip_${side}`]: [0, 0.5, 0.05], [`knee_${side}`]: [0, 0.3, 0.05] });
  const none = points.map(() => 0);
  const dressed = dress({ points, joints }, { triangles: quads.flatMap(([a, b, c, d]) => [[a[0], b[0], c[0]], [a[0], c[0], d[0]]]), neighbours: neighboursOf(quads, points.length), shares: { arm: none, leg: none, head: none } });
  points.forEach((point, i) => {
    if (point[1] < 0.6 || point[1] > 0.8) return;
    const moved = Math.hypot(...point.map((value, k) => value - dressed[i][k]));
    assert.ok(moved < 0.008, `${moved.toFixed(4)} at ${point.map((v) => v.toFixed(2))}`);
  });
});
