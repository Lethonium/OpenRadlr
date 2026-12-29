// Where everything in Beach Island's harbour stands. The land (island/shape.js) is levelled for it and its basin is dug, so this file holds only places
// and measures. The way round the island comes along the water here: north of it the boatyard, the boat sheds, the quay and the mole, south of it the
// houses and their small square. x east, z south, metres.
import { BEACH_ROUND } from '../../island/roads.js';
import { facing } from '../village/plan.js';

/** Height of the quay and the mole over the water, of the floor in the boat sheds and of the boatyard. */
export const QUAY_Y = 0.9, SHED_Y = 0.75, YARD_Y = 1.2;
/** The quay's edge from the west to the east, the water on its left: its western end, three stretches with flags, and the end behind the mole. */
export const EDGE = [[1438, 1107], [1438.6, 1099.4], [1466, 1097.4], [1500, 1096.6], [1532.5, 1099], [1535.4, 1103.4]];
/** How far inland the flags reach on each stretch. */
export const REACH = [0, 8.8, 9.6, 6.6, 0];
/** The middle of the mole, from the quay out to its light; half: half its width. */
export const MOLE = Object.freeze({ half: 1.9, line: [[1530.4, 1101.4], [1529.8, 1080], [1521, 1066], [1506, 1057.5], [1487, 1054]] });
export const LIGHT = Object.freeze({ x: 1488.1, z: 1054.2, h: 4.6 });

const { points, length } = BEACH_ROUND, STEP = length / (points.length - 1);
/** A place on the way s metres from its start, its direction and height; s may be below 0. */
export function wayAt(s) {
  const n = points.length - 1, k = ((s / STEP) % n + n) % n, i = Math.floor(k), t = k - i, p = points[i], q = points[(i + 1) % n], a = points[(i - 2 + n) % n], b = points[(i + 3) % n], l = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
}
/** The place off metres to the right of the way: above 0 towards the houses, below 0 towards the water. */
const besideWay = (s, off) => { const p = wayAt(s); return [p.x - p.dz * off, p.z + p.dx * off]; };
const GAP = 3.1, front = (s, w, l) => { const p = wayAt(s), [x, z] = besideWay(s, GAP + l / 2); return { x, z, y: p.y, yaw: facing(p.dz, -p.dx), w, l }; };

/** The small square south of the way. rise: metres up per metre to the east. */
export const SQUARE = Object.freeze({ x: 1489, z: 1126.4, y: 2.76, rise: 0.012, long: 24.6, deep: 23.2 });
const west = SQUARE.x - SQUARE.long / 2, east = SQUARE.x + SQUARE.long / 2, south = SQUARE.z + SQUARE.deep / 2, level = (x) => SQUARE.y + SQUARE.rise * (x - SQUARE.x);
const LOOKS = { north: facing(0, -1), east: facing(1, 0), west: facing(-1, 0) };
/** The houses; the front looks along -z of each. What the words mean: worlds/village/houses.js. */
export const HARBOUR_HOUSES = [
  // along the way, west of the square
  { id: 'sail', ...front(4.6, 8.2, 6.4), floors: 2, ridge: 'x', wall: 'white', shutters: 'blue', extras: ['balcony', 'pots', 'lantern'] },
  { id: 'chandler', ...front(13.8, 8, 6.6), floors: 1, ridge: 'z', wall: 'stone', shutters: 'teal', extras: ['arch', 'bench'] },
  { id: 'pilot', ...front(22.2, 6.8, 6.4), floors: 3, ridge: 'z', wall: 'cream', shutters: 'green', extras: ['flowers', 'lantern'] },
  { id: 'netmaker', ...front(30.4, 8, 6.2), floors: 2, ridge: 'x', wall: 'ochre', shutters: 'blue', extras: ['vine', 'bench'] },
  // around the square
  { id: 'harbourmaster', x: west - 3.2, z: 1129, y: level(west), yaw: LOOKS.east, w: 8.6, l: 6.4, floors: 2, ridge: 'x', wall: 'rose', shutters: 'grey', extras: ['arches', 'lantern'] },
  { id: 'harbour-cafe', x: 1483.6, z: south + 3.5, y: level(1483.6), yaw: LOOKS.north, w: 10.6, l: 7, floors: 2, ridge: 'x', wall: 'white', shutters: 'teal', extras: ['awning', 'balcony', 'lantern', 'pots'] },
  { id: 'oldest', x: 1495.6, z: south + 3.2, y: level(1495.6), yaw: LOOKS.north, w: 8, l: 6.4, floors: 1, ridge: 'x', wall: 'stone', shutters: 'blue', extras: ['vine', 'bench', 'pots'] },
  { id: 'sponge', x: east + 3.3, z: 1129.4, y: level(east), yaw: LOOKS.west, w: 8.2, l: 6.6, floors: 2, ridge: 'x', wall: 'cream', shutters: 'red', extras: ['loft', 'flowers', 'bench'] },
  // along the way, east of the square
  { id: 'ropewalk', ...front(66.6, 8, 6.2), floors: 1, ridge: 'x', wall: 'white', shutters: 'green', extras: ['arch', 'woodpile', 'lantern'] },
  { id: 'captain', ...front(75.8, 7.8, 6.6), floors: 2, ridge: 'z', wall: 'sand', shutters: 'blue', extras: ['balcony', 'pots'] },
  { id: 'last-light', ...front(85.6, 8.4, 6.4), floors: 2, ridge: 'x', wall: 'white', shutters: 'red', extras: ['stair', 'flowers', 'lantern'] },
];
/** The row of boat sheds, their doors to the water. n doors of `each` metres. */
export const SHEDS = Object.freeze({ x: 1391, z: 1103, y: SHED_Y, yaw: LOOKS.north, n: 5, each: 4.8, w: 24, l: 7 });
/** The fish market: a roof on pillars over tables of stone, on the quay. */
export const FISH_HALL = Object.freeze({ x: 1514.4, z: 1102.6, y: QUAY_Y, yaw: Math.atan2(1, 24), w: 11, l: 4.8 });
/** The boatyard, where a hull stands on trestles and the ribs of a new one on their keel. */
export const YARD = Object.freeze({ x: 1360, z: 1104, long: 26, deep: 11 }), HULL = Object.freeze({ x: 1369.2, z: 1102.2, yaw: 0.12 }), RIBS = Object.freeze({ x: 1351.4, z: 1105, yaw: -0.25 });
/** Where boats are hauled out: from its head down into the water. */
export const SLIP = Object.freeze({ line: [[1358.6, 1099], [1360, 1081]], y0: 1.1, y1: -1.15, w: 5.2 });
/** The landing stage for the rowing boats, on piles: from the quay out into the basin. */
export const STAGE = Object.freeze({ x: 1444, from: 1099.4, to: 1074, half: 1.05, y: 0.62 });

