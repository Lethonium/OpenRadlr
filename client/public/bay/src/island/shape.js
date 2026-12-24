// The one function behind every height on the island: the ground files, the ground computed on the device and the far form are all made from it.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { BAY_GROUND } from '../worlds/bay/ground.js';
import { areaOf, outside } from './grid.js';
import { nearRoad } from './roads.js';
import { crestHeight, plainHeight, roadAsks } from './sketch.js';
export { SEA_BED } from './sketch.js';
const N = makeNoise(370);

/** Over this width (m) the bay's hills run on beyond its edge before the land follows the island's shape. */
export const SEAM_M = 160;
/** Up to the second distance from the road (m) the land leans towards it, up to the first it is the road's own flank. */
const FLANK = [25, 210];
/** From here to the side (m) the lane's bank may begin, one metre up or down for each metre. */
const BANK = 2.8, FLAT = 2.4;
/** The lane is cut into the slope: close by, the land goes up and down this much more, but not under the summit, which looks over its last bends. */
const CUT = 1.6;
const BAY = areaOf('bay');

// Bare bands of rock between the flights, the way limestone lies: the land stays level for a while and then steps up to where it belongs.
const BAND = 15;
function bands(x, z, h) {
  const patch = smoothstep(150, 185, h) * smoothstep(-0.3, 0.1, N.fbm(x * 0.0045, z * 0.0045, 2)); if (!patch) return 0;
  const t = (h + 9 * N.fbm(x * 0.007 + 40, z * 0.007, 3) + 2 * N.fbm(x * 0.05, z * 0.05, 2)) / BAND, f = t - Math.floor(t);
  return patch * BAND * (0.1 * f + 0.9 * smoothstep(0.86, 1, f) - f);
}

/** The land from the road's point of view: its flank close by, the sketched land further away, and the lane itself flat across. */
function roadLand(x, z) {
  const { y, near } = roadAsks(x, z), land = near < FLANK[1] ? 1 - smoothstep(...FLANK, near) : 0; if (!land) return plainHeight(x, z);
  const rough = smoothstep(6, 60, near), flank = y + rough * (5 * N.fbm(x * 0.009, z * 0.009, 3) - 4 + 1.1 * N.fbm(x * 0.05, z * 0.05, 2)) + smoothstep(12, 36, near) * bands(x, z, y);
  const h = Math.max(land === 1 ? flank : lerp(plainHeight(x, z), flank, land), y > 300 ? crestHeight(x, z) : -99); if (near > 60) return h;
  const road = nearRoad(x, z, 48); if (!road) return h;
  const { d } = road, off = d < FLAT ? 0 : Math.max(0, d - BANK) + 0.05 * Math.max(0, d - 11) ** 2;
  return road.y + clamp((h - road.y) * (1 + CUT * smoothstep(34, 7, d) * smoothstep(358, 335, road.y)), -off, off);
}

export function islandShape(x, z) {
  const own = smoothstep(0, SEAM_M, outside(BAY, x, z)); if (own === 0) return BAY_GROUND.shape(x, z);
  return own === 1 ? roadLand(x, z) : BAY_GROUND.shape(x, z) * (1 - own) + roadLand(x, z) * own;
}
