// Around the summit: bare karst above the last trees, the lane's end, a chapel in ruins on the top. Below it on the far side the lane
// passes a spring.
import { areaLayout } from '../../island/areaLayout.js';
import { SUMMIT } from '../../island/massif.js';
import { TURNS } from '../../island/roads.js';
import { chapelRuin, CHAPEL, pathUp, SEAT, summitSeat } from './buildings.js';
import { onRound, SUMMIT_ROUND } from '../road/rounds.js';
import { gate, GATE } from './gate.js';
import { SPRING, spring, springRocks, springTrees } from './spring.js';
import { slopes } from './slopes.js';

const TOP = TURNS[1];
export default areaLayout({
  id: 'summit', ...slopes,
  free: [{ x: TOP.x, z: TOP.z, r: TOP.r + 1 }, { x: SUMMIT.x, z: SUMMIT.z, r: 8, grass: true }, { x: (SUMMIT.x + TOP.x) / 2, z: (SUMMIT.z + TOP.z) / 2, r: 5, grass: true }, { x: SEAT.x, z: SEAT.z, r: 2.5, grass: true }, { x: SPRING.x, z: SPRING.z, r: 7.5 }],
  sites: [['chapel-ruin', 1201, chapelRuin], ['summit-path', 1211, pathUp], ['summit-seat', 1221, summitSeat], ['spring', 1231, spring], ...SUMMIT_ROUND],
  paved: onRound(TOP),
  places: [{ id: 'summit', x: CHAPEL.x, z: CHAPEL.z, yaw: CHAPEL.yaw }, { id: 'gate', x: GATE.x, z: GATE.z, yaw: GATE.yaw }, { id: 'spring', ...SPRING }],
  trees: springTrees,
  rocks: [...gate, ...springRocks],
  blocks: [{ x: CHAPEL.x, y: CHAPEL.y, z: CHAPEL.z, w: CHAPEL.w, l: CHAPEL.l, h: 3, yaw: CHAPEL.yaw }],
});
