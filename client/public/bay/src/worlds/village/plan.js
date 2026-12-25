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
const facing = (x, z) => Math.atan2(-x, -z), LOOKS = { down: facing(-M.dz, M.dx), up: facing(M.dz, -M.dx), on: facing(M.dx, M.dz), back: facing(-M.dx, -M.dz) };

const beside = (s, side, gap, l) => { const p = lane(s), off = side * (gap + l / 2); return { x: p.x - p.dz * off, z: p.z + p.dx * off, y: p.y, yaw: facing(p.dz * side, -p.dx * side) }; };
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

/** The level places for all this: { x, z, dx, dz (along it), long, deep, y, rise, down }. */
export const VILLAGE_PADS = [
  { x: SQUARE.x, z: SQUARE.z, dx: SQUARE.dx, dz: SQUARE.dz, long: SQUARE.long, deep: SQUARE.deep, y: SQUARE.y, rise: SQUARE.rise, down: 1.6 },
  ...[...HOUSES, CHURCH].map(({ x, z, y, yaw, w, l }) => { const dx = Math.cos(yaw), dz = -Math.sin(yaw), step = 1.5, to = (step - 0.3) / 2; return { x: x - Math.sin(yaw) * to, z: z - Math.cos(yaw) * to, dx, dz, long: w - 0.6, deep: l + step - 0.3, y, rise: 0, down: 2.4 }; }), // from inside its back wall to a step before its door
];
/** Whoever is further away than this from the square is out of the village (m). */
export const VILLAGE_R = 115;
