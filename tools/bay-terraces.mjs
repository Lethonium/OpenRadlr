/**
 * Lays out the olive terraces between the fishing port and the village: where their walls run, where steps lead through them, where the trees and the
 * hut stand. All of it follows from the slope there, which is too slow to work out on a phone, so it is written to
 * client/public/bay/src/island/terraceLines.js. Run it with `make bay-terraces` after changing the land there or island/terraces.js, then
 * `make bay-ground`.
 */
import { writeFileSync } from "node:fs";

import { makeNoise, rng } from "../client/public/bay/src/core/noise.js";
import { nearRoad } from "../client/public/bay/src/island/roads.js";
import { evenSlope, FIELD, inTerraces, RISE, wildness } from "../client/public/bay/src/island/terraces.js";

const OUT = process.env.OUT ?? new URL("../client/public/bay/src/island/terraceLines.js", import.meta.url);

/** Walls and trees stand where the strips are at least so much there (0...1); a wall is built in pieces of so many metres, cut where two areas meet. */
const ENOUGH = 0.42, PIECE = 24, STEP = 2.4, BORDER_Z = 640;
/** Metres between two flights of steps in one wall, and between two trees of a strip. */
const FLIGHTS = 95, SPACING = 8.2;
const OLD = 8, YOUNG = 9, ALMOND = 13; // kinds of trees (worlds/bay/vegetation-pines.js)
/** The hut stands beside the road, about so far up from the port and so far from the asphalt (m). */
const HUT_AT = { s: 300, d: 17 };

const CELL = 2, W = Math.round((FIELD.x1 - FIELD.x0) / CELL), H = Math.round((FIELD.z1 - FIELD.z0) / CELL);
const X = (i) => FIELD.x0 + i * CELL, Z = (j) => FIELD.z0 + j * CELL;
const slope = Float64Array.from({ length: (W + 1) * (H + 1) }, (_, n) => evenSlope(X(n % (W + 1)), Z(Math.floor(n / (W + 1)))));
const at = (i, j) => slope[j * (W + 1) + i];
const N = makeNoise(77), round = (v) => Math.round(v * 100) / 100;
/** The way straight up from a place, as a unit vector. */
const uphill = (x, z) => { const a = evenSlope(x + 1, z) - evenSlope(x - 1, z), b = evenSlope(x, z + 1) - evenSlope(x, z - 1), l = Math.hypot(a, b) || 1; return [a / l, b / l]; };

/** The lines on which the even slope is y high, each with the higher ground on its left when seen from above (z down). */
function contours(y) {
  const next = new Map(), ends = new Set();
  const cross = (i0, j0, i1, j1) => { const a = at(i0, j0), b = at(i1, j1), t = (y - a) / (b - a); return { key: `${i0},${j0},${i1},${j1}`, p: [X(i0 + (i1 - i0) * t), Z(j0 + (j1 - j0) * t)] }; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], high = corners.map(([a, b]) => at(a, b) >= y); let from = null, to = null;
    for (let q = 0; q < 4; q++) { const r = (q + 1) % 4; if (high[q] === high[r]) continue; const [p, o] = [corners[q], corners[r]].sort((a, b) => a[0] - b[0] || a[1] - b[1]), c = cross(...p, ...o); if (high[q]) to = c; else from = c; }
    if (from && to) { next.set(from.key, { p: from.p, to: to.key, end: to.p }); ends.add(to.key); }
  }
  const lines = []; for (const start of [...next.keys()].filter((key) => !ends.has(key))) { const line = []; let key = start, last; while (next.has(key)) { const own = next.get(key); next.delete(key); line.push(own.p); last = own.end; key = own.to; } line.push(last); lines.push(line); }
  return lines;
}
/** Points along a line, every `step` metres, first smoothed. */
function even(line, step) {
  let soft = line; for (let n = 0; n < 4; n++) soft = soft.map((p, i) => (i && i < soft.length - 1 ? [(soft[i - 1][0] + 2 * p[0] + soft[i + 1][0]) / 4, (soft[i - 1][1] + 2 * p[1] + soft[i + 1][1]) / 4] : p));
  const out = [soft[0]]; let left = step; for (let i = 1; i < soft.length; i++) { let [x, z] = soft[i - 1], l = Math.hypot(soft[i][0] - x, soft[i][1] - z); while (l >= left) { const t = left / l; x += (soft[i][0] - x) * t; z += (soft[i][1] - z) * t; out.push([x, z]); l -= left; left = step; } left -= l; }
  return out;
}
/** The parts of a line that lie in the terraces. */
const parts = (line, enough) => { const out = [[]]; for (const p of line) { if (inTerraces(...p) >= enough) out[out.length - 1].push(p); else if (out[out.length - 1].length) out.push([]); } return out.filter((part) => part.length); };

