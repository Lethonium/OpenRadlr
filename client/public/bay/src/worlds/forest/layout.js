// The southern half of Forest Island, with the lower gorge, the pebble cove and the lime kiln.
import { areaLayout } from '../../island/areaLayout.js';
import { PATH_FREE, pathTrod } from './arch.js';
import { BURNER_FREE, kilnSites } from './burners.js';
import { COVE_FREE, COVE_SITES } from './cove.js';
import { deadwoodFree, deadwoodSites, youngTrees } from './deadwood.js';
import { EAST_FREE, eastSites } from './east.js';
import { GORGE_FREE, gorgeSites } from './gorge.js';
import { COVE_PATH } from './plan.js';
import { freeAlong, onPath, towerTrod } from './rests.js';
import { withForest } from './wood.js';

const ID = 'forest';
export default areaLayout({
  id: ID, ...withForest(), free: [...GORGE_FREE, ...PATH_FREE, ...freeAlong(COVE_PATH, 1.4), ...COVE_FREE, ...BURNER_FREE.filter(({ z }) => z > 1920), ...EAST_FREE.filter(({ z }) => z > 1920), ...deadwoodFree(ID)],
  sites: [...gorgeSites(false), ...COVE_SITES, ...kilnSites, ...eastSites(false), ...deadwoodSites(ID)], trees: youngTrees(ID), trod: [pathTrod, { x: 112, z: 2220, r: 44, at: (x, z) => onPath(COVE_PATH, x, z, 1.4) }, towerTrod],
});
