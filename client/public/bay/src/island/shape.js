// The one function behind every height on the island: the ground files, the ground computed on the device and the far form are all made from it.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { BAY_GROUND } from '../worlds/bay/ground.js';
import { melt, shoreDist } from './coast.js';
import { areaOf, outside } from './grid.js';
import { massifHeight, SUMMIT } from './massif.js';
import { nearRoad, TURNS } from './roads.js';
import { plainHeight, roadAsks } from './sketch.js';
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

// Bare bands of rock between the flights, the way limestone lies: the land stays level for a while and then steps up to where it belongs.
const BAND = 15;
function bands(x, z, h) {
  const patch = smoothstep(330, 430, h) * smoothstep(-0.3, 0.1, N.fbm(x * 0.0045, z * 0.0045, 2)); if (!patch) return 0;
  const t = (h + 9 * N.fbm(x * 0.007 + 40, z * 0.007, 3) + 2 * N.fbm(x * 0.05, z * 0.05, 2)) / BAND, f = t - Math.floor(t);
  return patch * BAND * (0.1 * f + 0.9 * smoothstep(0.86, 1, f) - f);
}

// Around the lane's end the last rise is nowhere steeper than a walker can climb, and the summit has a level place for its chapel.
const TOP = TURNS[1], EASY = 0.72;
/** Height of the ground at the chapel (m). */
export const CHAPEL_Y = 1000;
function summitRise(x, z, h) { const r = Math.hypot(x - TOP.x, z - TOP.z); if (r > 90) return h; const own = lerp(CHAPEL_Y, h, smoothstep(5, 24, Math.hypot(x - SUMMIT.x, z - SUMMIT.z))); return -melt(-own, -(TOP.y + EASY * Math.max(0, r - TOP.r - 1)), 3); }

/** The land from the road's point of view: its flank close by, the sketched land further away, and the lane itself flat across. */
function roadLand(x, z) {
  const { lift, near } = roadAsks(x, z), land = near < FLANK[1] ? 1 - smoothstep(...FLANK, near) : 0; if (!land) return plainHeight(x, z);
  const y = massifHeight(x, z) + lift, rough = smoothstep(6, 60, near), flank = y + rough * (5 * N.fbm(x * 0.009, z * 0.009, 3) + 1.1 * N.fbm(x * 0.05, z * 0.05, 2)) + smoothstep(12, 36, near) * bands(x, z, y);
  const h = summitRise(x, z, land === 1 ? flank : lerp(plainHeight(x, z), flank, land)); if (near > 60) return h;
  const road = nearRoad(x, z, 48); if (!road) return h;
  const { d } = road, off = d < FLAT ? 0 : Math.max(0, d - BANK) + 0.05 * Math.max(0, d - 11) ** 2;
  return road.y + clamp(h - road.y, -off, off);
}

export function islandShape(x, z) {
  const beyond = outside(BAY, x, z); if (beyond === 0) return BAY_GROUND.shape(x, z);
  const own = beyond >= SEAM_M ? 1 : smoothstep(0, seam(x, z), beyond);
  return own === 1 ? roadLand(x, z) : BAY_GROUND.shape(x, z) * (1 - own) + roadLand(x, z) * own;
}
