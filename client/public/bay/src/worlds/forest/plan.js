// Where people have been at work on Forest Island: the places beside the round, before anything is built there. Numbers only: the land itself
// (island/pads.js) is levelled for some of them.
import { FOREST_ROUND } from '../../island/roads.js';

const { points } = FOREST_ROUND, step = FOREST_ROUND.length / (points.length - 1);
/** A place s metres along the round and off metres to the right of it; yaw looks at the way (-z at 0). at(u, v): u along the place's front, v away from the way. */
export function beside(s, off) {
  const n = points.length - 1, i = Math.round(s / step) % n, p = points[i], a = points[(i + n - 4) % n], b = points[(i + 4) % n], l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, side = Math.sign(off), x = p.x - dz * off, z = p.z + dx * off, yaw = Math.atan2(-dz * side, dx * side), c = Math.cos(yaw), q = Math.sin(yaw);
  return Object.freeze({ x, z, y: p.y, dx, dz, side, yaw, at: (u, v) => [x + c * u + q * v, z - q * u + c * v] });
}
/** The charcoal burners' clearing near the neck of the island. */
export const CLEARING = Object.freeze({ ...beside(2648, 12.8), y: 20.15, long: 21, deep: 15 });
/** The old lime kiln on the south coast, built into the slope. */
export const KILN = Object.freeze({ ...beside(1206, 5.4), y: 14.12, long: 11, deep: 9 });
/** The hollow oak and its spring. */
export const OAK = Object.freeze({ ...beside(2526, 12.5), y: 26.2, long: 13, deep: 9 });
/** The highest rock of the western point, with a view of Mountain Island and its high bridge. */
export const LOOKOUT = Object.freeze({ x: -704, z: 1730.5, y: 52.4, dx: 1, dz: 0, long: 7, deep: 6.5, yaw: 0.36 });
/** From the round up to it. */
export const LOOKOUT_PATH = Object.freeze([[-669.4, 1722.4], [-672, 1722.4], [-676, 1721.6], [-680, 1722.4], [-683.6, 1724.4], [-688, 1724.6], [-692, 1723.6], [-696, 1724.8], [-699, 1727], [-702, 1729.4]]);
/** The boathouse behind the pebble beach: its door looks at the sea. */
export const BOATHOUSE = Object.freeze({ x: 113.4, z: 2238, y: 2.38, dx: 1, dz: 0, long: 6.6, deep: 8.4, yaw: Math.PI, w: 4.8, l: 6.6 });
/** From the round, where it leaves the gorge, to the beach. */
export const COVE_PATH = Object.freeze([[107.6, 2181], [111.5, 2186], [115, 2194], [116.5, 2204], [118.6, 2214], [118.8, 2224], [117.4, 2231], [117.2, 2239], [113.4, 2245], [108, 2250], [103, 2258]]);
/** Boats that lie on the beach (worlds/bay/boats.js); their heights are given, because this ground is not always there. */
export const COVE_ASHORE = [{ kind: 'llaut-red', x: 104.4, z: 2255.6, y: 1.95, yaw: Math.PI + 0.32, pitch: -0.1 }, { kind: 'dinghy', x: 98.6, z: 2253.4, y: 1.66, yaw: 2.7, pitch: -0.08 }, { kind: 'kayak-yellow', x: 116.2, z: 2253, y: 2.12, yaw: 2.95, pitch: -0.04 }, { kind: 'kayak-blue', x: 117.4, z: 2253.4, y: 2.12, yaw: 3.1, pitch: -0.04 }];
/** The kayak that one may take there. */
export const COVE_KAYAK = Object.freeze({ x: 99, z: 2279, yaw: 2.6, color: '#3f8f6a' });
/** The great pine at the landing. */
export const GREAT_PINE = Object.freeze({ x: -211.5, z: 1433.6, s: 1.5, yaw: 2.1 });
/** The bicycles at the landing. */
export const LANDING_BIKES = [[-230.4, 1438.4, 2.2, '#c9a227'], [-231.4, 1437.2, 2.32, '#3a6ea5']].map(([x, z, yaw, color]) => ({ x, z, yaw, color }));
export const FOREST_PADS = [CLEARING, KILN, OAK, LOOKOUT, BOATHOUSE];
