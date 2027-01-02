// Where people have been at work on Forest Island: the places beside the round, before anything is built there. Numbers only: the land itself
// (island/pads.js) is levelled for some of them.
import { FOREST_EAST, FOREST_ROUND } from '../../island/roads.js';

/** Places beside a way. s metres along it and off metres to the right of it; yaw looks at the way (-z at 0). at(u, v): u along the place's front, v away from the way. */
const besideWay = ({ points, length }, closed) => (s, off) => {
  const n = points.length - 1, step = length / n, i = closed ? Math.round(s / step) % n : Math.round(s / step), near = (k) => points[closed ? (i + k + n) % n : Math.max(0, Math.min(n, i + k))], p = points[i], a = near(-4), b = near(4), l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, side = Math.sign(off), x = p.x - dz * off, z = p.z + dx * off, yaw = Math.atan2(-dz * side, dx * side), c = Math.cos(yaw), q = Math.sin(yaw);
  return Object.freeze({ x, z, y: p.y, dx, dz, side, yaw, at: (u, v) => [x + c * u + q * v, z - q * u + c * v] });
};
export const beside = besideWay(FOREST_ROUND, true), besideEast = besideWay(FOREST_EAST, false);
/** The charcoal burners' clearing near the neck of the island. */
export const CLEARING = Object.freeze({ ...beside(2768, 12.8), y: 20.15, long: 21, deep: 15 });
/** The old lime kiln on the south coast, built into the slope. */
export const KILN = Object.freeze({ ...beside(1650, 5.4), y: 10.96, long: 11, deep: 9 });
/** The hollow oak and its spring. */
export const OAK = Object.freeze({ ...beside(2646, 12.5), y: 26.2, long: 13, deep: 9 });
/** The highest rock of the western point, with a view of Mountain Island and its high bridge. */
export const LOOKOUT = Object.freeze({ x: -704, z: 1730.5, y: 52.4, dx: 1, dz: 0, long: 7, deep: 6.5, yaw: 0.36 });
/** From the round up to it. */
export const LOOKOUT_PATH = Object.freeze([[-669.4, 1722.4], [-672, 1722.4], [-676, 1721.6], [-680, 1722.4], [-683.6, 1724.4], [-688, 1724.6], [-692, 1723.6], [-696, 1724.8], [-699, 1727], [-702, 1729.4]]);
/** The boathouse behind the pebble beach: its door looks at the sea. */
export const BOATHOUSE = Object.freeze({ x: 113.4, z: 2238, y: 2.38, dx: 1, dz: 0, long: 6.6, deep: 8.4, yaw: Math.PI, w: 4.8, l: 6.6 });
/** From the round, where it leaves the gorge, past the boathouse to the way over the beach. */
export const COVE_PATH = Object.freeze([[106, 2212], [111, 2216], [115.6, 2222], [117.4, 2231], [117.2, 2239], [113.4, 2245], [109, 2250], [109.5, 2257], [109, 2263]]);
/** Boats that lie on the beach (worlds/bay/boats.js); their heights are given, because this ground is not always there. */
export const COVE_ASHORE = [{ kind: 'llaut-red', x: 104.4, z: 2255.6, y: 1.95, yaw: Math.PI + 0.32, pitch: -0.1 }, { kind: 'dinghy', x: 98.6, z: 2253.4, y: 1.66, yaw: 2.7, pitch: -0.08 }, { kind: 'kayak-yellow', x: 116.2, z: 2253, y: 2.12, yaw: 2.95, pitch: -0.04 }, { kind: 'kayak-blue', x: 117.4, z: 2253.4, y: 2.12, yaw: 3.1, pitch: -0.04 }];
/** The kayak that one may take there. */
export const COVE_KAYAK = Object.freeze({ x: 99, z: 2279, yaw: 2.6, color: '#3f8f6a' });
/** The great pine at the landing. */
export const GREAT_PINE = Object.freeze({ x: -211.5, z: 1433.6, s: 1.5, yaw: 2.1 });
/** The bicycles at the landing. */
export const LANDING_BIKES = [[-230.4, 1438.4, 2.2, '#c9a227'], [-231.4, 1437.2, 2.32, '#3a6ea5']].map(([x, z, yaw, color]) => ({ x, z, yaw, color }));
/** A sheepfold of dry stone with the herder's hut, between the way and the north coast. */
export const FOLD = Object.freeze({ ...besideEast(305, -13.6), y: 18.2, long: 17, deep: 12.5 });
/** The old watchtower on the end of the ridge, high above the way. at(u, v): as beside a way. */
export const WATCHTOWER = Object.freeze({ x: 349, z: 2200.7, y: 85, dx: 0.8542, dz: 0.52, yaw: 2.5948, long: 9, deep: 8, at: (u, v) => [349 - 0.8542 * u + 0.52 * v, 2200.7 - 0.52 * u - 0.8542 * v] });
/** From the way over the eastern headland up onto the ridge and along it to the tower: half a kilometre for walkers. */
export const TOWER_PATH = Object.freeze([[523.5, 1820], [516, 1828], [510, 1838], [508, 1855], [501, 1876], [485, 1888], [468, 1904], [450, 1907], [426, 1909], [399, 1916], [378, 1925], [363, 1935], [340, 1953], [336, 1968], [328, 1988], [324, 2006], [331, 2019], [340, 2032], [349, 2044], [350, 2056], [346, 2065], [353, 2080], [355, 2092], [360, 2104], [357, 2120], [356, 2137], [358, 2152], [361, 2164], [359, 2178], [357, 2191], [353.5, 2197]]);
/** A small quarry of yellow sandstone in the slope above the south-east head: people sawed blocks out of it, step below step. */
export const QUARRY = Object.freeze({ ...besideEast(1392, 10.4), y: 28.45, long: 20, deep: 15 });
export const FOREST_PADS = [CLEARING, KILN, OAK, LOOKOUT, BOATHOUSE, FOLD, WATCHTOWER, QUARRY];
/** Where riders cut the corner between two ways, on the beach and at the gorge's north mouth: earth between them as high as they are. */
export const FOREST_CORNERS = [{ x: 95, z: 2255.5, y: 2.3, long: 8, deep: 13 }, { x: 71, z: 1568.5, y: 17.65, long: 12, deep: 8 }].map((p) => Object.freeze({ ...p, dx: 1, dz: 0 }));
