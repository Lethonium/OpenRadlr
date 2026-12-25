// The ground a world starts with: the whole island on the far grid, and the bay in full.
import { Heightfield } from '../core/heightfield.js';
import { fetchHeights } from './areaHeights.js';
import { makeArea } from './areaMaker.js';
import { areaOf, HALF, RES } from './grid.js';
import { cutLane } from './laneCut.js';
import { FAR, IslandGround } from './ground.js';
import { SeaLayers } from './seaLayers.js';
const kept = new Map(); // the same for every world, so a ride after a walk need not load them again

/**
 * @param {import('./areaLoader.js').AreaLoader} loader
 * @param {{detail: number, veg: number}} level (core/quality.js)
 * @returns {Promise<{heightfield: Heightfield, ground: IslandGround, distant: object, sea: SeaLayers, water: object, lane: object}>} the bay's field, all heights, what the far form is made of, the sea, the bay's pictures of it, and what stands beside its lane
 */
export async function openGround(loader, { detail, veg }) {
  const read = (id) => loader.load(id).catch((error) => { console.warn(`ground without a worker: ${error.message}`); return makeArea(id, { readFile: fetchHeights, detail, veg }); });
  const open = async (id, key = id) => { if (!kept.has(key)) kept.set(key, await read(id)); return kept.get(key); };
  const { x, z } = areaOf('bay'), [distant, bay] = await Promise.all([open('island', `island ${detail} ${veg}`), open('bay')]), far = Heightfield.from({ ...FAR, data: distant.heights }), heightfield = (bay.field ??= cutLane(Heightfield.from({ x, z, half: HALF, res: RES, data: bay.heights }), bay.cut));
  const ground = new IslandGround({ far }); ground.add('bay', heightfield); return { heightfield, ground, distant, water: bay.water, lane: bay.lane, sea: new SeaLayers({ far: distant.water, fine: { id: 'bay', ...bay.water } }) };
}
