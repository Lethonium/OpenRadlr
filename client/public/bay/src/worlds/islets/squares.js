// The three squares that hold little but small islands: north of the bay with Bay Island's north coast, northeast of it, and in the southwest.
import { areaLayout } from '../../island/areaLayout.js';
import { slopes } from '../mountain/slopes.js';
import { BIRD_BLOCKS, BIRD_FREE, BIRD_PLACES, BIRD_SITES, birdLife, birdTrod } from './bird.js';
import { capeTrod, NORTH_BLOCKS, NORTH_FREE, NORTH_PLACES, NORTH_SITES } from './north.js';
import { CAPE_HUT } from './plan.js';

export const northIslets = areaLayout({ id: 'north-islets', ...slopes, sites: NORTH_SITES, free: NORTH_FREE, places: NORTH_PLACES, blocks: NORTH_BLOCKS, trod: { x: CAPE_HUT.x, z: CAPE_HUT.z, r: 8, at: capeTrod } });
export const birdIsland = areaLayout({ id: 'bird-island', ...slopes, sites: BIRD_SITES, free: BIRD_FREE, places: BIRD_PLACES, blocks: BIRD_BLOCKS, trod: { x: 1528, z: -755, r: 96, at: birdTrod }, life: birdLife });
/** Its ship lies there with the boats (worlds/bay/boats.js). */
export const wreck = areaLayout({ id: 'wreck', ...slopes });
