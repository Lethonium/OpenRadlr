// The five squares that Beach Island and the islet with the stone bridges lie in: what grows in each, and what was built there.
import { smoothstep } from '../../core/noise.js';
import { areaLayout } from '../../island/areaLayout.js';
import { STONE_BRIDGES } from '../crossing/arches.js';
import { boardSites } from './boards.js';
import { apartFromHarbour, HARBOUR_AFAR, HARBOUR_BLOCKS, HARBOUR_FREE, HARBOUR_PLACES, HARBOUR_SITES, HARBOUR_TREES, harbourTrod, onHarbourStone } from '../harbour/layout.js';
import { harbourLife } from '../harbour/life.js';
import { HARBOUR } from '../harbour/plan.js';
import { CAPE_BLOCKS, CAPE_FREE, CAPE_PLACES, CAPE_SITES, capeTrod } from './cape.js';
import { FARM_BLOCKS, FARM_FREE, FARM_PLACES, FARM_SITES, FARM_TREES, farmTrod, groveDist } from './farm.js';
import { farmLife } from './farmLife.js';
import { withBeach } from './plants.js';
import { REST_BLOCKS, REST_FREE, REST_PLACES, REST_SITES, ridgeTrod, tollTrod } from './rests.js';
import { SALT_BLOCKS, SALT_FREE, SALT_PLACES, SALT_SITES, saltTrod } from './salt.js';
import { BAR_FREE, BAR_PLACES, BAR_SITES, barTrod, COVE_FREE, COVE_PLACES, COVE_SITES } from './shore.js';

const land = withBeach();

export const harbour = areaLayout({
  id: 'harbour', ...land, wood: (x, z, h) => land.wood(x, z, h) * apartFromHarbour(x, z), scrub: (x, z, h) => land.scrub(x, z, h) * (0.35 + 0.65 * apartFromHarbour(x, z)),
  free: [...STONE_BRIDGES.flatMap(({ free }) => free), ...HARBOUR_FREE, ...REST_FREE], sites: [...STONE_BRIDGES.flatMap(({ sites }) => sites), ...boardSites('harbour'), ...HARBOUR_SITES, ...REST_SITES], places: [...HARBOUR_PLACES, ...REST_PLACES], trees: HARBOUR_TREES, life: harbourLife,
  paved: onHarbourStone, trod: [{ x: HARBOUR.x, z: HARBOUR.z, r: HARBOUR.r, at: harbourTrod }, { x: 1852, z: 910, r: 22, at: ridgeTrod }, { x: 1036, z: 1437.4, r: 5, at: tollTrod }], blocks: [...HARBOUR_BLOCKS, ...REST_BLOCKS], afar: [...STONE_BRIDGES.map(({ form }) => form), ...HARBOUR_AFAR],
});
export const innerSea = areaLayout({
  id: 'inner-sea', ...land, free: [...BAR_FREE, ...CAPE_FREE], sites: [...boardSites('inner-sea'), ...BAR_SITES, ...CAPE_SITES], places: [...BAR_PLACES, ...CAPE_PLACES], blocks: CAPE_BLOCKS,
  trod: [{ x: 1711, z: 336, r: 26, at: barTrod }, { x: 1531, z: -379, r: 26, at: capeTrod }],
});
/** Nothing wild grows in the groves but grass. */
const tilled = (kind) => (x, z, h) => (x > 2200 && x < 2360 && z > 715 && z < 815 ? smoothstep(-1, 5, groveDist(x, z)) : 1) * land[kind](x, z, h);
export const beachSquare = areaLayout({
  id: 'beach', ...land, wood: tilled('wood'), scrub: tilled('scrub'), free: [...FARM_FREE, ...COVE_FREE], sites: [...boardSites('beach'), ...FARM_SITES, ...COVE_SITES], places: [...FARM_PLACES, ...COVE_PLACES], blocks: FARM_BLOCKS,
  trees: FARM_TREES, trod: { x: 2282, z: 750, r: 104, at: farmTrod }, life: farmLife,
});
export const beachNorth = areaLayout({ id: 'beach-north', ...land, sites: [...boardSites('beach-north'), ...SALT_SITES], free: SALT_FREE, places: SALT_PLACES, blocks: SALT_BLOCKS, trod: { x: 2134, z: 466, r: 66, at: saltTrod } });
export const forestEast = areaLayout({ id: 'forest-east', ...land });
