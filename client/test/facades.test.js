import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { ATLAS, BARN_DOORS, BAY, FACADE_STYLES, SURFACES, TILES, WINDOW, dressBuilding, drawFacadeAtlas, facadeTexture, facadeTint, tileRect, tiledGable } from "../public/js/view3d/assets/buildings/facades.js";
import { BUILDINGS } from "../public/js/view3d/assets/buildings/index.js";
import { createBuildingMaterials } from "../public/js/view3d/scene/buildingMerge.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { HOUSE_STYLES, houseGeometry } from "../public/js/view3d/assets/buildings/house.js";
import { dice } from "../public/js/view3d/assets/buildings/shapes.js";
import { box, colour, merge } from "../public/js/view3d/assets/geom.js";
import { seededRandom } from "../public/js/world/noise.js";

const atlas = drawFacadeAtlas();
const texel = (u, v) => {
  const [x, y] = [Math.min(ATLAS.size - 1, Math.floor(u * ATLAS.size)), Math.min(ATLAS.size - 1, Math.floor(v * ATLAS.size))];
  return atlas.subarray((y * ATLAS.size + x) * 4, (y * ATLAS.size + x) * 4 + 4);
};
const house = (style, detail, seed = 3) => houseGeometry({ style, season: "summer", detail, big: false, dice: dice(seededRandom(seed)) });

/** The atlas UV on the house's wall right behind a point a glow quad covers (its middle). */
function uvBehind(near, point, normal) {
  for (const geometry of near) {
    const { position, uv } = geometry.attributes;
    if (!uv) continue;
    for (let t = 0; t < position.count; t += 3) {
      const p = [0, 1, 2].map((k) => [position.getX(t + k), position.getY(t + k), position.getZ(t + k)]);
      const e1 = p[1].map((v, i) => v - p[0][i]);
      const e2 = p[2].map((v, i) => v - p[0][i]);
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const length = Math.hypot(...n);
      if (length === 0 || n.reduce((sum, v, i) => sum + (v / length) * normal[i], 0) < 0.99) continue;
      const q = point.map((v, i) => v - normal[i] * 0.08 - p[0][i]);
      if (Math.abs(q.reduce((sum, v, i) => sum + v * (n[i] / length), 0)) > 0.02) continue;
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const [d00, d01, d11, d20, d21] = [dot(e1, e1), dot(e1, e2), dot(e2, e2), dot(q, e1), dot(q, e2)];
      const denom = d00 * d11 - d01 * d01;
      const b1 = (d11 * d20 - d01 * d21) / denom;
      const b2 = (d00 * d21 - d01 * d20) / denom;
      if (b1 < -1e-6 || b2 < -1e-6 || b1 + b2 > 1 + 1e-6) continue;
      const b0 = 1 - b1 - b2;
      return [b0 * uv.getX(t) + b1 * uv.getX(t + 1) + b2 * uv.getX(t + 2), b0 * uv.getY(t) + b1 * uv.getY(t + 1) + b2 * uv.getY(t + 2)];
    }
  }
  return null;
}

test("tile 0 is plain white and tinted: geometry without UVs keeps its vertex colour", () => {
  assert.deepEqual([...texel(0, 0)], [255, 255, 255, 255]);
  const { u1, v1 } = tileRect(0);
  assert.deepEqual([...texel(u1 / 2, v1 / 2)], [255, 255, 255, 255]);
});

test("every style has a bay, a bay per shutter colour, a wall, a door and a roof, each its own tile", () => {
  const all = Object.values(TILES).flatMap((t) => [t.bay, ...t.shutters, t.wall, t.door, t.roof]);
  assert.equal(new Set(all).size, all.length);
  assert.ok(Math.max(...all) < ATLAS.grid * ATLAS.grid);
  for (const style of HOUSE_STYLES) assert.equal(TILES[style].shutters.length, FACADE_STYLES[style].shutters.length);
});

test("a bay's glass keeps its painted colour, its wall takes the house's", () => {
  const { u0, v0, u1, v1 } = tileRect(TILES.cottage.bay);
  assert.equal(texel((u0 + u1) / 2, v0 + (v1 - v0) * (1.6 / 3))[3], 0, "glass");
  assert.equal(texel(u0 + (u1 - u0) * 0.04, v0 + (v1 - v0) * 0.95)[3], 255, "plaster");
});

test("every window that glows at night glows over painted glass, and the door's over the door", () => {
  for (const style of HOUSE_STYLES) {
    for (const detail of [false, true]) {
      for (const seed of [3, 8]) {
        const made = house(style, detail, seed);
        assert.ok(made.glows.length > 0);
        for (const glow of made.glows) {
          glow.computeBoundingBox();
          const middle = glow.boundingBox.getCenter(glow.boundingBox.min.clone()).toArray();
          const normal = [glow.attributes.normal.getX(0), glow.attributes.normal.getY(0), glow.attributes.normal.getZ(0)];
          const uv = uvBehind(made.near, middle, normal);
          assert.ok(uv, `${style} ${detail}: a wall behind the glow at ${middle.map((v) => v.toFixed(1))}`);
          assert.equal(texel(...uv)[3], 0, `${style} ${detail}: painted, not plaster, behind the glow`);
        }
      }
    }
  }
});

