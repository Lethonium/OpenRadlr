// The ground a world starts with: the whole island on the far grid, and the bay in full.
import { Heightfield } from '../core/heightfield.js';
import { fetchHeights } from './areaHeights.js';
import { makeArea } from './areaMaker.js';
import { areaOf, HALF, RES } from './grid.js';
import { FAR, IslandGround } from './ground.js';
import { ROCK, SHRUB, TREE, unpack } from './packed.js';
import { SeaLayers } from './seaLayers.js';
const all = (list, form) => { const steps = unpack(list, form); let step; while (!(step = steps.next()).done); return step.value; };
/** Lets go of the land kept for the next world on the islands: about 60 MB that no other world has a use for. */
export const forgetGround = () => kept.clear();
const kept = new Map(); // the same for every world, so a ride after a walk need not load them again

/**
 * @param {import('./areaLoader.js').AreaLoader} loader
 * @param {{detail: number, veg: number}} level (core/quality.js)
 * @returns {Promise<{heightfield: Heightfield, ground: IslandGround, distant: object, sea: SeaLayers, water: object, lane: object, rim: object}>} the bay's field, all heights, what the far form is made of, the sea, the bay's pictures of it, what stands beside its lane, and what grows around it
 */
export async function openGround(loader, { detail, veg }) {
  const read = (id) => loader.load(id).catch((error) => { console.warn(`ground without a worker: ${error.message}`); return makeArea(id, { readFile: fetchHeights, detail, veg }); });
  const open = async (id, key = id) => { if (!kept.has(key)) { for (const other of kept.keys()) if (other.startsWith(`${id} `)) kept.delete(other); kept.set(key, await read(id)); } return kept.get(key); };
  const { x, z } = areaOf('bay'), [distant, bay] = await Promise.all([open('island', `island ${detail} ${veg}`), open('bay', `bay ${detail} ${veg}`)]), far = Heightfield.from({ ...FAR, data: distant.heights }), heightfield = (bay.field ??= Object.assign(Heightfield.from({ x, z, half: HALF, res: RES, data: bay.heights }), { first: bay.first }));
  const ground = new IslandGround({ far }); ground.add('bay', heightfield); const rim = { trees: all(bay.trees, TREE), shrubs: all(bay.shrubs, SHRUB), rocks: all(bay.rocks, ROCK) }; // anew each time: what is built from them changes them
  return { heightfield, ground, distant, rim, water: bay.water, lane: bay.lane, sea: new SeaLayers({ far: distant.water, fine: { id: 'bay', ...bay.water } }) };
}
