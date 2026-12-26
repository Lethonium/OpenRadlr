// The small square behind the harbour: flags level with the way, the café's tables under two plane trees, a third tree with a seat around it, a well,
// and the steps that lead up to the open land behind the houses.
import { bench, C, FE, laidStones, lampPost, LIN, pot, WALLS } from '../bay/buildings-kit.js';
import { barrel } from '../bay/buildings-parts.js';
import { PLANE } from '../bay/vegetation-pines.js';
import { cobbles } from '../village/lanes.js';
import { table } from '../village/square.js';
import { ALLEY, SQUARE } from './plan.js';

const PALE = [[.62, .56, .46], [.56, .50, .41], [.66, .60, .50], [.53, .47, .38], [.60, .53, .42]], BED = [.40, .35, .28], IRON = { ch: 'misc', color: C.iron, aux: FE, irr: 0 };
const west = SQUARE.x - SQUARE.long / 2, north = SQUARE.z - SQUARE.deep / 2;
/** The trees: [x, z, size, yaw]. */
const TREES = [[1480.4, 1131.4, 1.12, .4], [1486.7, 1131.8, 1.05, 2.2], [1497.2, 1121, 1.24, 4.4]];
export const SQUARE_TREES = TREES.map(([x, z, s, yaw]) => ({ v: PLANE, x, z, s, yaw }));
const [, , SHADE] = TREES, WELL = [1496.4, 1130.4];
const stand = (K, x, z, yaw = 0) => { K.frame(x, 0, z, yaw, 0); const y = K.H(0, 0); K.frame(x, y, z, yaw, 0); return K.s; };

