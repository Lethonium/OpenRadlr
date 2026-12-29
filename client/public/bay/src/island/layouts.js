// The finished areas' layouts. The bay has its own way of being built.
import { beachNorth, beachSquare, forestEast, harbour, innerSea } from '../worlds/beach/squares.js';
import south from '../worlds/forest/south.js';
import forest from '../worlds/forest/layout.js';
import summit from '../worlds/mountain/layout.js';
import { withIslets } from '../worlds/islets/plants.js';
import { birdIsland, northIslets, wreck } from '../worlds/islets/squares.js';
import { slopes } from '../worlds/mountain/slopes.js';
import terraces from '../worlds/terraces/layout.js';
import village from '../worlds/village/layout.js';
import { areaLayout } from './areaLayout.js';

/** The mountain's other flanks have their plants and rocks, but nothing built on them. */
const flank = (id) => areaLayout({ id, ...slopes });
export const LAYOUTS = Object.fromEntries([summit, village, terraces, south, forest, harbour, innerSea, beachSquare, beachNorth, forestEast, northIslets, birdIsland, wreck, ...['mountain', 'west-flank', 'south-cape'].map(flank)].map((layout) => [layout.id, withIslets(layout)]));
