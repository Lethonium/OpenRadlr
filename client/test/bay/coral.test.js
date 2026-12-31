import assert from "node:assert/strict";
import { test } from "node:test";

import { CORAL } from "../../public/bay/src/worlds/bay/life-coral.js";
import { PART } from "../../public/bay/src/worlds/bay/life-geo.js";

const KINDS = [["fan", 0], ["fan", 1], ["cups", 0], ["jelly", 0]];
const levels = (kind, v) => [0, 1, 2].map((lod) => CORAL[kind](lod, v));
const bytesOf = (g) => [g.index, ...Object.values(g.attributes)].reduce((sum, { array }) => sum + array.byteLength, 0);

for (const [kind, v] of KINDS) {
  test(`${kind} ${v} gets simpler from level to level`, () => {
    const [fine, middle, coarse] = levels(kind, v).map((g) => g.index.count / 3);
    assert.ok(fine > 2 * middle && middle > 1.5 * coarse && coarse > 8, `${fine}, ${middle}, ${coarse}`);
  });

  test(`${kind} ${v} is about one unit tall or wide at every level`, () => {
    for (const g of levels(kind, v)) {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox, wide = Math.max(max.x - min.x, max.y - min.y, max.z - min.z);
      assert.ok(wide > 0.7 && wide < 1.6, `${wide}`);
    }
  });
}

test("the shapes of the corals take little memory", () => {
  const all = KINDS.flatMap(([kind, v]) => levels(kind, v)).reduce((sum, g) => sum + bytesOf(g), 0);
  assert.ok(all < 300e3, `${all} bytes`);
});

test("a fan is held at its foot and sways at its tips", () => {
  const { position, aA } = CORAL.fan(0, 0).attributes;
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) < 0.05) assert.ok(aA.getY(i) < 0.01);
    if (position.getY(i) > 0.8) assert.ok(aA.getX(i) === PART.ARM && aA.getY(i) > 0.15);
  }
});