/** Flags over a part of the square, from u0 to u1 of its length and v0 to v1 of its depth (shares), laid on the ground as it is. */
function flags(K, { heightfield: hf }, u0, u1, v0, v1) {
  const x0 = west + SQUARE.long * u0, z0 = north + SQUARE.deep * v0, L = SQUARE.long * (u1 - u0), D = SQUARE.deep * (v1 - v0), M = (u, v, k) => [x0 + u, hf.heightAt(x0 + u, z0 + D - v) + k - .03, z0 + D - v]; K.frame(0, 0, 0, 0, -99);
  laidStones(K.a, K.b, L, () => 0, () => D, M, { w: .92, h: .6, colors: PALE, bulge: .045, joint: .02, vary: .14, rough: .7, bev: .02, chop: .08, flat: 1 });
  const n = Math.ceil(L / 3), m = Math.ceil(D / 2); for (const [k, h, col] of [[K.a, .012, BED], [K.b, .012, BED], [K.c, .05, [.58, .52, .42]]]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = L * i / n, b = L * (i + 1) / n, c = D * j / m, d = D * (j + 1) / m; k.poly('grit', [M(a, c, h), M(b, c, h), M(b, d, h), M(a, d, h)], [[a, c], [b, c], [b, d], [a, d]], col, [1]); }
  K.frame(0, 0, 0, 0, 0);
}
/** A round well with a rim of single stones, an iron bow over it and a bucket on its chain. */
function well(K) {
  const g = stand(K, ...WELL, .5), R = .72; for (let row = 0; row < 3; row++) for (let i = 0; i < 11; i++) { const a = (i + row / 2) / 11 * 6.2832; g.stone(Math.cos(a) * R, .02 + row * .25, Math.sin(a) * R, .43, .25, .3, Math.PI / 2 - a, { color: WALLS[[1, 5, 7][(g.r() * 3) | 0]], jit: .04, round: .12, vary: .16 }); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832; g.stone(Math.cos(a) * R, .76, Math.sin(a) * R, .54, .13, .42, Math.PI / 2 - a, { color: C.lime, jit: .02, flat: true, round: .1 }); }
  g.poly('misc', Array.from({ length: 14 }, (_, i) => { const t = -i / 14 * 6.2832; return [Math.cos(t) * .6, .3, Math.sin(t) * .6]; }), Array.from({ length: 14 }, (_, i) => [Math.cos(i), Math.sin(i)]), [.02, .03, .03], LIN);
  let p = [-R, .8, 0]; for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 - i / 8), q = [Math.cos(a) * R, 1.75 + Math.sin(a) * .5, 0]; g.log(p, q, .02, .02, 6, IRON); p = q; } g.log(p, [R, .8, 0], .02, .02, 6, IRON); g.ring(0, 2.12, 0, .1, .018, 'z', C.iron, { n: 12, m: 5, aux: FE }); g.log([0, 2.02, 0], [0, 1.42, 0], .008, .008, 4, IRON);
  g.lathe(0, 1.08, 0, [[0, 0], [.11, 0], [.14, .26], [.13, .26], [.1, .03], [0, .03]], [.36, .37, .36], { seg: 12, aux: [.4, .6, 0, 0] }); g.post(0, 0, R + .18, -.3, .84); K.frame(0, 0, 0, 0, 0);
}
function furniture(K) {
  let g = stand(K, 1483.6, 1134.4); for (const [x, z, n, t] of [[-3.6, -.2, 3, .5], [-1.2, 1.2, 2, 1.2], [1.4, .1, 4, .2], [3.7, 1.3, 2, 2.4], [4, -1.5, 3, 1.4], [-1.1, -1.9, 2, .1]]) table(g, x, z, n, t); pot(g, -5.6, 0, 2.4, 1.4); pot(g, 5.6, 0, 2.5, 1.4, 'herb');
  g = stand(K, SHADE[0], SHADE[1]); for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * 6.2832; g.stone(Math.cos(a) * 1.5, .2, Math.sin(a) * 1.5, 1.2, .46, .5, Math.PI / 2 - a, { color: C.sand, jit: .025, flat: true, round: .1, vary: .12 }); g.box(Math.cos(a) * 1.5, .1, Math.sin(a) * 1.5, .58, .33, .24, Math.PI / 2 - a); } g.poly('grit', Array.from({ length: 16 }, (_, i) => { const t = -i / 16 * 6.2832; return [Math.cos(t) * 1.3, .3, Math.sin(t) * 1.3]; }), Array.from({ length: 16 }, (_, i) => [Math.cos(i / 2.5), Math.sin(i / 2.5)]), [.30, .22, .15], [1]); g.box(0, 0, 0, 1.25, .31, 1.25);
  g = stand(K, 1477.6, 1124.2, -Math.PI / 2); bench(g, 0, 0, 0, 0, { w: 1.9, col: C.sea }); g = stand(K, 1500.6, 1123.6, Math.PI / 2); bench(g, 0, 0, 0, 0, { w: 1.7, col: C.green });
  for (const [x, z] of [[1478, 1117.2], [1500.2, 1117.4], [1491.6, 1136.6]]) lampPost(stand(K, x, z), 0, 0, 0, 1.5); g = stand(K, 1500.4, 1135.4); barrel(g, 0, 0, 0, 1.05); barrel(g, -.5, 0, .5, .9); for (const [x, z, k] of [[1477.4, 1133.8, 1.2], [1478, 1134.5, .9]]) pot(stand(K, x, z), 0, 0, 0, k);
  K.frame(0, 0, 0, 0, 0);
}
const alley = (K, ctx) => cobbles(K, ctx, ALLEY.line, ALLEY.w);
export const SQUARE_SITES = [...[[0, .5, 0, .5], [.5, 1, 0, .5], [0, .5, .5, 1], [.5, 1, .5, 1]].map((part, i) => [`harbour-flags-${i}`, 4101 + i * 3, flags, ...part]), ['harbour-well', 4121, well], ['harbour-tables', 4131, furniture], ['harbour-alley', 4141, alley]];
export const SQUARE_FREE = [...TREES, WELL].map(([x, z]) => ({ x, z, r: 2.4 }));
