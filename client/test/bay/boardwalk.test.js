/** The boardwalks as they are built: boards, posts, ropes, and what walkers stand on. */
import test from "node:test";
import assert from "node:assert/strict";
import { Colliders } from "../../public/bay/src/player.js";
import { boardwalk, PIECES } from "../../public/bay/src/worlds/bay/buildings-decks.js";
import { site } from "../../public/bay/src/worlds/bay/buildings-parts.js";
import { DECKS, deckOf } from "../../public/bay/src/worlds/bay/decks.js";
import { openShape } from "../../public/bay/src/worlds/bay/ground.js";
import { jettyTop } from "../../public/bay/src/worlds/bay/layout.js";
import { overWay } from "../../public/bay/src/worlds/bay/vegetation-forest.js";
import { skeleton } from "../../public/bay/src/worlds/bay/vegetation-pines.js";

const STEP = 0.48;
const ctx = { quality: { detail: 1 }, heightfield: { heightAt: openShape } };
const built = PIECES.map((piece, i) => {
  const K = site(ctx, "", 700 + i);
  boardwalk(K, ctx, piece);
  return { piece, K };
});
const solid = new Colliders(built.flatMap(({ K }) => K.s.cols));

test("every boardwalk is built from one end to the other", () => {
  for (const { id, length } of DECKS) {
    const pieces = PIECES.filter((p) => p.id === id);
    assert.equal(pieces[0].from, 0);
    assert.equal(pieces.at(-1).to, length);
    pieces.slice(1).forEach((p, i) => assert.equal(p.from, pieces[i].to));
  }
});

for (const { id, half, points } of DECKS) {
  test(`walkers cross the boardwalk "${id}" on its planks`, () => {
    for (const p of points.slice(2, -2)) {
      for (const aside of [-0.8, 0, 0.8]) {
        const [x, z] = [p.x - p.dz * half * aside, p.z + p.dx * half * aside];
        const { y } = solid.topAt(x, z, p.y + STEP);
        assert.ok(Math.abs(Math.max(y, openShape(x, z)) - p.y) < 0.2, `${(y - p.y).toFixed(2)} m off at ${p.s.toFixed(0)} m, ${aside}`);
      }
    }
  });

  test(`nothing stands in the way on the boardwalk "${id}"`, () => {
    for (const p of points) {
      const body = { x: p.x, y: p.y, z: p.z };
      assert.ok(!solid.push(body, half - 0.1, p.y + STEP, p.y + 1.9), `at ${p.s.toFixed(0)} m`);
    }
  });
}

test("a rope keeps walkers from falling where a boardwalk stands high", () => {
  const { points, half } = deckOf("cliffs");
  const high = points.filter((p) => p.y - openShape(p.x, p.z) > 4);
  assert.ok(high.length > 20);
  for (const p of high) {
    for (const side of [-1, 1]) {
      const [x, z] = [p.x - p.dz * side * half, p.z + p.dx * side * half];
      if (p.y - openShape(x - p.dz * side * 0.9, z + p.dx * side * 0.9) < 1) continue; // rock, not a drop
      assert.ok(solid.push({ x, y: p.y, z }, 0.3, p.y + 0.5, p.y + 1.7), `open at ${p.s.toFixed(0)} m`);
    }
  }
});

test("on the jetty one steps off the ferry's boardwalk to its wide side where it is a step high", () => {
  const { points, half, length } = deckOf("ferry");
  for (const p of points.filter(({ s }) => s > length - 3)) {
    assert.ok(!solid.push({ x: p.x - p.dz * half, y: p.y, z: p.z + p.dx * half }, 0.3, p.y + STEP, p.y + 1.7), `closed at ${p.s.toFixed(0)} m`);
  }
});

test("a boardwalk's posts reach down into the ground", () => {
  for (const { K } of built) {
    for (const post of K.s.cols.filter((c) => c.kind === "cyl")) assert.ok(post.y0 <= Math.max(openShape(post.x, post.z), jettyTop(post.x, post.z)), `a post hangs at ${post.x.toFixed(0)}, ${post.z.toFixed(0)}`);
  }
});

test("a boardwalk is light enough to stand among the bay's houses", () => {
  const triangles = built.map(({ K }) => K.s.geometry().index.count / 3);
  assert.ok(Math.max(...triangles) < 12_000, `${Math.max(...triangles)} in one piece`);
});

test("no crown hangs into the way of a rider, others may stand close by", () => {
  const { points, half } = deckOf("bridge");
  const p = points[120];
  const pine = (beside, y) => ({ v: 4, x: p.x - p.dz * (half + beside), z: p.z + p.dx * (half + beside), y, s: 1, yaw: 0, w: skeleton(4).wide });
  assert.equal(overWay(pine(1.5, p.y - 4)), true);
  assert.equal(overWay(pine(1.5, p.y - 14)), false);
  assert.equal(overWay(pine(9, p.y - 4)), false);
  assert.equal(overWay(pine(-half, p.y - 1)), true, "a trunk through the planks");
});
