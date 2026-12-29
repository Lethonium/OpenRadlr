// What people have left on the small islands and on Bay Island's empty north, before anything is built there. Numbers only: the land itself
// (island/pads.js) is levelled for some of it. x east, z south, metres.
import { rng } from '../../core/noise.js';
import { facing } from '../village/plan.js';

const pad = ({ x, z, y }, long, deep) => ({ x, z, y, dx: 1, dz: 0, long, deep, down: 1.4 });

// ---------- Bird Island ----------
/** A landing of boards in its sheltered cove: from the shore out to where a boat floats. */
export const LANDING = Object.freeze({ x: 1444, from: -695.8, to: -684, y: 1.05, half: 0.8 });
export const BIRD_KAYAK = Object.freeze({ x: 1448.4, z: -689.4, yaw: 0.2, color: '#d9862b' });
/** The hide on the island's top, open towards the birds' cliff. */
export const HIDE = Object.freeze({ x: 1618.5, z: -823.5, y: 22.7, yaw: facing(0.86, -0.5), w: 3.4, l: 2.1 });
/** A trodden line has no corners: each is cut twice. */
const rounded = (line) => [line[0], ...line.slice(1).flatMap(([x, z], i) => { const [a, b] = line[i]; return [[a + (x - a) / 4, b + (z - b) / 4], [x - (x - a) / 4, z - (z - b) / 4]]; }), line.at(-1)];
export const BIRD_PATH = Object.freeze(rounded(rounded([[1444, -696.4], [1452, -705], [1462, -715], [1474, -722], [1487, -734], [1498, -746], [1508, -754], [1523, -761], [1538, -766], [1548, -776], [1558, -786], [1568, -799], [1582, -806], [1598, -814], [1615.4, -822.1]])));
/** Where the gulls sit: all over the slope between the hide and the cliff's edge, none closer to another than two and a half metres. */
export const PERCHES = (() => {
  const r = rng(77), out = []; for (let i = 0; i < 900 && out.length < 44; i++) { const a = r() * 6.2832, k = Math.sqrt(r()), x = 1640 + 11.5 * k * Math.cos(a), z = -838 + 19 * k * Math.sin(a); if (Math.hypot(x - HIDE.x, z - HIDE.z) > 12.5 && out.every(([u, v]) => Math.hypot(x - u, z - v) > 2.5)) out.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]); }
  return Object.freeze(out);
})();
/** Where they circle: x, height, z, radius. */
export const HAUNTS = Object.freeze([[1640, 24, -838, 24], [1664, 17, -846, 30], [1600, 31, -858, 32], [1652, 27, -792, 28]]);

// ---------- the north ----------
/** The light on the largest islet of the north: nobody lives there. */
export const BEACON = Object.freeze({ x: -170, z: -1851, y: 16.6, h: 6.2, yaw: 0.4 });
/** A hut of dry stone on Bay Island's north cape, its door and its bench towards the open sea. */
export const CAPE_HUT = Object.freeze({ x: 552, z: -1041.5, y: 23.3, yaw: facing(0, -1), r: 1.9 });

// ---------- the southwest ----------
/** A wooden ship that ran onto the shallows between two islets: the bay's old wreck once more, so many times as large. */
export const STRANDED = Object.freeze({ x: -1123, y: -2, z: 2030.5, yaw: 1.3, size: 2.4 });

export const BIRD_PADS = [pad(HIDE, 4.4, 4.4)], NORTH_PADS = [pad(BEACON, 3.4, 3.4), pad(CAPE_HUT, 6.4, 5.6)];
