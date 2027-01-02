// Level places, cut into the slope for what is built there: beside the climb, given by the metres along it, and in the village, the port and the harbour (their plan.js).
import { clamp } from '../core/noise.js';
import { PORT, PORT_PADS } from '../worlds/port/plan.js';
import { HARBOUR, HARBOUR_PADS } from '../worlds/harbour/plan.js';
import { BEACH_PADS } from '../worlds/beach/places.js';
import { FOREST_CORNERS, FOREST_PADS } from '../worlds/forest/plan.js';
import { BIRD_PADS, NORTH_PADS } from '../worlds/islets/plan.js';
import { VILLAGE_PADS, VILLAGE_R, SQUARE } from '../worlds/village/plan.js';
import { CLIMB } from './roads.js';

/** Metres along the climb, from the lane's middle to the place's (right of the way up is above 0), its length along the lane and its depth. */
const GIVEN = { spring: { s: 3668, off: -4.75, long: 11.5, deep: 4.5 } };
/** Rise per metre of the bank behind and beside a place, and of the one that carries it where the place does not say. */
const UP = 4, DOWN = 1;

function placed({ s, off, long, deep }) {
  const { points } = CLIMB, i = Math.round((s / CLIMB.length) * (points.length - 1)), p = points[i], a = points[i - 4], b = points[i + 4], l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
  return Object.freeze({ s: p.s, x: p.x - dz * off, z: p.z + dx * off, y: p.y, dx, dz, side: Math.sign(off), long, deep }); // dx, dz: the lane's direction
}
/** @type {Record<string, {s: number, x: number, z: number, y: number, dx: number, dz: number, side: number, long: number, deep: number}>} */
export const PADS = Object.freeze(Object.fromEntries(Object.entries(GIVEN).map(([id, given]) => [id, placed(given)])));
const BESIDE = Object.values(PADS);

function level(pads, x, z, h) {
  for (const p of pads) {
    const a = x - p.x, b = z - p.z; if (a * a + b * b > (p.dug ? 6400 : 900)) continue;
    const along = a * p.dx + b * p.dz, y = p.y + (p.rise ?? 0) * clamp(along, -p.long / 2, p.long / 2), d = Math.hypot(Math.max(0, Math.abs(along) - p.long / 2), Math.max(0, Math.abs(a * p.dz - b * p.dx) - p.deep / 2)); h = p.dug ? Math.min(h, y + p.dug * d) : y + clamp(h - y, -(p.down ?? DOWN) * d, UP * d);
  }
  return h;
}
const near = (x, z, at, r) => Math.hypot(x - at.x, z - at.z) < r;
/** The land's height h at a place, with the level places cut into it. */
export const levelled = (x, z, h) => level(BESIDE, x, z, near(x, z, SQUARE, VILLAGE_R) ? level(VILLAGE_PADS, x, z, h) : near(x, z, PORT, PORT.r) ? level(PORT_PADS, x, z, h) : h);
const WEST_LEVEL = [...FOREST_PADS, ...FOREST_CORNERS, ...NORTH_PADS], EAST_LEVEL = [...BEACH_PADS, ...BIRD_PADS];
/** The same for the places on Forest Island and in the north, and east of 900 m for those on Beach Island, on the islet with the bridges and on Bird Island. */
export const levelledForest = (x, z, h) => (near(x, z, HARBOUR, HARBOUR.r) ? level(HARBOUR_PADS, x, z, h) : level(x > 900 ? EAST_LEVEL : WEST_LEVEL, x, z, h));
