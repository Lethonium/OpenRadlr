import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { TREE_ATLAS } from "../../public/bay/src/worlds/bay/vegetation-needles.js";
import * as trees from "../../public/bay/src/worlds/bay/vegetation-pines.js";
import { pictureSheet } from "../../public/bay/src/worlds/bay/vegetation-far.js";

const { buildPine, NEAR_LEVELS, SPECS, HOLM_OAK, ALMOND, PLANE } = trees;
const BAY_KINDS = 12;
const ROUND_PINE = 4;
const LEVELS = Array.from({ length: NEAR_LEVELS }, (_, level) => level);
const NEW = { "holm oak": HOLM_OAK, almond: ALMOND, "plane tree": PLANE };

const triangles = (kind, level) => buildPine(kind, level).index.count / 3;

const sum = (array, of = (v) => v) => array.reduce((total, v, i) => total + of(v, i), 0);

/** What the bay's trees are made of, added up; places in the leaf picture in pixels, so that the picture may grow below them. */
function fingerprint() {
  const facts = [];
  for (let kind = 0; kind < BAY_KINDS; kind++) {
    for (const level of LEVELS) {
      const { attributes, index } = buildPine(kind, level);
      const isLeaf = (corner) => attributes.aV.getX(corner) > 0.5;
      const pixel = (v, i) => (isLeaf(i >> 1) ? Math.round(v * (i % 2 ? TREE_ATLAS.h : TREE_ATLAS.w) * 8) / 8 : v);
      facts.push(index.count, sum(index.array), sum(attributes.aV.array), sum(attributes.position.array).toFixed(1), sum(attributes.uv.array, pixel).toFixed(0));
    }
  }
  return createHash("sha1").update(facts.join()).digest("hex");
}

test("the trees of the bay grow exactly as before", () => {
  assert.equal(fingerprint(), "0dbb4f292da44b87f6ccd137a04357e5c1116aef");
});

test("the new trees come after the bay's", () => {
  assert.deepEqual([HOLM_OAK, ALMOND, PLANE], [12, 13, 14]);
  assert.equal(SPECS.length, 15);
});

for (const [name, kind] of Object.entries(NEW)) {
  test(`every level of the ${name} is lighter than the one before`, () => {
    const count = LEVELS.map((level) => triangles(kind, level));
    assert.ok(count.at(-1) > 0, "nothing in the last level");
    for (const level of LEVELS.slice(1)) assert.ok(count[level] < count[level - 1], `levels: ${count}`);
  });

  test(`the ${name} up close is no heavier than the bay's round pine`, () => {
    assert.ok(triangles(kind, 0) <= triangles(ROUND_PINE, 0), `${triangles(kind, 0)} > ${triangles(ROUND_PINE, 0)}`);
  });
}

test("the pictures of all trees fit on one sheet a phone can hold", () => {
  const { width, height } = pictureSheet(1);
  assert.ok(width <= 4608 && height <= 3552, `${width} x ${height}`);
});

test("every leaf picture has a place of its own", () => {
  const cells = Object.entries(TREE_ATLAS.cells);
  for (const [i, [a, [ax, ay, aw, ah]]] of cells.entries()) {
    assert.ok(ax + aw <= TREE_ATLAS.w && ay + ah <= TREE_ATLAS.h, `${a} is outside`);
    for (const [b, [bx, by, bw, bh]] of cells.slice(i + 1)) {
      assert.ok(ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay, `${a} lies on ${b}`);
    }
  }
});