/** A straight stretch between two places: { x, z, dx, dz, long }. */
function between([x0, z0], [x1, z1], more = 0) { const l = Math.hypot(x1 - x0, z1 - z0); return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, dx: (x1 - x0) / l, dz: (z1 - z0) / l, long: l + more }; }
const inland = (a, b, off) => { const s = between(a, b); return { ...s, x: s.x - s.dz * off, z: s.z + s.dx * off }; }; // off metres to the right of the way from a to b
const slope = (a, b, ya, yb, deep, more = 0) => { const s = between(a, b); return { ...s, long: s.long + more, deep, y: (ya + yb) / 2, rise: (yb - ya) / s.long }; };

const way = (s) => wayAt(s).y, OFF = 1.9; // where a way on foot leaves the riders' one
/** The ways on foot from the riders' way down to the water: two cobbled ramps, steps opposite the square and further east. s: where they leave it. */
export const RAMPS = [{ s: -78.6, line: [besideWay(-78.6, -OFF), [1366.4, 1108.6]], y: YARD_Y, w: 3 }, { s: 1.6, line: [besideWay(1.6, -OFF), [1441.6, 1106]], y: QUAY_Y, w: 3 }], STAIRS = [{ s: 48.4, line: [besideWay(48.4, -OFF), [1488.4, 1105]], y: QUAY_Y, w: 2.8 }, { s: 78.4, line: [besideWay(78.4, -OFF), [1518.6, 1103.4]], y: QUAY_Y, w: 2 }];
/** Steps from the square up to the open land behind the houses. */
export const ALLEY = Object.freeze({ line: [[1490.2, south - 0.4], [1490.2, south + 9.6]], y0: level(1490.2), y1: 5, w: 1.7 });
/** The path from the boatyard past the sheds and under the rocks to the quay. */
export const PATH = Object.freeze({ line: [[1372, 1098.6], [1379, 1097.6], [1403, 1097.6], [1408.6, 1101.6], [1417, 1106.2], [1430, 1106.6], [1440, 1104.6]], w: 2.4, y: 0.95 });

