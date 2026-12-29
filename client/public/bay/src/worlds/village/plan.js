// Where everything in the village stands. The land (island/shape.js) is levelled for it, so this file holds only places and measures.
// Two ways to say where: beside the lane (metres along the climb, side: 1 = right of the way up, downhill here), and from the middle of the square,
// u metres along the lane towards the mountain and v metres up the slope.
import { CLIMB } from '../../island/roads.js';

const { points } = CLIMB, STEP = CLIMB.length / (points.length - 1);
function lane(s) {
  const i = Math.floor(s / STEP), t = s / STEP - i, p = points[i], q = points[i + 1], a = points[i - 3], b = points[i + 3], l = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, rise: (b.y - a.y) / (b.s - a.s) };
}
const M = lane(CLIMB.square);
/** The village square: the lane crosses it lengthwise. rise: metres up per metre towards the mountain. */
export const SQUARE = Object.freeze({ x: M.x, y: M.y, z: M.z, dx: M.dx, dz: M.dz, rise: M.rise, long: 27, deep: 21 });
/** The place u metres along and v metres up from the square's middle. */
export const from = (u, v) => [M.x + M.dx * u + M.dz * v, M.z + M.dz * u - M.dx * v];
/** Turned so that a front looks: down the slope, up the slope, along the lane up, along the lane down. */
export const facing = (x, z) => Math.atan2(-x, -z);
const LOOKS = { down: facing(-M.dz, M.dx), up: facing(M.dz, -M.dx), on: facing(M.dx, M.dz), back: facing(-M.dx, -M.dz) };

/** A house s metres along the climb, on its right (side 1) or left, gap metres from the lane's middle, l deep, its front to the lane. */
export const beside = (s, side, gap, l) => { const p = lane(s), off = side * (gap + l / 2); return { x: p.x - p.dz * off, z: p.z + p.dx * off, y: p.y, yaw: facing(p.dz * side, -p.dx * side) }; };
const within = (u, v, look, y, turn = 0) => { const [x, z] = from(u, v); return { x, z, y: y ?? M.y + M.rise * u, yaw: LOOKS[look] + turn }; };

const G = 'green', B = 'blue', R = 'red', N = 'brown', W = 'grey', T = 'teal';
/**
 * The houses, set by hand; the front looks along -z of each. w along the front, l its depth.
 * wall: plaster in a tone, or 'stone'; ridge: along x, along z or none (a flat roof); extras: houses.js.
 * @type {{id: string, x: number, z: number, y: number, yaw: number, w: number, l: number, floors: number, ridge: string | null, wall: string, shutters: string, extras: string[]}[]}
 */
