// Where people live and work on Beach Island, away from its harbour, before anything is built there. Numbers only: the land itself (island/pads.js) is
// levelled for some of it. x east, z south, metres.
import { facing } from '../village/plan.js';

const LOOKS = { north: facing(0, -1), west: facing(-1, 0) };
const pad = (x, z, y, long, deep, more) => ({ x, z, y, dx: 1, dz: 0, long, deep, ...more });

// ---------- the beach bar, behind the northern end of the long beach ----------
export const BEACH_BAR = Object.freeze({ x: 1685, z: 343, y: 2.6, yaw: facing(-1, -0.25), w: 7.4, l: 5.6 });
export const BAR_PATH = Object.freeze([[1730, 328.4], [1717, 331.4], [1703, 336], [1692, 341]]);
/** Loungers in pairs with a parasol between them: x, z of the parasol. They look at the water. */
export const PARASOLS = [[1665.4, 338.6, 0], [1660.8, 345, 1], [1667, 347.6, 2], [1661.6, 353.4, 0], [1668.4, 356.4, 1]];
export const CHAIR = Object.freeze({ x: 1648.6, z: 347, yaw: 1.7 });
/** Two rowing shells on their trestles. */
export const SHELLS = [[1676.8, 353.4, 0.24], [1679.6, 354.2, 0.24]];

// ---------- the lighthouse on the cape ----------
export const LIGHTHOUSE = Object.freeze({ x: 1539, z: -384.6, y: 4.3, r: 2.5, h: 17 });
export const KEEPER = Object.freeze({ id: 'keeper', x: 1525.4, z: -384, y: 4.3, yaw: facing(0, 1), w: 9.6, l: 6.6, floors: 1, ridge: 'x', wall: 'white', shutters: 'green', extras: ['pots', 'bench', 'lantern'] });
export const CAPE_PATH = Object.freeze([[1533, -364.6], [1533, -372], [1532, -378.6]]);

// ---------- the salt pans ----------
const COLS = 3, ROWS = 4, WEST = 2104.6, NORTH = 429, WIDE = 21, DEEP = 17;
export const PANS = Object.freeze({ x: WEST + (COLS * WIDE) / 2, z: NORTH + (ROWS * DEEP) / 2, y: 1.42, water: 1.6, dam: 1.92, half: 0.75, cols: COLS, rows: ROWS, wide: WIDE, deep: DEEP, west: WEST, north: NORTH });
/** The dams between the pans: { x, z, dx, dz, long }, each a little longer than its pan, so that they meet. */
export const DAMS = (() => {
  const out = []; for (let j = 0; j <= ROWS; j++) for (let i = 0; i < COLS; i++) out.push({ x: WEST + (i + 0.5) * WIDE, z: NORTH + j * DEEP, dx: 1, dz: 0, long: WIDE + 2 * 0.75 });
  for (let i = 0; i <= COLS; i++) for (let j = 0; j < ROWS; j++) out.push({ x: WEST + i * WIDE, z: NORTH + (j + 0.5) * DEEP, dx: 0, dz: 1, long: DEEP + 2 * 0.75 }); return out;
})();
/** Heaps of salt on the crossings of the dams, and the great one beside the store: x, z, radius. */
export const HEAPS = [[2125.6, 446, 0.85], [2125.6, 463, 0.95], [2146.6, 446, 0.9], [2146.6, 463, 0.8], [2146.6, 480, 0.95], [2125.6, 480, 0.75], [2109.4, 505.6, 3.1]];
export const STORE = Object.freeze({ x: 2100.2, z: 506, y: 2.7, yaw: facing(-1, -0.12), w: 9.6, l: 6 });
export const SLUICE = Object.freeze({ x: WEST + COLS * WIDE, z: NORTH + 2.5 * DEEP });