test("windows, frames, shutters and beams are painted, not built: a house's detail adds only what has depth", () => {
  for (const style of HOUSE_STYLES) {
    const flatQuads = house(style, true).near.filter((g) => g.attributes.position.count === 6 && !g.attributes.uv);
    assert.equal(flatQuads.length, 0, style);
  }
});

test("a roof's slopes wear the roof tile in cells of at most a tile, its ends stay plain", () => {
  const roof = tiledGable(11, 7, 2.5, colour("#a0522d"), TILES.stone.roof);
  const { u0, v0, u1, v1 } = tileRect(TILES.stone.roof);
  const { uv, normal } = roof.attributes;
  for (let i = 0; i < uv.count; i += 1) {
    const slope = Math.abs(normal.getZ(i)) > 0.1 && normal.getY(i) > 0.1;
    if (slope) assert.ok(uv.getX(i) >= u0 - 1e-6 && uv.getX(i) <= u1 + 1e-6 && uv.getY(i) >= v0 - 1e-6 && uv.getY(i) <= v1 + 1e-6, `slope uv ${i}`);
    else assert.deepEqual([uv.getX(i), uv.getY(i)], [0, 0], `end uv ${i}`);
  }
});

test("textured and plain parts merge into one, the plain ones on the white tile", () => {
  const made = house("timber", false);
  const merged = merge([...made.near, ...made.far]);
  assert.ok(merged.attributes.uv);
  assert.equal(merged.attributes.uv.count, merged.attributes.position.count);
});

test("a part without its own UVs wears the grain tile, repeated in metres along its faces", () => {
  const part = dressBuilding(box(6, 3, 4, colour("#ffffff"), 0, 1.5, 0));
  const { uv, facadeTile, position, normal } = part.attributes;
  assert.ok(uv && facadeTile);
  for (let i = 0; i < position.count; i += 1) {
    assert.equal(facadeTile.getX(i), SURFACES.grain.tile);
    const [nx, ny] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i))];
    const [a, b] = nx > 0.5 ? [position.getZ(i), position.getY(i)] : ny > 0.5 ? [position.getX(i), position.getZ(i)] : [position.getX(i), position.getY(i)];
    assert.ok(Math.abs(uv.getX(i) - a / SURFACES.grain.metres) < 1e-6 && Math.abs(uv.getY(i) - b / SURFACES.grain.metres) < 1e-6, `vertex ${i}`);
  }
});

test("a part with the atlas's own UVs keeps them, marked as not repeating", () => {
  const made = house("cottage", false);
  const wall = made.near.find((g) => g.attributes.uv);
  const before = [...wall.attributes.uv.array];
  const dressed = dressBuilding(wall);
  assert.deepEqual([...dressed.attributes.uv.array], before);
  assert.ok(dressed.attributes.facadeTile.array.every((v) => v === 0));
});

test("every building's parts come dressed: one merge of any of them has UVs and a tile on every vertex", () => {
  for (const [id, asset] of Object.entries(BUILDINGS)) {
    const { near, far } = asset.parts({ season: "summer" });
    for (const part of [...near, ...far]) {
      assert.ok(part.geometry.attributes.uv, `${id} uv`);
      assert.ok(part.geometry.attributes.facadeTile, `${id} tile`);
    }
  }
});

test("the grain tile darkens a wall only a little: its mean stays near white", () => {
  const { u0, v0, u1, v1 } = tileRect(SURFACES.grain.tile);
  let sum = 0;
  let n = 0;
  for (let v = v0; v < v1; v += 0.0005) for (let u = u0; u < u1; u += 0.0005) { sum += texel(u, v)[1]; n += 1; }
  assert.ok(sum / n > 0.9 * 255, `mean ${(sum / n).toFixed(0)}`);
  assert.equal(texel((u0 + u1) / 2, (v0 + v1) / 2)[3], 255);
});

