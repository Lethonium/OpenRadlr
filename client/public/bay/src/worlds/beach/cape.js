// The lighthouse on the northern cape and its keeper's house, behind a low white wall.
import { smoothstep } from '../../core/noise.js';
import { C, FE } from '../bay/buildings-kit.js';
import { voussoirs } from '../bay/buildings-parts.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { house, WALL } from '../village/houses.js';
import { CAPE_PATH, KEEPER, LIGHTHOUSE } from './places.js';
import { along, lineDist } from './shore.js';

const { x: X, z: Z, y: Y, h: H, r: R } = LIGHTHOUSE, WHITE = [.80, .78, .72], STONE = [.66, .58, .44], GREEN = [.075, .20, .13], IRON = { ch: 'misc', color: C.iron, aux: FE, irr: 0 };
const rad = (y) => R * (1 - .27 * Math.min(1, y / (H - 3.4)));
/** A white tower on a foot of hewn stone, with a gallery on corbels, a lantern of glass under a green dome, and small windows that follow its stairs. */
function tower(K) {
  const g = K.s, top = H - 3.4, yaw = Math.PI; K.frame(X, Y, Z, yaw, 0);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 18; i++) { const a = ((i + row / 2) / 18) * 6.2832, q = R + .16 - row * .05; if (Math.abs(Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2))) < .27) continue; g.stone(Math.cos(a) * q, .18 + row * .42, Math.sin(a) * q, .92, .41, .5, Math.PI / 2 - a, { color: g.tone(STONE, .08), jit: .02, round: .06, vary: .1 }); }
  const rows = Array.from({ length: 12 }, (_, i) => { const y = (top * i) / 11; return [rad(y), y]; }); g.lathe(0, 0, 0, [...rows, [rad(top) + .12, top + .02], [rad(top) + .14, top + .16]], WHITE, { seg: 28, aux: [.85, 0, 0, 0], vary: .04 });
  // the gallery: a ring of corbels, a slab, a railing
  const q = rad(top), w = q + .82; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; g.stone(Math.cos(a) * (q + .3), top + .24, Math.sin(a) * (q + .3), .26, .4, .66, Math.PI / 2 - a, { color: STONE, jit: .015, flat: true, round: .06 }); }
  g.lathe(0, top + .42, 0, [[q, 0], [w, 0], [w + .06, .06], [w + .06, .16], [w, .2], [0, .2]], WHITE, { seg: 28, aux: [.8, 0, 0, 0] }); const f = top + .62; for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, c = Math.cos(a) * (w - .06), s = Math.sin(a) * (w - .06); g.log([c, f, s], [c, f + 1, s], .013, .013, 5, { ...IRON, color: GREEN }); } for (const h of [.5, 1]) g.ring(0, f + h, 0, w - .06, .018, 'y', GREEN, { n: 32, m: 5, aux: FE });
  // the lantern room
  g.lathe(0, f, 0, [[1.18, 0], [1.18, .62], [1.24, .64], [1.24, .7], [0, .7]], WHITE, { seg: 20, aux: [.7, 0, 0, 0] }); g.lathe(0, f + .7, 0, [[1.06, 0], [1.06, 1.25]], [.10, .14, .15], { seg: 20, aux: [.05, 0, 0, 0] }); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832, c = Math.cos(a) * 1.1, s = Math.sin(a) * 1.1; g.log([c, f + .7, s], [c, f + 1.96, s], .026, .026, 5, { ...IRON, color: GREEN }); } g.ring(0, f + 1.32, 0, 1.1, .018, 'y', GREEN, { n: 24, m: 5, aux: FE });
  g.lathe(0, f + 1.94, 0, [[1.3, 0], [1.3, .07], [1.05, .3], [.72, .52], [.34, .66], [.16, .7], [.16, .86], [.2, .94], [.12, 1.06], [.03, 1.1], [.02, 1.7], [0, 1.7]], GREEN, { seg: 20, aux: [.45, 0, 0, 0] }); g.lantern(0, f + 1.3, 0, 2.1, 3.4);
  // its door, and the windows round the stairs
  { const F = -R - .02, h = 2.2, o = { u0: 0, u1: 1.04, y0: .1, y1: h, arch: .5 }; voussoirs(g, [.52, 0, F - .2], [-1, 0, 0], o, { w: .24, h: .09, color: STONE }); for (let k = 0; k < 6; k++) for (const e of [-1, 1]) g.stone(e * .66, .22 + k * .27, F - .1, .28, .26, .4, 0, { color: STONE, jit: .015, flat: true, round: .05 }); for (let i = 0; i < 6; i++) { const u = -.43 + i * .172; g.beam([u, .1, F - .1], [u, 1.7 + .46 * Math.sqrt(Math.max(0, 1 - (u / .52) ** 2)), F - .1], .16, .05, { color: GREEN, vary: .14, up: [0, 0, 1], chamfer: .006 }); } g.stone(0, -.06, F - .55, 1.5, .3, .7, 0, { color: STONE, jit: .02, flat: true, round: .1 }); }
  for (const [a, y] of [[.9, 4.4], [2.7, 6.6], [4.6, 8.8], [-1.57, 10.6]]) { const p = rad(y) + .02, x = Math.cos(a), z = Math.sin(a), t = Math.PI / 2 - a; g.stone(x * p, y - .42, z * p, .66, .1, .2, t, { color: STONE, jit: .01, flat: true, round: .05 }); g.beam([x * (p + .02), y - .36, z * (p + .02)], [x * (p + .02), y + .36, z * (p + .02)], .42, .03, { ch: 'misc', up: [x, 0, z], color: [.03, .035, .04], aux: [.15, 0, 0, 0] }); for (const e of [-1, 1]) g.beam([x * (p + .03) - z * e * .25, y - .42, z * (p + .03) + x * e * .25], [x * (p + .03) - z * e * .25, y + .42, z * (p + .03) + x * e * .25], .1, .05, { color: STONE, up: [x, 0, z] }); g.beam([x * (p + .03) + z * .3, y + .42, z * (p + .03) - x * .3], [x * (p + .03) - z * .3, y + .42, z * (p + .03) + x * .3], .05, .12, { color: STONE }); }
  g.post(0, 0, R + .1, -.6, top); K.frame(X - 4.4, Y, Z + 4, .2, 0); stoneSeat(g); K.frame(0, 0, 0, 0, 0);
}
/** The low white wall round the yard, open where the path comes in. */
function yardWall(K) {
  const g = K.s; K.frame(0, 0, 0, 0, -99); const x0 = 1519.6, x1 = 1543.4, z0 = -389.4, z1 = -379.4;
  for (const [a, b] of [[[1530.6, z1], [x0, z1]], [[x0, z1], [x0, z0]], [[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [1533.6, z1]]]) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), U = [(b[0] - a[0]) / l, 0, (b[1] - a[1]) / l], yaw = Math.atan2(-U[2], U[0]), top = Y + .66, low = Y - 1.6;
    for (const e of [-1, 1]) { const [x, z] = e > 0 ? a : b; g.wall('plaster', [x - U[2] * e * .17 - U[0] * e * .17, 0, z + U[0] * e * .17 - U[2] * e * .17], U.map((v) => v * e || 0), l + .34, low, top, WHITE); }
    for (let i = 0, n = Math.round(l / 1.6); i < n; i++) { const t = (i + .5) / n; g.slab(a[0] + (b[0] - a[0]) * t, top + .09, a[1] + (b[1] - a[1]) * t, l / n + .01, .48, .1, yaw, { ch: 'conc', color: g.tone(STONE, .06), jit: .008, chop: .03, bev: .015 }); } g.box((a[0] + b[0]) / 2, (top + low) / 2, (a[1] + b[1]) / 2, l / 2 + .17, (top - low) / 2, .18, yaw);
  }
  K.frame(0, 0, 0, 0, 0);
}
export const CAPE_SITES = [['beach-lighthouse', 6101, tower], ['keeper', 6111, house, KEEPER, [KEEPER]], ['beach-lighthouse-wall', 6121, yardWall]];
export const CAPE_FREE = [...along([[1521, -384.4], [1542, -384.4]], 7, 4), ...along(CAPE_PATH, 1.6)];
export const capeTrod = (x, z) => Math.max(.85 * smoothstep(1.3, .3, lineDist(CAPE_PATH, x, z)), .7 * smoothstep(1, -1.5, Math.max(Math.abs(x - 1531.4) - 11.5, Math.abs(z + 384.4) - 4.6)));
export const CAPE_PLACES = [{ id: 'beach-lighthouse', x: 1512, z: -362.6, yaw: -.75 }];
const box = { x: X, z: Z, y: Y, yaw: .4 };
export const CAPE_BLOCKS = [{ ...box, w: 3.9, l: 3.9, h: H - 3 }, { ...box, w: 2.2, l: 2.2, h: H }].map((b) => ({ ...b, color: WALL.white })).concat({ ...KEEPER, h: 3, color: WALL.white });
