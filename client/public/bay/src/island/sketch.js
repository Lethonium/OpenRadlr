// The lie of the land on every island as sketched, for all ground that is not finished yet. A finished area may shape its own.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { beachHeight, sill } from './beachLand.js';
import { islandAt, shoreDist } from './coast.js';
import { GRID } from './grid.js';
import { besideIslet, isletHeight, isSmall } from './islets.js';
import { massifHeight, SUMMIT } from './massif.js';
import { roadPull } from './roads.js';
const N = makeNoise(5);
export const SEA_BED = -28;

// What the road asks for (roads.js), on a grid of 16 m where it has a say: exact is only needed close by.
const PC = 16, REACH = 300, PX = GRID.x0 + 640, PZ = -1776, PW = 101, PH = 180; let pull = null; const asked = { lift: 0, near: 0 };
/** roadPull (roads.js), fast. near is REACH or more where the road has no say. The answer is one object, filled anew by the next call. */
export function roadAsks(x, z) {
  const u = (x - PX) / PC, v = (z - PZ) / PC; asked.near = REACH; asked.lift = 0; if (u < 0 || v < 0 || u >= PW - 1 || v >= PH - 1) return asked;
  if (!pull) { pull = new Float32Array(PW * PH * 2); for (let j = 0, k = 0; j < PH; j++) for (let i = 0; i < PW; i++) { const p = roadPull(PX + i * PC, PZ + j * PC); pull[k++] = p.lift; pull[k++] = p.near; } }
  const i = u | 0, j = v | 0, f = u - i, g = v - j, k = (j * PW + i) * 2, at = (o) => lerp(lerp(pull[k + o], pull[k + 2 + o], f), lerp(pull[k + PW * 2 + o], pull[k + PW * 2 + 2 + o], f), g);
  asked.lift = at(0); asked.near = at(1); const own = smoothstep(75, 50, asked.near); if (own) { const p = roadPull(x, z); asked.lift = lerp(asked.lift, p.lift, own); asked.near = lerp(asked.near, p.near, own); }
  return asked;
}

/** The mountain with smaller gullies and ribs in it than its grid holds; they keep off the road. */
function mountain(x, z, d) {
  const { near } = roadAsks(x, z), rock = massifHeight(x, z), top = Math.hypot(x - SUMMIT.x, z - SUMMIT.z), steep = Math.hypot(massifHeight(x + 8, z) - massifHeight(x - 8, z), massifHeight(x, z + 8) - massifHeight(x, z - 8)) / 16;
  const wild = smoothstep(30, 90, near) * smoothstep(12, 60, rock) * smoothstep(20, 130, top) * smoothstep(0, 120, d) * lerp(0.35, 1, smoothstep(0.2, 0.7, steep));
  return rock + wild * (10 * (0.55 - 2.6 * Math.abs(N.fbm(x * 0.0062 + 3, z * 0.0062, 4))) + 4 * N.fbm(x * 0.02, z * 0.02, 3));
}

// Where the mountain is steep its limestone comes out in beds: a face, a sloping ledge above it, the next face. Each bed shows only here and there,
// so that there is always a way up between them.
const BED_M = 13, FACE = 0.13; // from bed to bed (m of height), and the half of it that a face takes up
/** The mountain's height h with its rock faces; near: metres to the road. */
export function faces(x, z, h, near) {
  const high = smoothstep(62, 105, h) * smoothstep(16, 38, near); if (!high) return h;
  const steep = Math.hypot(massifHeight(x + 8, z) - massifHeight(x - 8, z), massifHeight(x, z + 8) - massifHeight(x, z - 8)) / 16, from = lerp(0.3, 0.2, smoothstep(120, 200, h)), most = high * smoothstep(from, from + 0.18, steep); if (!most) return h;
  const dip = 9 * N.fbm(x * 0.0035 + 31, z * 0.0035, 2) + 1.6 * N.fbm(x * 0.03, z * 0.03 + 8, 2), t = (h + dip) / BED_M, bed = Math.floor(t), f = t - bed;
  const shown = most * smoothstep(0, 0.16, N.fbm(x * 0.0085 + bed * 5.7, z * 0.0085 - bed * 3.1, 3)); if (!shown) return h;
  return (bed + lerp(f, lerp(f, smoothstep(0.5 - FACE, 0.5 + FACE, f), 0.85), shown)) * BED_M - dip;
}

/** Metres to the waterline of the finished ground, above 0 on land: the coast with its small coves. */
const waterline = (x, z) => { const smooth = besideIslet(x, z), rough = 17 * N.fbm(x * 0.013, z * 0.013, 4); return shoreDist(x, z) + (smooth ? lerp(rough, 11 * N.fbm(x * 0.013, z * 0.013, 2), smooth) : rough); }; // at an islet without the smallest coves: its cliffs hang on this distance
/** How high the mountain may be so close to the sea (m): a bank, no wall, or whoever swims could not walk ashore. */
export const mountainBank = (x, z) => { const d = waterline(x, z); return d < 0 ? 0 : d * 0.62 + 0.45 * Math.max(0, d - 14); };

/** Height of the plain land and of the sea bed around it (m). */
export function plainHeight(x, z) {
  const d = waterline(x, z), island = islandAt(x, z), bed = d < 0 ? Math.max(SEA_BED, d * 0.3, sill(x, z)) : 0; if (island === 'beach') return beachHeight(x, z, d, bed); if (d < 0) return bed;
  const rough = N.fbm(x * 0.0026, z * 0.0026, 2) + 0.2 * N.fbm(x * 0.012, z * 0.012, 3); let h;
  if (island === 'mountain') h = mountain(x, z, d);
  else if (island === 'bay') h = 3 + 14 * smoothstep(0, 25, d) + 43 * smoothstep(10, 210, d) + 34 * rough * smoothstep(20, 170, d);
  else if (island === 'forest') h = 3 + 10 * smoothstep(0, 30, d) + 78 * smoothstep(15, 300, d) + 36 * rough * smoothstep(20, 220, d);
  else if (isSmall(x, z)) return isletHeight(x, z, d);
  else h = 2 + 20 * smoothstep(0, 55, d) + 12 * N.fbm(x * 0.02, z * 0.02, 3) * smoothstep(5, 30, d);
  return Math.min(island === 'mountain' ? mountainBank(x, z) : d * 0.48 + 1.9 * Math.max(0, d - 45), Math.max(h, 1.5 + clamp(d * 0.12, 0, 12)));
}
