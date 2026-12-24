// The finished areas' layouts. The bay has its own way of being built.
import summit from '../worlds/mountain/layout.js';
import { slopes } from '../worlds/mountain/slopes.js';
import { areaLayout } from './areaLayout.js';

/** The mountain's flanks so far have their plants and rocks, but nothing built on them. */
const flank = (id) => areaLayout({ id, ...slopes });
export const LAYOUTS = Object.fromEntries([summit, ...['mountain', 'west-flank', 'village', 'terraces'].map(flank)].map((layout) => [layout.id, layout]));
