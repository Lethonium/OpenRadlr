// The salt pans on the eastern flat: shallow water between dams of earth and stone, clear in the first pan, green and rose in the next ones and white
// where the salt falls out; heaps of it on the crossings, a sluice towards the sea, and the store beside the way.
import { smoothstep } from '../../core/noise.js';
import { C, FE, LIN } from '../bay/buildings-kit.js';
import { barrel, block, crate } from '../bay/buildings-parts.js';
import { TILES, WALL } from '../village/houses.js';
import { DAMS, HEAPS, PANS, SLUICE, STORE } from './places.js';

const SALT = [.88, .87, .84], WOOD = C.drift, IRON = { ch: 'misc', color: C.iron, aux: FE, irr: 0 }, UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** How the water looks in each pan, by row from the sluice: from the sea's green to rose, then the crust. */
const BRINE = [[.10, .20, .20], [.16, .22, .17], [.34, .22, .19], [.46, .27, .25], [.52, .36, .33]], CRUST = [.80, .77, .73];
const stage = (i, j) => (PANS.cols - 1 - i) + Math.abs(j - 2) * .8;
/** The water of a row of pans, and the white edge that it leaves. */
function brine(K, ctx, j) {
  K.frame(0, 0, 0, 0, -99); const { s: g, a, b } = K, r = a.r;
  for (let i = 0; i < PANS.cols; i++) {
    const x0 = PANS.west + i * PANS.wide + PANS.half - .35, x1 = x0 + PANS.wide - 2 * PANS.half + .7, z0 = PANS.north + j * PANS.deep + PANS.half - .35, z1 = z0 + PANS.deep - 2 * PANS.half + .7, k = stage(i, j), dry = k > 3.4, y = PANS.water, col = dry ? CRUST : BRINE[Math.min(4, Math.round(k * 1.25))];
    g.poly(dry ? 'grit' : 'misc', [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]].map((p) => p.map((v) => v * .4)), col, dry ? [1] : [.045 + .03 * (k > 2), 0, 0, 0]);
    // the crust along its edges, broad where much has dried
    const wide = .18 + .22 * Math.min(4, k), n = 26; for (const [kit, m] of [[a, n], [b, 9]]) for (const [P, Q, nx, nz] of [[[x0, z0], [x1, z0], 0, 1], [[x1, z0], [x1, z1], -1, 0], [[x1, z1], [x0, z1], 0, -1], [[x0, z1], [x0, z0], 1, 0]]) { let last = wide; for (let q = 0; q < m; q++) { const A = [P[0] + ((Q[0] - P[0]) * q) / m, P[1] + ((Q[1] - P[1]) * q) / m], B = [P[0] + ((Q[0] - P[0]) * (q + 1)) / m, P[1] + ((Q[1] - P[1]) * (q + 1)) / m], w = q === m - 1 ? wide : wide * (.45 + 1.1 * r()); kit.poly('grit', [[A[0], y + .012, A[1]], [A[0] + nx * last, y + .012, A[1] + nz * last], [B[0] + nx * w, y + .012, B[1] + nz * w], [B[0], y + .012, B[1]]], [A, [A[0] + nx * last, A[1] + nz * last], [B[0] + nx * w, B[1] + nz * w], B], SALT, [1]); last = w; } }
    if (k > 1.6 && !dry) for (let q = 0; q < 14; q++) a.soft(x0 + 1 + (x1 - x0 - 2) * r(), y, z0 + 1 + (z1 - z0 - 2) * r(), .4 + .9 * r(), .03, .3 + .5 * r(), SALT, { nu: 8, nv: 3, e: 1, aux: LIN });
  }
  K.frame(0, 0, 0, 0, 0);
}
/** The dams' edges, faced with flat stones and stakes of old wood. */
function dams(K, ctx, part, of) {
  K.frame(0, 0, 0, 0, -99); const { a, b, c } = K, r = a.r; for (const [i, d] of DAMS.entries()) {
    if (i % of !== part) continue; const at = (u, off) => [d.x + d.dx * u - d.dz * off, d.z + d.dz * u + d.dx * off], L = d.long / 2 - 1.4;
    for (const e of [-1, 1]) { for (let u = -L; u < L;) { const l = Math.min(.45 + .5 * r(), L - u + .05), [x, z] = at(u + l / 2, e * (PANS.half + .05)); a.stone(x, PANS.dam - .16, z, l - .02, .34, .2 + .08 * r(), Math.atan2(-d.dz, d.dx), { color: a.tone([C.lime, C.sand, [.62, .58, .5]][(r() * 3) | 0], .12), jit: .05, round: .13, vary: .16 }); if (r() < .1) a.log([x - d.dz * e * .16, 1.2, z + d.dx * e * .16], [x - d.dz * e * .18, PANS.dam + .2 + .15 * r(), z + d.dx * e * .16], .035, .03, 6, { color: WOOD, irr: .1 }); u += l; }
      for (const k of [b, c]) { const P = (u, y, o) => { const [x, z] = at(u, e * (PANS.half + o)); return [x, y, z]; }, Q = [P(-L, 1.3, .12), P(L, 1.3, .12), P(L, PANS.dam + .01, .08), P(-L, PANS.dam + .01, .08)]; k.poly('stone', e > 0 ? Q : [Q[1], Q[0], Q[3], Q[2]], [[0, 0], [2 * L, 0], [2 * L, .6], [0, .6]], [.62, .55, .44], [0]); } }
  }
  K.frame(0, 0, 0, 0, 0);
}
/** White heaps, with the wooden rakes that drew them together. */
function heaps(K, { heightfield: hf }) {
  const g = K.s; for (const [i, [x, z, R]] of HEAPS.entries()) {
    K.frame(x, hf.heightAt(x, z), z, i * 1.3, 0); const h = R * .78, wob = (t) => 1 + .05 * Math.sin(t * 3 + i) + .04 * Math.sin(t * 7), rows = 7;
    for (const [k, n] of [[K.a, 30], [K.b, 16], [K.c, 9]]) for (let j = 0; j < rows; j++) for (let q = 0; q < n; q++) { const P = (q0, j0) => { const t = (q0 / n) * 6.2832, s = j0 / rows, d = R * (1 - s) ** .92 * wob(t); return [Math.cos(t) * d, h * s ** 1.05 - .04, Math.sin(t) * d]; }; k.poly('grit', j === rows - 1 ? [P(q, j), P(q, j + 1), P(q + 1, j)] : [P(q, j), P(q, j + 1), P(q + 1, j + 1), P(q + 1, j)], j === rows - 1 ? [[q, j], [q, j + 1], [q + 1, j]] : [[q, j], [q, j + 1], [q + 1, j + 1], [q + 1, j]], SALT, [1]); }
    g.box(0, h * .3, 0, R * .72, h * .32, R * .72); if (R > 2) { g.beam([-R * .5, h * .5, -R * .55], [-R * .95, 1.9, -R * 1.0], .035, .035, { color: C.pine }); continue; } if (i % 2) { const e = R * .8; g.log([e, .1, -.5], [-.2, h * .8 + .1, 1.1], .018, .016, 6, { color: C.pine }); g.beam([e - .35, .12, -.62], [e + .3, .08, -.38], .1, .03, { color: C.pine }); }
  }
  K.frame(0, 0, 0, 0, 0);
}
/** A gate of boards in a frame of oak, lifted by a screw: it lets the sea in. */
function sluice(K) {
  const g = K.s; K.frame(SLUICE.x, PANS.dam, SLUICE.z, 0, 0); for (const e of [-1, 1]) { g.stone(0, -.1, e * .95, 1.7, .8, .5, 0, { color: C.sand, jit: .03, flat: true, round: .08 }); g.beam([0, -.5, e * .62], [0, 1.55, e * .62], .16, .16, { color: C.oak, chamfer: .012 }); }
  g.beam([0, 1.55, -.85], [0, 1.55, .85], .18, .18, { color: C.oak, chamfer: .012 }); for (let i = 0; i < 5; i++) g.beam([.02, -.42 + i * .22, -.55], [.02, -.42 + i * .22, .55], .05, .21, { color: g.tone(WOOD, .14), chamfer: .006 }); g.log([0, .6, 0], [0, 2.05, 0], .03, .03, 7, IRON); g.ring(0, 1.78, 0, .3, .022, 'y', C.iron, { n: 16, m: 5, aux: FE }); for (const a of [0, 1.57]) g.log([Math.cos(a) * .3, 1.78, Math.sin(a) * .3], [-Math.cos(a) * .3, 1.78, -Math.sin(a) * .3], .014, .014, 5, IRON); g.box(0, .5, 0, .14, 1.05, .7); g.beam([.55, .02, -1.1], [.55, .02, 1.1], .4, .05, { color: C.bleach }); K.frame(0, 0, 0, 0, 0);
}
/** A long store of whitewashed stone, its wide door open: salt behind it, a barrow and sacks before it. */
function store(K) {
  const { x, z, y, yaw, w, l } = STORE, g = K.s, x0 = -w / 2, z0 = -l / 2; K.tiles = TILES; K.frame(x, y, z, yaw, 0); const o = { a0: -1.2, a1: 1.2, y0: .02, y1: 2.5 };
  block(K, { x0, x1: -x0, z0, z1: -z0, y0: -1.4, eave: 2.9, pitch: .36, ridge: 'x', t: .5, ch: 'plaster', color: WALL.white, corners: false, doors: false, ops: { f: [o, { a0: -3.5, a1: -2.9, y0: 1.5, y1: 2.1 }, { a0: 2.9, a1: 3.5, y0: 1.5, y1: 2.1 }], r: [{ a0: -.35, a1: .35, y0: 1.6, y1: 2.2 }] } });
  g.beam([-1.55, 2.62, z0 + .1], [1.55, 2.62, z0 + .1], .3, .24, { color: C.oak, chamfer: .015 }); K.occ(.5); g.quad('misc', [4.2, -.4, z0 + 1.9], [-4.2, -.4, z0 + 1.9], [-4.2, 3.4, z0 + 1.9], [4.2, 3.4, z0 + 1.9], [.10, .09, .08], LIN); g.poly('grit', [[-1.2, .03, z0 + 1.88], [1.2, .03, z0 + 1.88], [1.2, .03, z0], [-1.2, .03, z0]], UV, [.55, .52, .47], [1]); g.soft(0, .05, z0 + 1.7, 2.6, 1.9, 1.7, SALT, { e: .85, nu: 16, nv: 8, aux: LIN }); K.occ(1);
  for (const e of [-1, 1]) { g.beam([e * 1.25, .05, z0 - .03], [e * 1.25, 2.5, z0 - .03], .1, .1, { color: C.oak }); for (let i = 0; i < 7; i++) { const u = e * (1.32 + i * .17); g.beam([u, .06, z0 - .1], [u, 2.44, z0 - .1], .16, .045, { up: [0, 0, 1], color: g.tone([.16, .34, .42], .12), chamfer: .006 }); } for (const h of [.5, 2]) g.beam([e * 1.28, h, z0 - .14], [e * 2.4, h, z0 - .14], .04, .12, { color: [.15, .32, .4] }); }
  g.box(0, 1.2, 0, w / 2, 1.9, l / 2); { const u = 2.6, v = z0 - 1.6; g.beam([u - .5, .5, v], [u + .45, .42, v], .55, .06, { color: WOOD }); for (const e of [-1, 1]) { g.beam([u - 1.25, .56, v + e * .3], [u + .5, .42, v + e * .26], .045, .06, { color: WOOD }); g.beam([u - .45, .5, v + e * .28], [u + .4, .72, v + e * .36], .03, .28, { color: WOOD }); g.beam([u - .55, .5, v + e * .26], [u - .6, 0, v + e * .28], .05, .05, { color: WOOD }); } g.ring(u + .72, .22, v, .2, .03, 'z', C.iron, { n: 14, m: 5, aux: FE }); g.soft(u, .58, v, .8, .34, .5, SALT, { e: .9, nu: 12, nv: 6, aux: LIN }); g.box(u, .35, v, .7, .36, .36); }
  for (const [u, v, k] of [[-2.2, z0 - .45, 1], [-2.75, z0 - .5, .92], [-2.45, z0 - .95, .95]]) { g.soft(u, .02 + .36 * k, v, .5, .78 * k, .42, C.canvas, { e: .75, nu: 10, nv: 7, aux: LIN }); g.box(u, .3, v, .22, .34, .2); } barrel(g, -3.6, 0, z0 - .5, 1); crate(g, 3.9, 0, z0 - .5, .6, .36, .42, .2); K.frame(0, 0, 0, 0, 0);
}
export const SALT_SITES = [...Array.from({ length: PANS.rows }, (_, j) => [`salt-brine-${j}`, 6201 + j * 7, brine, j]), ...[0, 1, 2, 3].map((k) => [`salt-dams-${k}`, 6241 + k * 7, dams, k, 4]), ['salt-heaps', 6271, heaps], ['salt-sluice', 6281, sluice], ['salt-store', 6291, store]];
const inPans = (x, z) => Math.max(Math.abs(x - PANS.x) - (PANS.cols * PANS.wide) / 2, Math.abs(z - PANS.z) - (PANS.rows * PANS.deep) / 2);
export const SALT_FREE = [...Array.from({ length: 5 * 6 }, (_, i) => ({ x: PANS.west + (i % 5) * 15.75, z: PANS.north + Math.floor(i / 5) * 13.6, r: 10.8 })), { x: 2099, z: 506, r: 6 }, { x: 2107, z: 506, r: 5.5 }];
export const saltTrod = (x, z) => Math.max(.9 * smoothstep(2, .4, inPans(x, z)), .8 * smoothstep(1, -1.4, Math.max(Math.abs(x - 2102) - 9, Math.abs(z - 505) - 4.4)));
export const SALT_PLACES = [{ id: 'salt-pans', x: 2104.6, z: 463, yaw: -1.1 }];
export const SALT_BLOCKS = [{ ...STORE, h: 2.9, ridge: 'x', color: WALL.white }];