test("the building material reads the atlas once a pixel: no tri-planar grain any more", () => {
  const made = [];
  const { solid } = createBuildingMaterials({ uniforms: createSharedUniforms(), facades: new THREE.Texture(), own: (r) => (made.push(r), r) });
  const shader = { uniforms: {}, vertexShader: "#include <uv_vertex>\n#include <project_vertex>", fragmentShader: "#include <map_fragment>\n#include <color_fragment>" };
  solid.onBeforeCompile(shader);
  assert.doesNotMatch(shader.fragmentShader, /uGrain/);
  assert.match(shader.fragmentShader, /textureGrad\(map/);
  assert.match(shader.vertexShader, /attribute float facadeTile/);
  assert.equal(solid.userData.hooks.includes(facadeTint), true);
});

test("every tile of the atlas has its own place: styles, surfaces and barn doors", () => {
  const all = [...Object.values(TILES).flatMap((t) => [t.bay, ...t.shutters, t.wall, t.door, t.roof]), ...Object.values(SURFACES).map((s) => s.tile), ...Object.values(BARN_DOORS)];
  assert.equal(new Set(all).size, all.length);
  assert.ok(Math.max(...all) < ATLAS.grid * ATLAS.grid);
});

const tileTexels = (index, pick) => {
  const { u0, v0, u1, v1 } = tileRect(index);
  const out = [];
  for (let v = v0; v < v1; v += (v1 - v0) / 64) for (let u = u0; u < u1; u += (u1 - u0) / 64) out.push(pick(texel(u, v)));
  return out;
};

test("a barn door's boards take the barn's colour, its frame and brace keep the trim's", () => {
  for (const index of Object.values(BARN_DOORS)) {
    const alphas = tileTexels(index, (t) => t[3]);
    const painted = alphas.filter((a) => a === 0).length / alphas.length;
    assert.ok(painted > 0.15 && painted < 0.6, `painted share ${painted.toFixed(2)}`);
  }
});

test("planks, stone and metal are tinted surfaces with a pattern: seams, mortar, ribs", () => {
  for (const name of ["planks", "stone", "metal"]) {
    const greys = tileTexels(SURFACES[name].tile, (t) => t[1]);
    assert.ok(tileTexels(SURFACES[name].tile, (t) => t[3]).every((a) => a === 255), name);
    assert.ok(Math.max(...greys) - Math.min(...greys) > 50, `${name} has a pattern`);
  }
});

test("the barn wears planks and painted doors, the shed metal, the castle and cathedral stone", () => {
  const tilesOf = (id) => {
    const tiles = new Set();
    for (const part of BUILDINGS[id].parts({ season: "summer" }).near) for (const v of part.geometry.attributes.facadeTile.array) tiles.add(v);
    return tiles;
  };
  const farm = tilesOf("farmstead");
  for (const tile of [SURFACES.planks.tile, SURFACES.metal.tile]) assert.ok(farm.has(tile), `farmstead tile ${tile}`);
  // The doors read the atlas at their own UVs (tile 0), inside the summer barn's dark-trimmed door.
  const { u0, v0, u1, v1 } = tileRect(BARN_DOORS.dark);
  const onDoor = BUILDINGS.farmstead.parts({ season: "summer" }).near.some(({ geometry: { attributes: { uv, facadeTile } } }) =>
    Array.from({ length: uv.count }, (_, i) => i).some((i) => facadeTile.getX(i) === 0 && uv.getX(i) >= u0 - 1e-6 && uv.getX(i) <= u1 + 1e-6 && uv.getY(i) >= v0 - 1e-6 && uv.getY(i) <= v1 + 1e-6),
  );
  assert.ok(onDoor, "a barn door");
  assert.ok(tilesOf("castle").has(SURFACES.stone.tile));
  assert.ok(tilesOf("cathedral").has(SURFACES.stone.tile));
});

test("the atlas is painted once a page: every facade texture (a baked sprite's building too) reads the same texels", () => {
  const a = facadeTexture();
  const b = facadeTexture();
  assert.notEqual(a, b, "each owner gets its own texture to dispose");
  assert.equal(a.image.data, b.image.data);
  assert.deepEqual(a.image.data.subarray(0, 64), drawFacadeAtlas().subarray(0, 64));
  a.dispose();
  b.dispose();
});

test("the parts' depth is baked in: glass is darker under its lintel, a wall darker right under a sill", () => {
  const data = drawFacadeAtlas();
  const { size, tile, grid } = ATLAS;
  const index = TILES.cottage.bay;
  const brightness = (x, y) => {
    let sum = 0;
    // A few texels along x, so the plaster's grain evens out.
    for (let i = -6; i <= 6; i += 1) {
      const column = (index % grid) * tile + Math.round((x / BAY.width) * tile) + i;
      const row = Math.floor(index / grid) * tile + Math.round((y / BAY.height) * tile);
      sum += data[(row * size + column) * 4 + 1] / 13;
    }
    return sum;
  };
  const x = WINDOW.x - WINDOW.glass[0] / 4;
  const topOfGlass = WINDOW.y + WINDOW.glass[1] / 2;
  assert.ok(brightness(x, topOfGlass - 0.05) < brightness(x, topOfGlass - 0.25) * 0.9, "under the lintel");
  const sill = WINDOW.y + WINDOW.sill[2] - WINDOW.sill[1] / 2;
  assert.ok(brightness(x, sill - 0.05) < brightness(x, sill - 0.4) * 0.85, "under the sill");
});
