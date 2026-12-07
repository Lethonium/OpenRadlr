import { test } from "node:test";
import assert from "node:assert/strict";

import { growth } from "../public/js/view3d/assets/nature/cinematic/derive.js";
import { sprayTexture } from "../public/js/view3d/assets/nature/cinematic/sprayTexture.js";

const SIZE = 128;
const texelsOf = (id, season) => {
  const { rules, grown } = growth(id, season);
  return sprayTexture(grown, rules, season, { size: SIZE, radius: 1.2 });
};
/** Each 2 × 2 tile's texels as [r, g, b, a] lists. */
const tiles = (map) => {
  const { data } = map.image;
  const half = SIZE / 2;
  return [0, 1, 2, 3].map((t) => {
    const list = [];
    for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) {
      const i = ((y + (t >> 1) * half) * SIZE + x + (t & 1) * half) * 4;
      list.push([data[i], data[i + 1], data[i + 2], data[i + 3]]);
    }
    return list;
  });
};
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test("a broadleaf's card texture is leaves over a part of each tile", () => {
  for (const tile of tiles(texelsOf("broadleaf", "summer"))) {
    const share = tile.filter((t) => t[3] > 0).length / tile.length;
    assert.ok(share > 0.3 && share < 0.8, `covered ${share}`);
  }
});

test("a broadleaf's card texture is in its summer colours", () => {
  const { rules } = growth("broadleaf", "summer");
  const opaque = tiles(texelsOf("broadleaf", "summer")).flat().filter((t) => t[3] > 0);
  const mean = [0, 1, 2].map((k) => opaque.reduce((s, t) => s + t[k], 0) / opaque.length / 255);
  const palette = rules.palette.summer.map(hexRgb);
  const target = [0, 1, 2].map((k) => palette.reduce((s, c) => s + c[k], 0) / palette.length / 255);
  assert.ok(Math.hypot(...mean.map((m, k) => m - target[k])) < 0.15, `mean ${mean} vs ${target}`);
});

test("a pine's winter cards carry snow", () => {
  const snowy = tiles(texelsOf("pine", "winter")).flat().filter((t) => t[3] > 0 && t[0] > 215 && t[1] > 220 && t[2] > 225);
  assert.ok(snowy.length > 0);
});

test("an almond's spring cards carry blossom", () => {
  const { rules } = growth("almond", "spring");
  const pink = rules.blossom.colours.map(hexRgb);
  const near = tiles(texelsOf("almond", "spring")).flat().filter((t) => t[3] > 0 && pink.some((c) => Math.hypot(t[0] - c[0], t[1] - c[1], t[2] - c[2]) < 40));
  assert.ok(near.length > 50, `blossom texels ${near.length}`);
});

test("a bare winter tree has no card texture", () => {
  assert.equal(texelsOf("broadleaf", "winter"), null);
});

test("the same tree bakes the same texture", () => {
  assert.deepEqual(texelsOf("olive", "summer").image.data, texelsOf("olive", "summer").image.data);
});