/** Beside the riders' way the ground is lowered to it, so that one sees the boats from the saddle and steps out of a door on the level. */
const verge = (from, to, off, deep) => Array.from({ length: Math.ceil((to - from) / 8) }, (_, i) => { const a = from + i * 8, b = Math.min(to, a + 8), p = wayAt(a), q = wayAt(b); return { ...slope(besideWay(a, off), besideWay(b, off), p.y, q.y, deep, 0.6), dug: 1.2 }; });
const INSIDE = 1.1, FLAGGED = [1, 2, 3];
const ground = ({ x, z, yaw, y }, u, v, long, deep) => { const c = Math.cos(yaw), s = Math.sin(yaw); return { x: x + c * u + s * v, z: z - s * u + c * v, dx: c, dz: -s, long, deep, y, rise: 0, down: 2.4 }; };
/** The quay goes on level to the foot of the wall that holds the way. */
const FOOT = Array.from({ length: 11 }, (_, i) => ({ ...between(besideWay(3 + i * 7.2, -4.9), besideWay(10.2 + i * 7.2, -4.9), 0.8), deep: 4.3, y: QUAY_Y, down: 7 }));
/** Whether a place lies there: the way needs no shoulder on that side. */
export const underWall = (x, z) => x > 1440 && x < 1530 && z > 1094 && z < 1110 && FOOT.some((p) => { const a = x - p.x, b = z - p.z; return Math.abs(a * p.dx + b * p.dz) < p.long / 2 && Math.abs(a * p.dz - b * p.dx) < p.deep / 2; });
/** Level places and slopes for all this, in the order in which they are cut: { x, z, dx, dz (along it), long, deep, y, rise, down }; dug: only ever lowered to y, and so much per metre beside it. */
export const HARBOUR_PADS = [
  { x: 1485, z: 1078, dx: 1, dz: 0, long: 90, deep: 37, y: -2.1, dug: 0.45 }, // the basin
  { x: SHEDS.x, z: 1093, dx: 0, dz: -1, long: 8.4, deep: SHEDS.w, y: -0.2, rise: -0.24, down: 1.6 }, // in front of the sheds down into the water
  { x: YARD.x, z: YARD.z, dx: 1, dz: 0, long: YARD.long, deep: YARD.deep, y: YARD_Y, down: 1.2 },
  { ...slope(...SLIP.line, SLIP.y0, SLIP.y1, SLIP.w), down: 1.6 },
  ...PATH.line.slice(1).map((b, i) => ({ ...between(PATH.line[i], b, 1), deep: PATH.w, y: PATH.y, down: 2 })),
  { ...ground(SHEDS, 0, -1.2, SHEDS.w + 1, SHEDS.l + 2.4), down: 2.4 },
  ...verge(-92, 95, -2.7, 2.6), ...verge(0, 92, 2.6, 2.4),
  { x: 1510, z: 1105, dx: 1, dz: -0.06, long: 16, deep: 3.4, y: QUAY_Y, down: 2 }, // under the wall, where the sea came in
  ...FOOT,
  // the quay's fill ends inside its wall, and falls off there
  ...FLAGGED.map((i) => { const [a, b] = [EDGE[i], EDGE[i + 1]], deep = REACH[i] - INSIDE; return { ...inland(a, b, INSIDE + deep / 2), long: Math.hypot(b[0] - a[0], b[1] - a[1]) + (i === 2 ? 0.6 : -0.5), deep, y: QUAY_Y, down: 7 }; }),
  { x: SQUARE.x, z: SQUARE.z, dx: 1, dz: 0, long: SQUARE.long, deep: SQUARE.deep, y: SQUARE.y, rise: SQUARE.rise, down: 2.4 },
  { ...slope(...ALLEY.line, ALLEY.y0, ALLEY.y1, ALLEY.w + 0.3), down: 1.6 },
  ...HARBOUR_HOUSES.map((h) => ({ ...ground(h, 0, h.l / 2 + 0.4, h.w - 1, 2.2), y: h.y + 1.5, dug: 0.9 })), // behind them the slope begins below their eaves
  ...HARBOUR_HOUSES.map((h) => ground(h, 0, -h.l / 2 - 0.45, h.w, 1.5)),
  ...RAMPS.map(({ s, line, y, w }) => ({ ...slope(...line, way(s), y, w + 0.4), down: 1.4 })), ...STAIRS.map(({ s, line, y, w }) => ({ ...slope(...line, way(s), y, w), down: 7 })),
];
/** The middle of the harbour, and how far from it all this lies (m). */
export const HARBOUR = Object.freeze({ x: 1444, z: 1101, r: 118 });

/** Metres from the edge of the ways on foot, below 0 on them. */
const WAYS = [...RAMPS, ...STAIRS, ALLEY, PATH, SLIP].flatMap(({ line, w }) => line.slice(1).map((b, i) => ({ ...between(line[i], b), w })));
export function footDist(x, z) { let d = 1e9; for (const q of WAYS) { const a = x - q.x, b = z - q.z; d = Math.min(d, Math.hypot(Math.max(0, Math.abs(a * q.dx + b * q.dz) - q.long / 2), a * q.dz - b * q.dx) - q.w / 2); } return d; }
/** Metres to the water from a place on the quay, as far as its flags reach; below 0 beyond the edge, null off the quay. */
export function onQuay(x, z) {
  for (const i of FLAGGED) { const s = between(EDGE[i], EDGE[i + 1]), a = x - s.x, b = z - s.z, off = b * s.dx - a * s.dz; if (Math.abs(a * s.dx + b * s.dz) <= s.long / 2 + 0.4 && off < REACH[i] && off > -0.1) return off; }
  return null;
}
export const onSquare = (x, z, more = 0) => Math.abs(x - SQUARE.x) < SQUARE.long / 2 + more && Math.abs(z - SQUARE.z) < SQUARE.deep / 2 + more;