// ---------- the farm on the plain ----------
export const FARM = Object.freeze({ id: 'farmhouse', x: 2287, z: 713.4, y: 7.12, yaw: LOOKS.north, w: 11.6, l: 7.6, floors: 2, ridge: 'x', wall: 'stone', shutters: 'green', extras: ['vine', 'arch', 'bench', 'pots'] });
export const BARN = Object.freeze({ id: 'barn', x: 2300.6, z: 716.8, y: 7.08, yaw: LOOKS.west, w: 8.4, l: 6, floors: 1, ridge: 'x', wall: 'stone', shutters: 'brown', extras: ['arch', 'woodpile'] });
export const WINDPUMP = Object.freeze({ x: 2263.6, z: 709.4, y: 7.3, r: 2.35, h: 7.6, wheel: 3.3, yaw: -0.55 });
export const BASIN = Object.freeze({ x: 2256, z: 714.6, y: 7.4, r: 3.4, h: 1.05 });
export const THRESHING = Object.freeze({ x: 2322, z: 716, y: 7.15, r: 7.5 });
export const FARM_PATH = Object.freeze([[2287, 691], [2287, 699], [2285, 706.4]]);
/** The walls along the two groves, each side a line; the gates are the gaps between them. */
export const FIELD_WALLS = [[[2212, 726], [2212, 806]], [[2212, 726], [2248, 726]], [[2252, 726], [2252, 806]], [[2268, 730], [2300, 730]], [[2304.5, 730], [2350, 730]], [[2350, 730], [2350, 800]]];
export const GROVES = [{ kind: 'olive', x0: 2219, z0: 734, nx: 4, nz: 8, apart: [8.6, 9.4] }, { kind: 'almond', x0: 2275, z0: 738, nx: 8, nz: 7, apart: [9.4, 9] }];

// ---------- the cove in the south-east ----------
export const COVE_HUTS = Object.freeze({ x: 2281, z: 997, y: 1.15, yaw: LOOKS.west, n: 3, each: 4.4, w: 13.2, l: 6 });
export const COVE_RAMP = Object.freeze({ line: [[2278, 997], [2263, 997]], y0: 1.12, y1: -0.85, w: 13 });

// ---------- the ridge and the bridge ----------
export const RIDGE_VIEW = Object.freeze({ ...pad(1837.6, 908.2, 40.4, 9, 7.6), yaw: facing(-1, 0.1) });
export const RIDGE_PATH = Object.freeze([[1871, 910], [1862, 910.6], [1852, 910], [1846, 909], [1840.6, 908.4]]);
export const TOLL = Object.freeze({ ...pad(1036, 1437.4, 11.4, 8, 7.4), yaw: facing(0, -1) });

const ground = ({ x, z, yaw, y, w, l }) => { const c = Math.cos(yaw), s = Math.sin(yaw), v = -l / 2 - 0.45; return { x: x + s * v, z: z + c * v, dx: c, dz: -s, long: w, deep: 1.5, y, down: 1.6 }; };
/** In the order in which they are cut: { x, z, dx, dz (along it), long, deep, y, rise, down }; dug: only ever lowered to y, and so much per metre beside it. */
export const BEACH_PADS = [
  pad(1685.6, 343, 2.6, 13, 10.5),
  pad(1531.4, -384.4, 4.3, 25, 11), ...[KEEPER].map(ground),
  { x: PANS.x, z: PANS.z, dx: 1, dz: 0, long: COLS * WIDE, deep: ROWS * DEEP, y: PANS.y, dug: 0.7 }, ...DAMS.map((d) => ({ ...d, deep: 2 * PANS.half, y: PANS.dam, down: 1.1 })), { ...pad(2104, 506, 2.7, 17, 8.5) },
  pad(2293, 714, 7.1, 27, 14), pad(WINDPUMP.x, WINDPUMP.z, WINDPUMP.y, 7, 7), pad(BASIN.x, BASIN.z, BASIN.y, 8, 8), pad(THRESHING.x, THRESHING.z, THRESHING.y, 15, 15),
  { x: 2270.5, z: 997, dx: -1, dz: 0, long: 15, deep: COVE_RAMP.w, y: (COVE_RAMP.y0 + COVE_RAMP.y1) / 2, rise: (COVE_RAMP.y1 - COVE_RAMP.y0) / 15, down: 1 }, pad(2280.6, 997, 1.15, 8.4, 14.4),
  RIDGE_VIEW, TOLL,
];