const r = rng(4711), walls = [], flights = [], trees = [], [k0, k1] = [Math.ceil(FIELD.low / RISE), Math.floor(Math.max(...slope) / RISE)];
for (let k = k0; k <= k1; k++) for (const line of contours(k * RISE)) for (const part of parts(even(line, 0.6), ENOUGH)) {
  const long = (part.length - 1) * 0.6; if (long < 7) continue;
  // steps, first where a strip has no other way up, well away from the wall's ends
  const count = long < 26 ? 0 : Math.max(1, Math.round(long / FLIGHTS)), gaps = [];
  for (let n = 0; n < count; n++) {
    let best = null; for (let q = 0; q < 14; q++) { const i = Math.round(((n + 0.2 + 0.6 * r()) / count) * (part.length - 1)), [x, z] = part[i], far = Math.min(i, part.length - 1 - i) * 0.6; if (far < 8 || Math.abs(z - BORDER_Z) < 6 || inTerraces(x, z) < 0.98 || wildness(x, z) > 0.3) continue; const score = Math.abs((nearRoad(x, z, 120, 'climb')?.d ?? 120) - 26) + 8 * r(); if (!best || score < best.score) best = { i, x, z, score }; }
    if (best) { const [dx, dz] = uphill(best.x, best.z); flights.push([round(best.x), round(best.z), Math.round(dx * 1e4) / 1e4, Math.round(dz * 1e4) / 1e4, k]); gaps.push(best.i * 0.6); }
  }
  // the wall between them, in pieces
  const cuts = [0, long, ...gaps]; for (let i = 1; i < part.length; i++) if (part[i][1] < BORDER_Z !== part[i - 1][1] < BORDER_Z) cuts.push((i - 0.5) * 0.6); cuts.sort((a, b) => a - b);
  for (let c = 1; c < cuts.length; c++) {
    const from = cuts[c - 1] + (gaps.includes(cuts[c - 1]) ? 0.8 : 0), to = cuts[c] - (gaps.includes(cuts[c]) ? 0.8 : 0), n = Math.ceil((to - from) / PIECE); if (to - from < 0.8) continue;
    const point = (u) => { const i = Math.min(part.length - 2, Math.floor(u / 0.6)), t = u / 0.6 - i; return [round(part[i][0] + (part[i + 1][0] - part[i][0]) * t), round(part[i][1] + (part[i + 1][1] - part[i][1]) * t)]; };
    for (let q = 0; q < n; q++) { const a = from + ((to - from) * q) / n, b = from + ((to - from) * (q + 1)) / n, m = Math.max(1, Math.round((b - a) / STEP)); walls.push({ k, ends: [q === 0 && !(cuts[c - 1] > 0 && !gaps.includes(cuts[c - 1])), q === n - 1 && !(cuts[c] < long && !gaps.includes(cuts[c]))], line: Array.from({ length: m + 1 }, (_, i) => point(a + ((b - a) * i) / m)) }); }
  }
}

// the hut, on a strip's middle
let hut = null; for (let k = k0; k <= k1; k++) for (const line of contours((k + 0.52) * RISE)) for (const [x, z] of even(line, 1)) { const road = nearRoad(x, z, 40, 'climb'); if (!road || inTerraces(x, z) < 0.99) continue; const [dx, dz] = uphill(x, z), score = Math.abs(road.s - HUT_AT.s) * 0.3 + Math.abs(road.d - HUT_AT.d) + (evenSlope(x, z) > road.y ? 0 : 60); if (!hut || score < hut.score) hut = { x: round(x), z: round(z), yaw: Math.round(Math.atan2(dx, dz) * 1e3) / 1e3, k, score }; } delete hut.score;

// trees in uneven rows along the strips; where nobody works any more they stand further apart
for (let k = k0 - 1; k <= k1; k++) for (const line of contours((k + 0.5) * RISE)) {
  const all = even(line, 0.5); let u = SPACING * r();
  while (u < (all.length - 1) * 0.5) {
    const [x0, z0] = all[Math.floor(u / 0.5)], [dx, dz] = uphill(x0, z0), off = (r() - 0.5) * 4.4, x = x0 + dx * off, z = z0 + dz * off, lot = r(), kind = r(), size = r(), yaw = r(), wild = wildness(x, z); u += SPACING * (0.78 + 0.5 * r());
    if (inTerraces(x, z) < 0.9 || lot < 0.1 + 0.4 * wild || (nearRoad(x, z, 8)?.d ?? 8) < 6.4) continue;
    const s = 0.82 + 0.42 * size, almond = N.n2(x * 0.013 + 3, z * 0.013) > 0.66 && wild < 0.3; if (Math.hypot(x - hut.x, z - hut.z) < 6.5 || flights.some(([a, b, c, d]) => Math.hypot(x - a - 1.6 * c, z - b - 1.6 * d) < 4.2)) continue;
    trees.push([almond || kind < 0.05 ? ALMOND : kind < 0.62 ? OLD : YOUNG, round(x), round(z), round(almond ? s * 0.9 : s), round(yaw * 6.28)]);
  }
}

const rows = (list) => list.map((one) => `  ${JSON.stringify(one)},`).join("\n");
writeFileSync(OUT, `// Made by tools/bay-terraces.mjs, do not edit: the walls of the olive terraces, the steps through them, their trees and the hut.
/** Flights of steps: x, z of the wall's face, the way up (unit vector), and the strip they lead up to. */
export const STEPS_AT = [
${rows(flights)}
];
/** Walls: the strip that each holds, whether it ends there, and its face, the higher ground on the left when seen from above. */
export const WALL_LINES = [
${walls.map(({ k, ends, line }) => `  { k: ${k}, ends: [${ends.map(Number)}], line: ${JSON.stringify(line)} },`).join("\n")}
];
/** Trees: kind, x, z, size, turn. */
export const OLIVES = [
${rows(trees)}
];
export const HUT = { x: ${hut.x}, z: ${hut.z}, yaw: ${hut.yaw}, k: ${hut.k} };
`);
const metres = walls.reduce((s, w) => s + w.line.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - w.line[i][0], p[1] - w.line[i][1]), 0), 0);
console.log(`${walls.length} walls, ${Math.round(metres)} m, ${flights.length} flights of steps, ${trees.length} trees, strips ${k0} to ${k1}, hut at ${hut.x}, ${hut.z}`);
