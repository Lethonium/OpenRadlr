// The mountain: bare karst above the last trees, the lane's end below the summit, a chapel in ruins on the top.
import { areaLayout } from '../../island/areaLayout.js';
import { SUMMIT } from '../../island/sketch.js';
import { TURNS } from '../../island/roads.js';
import { chapelRuin, CHAPEL, pathUp, summitSeat } from './buildings.js';
import { gate, GATE } from './gate.js';
import { slopeGreen, slopeScrub, slopeStony, slopeWood } from './slopes.js';

const TOP = TURNS[1];
export default areaLayout({
  id: 'mountain', wood: slopeWood, scrub: slopeScrub, stony: slopeStony, green: slopeGreen,
  free: [{ x: TOP.x, z: TOP.z, r: TOP.r + 1 }, { x: SUMMIT.x, z: SUMMIT.z, r: 8, grass: true }, { x: (SUMMIT.x + TOP.x) / 2, z: (SUMMIT.z + TOP.z) / 2, r: 5, grass: true }, { x: TOP.x - 13, z: TOP.z + 1, r: 2.5, grass: true }],
  sites: [['chapel-ruin', 1201, chapelRuin], ['summit-path', 1211, pathUp], ['summit-seat', 1221, summitSeat]],
  places: [{ id: 'summit', x: CHAPEL.x, z: CHAPEL.z, yaw: CHAPEL.yaw }, { id: 'gate', x: GATE.x, z: GATE.z, yaw: GATE.yaw }],
  rocks: gate,
  blocks: [{ x: CHAPEL.x, y: CHAPEL.y, z: CHAPEL.z, w: CHAPEL.w, l: CHAPEL.l, h: 3, yaw: CHAPEL.yaw }],
});
