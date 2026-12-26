// The square south of the bay: Bay Island's southern point with the lane over it, the timber bridge, and the northern half of Forest Island.
import { areaLayout } from '../../island/areaLayout.js';
import { TIMBER_FREE, TIMBER_SITES, timberForm } from '../crossing/timber.js';
import { LANE_FORK_FREE, LANE_FORK_SITES } from '../beach/rests.js';
import { PATH_FREE, pathTrod } from './arch.js';
import { BURNER_FREE, burnt, clearingSites } from './burners.js';
import { deadwoodFree, deadwoodSites, youngTrees } from './deadwood.js';
import { EAST_FREE, eastSites } from './east.js';
import { GORGE_FREE, GORGE_ROCKS, gorgeSites } from './gorge.js';
import { forestLife } from './life.js';
import { CLEARING, GREAT_PINE, OAK } from './plan.js';
import { LANDING_FREE, LANDING_SITES, LANDING_TREES, landingTrod, OAK_FREE, OAK_SITES, OAK_TREES, oakTrod, towerTrod } from './rests.js';
import { withForest } from './wood.js';

const ID = 'bay-south';
export default areaLayout({
  id: ID, ...withForest(), life: forestLife,
  free: [...TIMBER_FREE, ...GORGE_FREE, ...PATH_FREE.filter(({ z }) => z < 1925), ...BURNER_FREE.filter(({ z }) => z < 1920), ...LANDING_FREE, ...OAK_FREE, ...EAST_FREE.filter(({ z }) => z < 1920), ...deadwoodFree(ID), ...LANE_FORK_FREE],
  sites: [...TIMBER_SITES, ...gorgeSites(true), ...clearingSites, ...LANDING_SITES, ...OAK_SITES, ...eastSites(true), ...deadwoodSites(ID), ...LANE_FORK_SITES], rocks: GORGE_ROCKS, trees: [...LANDING_TREES, ...OAK_TREES, ...youngTrees(ID)], afar: [timberForm],
  trod: [pathTrod, { x: CLEARING.x, z: CLEARING.z, r: 14, at: burnt }, { x: GREAT_PINE.x, z: GREAT_PINE.z, r: 5, at: landingTrod }, { x: OAK.x, z: OAK.z, r: 14, at: oakTrod }, towerTrod],
});
