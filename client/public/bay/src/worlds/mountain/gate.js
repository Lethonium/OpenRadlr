// The rock gate: below the top the lane passes between two groups of crags.
import { areaOf, outside } from '../../island/grid.js';
import { CLIMB } from '../../island/roads.js';
import { laneAt } from '../road/make.js';
const inSummit = (s) => { const p = laneAt(s, {}), a = areaOf('summit'); return outside({ ...a, x: a.x - 25 }, p.x, p.z) === 0; };
let S = CLIMB.length - 110; while (!inSummit(S)) S -= 10; // metres along the climb: the last place where all its rocks lie in one area
const at = laneAt(S);
/** In the middle of the lane, looking up it. */
export const GATE = Object.freeze({ s: S, x: at.x, z: at.z, yaw: Math.atan2(-at.dx, -at.dz) });
// Along the lane, across it (right is above 0), size, turn against the lane's direction, height.
const CRAGS = [[-1.5, 8.6, 4.6, 0.12, 1.5], [6, 9.8, 3.6, -0.2, 1.25], [-8, 10.2, 3.2, 0.3, 1.1], [1.5, -8.4, 4.4, -0.1, 1.35], [-6, -9.6, 3.4, 0.25, 1.2], [8.5, -9.4, 2.9, -0.3, 1]];
export const gate = CRAGS.map(([along, across, s, turn, high]) => {
  const p = laneAt(S + along); return { kind: 'crag', x: p.x - p.dz * across, z: p.z + p.dx * across, s, yaw: Math.atan2(-p.dz, p.dx) + turn, high, sink: 0.35 };
});
