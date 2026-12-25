// The one function behind every height on the island: the ground files, the ground computed on the device and the far form are all made from it.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { BAY_GROUND } from '../worlds/bay/ground.js';
import { melt, shoreDist } from './coast.js';
import { areaOf, outside } from './grid.js';
import { massifHeight, SUMMIT } from './massif.js';
import { CROSSING, crossingKind, nearRoad, TURNS } from './roads.js';
import { levelled } from './pads.js';
import { faces, mountainBank, plainHeight, roadAsks } from './sketch.js';
export { SEA_BED } from './sketch.js';
const N = makeNoise(370);

/** Over this width (m) the bay's hills run on beyond its edge before the land follows the island's shape; where the coast is close they break off sooner. */
export const SEAM_M = 160;
const seam = (x, z) => SEAM_M * lerp(0.3, 1, smoothstep(20, 170, shoreDist(x, z)));
/** Up to the second distance from the road (m) the land leans towards it, up to the first it is the road's own flank. */
const FLANK = [25, 170];
/** From here to the side (m) the lane's bank may begin, one metre up or down for each metre. */
const BANK = 2.8, FLAT = 2.4;
const BAY = areaOf('bay');

// Around the lane's end the last rise is nowhere steeper than a walker can climb, and the summit has a level place for its chapel.
const TOP = TURNS[1], EASY = 0.72;
/** Height of the ground at the chapel (m). */
export const CHAPEL_Y = SUMMIT.y;
function summitRise(x, z, h) { const r = Math.hypot(x - TOP.x, z - TOP.z); if (r > 90) return h; const own = lerp(CHAPEL_Y, h, smoothstep(5, 24, Math.hypot(x - SUMMIT.x, z - SUMMIT.z))); return -melt(-own, -(TOP.y + EASY * Math.max(0, r - TOP.r - 1)), 3); }

/** The land from the road's point of view: its flank close by, the sketched land further away, and the lane itself flat across. */
function roadLand(x, z) {
  const { lift, near } = roadAsks(x, z), land = near < FLANK[1] ? 1 - smoothstep(...FLANK, near) : 0; if (!land) return faces(x, z, plainHeight(x, z), near);
  const y = massifHeight(x, z) + lift, rough = smoothstep(6, 60, near), flank = y + rough * (3 * N.fbm(x * 0.009, z * 0.009, 3) + 1.1 * N.fbm(x * 0.05, z * 0.05, 2));
  const own = land === 1 ? flank : lerp(plainHeight(x, z), near < 60 ? flank : Math.min(flank, mountainBank(x, z) + 60 * smoothstep(100, 60, near)), land), h = levelled(x, z, summitRise(x, z, faces(x, z, own, near))); if (near > 60) return h;
  const road = nearRoad(x, z, 48, 'climb'); if (!road) return h;
  const { d } = road, off = d < FLAT ? 0 : Math.max(0, d - BANK) + 0.05 * Math.max(0, d - 11) ** 2;
  return road.y + clamp(h - road.y, -off, off);
}

/** The land before the crossing was cut into it: what its line is looked for on, and what the bay's trees and rocks were drawn by lot on. */
export function wildShape(x, z) {
  const beyond = outside(BAY, x, z); if (beyond === 0) return BAY_GROUND.shape(x, z);
  const own = beyond >= SEAM_M ? 1 : smoothstep(0, seam(x, z), beyond);
  return own === 1 ? roadLand(x, z) : BAY_GROUND.shape(x, z) * (1 - own) + roadLand(x, z) * own;
}

/** The lane into the bay changes the ground only so far from its middle (m). */
export const LANE_REACH = 8;
const [HEAD_A, HEAD_B] = [CROSSING.bridge.from, CROSSING.bridge.to].map((s) => CROSSING.points.find((p) => p.s >= s)), SPAN = Math.hypot(HEAD_B.x - HEAD_A.x, HEAD_B.z - HEAD_A.z), AX = (HEAD_B.x - HEAD_A.x) / SPAN, AZ = (HEAD_B.z - HEAD_A.z) / SPAN;
/** Under the bridge the ground keeps below the deck. */
function underDeck(x, z, h) { const u = (x - HEAD_A.x) * AX + (z - HEAD_A.z) * AZ, w = (z - HEAD_A.z) * AX - (x - HEAD_A.x) * AZ; return u < 0.8 || u > SPAN - 0.8 || Math.abs(w) > 4 ? h : Math.min(h, lerp(HEAD_A.y, HEAD_B.y, u / SPAN) - 0.7); }
/** Behind the bridge the lane is open to the strait: between these metres the land on that side does not rise above it. */
const OPEN = [HEAD_B.s + 5, HEAD_B.s + 13, HEAD_B.s + 62, HEAD_B.s + 74];
function toStrait(x, z, h, { s, y, d }) {
  if (s < OPEN[0] || s > OPEN[3]) return h; const i = CROSSING.points.findIndex((p) => p.s >= s), a = CROSSING.points[i - 1], b = CROSSING.points[i]; if ((z - a.z) * (b.x - a.x) - (x - a.x) * (b.z - a.z) < 0) return h; // left of the way
  return lerp(h, -melt(-h, -(y + 0.1), 0.8), smoothstep(OPEN[0], OPEN[1], s) * smoothstep(OPEN[3], OPEN[2], s) * smoothstep(40, 28, d));
}
/**
 * The crossing cut into the land h. Beside the asphalt a bank as along the climb; beside the lane a steeper one, so that everything is over
 * within LANE_REACH.
 */
export const crossed = (x, z, h) => underDeck(x, z, banked(x, z, h));
function banked(x, z, h) {
  const road = nearRoad(x, z, 48, 'crossing'); if (!road) return h; const { d, y, s } = road;
  if (crossingKind(s) !== 'lane') { const off = Math.max(0, d - BANK), own = y + clamp(h - y, -off, off), climb = nearRoad(x, z, 6, 'climb')?.d ?? 6; return climb < 6 ? lerp(h, own, smoothstep(FLAT, 6, climb)) : own; } // at the fork the climb goes on as it is
  h = toStrait(x, z, h, road); if (d >= LANE_REACH) return h; const off = 1.5 * Math.max(0, d - 1.7); return lerp(y + clamp(h - y, -off, off), h, smoothstep(6, LANE_REACH, d));
}

export const islandShape = (x, z) => crossed(x, z, wildShape(x, z));
