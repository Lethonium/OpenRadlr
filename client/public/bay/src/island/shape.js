// The one function behind every height on the island: the ground files, the ground computed on the device and the far form are all made from it.
import { smoothstep } from '../core/noise.js';
import { BAY_GROUND } from '../worlds/bay/ground.js';
import { areaOf, outside } from './grid.js';
import { plainHeight } from './sketch.js';
export { SEA_BED } from './sketch.js';

/** Over this width (m) the bay's hills run on beyond its edge before the land follows the island's shape. */
export const SEAM_M = 160;
const BAY = areaOf('bay');

export function islandShape(x, z) {
  const own = smoothstep(0, SEAM_M, outside(BAY, x, z)); if (own === 0) return BAY_GROUND.shape(x, z);
  return own === 1 ? plainHeight(x, z) : BAY_GROUND.shape(x, z) * (1 - own) + plainHeight(x, z) * own;
}
