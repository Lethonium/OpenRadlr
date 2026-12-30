// The farm on the south-eastern plain: a house and a barn of yellow stone, a wind pump that fills a round basin, a threshing floor, and two groves behind
// dry-stone walls.
import { smoothstep } from '../../core/noise.js';
import { C, FE, fieldWall, laidStones, WALLS } from '../bay/buildings-kit.js';
import { voussoirs } from '../bay/buildings-parts.js';
import { ALMOND, OLIVE } from '../bay/vegetation-pines.js';
import { house, WALL } from '../village/houses.js';
import { faced } from '../forest/east.js';
import { BARN, BASIN, FARM, FARM_PATH, FIELD_WALLS, GROVES, THRESHING, WINDPUMP } from './places.js';
import { along, lineDist } from './shore.js';

const IRON = { ch: 'misc', color: C.iron, aux: FE, irr: 0 }, STONE = [WALLS[0], WALLS[1], WALLS[5], C.sand, WALLS[6]], WATER = [.045, .085, .070], RED = [.50, .13, .07];
const round = (rad, half, R) => (u, y, k) => { const t = Math.PI + (u - half) / R, q = rad(y) + k; return [Math.sin(t) * q, y, Math.cos(t) * q]; };
/** The hub of the wheel: where it turns (farmLife.js) and which way it looks. */
export const HUB = (() => { const { x, y, z, h, yaw } = WINDPUMP, out = 1.25; return Object.freeze({ x: x - Math.sin(yaw) * out, y: y + h + 1.75, z: z - Math.cos(yaw) * out, yaw }); })();
/** The tower of the pump, whitewashed above, its frame of iron and the vane that holds the wheel in the wind. */
function pump(K) {
  const { x, y, z, r: R, h: H, yaw } = WINDPUMP, g = K.s, rad = (v) => R * (1 - .035 * v), half = Math.PI * R; K.frame(x, y, z, 0, 0);
  faced(K, 2 * half, () => -.8, () => H, round(rad, half, R), { w: .52, h: .3, colors: STONE, bulge: .06, step: .7 }); for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.2832, q = rad(H) - .12; g.stone(Math.cos(a) * q, H + .04, Math.sin(a) * q, .68, .2, .5, Math.PI / 2 - a, { color: C.lime, jit: .02, flat: true, round: .08 }); }
  g.poly('conc', Array.from({ length: 18 }, (_, i) => { const t = (-i / 18) * 6.2832; return [Math.cos(t) * (rad(H) - .25), H + .02, Math.sin(t) * (rad(H) - .25)]; }), Array.from({ length: 18 }, (_, i) => [Math.cos((i / 18) * 6.28), Math.sin((i / 18) * 6.28)]), C.conc);
  { const F = -rad(0) - .1, o = { u0: 0, u1: .96, y0: .05, y1: 2.05, arch: .46 }; voussoirs(g, [.48, 0, F], [-1, 0, 0], o, { w: .25, h: .1, color: C.sand }); for (let i = 0; i < 5; i++) { const u = -.38 + i * .19; g.beam([u, .06, F - .02], [u, 1.6 + .42 * Math.sqrt(1 - (u / .5) ** 2), F - .02], .175, .05, { color: [.16, .36, .30], vary: .16, up: [0, 0, 1], chamfer: .006 }); } }
  K.frame(x, y + H, z, yaw, 0); const top = 1.75; for (const a of [0, 1, 2, 3]) { const c = Math.cos(a * 1.5708 + .785), s = Math.sin(a * 1.5708 + .785); g.log([c * 1.1, 0, s * 1.1], [c * .16, top + .1, s * .16], .032, .026, 6, IRON); } for (const v of [.6, 1.15]) { const q = 1.1 - .94 * (v / 1.85); for (let a = 0; a < 4; a++) { const P = (k) => [Math.cos(k * 1.5708 + .785) * q, v, Math.sin(k * 1.5708 + .785) * q]; g.log(P(a), P(a + 1), .016, .016, 5, IRON); } }
  g.log([0, top, -1.2], [0, top, .5], .06, .06, 9, IRON); g.log([0, top, .4], [0, top + .06, 3.1], .03, .024, 6, IRON); { const V = [[0, top - .5, 2.1], [0, top - .72, 3.9], [0, top + .72, 3.9], [0, top + .5, 2.1]]; for (const Q of [V, [...V].reverse()]) g.poly('misc', Q, [[0, 0], [1, 0], [1, 1], [0, 1]], RED, [.5, .4, 0, 0]); for (const [p, q] of [[V[0], V[1]], [V[1], V[2]], [V[2], V[3]], [V[3], V[0]]]) g.log(p, q, .016, .016, 5, IRON); }
  g.log([0, top, 0], [0, -1, 0], .022, .022, 6, IRON); K.frame(x, y, z, 0, 0); g.post(0, 0, R + .08, -.8, H + .1); // and a gutter to the basin
  { const dx = BASIN.x - x, dz = BASIN.z - z, l = Math.hypot(dx, dz), a = [(dx / l) * R * .8, 2.3, (dz / l) * R * .8], b = [(dx / l) * (l - BASIN.r + .5), 1.3 + BASIN.y - y, (dz / l) * (l - BASIN.r + .5)]; g.beam(a, b, .22, .07, { color: C.drift }); for (const e of [-1, 1]) g.beam([a[0] - (dz / l) * e * .1, a[1] + .06, a[2] + (dx / l) * e * .1], [b[0] - (dz / l) * e * .1, b[1] + .06, b[2] + (dx / l) * e * .1], .03, .14, { color: C.drift }); g.log([(a[0] + b[0]) / 2, -.3, (a[2] + b[2]) / 2], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], .05, .045, 7, { color: C.drift, irr: .1 }); }
  K.frame(0, 0, 0, 0, 0);
}
/** A round basin of stone, full to the brim, with a step to look over its edge. */
function basin(K) {
  const { x, y, z, r: R, h: H } = BASIN, g = K.s, half = Math.PI * R; K.frame(x, y, z, 0, 0); faced(K, 2 * half, () => -.6, () => H - .1, round(() => R, half, R), { w: .5, h: .3, colors: STONE, bulge: .05, step: .8 }); for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.2832; g.stone(Math.cos(a) * (R - .17), H, Math.sin(a) * (R - .17), .8, .18, .44, Math.PI / 2 - a, { color: C.lime, jit: .015, flat: true, round: .07 }); }
  g.poly('misc', Array.from({ length: 24 }, (_, i) => { const t = (-i / 24) * 6.2832; return [Math.cos(t) * (R - .34), H - .16, Math.sin(t) * (R - .34)]; }), Array.from({ length: 24 }, (_, i) => [Math.cos(i), Math.sin(i)]), WATER, [.04, 0, 0, 0]); g.stone(-.9, .16, R + .3, 1.1, .36, .5, -.2, { color: C.sand, jit: .04, flat: true, round: .12 }); g.box(-.9, .12, R + .3, .55, .22, .25, -.2); g.post(0, 0, R + .02, -.6, H + .08); K.frame(0, 0, 0, 0, 0);
}
/** Flat stones in rings round a middle, where corn was threshed; a roller lies on them. */
function threshing(K) {
  const { x, y, z, r: R } = THRESHING, { a, b, c, s: g } = K; K.frame(x, y, z, 0, -99); const rings = 9, w = (R - .5) / rings; for (let j = 0; j < rings; j++) { const q = .5 + (j + .5) * w, long = 6.2832 * q; laidStones(a, b, long, () => 0, () => w - .02, (u, v, k) => { const t = -u / q, d = q - w / 2 + v; return [Math.cos(t) * d, .07 + k - .03, Math.sin(t) * d]; }, { w: .62, h: w, colors: [C.lime, C.sand, WALLS[1]], bulge: .035, joint: .025, vary: .16, rough: .7, bev: .025, chop: .1, flat: 1 }); }
  a.stone(0, .02, 0, .9, .16, .9, .3, { color: C.lime, jit: .04, flat: true, round: .3 }); for (const [k, h, n, col] of [[a, .05, 28, [.36, .30, .20]], [b, .05, 28, [.36, .30, .20]], [c, .08, 18, [.60, .52, .40]]]) k.poly('grit', Array.from({ length: n }, (_, i) => { const t = (-i / n) * 6.2832; return [Math.cos(t) * R, h, Math.sin(t) * R]; }), Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.28) * R, Math.sin((i / n) * 6.28) * R]), col, [1]);
  for (let i = 0; i < 34; i++) { const t = (i / 34) * 6.2832; if (Math.abs(t - 1.2) < .2) continue; g.stone(Math.cos(t) * (R + .1), .12, Math.sin(t) * (R + .1), 1.3, .42 + .1 * g.r(), .3, Math.PI / 2 - t, { color: STONE[i % 5], jit: .06, round: .14, vary: .18 }); } g.post(0, 0, R - .1, -.5, .1);
  K.frame(x + 2.6, y + .1, z + 1.4, .8, 0); for (let i = 0; i < 12; i++) { const t = (i / 12) * 6.2832, u = ((i + 1) / 12) * 6.2832, P = (q, e, r) => [e * .55, .36 + Math.sin(q) * r, Math.cos(q) * r]; g.quad('grit', P(t, -1, .36), P(t, 1, .27), P(u, 1, .27), P(u, -1, .36), C.lime); for (const [e, r] of [[-1, .36], [1, .27]]) g.poly('grit', e < 0 ? [[-.55, .36, 0], P(t, e, r), P(u, e, r)] : [[.55, .36, 0], P(u, e, r), P(t, e, r)], [[0, 0], [1, 0], [0, 1]], C.sand, [1]); } g.box(0, .33, 0, .55, .33, .33); K.frame(0, 0, 0, 0, 0);
}
const PIECE = 16;
const PIECES = FIELD_WALLS.flatMap(([a, b]) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / PIECE), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return Array.from({ length: n }, (_, i) => [at(i / n), at((i + 1) / n)]); });
function wall(K, { heightfield: hf }, a, b) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(a[1] - b[1], b[0] - a[0]), at = (u) => [a[0] + ((b[0] - a[0]) * u) / l, a[1] + ((b[1] - a[1]) * u) / l, yaw], H = (x, z) => hf.heightAt(x, z); K.frame(0, 0, 0, 0, -99);
  fieldWall(K, at, l, (u) => { const [x, z] = at(u); return H(x, z) + .92 + .06 * Math.sin((x + z) * .8); }, H, { th: .52, span: 1.6, w: .46, h: .27, colors: STONE }); K.frame(0, 0, 0, 0, 0);
}
/** The trees of both groves in rows, none exactly where the line would have it. */
export const FARM_TREES = GROVES.flatMap(({ kind, x0, z0, nx, nz, apart: [dx, dz] }, g) => Array.from({ length: nx * nz }, (_, k) => { const i = k % nx, j = Math.floor(k / nx), q = Math.sin(k * 12.99 + g * 78.2) * 43758.55, r = q - Math.floor(q), p = Math.sin(k * 4.7 + g) * .7; return { v: kind === 'almond' ? ALMOND : OLIVE + (k % 2), x: x0 + i * dx + p, z: z0 + j * dz + (r - .5) * 1.5, s: .95 + .3 * r, yaw: r * 6.28 }; })).filter(({ x, z }) => Math.hypot(x - THRESHING.x, z - THRESHING.z) > THRESHING.r + 5);
export const FARM_SITES = [['farmhouse', 6301, house, FARM, [FARM, BARN]], ['barn', 6311, house, BARN, [FARM, BARN]], ['farm-pump', 6321, pump], ['farm-basin', 6331, basin], ['farm-threshing', 6341, threshing], ...PIECES.map(([a, b], i) => [`farm-wall-${i}`, 6401 + i * 7, wall, a, b])];
export const FARM_FREE = [...along([[2282, 713.4], [2301, 716]], 7.4, 4), { x: WINDPUMP.x, z: WINDPUMP.z, r: 4.6 }, { x: BASIN.x, z: BASIN.z, r: 5 }, { x: THRESHING.x, z: THRESHING.z, r: 9 }, ...FIELD_WALLS.flatMap((line) => along(line, .9, 1.5)), ...along(FARM_PATH, 1.6)];
const inGrove = ({ x0, z0, nx, nz, apart: [dx, dz] }) => (x, z) => Math.max(x0 - 6 - x, x - x0 - (nx - 1) * dx - 6, z0 - 6 - z, z - z0 - (nz - 1) * dz - 6), groves = GROVES.map(inGrove);
/** Metres into a grove below 0, above 0 outside: nothing wild grows there. */
export const groveDist = (x, z) => Math.min(...groves.map((d) => d(x, z)));
export const farmTrod = (x, z) => Math.max(.85 * smoothstep(1.4, .3, lineDist(FARM_PATH, x, z)), .8 * smoothstep(1, -2, Math.max(Math.abs(x - 2293) - 14, Math.abs(z - 712) - 7)), .45 * smoothstep(1, -2, groveDist(x, z)));
export const FARM_PLACES = [{ id: 'farm', x: 2296, z: 702.6, yaw: 1.1 }];
export const FARM_BLOCKS = [...[FARM, BARN].map((h) => ({ ...h, h: .2 + h.floors * 2.75, color: WALL.stone })), { x: WINDPUMP.x, z: WINDPUMP.z, y: WINDPUMP.y, yaw: 0, w: 4, l: 4, h: WINDPUMP.h, color: WALL.stone }];