/** The low wall between the way and the quay: from and to in metres along the way, and how far beside it. It leaves room for the ways down. */
export const WALL_OFF = -2.75, GAPS = [...RAMPS, ...STAIRS].map(({ s, w }) => [s - w / 2 - 0.35, s + w / 2 + 0.35]).sort((a, b) => a[0] - b[0]);
export const WALLS = (() => { const out = []; let from = -92; for (const [a, b] of [...GAPS, [95, 95]]) { if (a - from > 1.5) out.push([from, a]); from = b; } return out; })();
/** A place along that wall: [x, z], and the yaw along it. */
export const wallAt = (s, off = WALL_OFF) => { const p = wayAt(s); return [p.x - p.dz * off, p.z + p.dx * off, Math.atan2(-p.dz, p.dx)]; };

// ---------- boats and what one may take ----------
const berth = (x, kind, more) => { const i = x < 1466 ? 1 : x < 1500 ? 2 : 3, [x0, z0] = EDGE[i], [x1, z1] = EDGE[i + 1]; return { kind, x, z: z0 + ((z1 - z0) * (x - x0)) / (x1 - x0) - (kind === 'motor' ? 4.1 : 4.4), yaw: Math.PI, ...more }; };
/** Boats on the water: at the quay with their bows to it, at the mole, at the landing stage, and two at anchor. */
export const AFLOAT = [
  berth(1455.4, 'llaut-red'), berth(1460, 'llaut', { yaw: Math.PI + 0.05 }), berth(1464.4, 'llaut-blue'), berth(1473.6, 'motor'), berth(1478.4, 'llaut', { yaw: Math.PI - 0.05 }), berth(1483, 'llaut-red'), berth(1495, 'llaut-blue', { yaw: Math.PI + 0.04 }), berth(1499.6, 'llaut'), berth(1504.6, 'motor'),
  { kind: 'llaut', x: 1521.6, z: 1080.6, yaw: -0.5 }, { kind: 'sloop', x: 1505, z: 1065.4, yaw: 1.2 }, { kind: 'sloop', x: 1464, z: 1069, yaw: 0.5 }, { kind: 'llaut-blue', x: 1434, z: 1075, yaw: 2.4 },
];
/** Boats ashore: their height and lean are given, because this ground is not always there. The first stands on trestles in the yard. */
export const HARBOUR_ASHORE = [{ kind: 'llaut', x: HULL.x, z: HULL.z, y: YARD_Y + 1.05, yaw: HULL.yaw, pitch: 0 }, { kind: 'llaut-red', x: 1359, z: 1095.6, y: 1.1, yaw: Math.PI + 0.06, pitch: 0.125 }, { kind: 'dinghy', x: 1364.2, z: 1101.6, y: 1.22, yaw: 0.7, pitch: 0 }];
/** The rowing boats at the landing stage (rowboat.js). */
export const ROWBOATS = [[1, 1093.6, 'blue'], [1, 1088.4, 'red'], [1, 1083.2, 'green'], [-1, 1090.6, 'red'], [-1, 1085.2, 'green'], [-1, 1079.8, 'blue']].map(([side, z, paint], i) => ({ kind: `row-${paint}`, x: STAGE.x + side * (STAGE.half + 0.95), z, yaw: (side > 0 ? 0 : Math.PI) + 0.03 * Math.sin(i * 2.3) }));
/** The kayak that one may take here. */
export const HARBOUR_KAYAK = Object.freeze({ x: 1370, z: 1079, yaw: -0.5, color: '#c9472f' });
/** Bicycles against the wall of the square. */
export const HARBOUR_BIKES = [[west + 1.6, 1136.6, 0.4, '#2c6487'], [west + 2.5, 1136.7, 0.5, '#c9a227']].map(([x, z, yaw, color]) => ({ x, z, yaw, color }));
/** The signpost where the steps go down to the quay. */
export const HARBOUR_POST = Object.freeze({ x: 1493.2, z: 1116.4 });
/** Washing lines between houses (worlds/village/life.js). */
export const HARBOUR_LINES = [{ a: { x: 1475.6, y: 6.6, z: 1121.9 }, b: { x: 1475.6, y: 6.5, z: 1124.9 }, sag: 0.1 }];
