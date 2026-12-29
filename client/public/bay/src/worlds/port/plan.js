// Where everything in the fishing port stands. The land (island/shape.js) is levelled for it and its basin is dug, so this file holds only places and
// measures. A quay along the western side of a small inlet, a mole that shelters it, a row of boat sheds on its northern shore, and houses between
// the quay and the circle where the climb begins. x east, z south, metres.
import { TURNS } from '../../island/roads.js';
import { beside, facing } from '../village/plan.js';

const [CIRCLE] = TURNS;
/** Height of the quay and the mole over the water, and of the floor in the boat sheds. */
export const QUAY_Y = 0.9, SHED_Y = 0.75;
/** The quay's edge from the north to the south, the water on its left. */
export const EDGE = [[-1621, 770], [-1613.6, 790], [-1611.6, 822], [-1613, 844], [-1621, 848.5]];
/** The middle of the mole, from the quay out to its light; half: half its width. */
export const MOLE = Object.freeze({ half: 1.9, line: [[-1616, 844.6], [-1592, 851], [-1570, 848], [-1558, 839.5]] });
export const LIGHT = Object.freeze({ x: -1558.9, z: 840.2, h: 4.6 });

const east = facing(1, 0), FRONT = -1624.7;
const row = (z, w, l) => ({ x: FRONT - l / 2, z, y: QUAY_Y, yaw: east, w, l }), up = (s, side, gap, l) => beside(s, side, gap, l);
/** The houses; the front looks along -z of each. What the words mean: worlds/village/houses.js. */
export const PORT_HOUSES = [
  // along the quay
  { id: 'port-fish', ...row(801, 7.6, 6.8), floors: 2, ridge: 'z', wall: 'white', shutters: 'blue', extras: ['arch', 'lantern', 'bench'] },
  { id: 'port-nets', ...row(808.6, 6.4, 6.2), floors: 1, ridge: 'x', wall: 'stone', shutters: 'teal', extras: ['bench', 'pots'] },
  { id: 'port-ochre', ...row(819.4, 8.2, 6.6), floors: 1, ridge: 'x', wall: 'ochre', shutters: 'green', extras: ['vine', 'bench', 'lantern'] },
  { id: 'port-tall', ...row(827.6, 6.8, 7), floors: 2, ridge: 'z', wall: 'cream', shutters: 'blue', extras: ['balcony', 'pots'] },
  { id: 'port-last', ...row(836.4, 9, 6.6), floors: 2, ridge: 'x', wall: 'rose', shutters: 'grey', extras: ['flowers', 'lantern', 'loft'] },
  // on the road above
  { id: 'port-gate', ...up(33, 1, 3.8, 6.4), w: 8, l: 6.4, floors: 1, ridge: 'x', wall: 'stone', shutters: 'blue', extras: ['pots', 'bench'] },
  { id: 'port-view', ...up(44, 1, 3.9, 6.6), w: 8.6, l: 6.6, floors: 2, ridge: 'x', wall: 'white', shutters: 'green', extras: ['stair', 'flowers'] },
  { id: 'port-slope', ...up(39, -1, 4, 6), w: 8.2, l: 6, floors: 2, ridge: 'x', wall: 'sand', shutters: 'red', extras: ['arch', 'woodpile', 'lantern'] },
];
/** The row of boat sheds, their doors to the water. n doors of `each` metres. */
export const SHEDS = Object.freeze({ x: -1601, z: 747, y: SHED_Y, yaw: facing(0, 1), n: 5, each: 4.8, w: 24, l: 7 });

/** A straight stretch between two places: { x, z, dx, dz, long }. */
function between([x0, z0], [x1, z1], more = 0) { const l = Math.hypot(x1 - x0, z1 - z0); return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, dx: (x1 - x0) / l, dz: (z1 - z0) / l, long: l + more }; }
const inland = (a, b, off) => { const s = between(a, b); return { ...s, x: s.x - s.dz * off, z: s.z + s.dx * off }; }; // off metres to the right of the way from a to b
const slope = (a, b, ya, yb, deep, more = 0) => { const s = between(a, b); return { ...s, long: s.long + more, deep, y: (ya + yb) / 2, rise: (yb - ya) / s.long }; };

/** The bar under its roof of reeds, open to the water. */
export const BAR = Object.freeze({ ...(({ x, z, dx, dz }) => ({ x, z, yaw: facing(dz, -dx) }))(inland(EDGE[0], EDGE[1], 7)), y: QUAY_Y, w: 7.4, l: 5.6 });
/** The ways on foot from the circle down to the quay: a cobbled ramp, steep enough to push a bicycle, and a flight of steps between the houses. */
export const RAMP = Object.freeze({ line: [[CIRCLE.x + 7.6, CIRCLE.z - 9.6], [-1629, 790.4]], w: 3 }), STEPS = Object.freeze({ line: [[CIRCLE.x + 10.9, 813.9], [-1631.6, 813.9]], w: 2.3 });
/** Where boats are hauled out: from its head down into the water. */
export const SLIP = Object.freeze({ line: [[-1630.5, 764], [-1613.5, 762.6]], y0: 1, y1: -1.15, w: 5.2 });
/** The path from the quay round the head of the slip to the boat sheds. */
export const PATH = Object.freeze({ line: [[-1629.5, 774], [-1633, 766], [-1631.5, 758], [-1622, 752.6], [-1612, 751.8]], w: 2.4, y: 0.95 });

