// The one function behind every height on the island: the ground files, the ground computed on the device and the far form are all made from it.
import { smoothstep } from '../core/noise.js';
import { BAY_GROUND, openShape } from '../worlds/bay/ground.js';
import { areaOf, outside } from './grid.js';
import { plainHeight } from './sketch.js';
export { SEA_BED } from './sketch.js';

/** Over this width (m) the bay's hills run on beyond its edge before the land follows the island's shape. */
export const SEAM_M = 160;
const BAY = areaOf('bay');

export function islandShape(x, z) {
  const away = outside(BAY, x, z); if (away === 0) return BAY_GROUND.shape(x, z);
  const own = smoothstep(0, SEAM_M, away); if (own === 1) return plainHeight(x, z);
  return openShape(x, z) * (1 - own) + plainHeight(x, z) * own;
}
