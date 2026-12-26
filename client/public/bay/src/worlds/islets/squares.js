// The three squares that hold little but small islands: north of the bay with Bay Island's north coast, northeast of it, and in the southwest.
import { areaLayout } from '../../island/areaLayout.js';
import { slopes } from '../mountain/slopes.js';

export const northIslets = areaLayout({ id: 'north-islets', ...slopes });
export const birdIsland = areaLayout({ id: 'bird-island', ...slopes });
export const wreck = areaLayout({ id: 'wreck', ...slopes });