const DEEP = [10, 12.2, 11.2], INSIDE = 1.1;
const ground = ({ x, z, yaw, y }, u, v, long, deep) => { const c = Math.cos(yaw), s = Math.sin(yaw); return { x: x + c * u + s * v, z: z - s * u + c * v, dx: c, dz: -s, long, deep, y, rise: 0, down: 2.4 }; };
/** Level places and slopes for all this, in the order in which they are cut: { x, z, dx, dz (along it), long, deep, y, rise, down }; dug: only ever lowered to y, and so much per metre beside it. */
export const PORT_PADS = [
  { x: -1601.5, z: 806, dx: 0, dz: 1, long: 68, deep: 20, y: -2.1, dug: 0.45 }, // the basin
  { x: SHEDS.x, z: 757, dx: 0, dz: 1, long: 8.4, deep: SHEDS.w, y: -0.2, rise: -0.24, down: 1.6 }, // in front of the sheds down into the water
  { ...slope(...SLIP.line, SLIP.y0, SLIP.y1, SLIP.w), down: 1.6 },
  ...PATH.line.slice(1).map((b, i) => ({ ...between(PATH.line[i], b, 1), deep: PATH.w, y: PATH.y, down: 2 })),
  { ...ground(SHEDS, 0, -1.2, SHEDS.w + 1, SHEDS.l + 2.4), down: 2.4 },
  { ...slope(...RAMP.line, CIRCLE.y, QUAY_Y, RAMP.w + 0.4), down: 1.1 }, { ...slope(...STEPS.line, CIRCLE.y, QUAY_Y, STEPS.w), down: 2.4 },
  { ...between([-1632, 813.9], [-1620, 813.9]), deep: 2.8, y: QUAY_Y }, // between the houses
  // the quay's fill ends inside its wall, and falls off there
  ...EDGE.slice(1, 4).map((b, i) => ({ ...inland(EDGE[i], b, INSIDE + DEEP[i] / 2), long: Math.hypot(b[0] - EDGE[i][0], b[1] - EDGE[i][1]) + 0.6, deep: DEEP[i], y: QUAY_Y, down: 7 })),
  ...PORT_HOUSES.map((h) => ground(h, 0, -h.l / 2 - 0.45, h.w, 1.5)),
];
/** The middle of the port, and how far from it all this lies (m). */
export const PORT = Object.freeze({ x: -1613, z: 800, r: 88 });

/** Metres from the edge of the ways on foot, below 0 on them. */
const WAYS = [RAMP, STEPS, PATH, { line: SLIP.line, w: SLIP.w }, { line: [[-1632, 813.9], [-1622, 813.9]], w: 2.4 }].flatMap(({ line, w }) => line.slice(1).map((b, i) => ({ ...between(line[i], b), w })));
export function wayDist(x, z) { let d = 1e9; for (const q of WAYS) { const a = x - q.x, b = z - q.z; d = Math.min(d, Math.hypot(Math.max(0, Math.abs(a * q.dx + b * q.dz) - q.long / 2), a * q.dz - b * q.dx) - q.w / 2); } return d; }
/** Metres to the water from a place on the quay, as far as its flags reach; below 0 beyond the edge, null off the quay. */
export function onQuay(x, z) {
  for (let i = 0; i < 3; i++) { const s = between(EDGE[i], EDGE[i + 1]), a = x - s.x, b = z - s.z, off = b * s.dx - a * s.dz; if (Math.abs(a * s.dx + b * s.dz) <= s.long / 2 + 0.4 && off < INSIDE + DEEP[i] && off > -0.1) return off; }
  return null;
}

// ---------- boats and what one may take ----------
const berth = (z, kind, more) => { const i = z < 822 ? 1 : 2, [x0, z0] = EDGE[i], [x1, z1] = EDGE[i + 1]; return { kind, x: x0 + ((x1 - x0) * (z - z0)) / (z1 - z0) + (kind === 'motor' ? 4.1 : 4.4), z, yaw: Math.PI / 2, ...more }; };
/** Boats on the water: at the quay with their bows to it, at the mole, and two further out. */
export const AFLOAT = [
  berth(794.5, 'llaut'), berth(799.4, 'llaut-blue', { yaw: Math.PI / 2 + 0.05 }), berth(804, 'llaut-red'), berth(813.5, 'llaut-blue'), berth(818.2, 'llaut', { yaw: Math.PI / 2 - 0.06 }), berth(829, 'motor'), berth(834, 'llaut-red', { yaw: Math.PI / 2 + 0.04 }),
  { kind: 'llaut-blue', x: -1581, z: 844.6, yaw: 1.71 }, { kind: 'llaut', x: -1586, z: 787, yaw: 0.7 }, { kind: 'sloop', x: -1577, z: 806, yaw: 0.35 },
];
/** Boats ashore: their height and lean are given, because this ground is not always there. */
export const ASHORE = [{ kind: 'llaut-red', x: -1626.4, z: 763.7, y: 1.04, yaw: Math.PI / 2 - 0.08, pitch: 0.126 }, { kind: 'dinghy', x: -1589.6, z: 744.2, y: 0.95, yaw: 1.5, pitch: 0 }];
/** The kayak that one may take at the port. */
export const KAYAK = Object.freeze({ x: -1609, z: 766.5, yaw: -1.9, color: '#e8b01e' });
/** The bicycles beside the bar. */
export const PORT_BIKES = [[-1629.6, 777.2, 0.5, '#2f6f5a'], [-1630.4, 778.7, 0.62, '#b5532a']].map(([x, z, yaw, color]) => ({ x, z, yaw, color }));
/** The signpost beside the circle. */
export const CIRCLE_POST = Object.freeze({ x: CIRCLE.x + 3.2, z: CIRCLE.z - 13.4 });
/** Washing lines between houses (worlds/village/life.js). */
export const PORT_LINES = [{ a: { x: -1626.2, y: 4.2, z: 812.1 }, b: { x: -1626.2, y: 4.1, z: 815.2 }, sag: 0.1 }];
