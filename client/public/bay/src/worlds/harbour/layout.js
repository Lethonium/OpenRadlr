// What Beach Island's harbour gives to its area's layout (island/areaLayout.js).
import { lerp, smoothstep } from '../../core/noise.js';
import { sheds } from '../port/houses.js';
import { house, WALL } from '../village/houses.js';
import { hall } from './hall.js';
import { ALLEY, FISH_HALL, footDist, HARBOUR, HARBOUR_HOUSES, HARBOUR_POST, LIGHT, MOLE, onQuay, onSquare, SHEDS, SLIP, SQUARE, underWall, YARD } from './plan.js';
import { QUAY_SITES, quayForm } from './quay.js';
import { QUAYSIDE_SITES } from './quayside.js';
import { SQUARE_FREE, SQUARE_SITES, SQUARE_TREES } from './square.js';
import { YARD_SITES, yardTrod } from './yard.js';

const row = ([x0, z0], [x1, z1], r, step = r) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step)); return Array.from({ length: n + 1 }, (_, i) => ({ x: lerp(x0, x1, i / n), z: lerp(z0, z1, i / n), r })); };
const around = ({ x, z, w, l, yaw }) => { const c = Math.cos(yaw), s = Math.sin(yaw), r = l / 2 + 1.2, u = Math.max(0, w / 2 - l / 2); return row([x - c * u, z + s * u], [x + c * u, z - s * u], r, 3); };
/** 0 in the harbour, 1 outside it: there is no wood in it, and little scrub. */
export const apartFromHarbour = (x, z) => Math.abs(x - HARBOUR.x) > 170 ? 1 : smoothstep(44, 82, Math.hypot((x - 1450) * 0.62, z - 1106));
const HOUSES = [...HARBOUR_HOUSES, SHEDS, FISH_HALL], yards = HOUSES.map(({ x, z, w, l, yaw }) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (X, Z) => { const a = X - x, b = Z - z; if (a * a + b * b > 400) return 0; return 0.85 * smoothstep(1.9, 0.3, Math.hypot(Math.max(0, Math.abs(a * c - b * s) - w / 2), Math.max(0, Math.abs(a * s + b * c) - l / 2))); }; });
const inYard = (x, z) => Math.max(Math.abs(x - YARD.x) - YARD.long / 2, Math.abs(z - YARD.z) - YARD.deep / 2);
const ON = row([1438, 1103], [1532, 1102], 5.2, 4);

export const HARBOUR_FREE = [
  ...ON, ...MOLE.line.slice(1).flatMap((b, i) => row(MOLE.line[i], b, 5)), ...row([1349, 1104], [1372, 1104], 6.4, 5), ...row(...SLIP.line, 4), ...row([1379, 1095], [1403, 1095], 5), ...row([1404, 1099], [1417, 1106], 2.4), ...row([1417, 1106.4], [1438, 1106], 2.4), ...row([SQUARE.x - 6, SQUARE.z - 6], [SQUARE.x + 6, SQUARE.z - 6], 9, 4), ...row([SQUARE.x - 6, SQUARE.z + 6], [SQUARE.x + 6, SQUARE.z + 6], 9, 4), ...row(...ALLEY.line, 2),
  ...row([1364, 1112], [1366.4, 1108], 2.6), ...HOUSES.flatMap(around), ...SQUARE_FREE, { x: HARBOUR_POST.x, z: HARBOUR_POST.z, r: 1.2 },
];
export const HARBOUR_SITES = [...HARBOUR_HOUSES.map((h, i) => [h.id, 4001 + i * 7, house, h, HOUSES]), ['harbour-sheds', 4091, sheds, SHEDS], ['harbour-hall', 4096, hall], ...QUAY_SITES, ...SQUARE_SITES, ...QUAYSIDE_SITES, ...YARD_SITES];
export const HARBOUR_PLACES = [{ id: 'beach-harbour', x: 1498, z: 1103.4, yaw: 0.75 }, { id: 'beach-harbour-light', x: LIGHT.x + 3.4, z: LIGHT.z + 0.7, yaw: 2.6 }];
export const HARBOUR_TREES = SQUARE_TREES;
export const onHarbourStone = (x, z) => Math.hypot(x - HARBOUR.x, z - HARBOUR.z) < HARBOUR.r && (onQuay(x, z) !== null || onSquare(x, z) || footDist(x, z) < 0);
export const harbourTrod = (x, z) => Math.max(smoothstep(1.4, -0.3, footDist(x, z)), onQuay(x, z) === null ? 0 : 1, onSquare(x, z, 0.4) ? 1 : 0, underWall(x, z) ? 0.85 : 0, yardTrod(inYard(x, z)), ...yards.map((y) => y(x, z)));
export const HARBOUR_BLOCKS = [...HARBOUR_HOUSES.map((h) => ({ ...h, h: 0.2 + h.floors * 2.75, color: WALL[h.wall] })), { ...SHEDS, h: 3.4, color: WALL.white }], HARBOUR_AFAR = [quayForm];
