import { test } from "node:test";
import assert from "node:assert/strict";

import { LAND_STYLE } from "../public/js/world/landKinds.js";
import { paintLandUse, shadeLandPaint } from "../public/js/world/landPaint.js";

const bounds = { x0: -500, z0: -500, x1: 500, z1: 500 };
const pasture = { kind: "pasture", x: 0, z: 0, width: 120, depth: 80, yaw: 0, crop: null, edge: "hedge", tint: 0.5 };
const texel = (paint, x, z) => {
  const i = Math.floor((x - paint.x0) / paint.cell);
  const j = Math.floor((z - paint.z0) / paint.cell);
  const k = (j * paint.columns + i) * 4;
  return paint.rgba.subarray(k, k + 4);
};

test("a parcel paints its kind's season colour", () => {
  const paint = paintLandUse([pasture], { bounds, season: "summer", seed: 3 });
  const [r, g, b, a] = texel(paint, 0, 0);
  const expected = LAND_STYLE.pasture.paint.summer.map((c) => 255 * c * (1 + 0.08 * pasture.tint));
  assert.equal(a, Math.round(0.85 * 255));
  for (const [got, want] of [[r, expected[0]], [g, expected[1]], [b, expected[2]]]) assert.ok(Math.abs(got - want) <= 2, `${got} vs ${want}`);
  assert.equal(texel(paint, 110, 0)[3], 0, "50 m outside the parcel nothing is painted");
});

test("the texture stays within 2048 texels", () => {
  const paint = paintLandUse([pasture], { bounds: { x0: -15000, z0: -15000, x1: 15000, z1: 15000 }, season: "summer", seed: 3 });
  assert.ok(paint.columns <= 2048 && paint.rows <= 2048);
  assert.equal(paint.rgba.length, paint.columns * paint.rows * 4);
});

test("winter paints winter", () => {
  const summer = [...texel(paintLandUse([pasture], { bounds, season: "summer", seed: 3 }), 0, 0)];
  const winter = [...texel(paintLandUse([pasture], { bounds, season: "winter", seed: 3 }), 0, 0)];
  assert.notDeepEqual(winter, summer);
  assert.ok(Math.max(...winter.slice(0, 3)) > 0.2 * 255);
});

test("an arable parcel paints its crop", () => {
  const field = { ...pasture, kind: "arable", crop: "wheat", tint: 0 };
  const [r] = texel(paintLandUse([field], { bounds, season: "summer", seed: 3 }), 0, 0);
  assert.ok(Math.abs(r - 0.7 * 255) <= 2);
});

