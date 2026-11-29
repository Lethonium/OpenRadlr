import { test } from "node:test";
import assert from "node:assert/strict";
import { atlasLayout } from "../public/js/view3d/bake/atlasLayout.js";

const EIGHT = ["broadleaf", "birch", "poplar", "cypress", "pine", "olive", "almond", "umbrellaPine"];

test("eight kinds of 8×8 tiles of 64 px fit in 2048×1024", () => {
  const layout = atlasLayout(EIGHT, { grid: 8, tile: 64 });
  assert.deepEqual([layout.width, layout.height], [2048, 1024]);
});

test("blocks never overlap and lie inside the atlas", () => {
  const layout = atlasLayout(EIGHT, { grid: 8, tile: 96 });
  const blocks = [...layout.kinds.values()];
  for (const a of blocks) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.size <= layout.width && a.y + a.size <= layout.height);
    for (const b of blocks) {
      if (a === b) continue;
      const apart = a.x + a.size <= b.x || b.x + b.size <= a.x || a.y + a.size <= b.y || b.y + b.size <= a.y;
      assert.ok(apart, `${a.index} and ${b.index} overlap`);
    }
  }
});

test("a layout that does not fit throws", () => {
  assert.throws(() => atlasLayout([...EIGHT, "bush"], { grid: 8, tile: 192 }), /does not fit/);
});

test("a kind's index is its position in the list", () => {
  assert.equal(atlasLayout(EIGHT, { grid: 8, tile: 64 }).kinds.get("pine").index, 4);
});

test("the atlas is packed tightly, not rounded up to powers of two", () => {
  const layout = atlasLayout(EIGHT, { grid: 8, tile: 96 });
  assert.deepEqual([layout.width, layout.height], [3072, 1536]);
});
