// The lie of the land on every island as sketched, for all ground that is not finished yet. A finished area may shape its own.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { islandAt, shoreDist } from './coast.js';
import { GRID } from './grid.js';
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

/** Metres to the waterline of the finished ground, above 0 on land: the coast with its small coves. */
const waterline = (x, z) => shoreDist(x, z) + 17 * N.fbm(x * 0.013, z * 0.013, 4);
/** How high the mountain may be so close to the sea (m): a bank, no wall, or whoever swims could not walk ashore. */
export const mountainBank = (x, z) => { const d = waterline(x, z); return d < 0 ? 0 : d * 0.62 + 0.45 * Math.max(0, d - 14); };

/** Height of the plain land and of the sea bed around it (m). */
export function plainHeight(x, z) {
  const d = waterline(x, z); if (d < 0) return Math.max(SEA_BED, d * 0.3);
  const rough = N.fbm(x * 0.0026, z * 0.0026, 2) + 0.2 * N.fbm(x * 0.012, z * 0.012, 3), island = islandAt(x, z); let h;
  if (island === 'mountain') h = mountain(x, z, d);
  else if (island === 'bay') h = 3 + 14 * smoothstep(0, 25, d) + 62 * smoothstep(10, 210, d) + 34 * rough * smoothstep(20, 170, d);
  else if (island === 'forest') h = 3 + 10 * smoothstep(0, 30, d) + 78 * smoothstep(15, 300, d) + 36 * rough * smoothstep(20, 220, d);
  else if (island === 'beach') h = 2 + 2.5 * smoothstep(8, 40, d) + 34 * smoothstep(55, 260, d) + 18 * rough * smoothstep(50, 220, d);
  else h = 2 + 20 * smoothstep(0, 55, d) + 12 * N.fbm(x * 0.02, z * 0.02, 3) * smoothstep(5, 30, d);
  return Math.min(island === 'mountain' ? mountainBank(x, z) : d * 0.48 + 1.9 * Math.max(0, d - 45), Math.max(h, 1.5 + clamp(d * 0.12, 0, 12)));
}