test("in winter the parcels show only faintly through the snow", () => {
  const field = { ...pasture, kind: "arable", crop: "ploughed", tint: 0, x: 300 };
  const paint = paintLandUse([pasture, field], { bounds, season: "winter", seed: 3 });
  const snow = [0.93, 0.95, 0.98].map((c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
  for (const x of [0, 300]) {
    const [r, g, b] = texel(paint, x, 0);
    [r, g, b].forEach((got, ch) => assert.ok(Math.abs(got / 255 - snow[ch]) <= 0.15, `x ${x} channel ${ch}: ${got / 255} vs ${snow[ch]}`));
  }
});

// --- the shade baked in: the terrain shader mixes the ground's colour towards the paint by its alpha, so a texel
// (colour P, alpha a) shaded by s becomes one that gives s times the same mix ---------------------------------------

const linear = (byte) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
/** What the terrain shader draws over ground colour `ground` (linear) at texel `k`. */
const drawn = (paint, k, ground) => {
  const a = paint.rgba[k * 4 + 3] / 255;
  return [0, 1, 2].map((ch) => ground[ch] * (1 - a) + linear(paint.rgba[k * 4 + ch]) * a);
};
const field = () => paintLandUse([{ kind: "pasture", x: 0, z: 0, width: 80, depth: 80, yaw: 0, tint: 0 }], { bounds: { x0: -100, z0: -100, x1: 100, z1: 100 }, season: "summer" });
const texelAt = (paint, x, z) => Math.floor((z - paint.z0) / paint.cell) * paint.columns + Math.floor((x - paint.x0) / paint.cell);

test("a tree's shade darkens a painted field softly, every channel alike", () => {
  const paint = field();
  const k = texelAt(paint, 2, 2);
  const ground = [0.2, 0.3, 0.1];
  const before = drawn(paint, k, ground);
  shadeLandPaint(paint, [[2, 2, 8, 0.4]]);
  const after = drawn(paint, k, ground);
  const share = after[1] / before[1];
  assert.ok(share > 0.75 && share < 0.97, `kept ${share}`);
  for (const ch of [0, 2]) assert.ok(Math.abs(after[ch] / before[ch] - share) < 0.03, "every channel alike: darker, not tinted");
});

test("a tree's shade darkens unpainted ground too, as black paint over it", () => {
  const paint = field();
  const k = texelAt(paint, -90, -90);
  assert.equal(paint.rgba[k * 4 + 3], 0, "no parcel here");
  shadeLandPaint(paint, [[-90, -90, 8, 0.4]]);
  const after = drawn(paint, k, [0.2, 0.3, 0.1]);
  assert.ok(after[1] / 0.3 < 0.97 && after[1] / 0.3 > 0.75, String(after[1] / 0.3));
});

test("away from every crown the paint is left as it was", () => {
  const paint = field();
  const before = paint.rgba.slice();
  shadeLandPaint(paint, [[60, 60, 8, 0.4]]);
  const k = texelAt(paint, -20, -20);
  assert.deepEqual([...paint.rgba.subarray(k * 4, k * 4 + 4)], [...before.subarray(k * 4, k * 4 + 4)]);
});

test("a crown smaller than a texel is spread soft over its neighbours instead of one dark texel", () => {
  const paint = field();
  const k = texelAt(paint, 2, 2);
  const ground = [0.2, 0.3, 0.1];
  const before = [0, 1, 3].map((step) => drawn(paint, k + step, ground)[1]);
  shadeLandPaint(paint, [[2, 2, 2, 0.4]]);
  const [centre, next, beyond] = [0, 1, 3].map((step, i) => drawn(paint, k + step, ground)[1] / before[i]);
  assert.ok(centre < 1 && next < 1, "the neighbour darkens too");
  assert.ok(centre > 0.8, `soft, not a dark spot: ${centre}`);
  assert.ok(beyond > 0.999, "and it ends");
});

test("the baked shade is gentle: even a thick wood keeps most of the ground's colour", () => {
  const paint = field();
  const k = texelAt(paint, 2, 2);
  const ground = [0.2, 0.3, 0.1];
  const before = drawn(paint, k, ground)[1];
  const wood = [];
  for (let x = -30; x <= 30; x += 3) for (let z = -30; z <= 30; z += 3) wood.push([x, z, 6, 0.4]);
  shadeLandPaint(paint, wood);
  const kept = drawn(paint, k, ground)[1] / before;
  assert.ok(kept >= 0.7 && kept < 0.8, `kept ${kept}`);
});

test("next to a wood the shade fades over a few texels, not one", () => {
  const paint = field();
  const wood = [];
  for (let x = -60; x <= 0; x += 3) for (let z = -30; z <= 30; z += 3) wood.push([x, z, 6, 0.4]);
  const ground = [0.2, 0.3, 0.1];
  const ks = [4, 8, 12, 16].map((x) => texelAt(paint, x + 2, 2));
  const before = ks.map((k) => drawn(paint, k, ground)[1]);
  shadeLandPaint(paint, wood);
  const kept = ks.map((k, i) => drawn(paint, k, ground)[1] / before[i]);
  const between = (v) => v > kept[0] + 0.03 && v < 0.99;
  assert.ok(between(kept[1]) && between(kept[2]), `two texels between the wood's shade and none: ${kept.map((v) => v.toFixed(2))}`);
});
