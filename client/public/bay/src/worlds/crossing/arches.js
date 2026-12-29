// The two old stone bridges on the way from Forest Island over Bridge Island to Beach Island: low, narrow and uneven, every arch as wide as the ground
// allowed, with sharp edges against the waves and worn paving.
import { clamp, lerp } from '../../core/noise.js';
import { BEACH_LANE } from '../../island/roads.js';
import { stoneBridge } from './viaduct.js';

const OLD = { half: 1.9, parapet: 0.42, high: 0.82, crown: 0.95, refuge: { deep: 1, in: 0.7 }, colours: { stone: [0.57, 0.46, 0.32], hewn: [0.62, 0.51, 0.36] }, old: true };
/** The arches in turn: radius, thickness of the pier after it, and whether one may step aside there. */
const WEST = { name: 'west-bridge', seed: 3101, start: 11.5, cutwaters: 1.9, arches: [[4.8, 2.8], [5.9, 3], [6.9, 3.2], [7.7, 3.6, true], [7.1, 3.2], [6.4, 3], [5.6, 2.8], [4.7, 0]] };
const EAST = { name: 'east-bridge', seed: 3301, start: 15, cutwaters: 1.5, arches: [[3.9, 2.6], [4.8, 3], [5.3, 3.4, true], [4.6, 2.8], [3.8, 0]] };

/** Its two ends and the height of its deck, as the lane's line has them. */
function onLane({ from, to }) {
  const line = BEACH_LANE.points.filter(({ s }) => s >= from && s <= to), last = line.length - 1;
  return { from: line[0], to: line[last], height: (s, length) => { const u = clamp((s / length) * last, 0, last), i = Math.min(last - 1, u | 0); return lerp(line[i].y, line[i + 1].y, u - i); } };
}
/** From Forest Island to Bridge Island, and from there to Beach Island. */
export const STONE_BRIDGES = Object.freeze([WEST, EAST].map((own, i) => stoneBridge({ ...OLD, ...own, ...onLane(BEACH_LANE.bridges[i]) })));