export const HOUSES = [
  // around the square
  { id: 'cafe', ...within(-6.9, -14.1, 'up'), w: 10.4, l: 7.2, floors: 2, ridge: 'x', wall: 'ochre', shutters: G, extras: ['awning', 'balcony', 'lantern', 'pots'] },
  { id: 'baker', ...within(2.4, -13.6, 'up'), w: 7, l: 6.2, floors: 2, ridge: 'z', wall: 'stone', shutters: N, extras: ['arch', 'bench', 'lantern'] },
  { id: 'rectory', ...within(-9.8, 13.7, 'down'), w: 8, l: 6.4, floors: 2, ridge: 'x', wall: 'white', shutters: W, extras: ['vine', 'bench'] },
  { id: 'townhall', ...within(9.9, 14, 'down'), w: 8.4, l: 7, floors: 3, ridge: 'x', wall: 'sand', shutters: G, extras: ['arches', 'balcony', 'lantern'] },
  // the way up, on the slope's side
  { id: 'tall', ...beside(601.5, -1, 3.7, 6.6), w: 7.6, l: 6.6, floors: 3, ridge: 'x', wall: 'stone', shutters: B, extras: ['loft', 'pots', 'lantern'] },
  { id: 'rose', ...beside(610.6, -1, 4.1, 6), w: 8.8, l: 6, floors: 2, ridge: 'x', wall: 'rose', shutters: G, extras: ['flowers', 'bench'] },
  { id: 'smith', ...beside(619.6, -1, 3.5, 7.4), w: 8, l: 7.4, floors: 1, ridge: 'z', wall: 'stone', shutters: N, extras: ['arch', 'woodpile'] },
  { id: 'weaver', ...beside(631.6, -1, 3.9, 6.2), w: 7.2, l: 6.2, floors: 2, ridge: 'x', wall: 'white', shutters: T, extras: ['stair', 'pots'] },
  { id: 'farm', ...beside(643, -1, 4.6, 7.6), w: 10.6, l: 7.6, floors: 2, ridge: 'x', wall: 'stone', shutters: G, extras: ['loft', 'vine', 'woodpile'] },
  // the way up, on the side of the sea
  { id: 'cooper', ...beside(600.8, 1, 3.6, 6.4), w: 8.4, l: 6.4, floors: 2, ridge: 'x', wall: 'cream', shutters: R, extras: ['arch', 'pots', 'lantern'] },
  { id: 'narrow', ...beside(609.2, 1, 3.8, 7), w: 6, l: 7, floors: 3, ridge: 'z', wall: 'white', shutters: B, extras: ['flowers', 'lantern'] },
  { id: 'widow', ...beside(620.8, 1, 4, 6.2), w: 8, l: 6.2, floors: 1, ridge: 'x', wall: 'stone', shutters: T, extras: ['bench', 'pots', 'flowers'] },
  { id: 'twin', ...beside(630, 1, 3.5, 6), w: 7.4, l: 6, floors: 2, ridge: 'x', wall: 'ochre', shutters: W, extras: ['loft', 'balcony'] },
  { id: 'last', ...beside(645, 1, 4.2, 7), w: 9.6, l: 7, floors: 2, ridge: 'x', wall: 'white', shutters: G, extras: ['terrace', 'pots', 'flowers', 'lantern'] },
  // the way in from the port
  { id: 'corner', ...beside(557.8, 1, 3.7, 6.8), w: 8.2, l: 6.8, floors: 2, ridge: 'z', wall: 'stone', shutters: R, extras: ['stair', 'lantern'] },
  { id: 'potter', ...beside(547, 1, 4, 6), w: 7.8, l: 6, floors: 1, ridge: 'x', wall: 'cream', shutters: B, extras: ['vine', 'pots'] },
  { id: 'gatehouse', ...beside(535.6, 1, 3.6, 7), w: 9, l: 7, floors: 2, ridge: 'x', wall: 'sand', shutters: N, extras: ['arches', 'bench'] },
  { id: 'miller', ...beside(552.6, -1, 3.7, 6.4), w: 8.6, l: 6.4, floors: 2, ridge: 'x', wall: 'white', shutters: G, extras: ['balcony', 'flowers'] },
  { id: 'shepherd', ...beside(538.4, -1, 4, 6), w: 7.4, l: 6, floors: 1, ridge: 'z', wall: 'stone', shutters: W, extras: ['woodpile', 'bench'] },
  // along the upper alley
  { id: 'fig', ...within(24.5, 23.4, 'down', 39.95, 0.05), w: 7.6, l: 6, floors: 2, ridge: 'x', wall: 'stone', shutters: G, extras: ['stair', 'pots'] },
  { id: 'dovecote', ...within(35.4, 24, 'down', 40.15, -0.06), w: 8.2, l: 6.6, floors: 2, ridge: 'z', wall: 'cream', shutters: B, extras: ['loft', 'bench'] },
  { id: 'teacher', ...within(-23.6, 24, 'down', 38.3, -0.08), w: 8, l: 6.2, floors: 2, ridge: 'x', wall: 'rose', shutters: W, extras: ['flowers', 'balcony'] },
  // along the lower alley
  { id: 'fisher', ...within(-4.5, -27.6, 'up', 31.9, 0.05), w: 8, l: 6, floors: 1, ridge: 'x', wall: 'white', shutters: B, extras: ['pots', 'bench', 'flowers'] },
  { id: 'laundress', ...within(16.8, -27.2, 'up', 32.2, -0.05), w: 7.2, l: 6.4, floors: 2, ridge: 'x', wall: 'stone', shutters: T, extras: ['stair', 'vine'] },
  { id: 'garden', ...within(31, -26.8, 'up', 32.6), w: 9.2, l: 6.2, floors: 1, ridge: 'x', wall: 'sand', shutters: R, extras: ['vine', 'woodpile', 'pots'] },
];
/** The church on the square's upper side, its door open to it. */
export const CHURCH = Object.freeze({ ...within(0, 18.3, 'down'), w: 8.4, l: 15 });

/** The washing place on the lower alley, open to it. */
export const WASHING = Object.freeze({ ...within(5.6, -26.6, 'up', 32.05), w: 5.6, l: 3.8 });
const LAST = HOUSES.find(({ id }) => id === 'last');
/** The terrace behind the last house, level with its floor, from its back wall out towards the sea; a high wall carries it.
 * way: the way to it beside the house, from x = way.x to the terrace's edge, up to z = way.z in front of the house. */
export const TERRACE = Object.freeze({ x: LAST.x + Math.sin(LAST.yaw) * (LAST.l / 2 + 2.6), z: LAST.z + Math.cos(LAST.yaw) * (LAST.l / 2 + 2.6), y: LAST.y, yaw: LAST.yaw, w: LAST.w + 3, l: 5.2, way: Object.freeze({ x: LAST.w / 2, z: -2.6 - LAST.l - 0.9 }) });

