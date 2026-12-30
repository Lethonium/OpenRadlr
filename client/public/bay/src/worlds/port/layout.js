// What the fishing port gives to its area's layout (island/areaLayout.js).
import { PLANE } from '../bay/vegetation-pines.js';
import { HOUSE_SITES } from './houses.js';
import { BAR, CIRCLE_POST, LIGHT, MOLE, onQuay, PORT, PORT_HOUSES, SHEDS, SLIP, wayDist } from './plan.js';
import { QUAY_SITES, quayForm } from './quay.js';
import { QUAYSIDE_SITES } from './quayside.js';
import { smoothstep } from '../../core/noise.js';
import { TURNS } from '../../island/roads.js';
import { onRound, PORT_ROUND, PORT_TREE } from '../road/rounds.js';
import { WALL } from '../village/houses.js';

const row = ([x0, z0], [x1, z1], r, step = r) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step)); return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / n, z: z0 + ((z1 - z0) * i) / n, r })); };
const lines = (line, r) => line.slice(1).flatMap((b, i) => row(line[i], b, r)), around = ({ x, z, w, l, yaw }) => { const c = Math.cos(yaw), s = Math.sin(yaw), r = l / 2 + 1.2, u = Math.max(0, w / 2 - l / 2); return row([x - c * u, z + s * u], [x + c * u, z - s * u], r, 3); };
/** 0 in the port, 1 outside it: there is no wood in it, and little scrub. */
export const apartFromPort = (x, z) => smoothstep(28, 62, Math.hypot((x - PORT.x - 6) * 1.1, (z - PORT.z - 6) * 0.72));
const HOUSES = [...PORT_HOUSES, SHEDS, BAR], yards = HOUSES.map(({ x, z, w, l, yaw }) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (X, Z) => { const a = X - x, b = Z - z; if (a * a + b * b > 400) return 0; return 0.85 * smoothstep(1.9, 0.3, Math.hypot(Math.max(0, Math.abs(a * c - b * s) - w / 2), Math.max(0, Math.abs(a * s + b * c) - l / 2))); }; });

export const PORT_FREE = [...row([-1626, 774], [-1622, 842], 7, 5), ...row([-1618, 776], [-1616, 842], 6, 5), ...lines(MOLE.line, 5), ...row([-1645, 803], [-1629, 790], 2.6), ...row([-1641, 814], [-1622, 814], 2.4), ...lines(SLIP.line, 4), ...row([-1633, 775], [-1631, 758], 2.2), ...row([-1631, 758], [-1612, 752], 2.2), ...HOUSES.flatMap(around), ...row([-1612, 754], [-1590, 754], 4.5), { x: CIRCLE_POST.x, z: CIRCLE_POST.z, r: 1.2 }];
export const PORT_SITES = [...HOUSE_SITES, ...QUAY_SITES, ...QUAYSIDE_SITES, ...PORT_ROUND];
export const PORT_PLACES = [{ id: 'port', x: -1615, z: 826, yaw: 0.35 }, { id: 'harbour-light', x: LIGHT.x - 3, z: LIGHT.z + 2, yaw: 1.15 }];
export const PORT_TREES = [[-1621.2, 798.6, 1.02, 0.4], [-1620.6, 830.6, 1.1, 2.3], [-1628.6, 846.4, 1, 4.1]].map(([x, z, s, yaw]) => ({ v: PLANE, x, z, s, yaw })).concat(PORT_TREE);
const onCircle = onRound(TURNS[0]);
export const onPortStone = (x, z) => onCircle(x, z) || (Math.hypot(x - PORT.x, z - PORT.z) < PORT.r && (onQuay(x, z) !== null || wayDist(x, z) < 0));
export const portTrod = (x, z) => Math.max(smoothstep(1.4, -0.3, wayDist(x, z)), onQuay(x, z) === null ? 0 : 1, ...yards.map((y) => y(x, z)));
export const PORT_BLOCKS = [...PORT_HOUSES.map((h) => ({ ...h, h: 0.2 + h.floors * 2.75, color: WALL[h.wall] })), { ...SHEDS, h: 3.4, color: WALL.white }], PORT_AFAR = [quayForm];
/** Rock in the bank between the circle and the ramp down to the quay. */
export const PORT_ROCKS = [['block', -1645.6, 787.9, 1.05], ['ledge', -1643.2, 788.9, 1.3], ['block', -1640.4, 787.4, 1.25], ['ledge', -1637.6, 786.6, 1.2], ['block', -1635.2, 785.3, 0.8]].map(([kind, x, z, s], i) => ({ kind, x, z, s, yaw: 0.6 + i * 1.3, sink: 0.45 }));
