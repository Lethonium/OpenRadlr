import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { BODY, PARTS } from "../public/js/view3d/assets/riders/person/body.js";
import { RIG_BONES } from "../public/js/view3d/assets/riders/rider.js";

const DATA_FILE = new URL("../public/js/view3d/assets/riders/person/bodyData.js", import.meta.url);
const WHO = ["woman", "man"];

/** The points of a body's shape (`average`, `lean`, `heavy`) as `[x, y, z]`, one per vertex. */
function shape(who, build = "average") {
  const { position, [build]: offset } = BODY.bodies[who];
  return Array.from({ length: position.length / 3 }, (_, i) => [0, 1, 2].map((k) => position[i * 3 + k] + (offset ? offset[i * 3 + k] : 0)));
}
const triangles = Array.from({ length: BODY.index.length / 3 }, (_, i) => [...BODY.index.subarray(i * 3, i * 3 + 3)]);
const partOf = (triangle) => PARTS[BODY.part[triangle[0]]];
const trunk = triangles.filter((t) => ["jersey", "shorts"].includes(partOf(t)));

/** The body's front (largest x) at height `y`, cut through the trunk's triangles. */
function front(points, y) {
  let most = -Infinity;
  for (const t of trunk) {
    t.forEach((from, i) => {
      const [a, b] = [points[from], points[t[(i + 1) % 3]]];
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) return;
      most = Math.max(most, a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
    });
  }
  return most;
}
const levels = (from, to) => Array.from({ length: 21 }, (_, i) => from + ((to - from) * i) / 20);
/** How far the fullest line of the chest stands out over the ribs below. */
const chestDepth = (points) => Math.max(...levels(0.69, 0.77).map((y) => front(points, y))) - front(points, 0.65);

test("the body leaves room for what is worn", () => assert.ok(triangles.length <= 2850, `${triangles.length}`));

test("the module stays small", () => assert.ok(gzipSync(readFileSync(DATA_FILE)).length <= 150_000));

test("a normal map stays small", () => {
  for (const who of WHO) assert.ok(readFileSync(new URL(`../public/assets/person/${who}-normal.png`, import.meta.url)).length <= 120_000, who);
});

test("the kit has no holes: every edge of it joins two triangles", () => {
  const edges = new Map();
  for (const t of triangles) {
    t.forEach((from, i) => {
      const [a, b] = [BODY.point[from], BODY.point[t[(i + 1) % 3]]].sort((x, y) => x - y);
      const edge = edges.get(`${a} ${b}`) ?? { count: 0, y: shape("man")[from][1], parts: new Set() };
      edge.count += 1;
      edge.parts.add(partOf(t));
      edges.set(`${a} ${b}`, edge);
    });
  }
  const open = [...edges.values()].filter((edge) => edge.count === 1 && [...edge.parts].some((part) => ["jersey", "sleeve", "shorts", "arm", "leg"].includes(part)));
  assert.equal(open.length, 0);
});

test("every vertex's weights add up to one, and every bone moves something", () => {
  const used = new Set();
  for (let i = 0; i < BODY.skinWeight.length; i += 4) {
    const weights = BODY.skinWeight.subarray(i, i + 4);
    assert.ok(Math.abs(weights.reduce((a, b) => a + b, 0) - 1) < 0.005);
    weights.forEach((weight, k) => weight > 0.3 && used.add(BODY.skinIndex[i + k]));
  }
  assert.equal(used.size, RIG_BONES.length);
});

for (const who of WHO) {
  test(`${who}: soles on the ground, crown at one`, () => {
    const heights = shape(who).map((p) => p[1]);
    assert.ok(Math.abs(Math.min(...heights)) < 0.003);
    assert.ok(Math.abs(Math.max(...heights) - 1) < 0.006);
  });

  test(`${who}: the chest's profile is round, not pointed`, () => {
    const points = shape(who);
    const full = levels(0.69, 0.77).reduce((best, y) => (front(points, y) > front(points, best) ? y : best));
    assert.ok(front(points, full) - (front(points, full - 0.01) + front(points, full + 0.01)) / 2 < 0.0018);
  });

  test(`${who}: a heavy build has a belly`, () => {
    assert.ok(front(shape(who, "heavy"), 0.62) - front(shape(who), 0.62) > 0.025);
  });
}

test("the woman's chest is fuller than the man's", () => {
  assert.ok(chestDepth(shape("woman")) > chestDepth(shape("man")) + 0.003, `${chestDepth(shape("woman"))} ${chestDepth(shape("man"))}`);
});

test("the mouth is closed: dark cloth of its own fills exactly the gap between the lips", () => {
  const mouth = triangles.filter((t) => partOf(t) === "mouth");
  assert.ok(mouth.length >= 4);
  for (const who of WHO) {
    const points = shape(who);
    const lips = BODY.bodies[who].mouth;
    for (const i of new Set(mouth.flat())) {
      assert.ok(Math.abs(points[i][2]) <= lips.corner[0] + 0.001 && Math.abs(points[i][1] - lips.y) < 0.006, `${who}: ${points[i]}`);
    }
  }
  const edges = new Map();
  for (const t of triangles.filter((one) => ["head", "mouth"].includes(partOf(one)))) t.forEach((from, k) => {
    const key = [BODY.point[from], BODY.point[t[(k + 1) % 3]]].sort((a, b) => a - b).join();
    edges.set(key, [...(edges.get(key) ?? []), partOf(t)]);
  });
  const alone = [...edges.values()].filter((parts) => parts.length === 1 && parts[0] === "mouth");
  assert.equal(alone.length, 0, "its rim is the lips' own");
});