/** The ways on foot: { line: [u, v][] seen from the square (see from()), w: width }. */
export const ALLEYS = [
  { id: 'flowers', w: 1.9, line: [[15.9, 3.4], [15.9, 11], [15.9, 18.6]] },
  { id: 'upper', w: 1.6, line: [[15.9, 18.6], [19, 19.2], [24, 18.9], [36, 19.1], [50, 18.4], [55.6, 14.5], [56.4, 8], [56.4, 3.4]] },
  { id: 'teacher', w: 1.6, line: [[-16.4, 3.4], [-17, 17], [-23, 19.6]] },
  { id: 'down', w: 1.7, line: [[15.3, -3.4], [15.3, -20.6]] },
  { id: 'lower', w: 1.7, line: [[-6, -22.6], [15, -21.6], [31, -21.6], [34.6, -20], [34.6, -3.4]] },
];
const WAYS = ALLEYS.flatMap(({ line, w }) => line.slice(1).map((b, i) => { const [x0, z0] = from(...line[i]), [x1, z1] = from(...b), l = Math.hypot(x1 - x0, z1 - z0); return { x0, z0, dx: (x1 - x0) / l, dz: (z1 - z0) / l, l, w }; }));
/** Metres from the edge of the nearest alley, below 0 on it. */
export function alleyDist(x, z) { let d = 1e9; for (const q of WAYS) { const a = x - q.x0, b = z - q.z0, t = Math.max(0, Math.min(q.l, a * q.dx + b * q.dz)); d = Math.min(d, Math.hypot(a - q.dx * t, b - q.dz * t) - q.w / 2); } return d; }
/** Whether a place lies on the square's flags. */
export const onSquare = (x, z) => { const a = x - M.x, b = z - M.z; return Math.abs(a * M.dx + b * M.dz) < 13.4 && Math.abs(a * M.dz - b * M.dx) < 10.5; };

const INSIDE = 1.1, patch = ({ x, z, y, yaw }, u, v, long, deep, down = 2.4) => { const c = Math.cos(yaw), s = Math.sin(yaw); return { x: x + c * u + s * v, z: z - s * u + c * v, dx: c, dz: -s, long, deep, y, rise: 0, down }; };
/** The level places for all this: { x, z, dx, dz (along it), long, deep, y, rise, down }. */
export const VILLAGE_PADS = [
  { x: SQUARE.x, z: SQUARE.z, dx: SQUARE.dx, dz: SQUARE.dz, long: SQUARE.long, deep: SQUARE.deep, y: SQUARE.y, rise: SQUARE.rise, down: 4 },
  // before every house a step's depth is level, and under its arches; behind it the slope runs on under its walls. The church is level inside too.
  ...HOUSES.map((h) => { const under = h.extras.includes('arches') ? 2.1 : 0, to = h.l / 2 + 0.45 - under / 2; return patch(h, 0, -to, h.w, 1.5 + under); }),
  { x: CHURCH.x - Math.sin(CHURCH.yaw) * 0.6, z: CHURCH.z - Math.cos(CHURCH.yaw) * 0.6, dx: Math.cos(CHURCH.yaw), dz: -Math.sin(CHURCH.yaw), long: CHURCH.w - 0.6, deep: CHURCH.l + 1.2, y: CHURCH.y, rise: 0, down: 2.4 },
  patch(WASHING, 0, 0, WASHING.w, WASHING.l),
  // the terrace's fill ends inside its walls, and falls off there
  patch(TERRACE, 0, -INSIDE / 2, TERRACE.w - 2 * INSIDE, TERRACE.l - INSIDE, 7), patch(TERRACE, (TERRACE.way.x + TERRACE.w / 2 - INSIDE) / 2, (TERRACE.way.z - TERRACE.l / 2) / 2, TERRACE.w / 2 - INSIDE - TERRACE.way.x, -TERRACE.way.z - TERRACE.l / 2, 7),
];
/** Whoever is further away than this from the square is out of the village (m). */
export const VILLAGE_R = 115;

/** The bicycles beside the fountain. */
export const BIKES = [[3.1, 5.0, 0.2, '#7a2f35'], [2.7, 6.2, 0.32, '#3f6f8a']].map(([u, v, turn, color]) => { const [x, z] = from(u, v); return { x, z, yaw: LOOKS.on + turn, color }; });

// ---------- washing lines ----------
const end = (u, v, y) => { const [x, z] = from(u, v); return { x, y, z }; }, front = (id) => { const h = HOUSES.find((one) => one.id === id); return { x: h.x - Math.sin(h.yaw) * h.l / 2, z: h.z - Math.cos(h.yaw) * h.l / 2, y: h.y }; };
const over = (a, b, y) => { const p = front(a), q = front(b); return { a: { ...p, y: p.y + y }, b: { ...q, y: q.y + y }, sag: 0.25, posts: false }; };
/** From a to b, hanging through by sag in the middle; posts: whether it has its own, else it is fixed to the houses. */
export const LINES = [
  { a: end(9.6, -24.6, 34.3), b: end(12.6, -24.8, 34.3), sag: 0.08, posts: true },
  { a: end(42, 23, 44.35), b: end(47.2, 23.4, 44.55), sag: 0.12, posts: true },
  over('narrow', 'rose', 5.4),
];
