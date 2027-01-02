// The square south of the village: the fishing port at the foot of the climb, and the lower half of the olive terraces.
import { areaLayout } from '../../island/areaLayout.js';
import { slopes } from '../mountain/slopes.js';
import { apartFromPort, onPortStone, PORT_AFAR, PORT_BLOCKS, PORT_FREE, PORT_PLACES, PORT_ROCKS, PORT_SITES, PORT_TREES, portTrod } from '../port/layout.js';
import { portLife } from '../port/life.js';
import { PORT } from '../port/plan.js';
import { deadwoodFree, deadwoodSites, youngTrees } from '../forest/deadwood.js';
import { LOOKOUT_FREE, LOOKOUT_PLACES, LOOKOUT_SITES, lookoutTrod } from '../forest/rests.js';
import { withForest } from '../forest/wood.js';
import { terracesOf } from './fields.js';

const olives = terracesOf('terraces');

export default areaLayout({
  id: 'terraces', ...withForest({
  wood: (x, z, h) => slopes.wood(x, z, h) * apartFromPort(x, z) * olives.wood(x, z), scrub: (x, z, h) => slopes.scrub(x, z, h) * (0.35 + 0.65 * apartFromPort(x, z)) * olives.scrub(x, z), stony: (x, z, h) => slopes.stony(x, z, h) * olives.stony(x, z) }),
  free: [...PORT_FREE, ...olives.free, ...LOOKOUT_FREE, ...deadwoodFree('terraces')], sites: [...PORT_SITES, ...olives.sites, ...LOOKOUT_SITES, ...deadwoodSites('terraces')], places: [...PORT_PLACES, ...olives.places, ...LOOKOUT_PLACES], trees: [...PORT_TREES, ...olives.trees, ...youngTrees('terraces')], rocks: PORT_ROCKS, life: portLife, edges: olives.edges, paved: onPortStone,
  trod: [{ x: PORT.x, z: PORT.z, r: PORT.r, at: portTrod }, lookoutTrod], blocks: PORT_BLOCKS, afar: PORT_AFAR,
});
