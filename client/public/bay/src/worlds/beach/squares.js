// The five squares that Beach Island and the islet with the stone bridges lie in: what grows in each, and what was built there.
import { areaLayout } from '../../island/areaLayout.js';
import { STONE_BRIDGES } from '../crossing/arches.js';
import { boardSites } from './boards.js';
import { withBeach } from './plants.js';

export const harbour = areaLayout({
  id: 'harbour', ...withBeach(), free: STONE_BRIDGES.flatMap(({ free }) => free), sites: [...STONE_BRIDGES.flatMap(({ sites }) => sites), ...boardSites('harbour')], afar: STONE_BRIDGES.map(({ form }) => form),
});
export const innerSea = areaLayout({ id: 'inner-sea', ...withBeach(), sites: boardSites('inner-sea') });
export const beachSquare = areaLayout({ id: 'beach', ...withBeach(), sites: boardSites('beach') });
export const beachNorth = areaLayout({ id: 'beach-north', ...withBeach(), sites: boardSites('beach-north') });
export const forestEast = areaLayout({ id: 'forest-east', ...withBeach() });
