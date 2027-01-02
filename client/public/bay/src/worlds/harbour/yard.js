// The boatyard west of the sheds: a hull on trestles that is getting its paint, the ribs of a new boat on their keel, planks to dry, a steam box and a
// bench with tools under a sailcloth. The slip and its winch belong to the stonework.
import { C, FE, LIN } from '../bay/buildings-kit.js';
import { barrel, crate } from '../bay/buildings-parts.js';
import { smoothstep } from '../../core/noise.js';
import { HULL, RIBS, YARD_Y as Y } from './plan.js';

const at = (K, { x, z, yaw = 0 }) => { K.frame(x, Y, z, yaw, 0); return K.s; }, leave = (K) => K.frame(0, 0, 0, 0, 0), NEW = [.62, .44, .25], IRON = { ch: 'misc', color: C.iron, aux: FE, irr: 0 };

/** Trestles, props and a ladder: the hull itself is one of the boats (worlds/bay/boats.js). */
function trestles(K) {
  const g = at(K, HULL); for (const z of [-1.5, 1.5]) { g.beam([-1.25, .72, z], [1.25, .72, z], .16, .16, { color: C.oak, chamfer: .015 }); for (const e of [-1, 1]) for (const o of [-.28, .28]) g.beam([e * 1.35, -.1, z + o], [e * .95, .7, z + o * .3], .08, .08, { color: C.drift }); g.box(0, .35, z, 1.3, .42, .22); }
  for (const e of [-1, 1]) for (const z of [-.3, 2.3]) g.log([e * 1.75, -.1, z], [e * .92, 1.32, z], .045, .04, 7, { color: C.pine, irr: .1 });
  const s = g; for (const x of [1.32, 1.68]) s.beam([x + .62, -.05, .72], [x - .22, 1.95, .72], .04, .07, { color: C.pine }); K.frame(HULL.x, Y, HULL.z, HULL.yaw, 0);
  for (const [x, z, col] of [[-1.7, -1.9, [.16, .40, .36]], [-1.95, -1.65, [.74, .70, .60]], [-1.65, -1.45, [.55, .14, .08]]]) { s.lathe(x, 0, z, [[0, 0], [.095, 0], [.1, .2], [.09, .2], [.085, .17], [0, .17]], [.55, .54, .5], { seg: 12, aux: [.4, .6, 0, 0] }); s.lathe(x, .168, z, [[0, .002], [.084, 0]], col, { seg: 12, aux: [.15, 0, 0, 0] }); }
  leave(K);
}
/** A keel on blocks with stem and stern posts and eleven pairs of ribs, held by a ribband on each side; the first planks are on. */
function ribs(K) {
  const g = at(K, RIBS), L = 6.2, z0 = -L / 2, half = (t) => .02 + 1.12 * Math.sin(Math.PI * Math.min(1, .06 + t * .94)) ** .62, sheer = (t) => 1.34 + .34 * (2 * t - 1) ** 2, P = (t, u, e, more = 0) => { const a = u * Math.PI / 2, b = half(t) + more; return [e * b * Math.sin(a) ** .8, .5 + (sheer(t) - .5) * (1 - Math.cos(a) ** 1.7) + .1 * (2 * t - 1) ** 2, z0 + L * t]; };
  for (const z of [-2.4, -.8, .8, 2.4]) { g.stone(0, .1, z, .5, .3, .34, 0, { color: C.sand, jit: .05, round: .14 }); g.beam([-.3, .32, z], [.3, .32, z], .16, .12, { color: C.oak }); } g.beam([0, .47, z0], [0, .47, -z0], .12, .2, { color: NEW, chamfer: .01 });
  for (const e of [-1, 1]) { let p = [0, .45, e * L / 2]; for (let i = 1; i <= 5; i++) { const t = i / 5, q = [0, .45 + 1.35 * t, e * (L / 2 + .3 * Math.sin(t * 1.3))]; g.beam(p, q, .11, .16, { color: NEW, up: [0, 0, 1] }); p = q; } }
  for (let i = 1; i < 12; i++) { const t = i / 12; for (const e of [-1, 1]) { let p = P(t, .02, e); for (let k = 1; k <= 7; k++) { const q = P(t, k / 7, e); g.beam(p, q, .06, .08, { color: g.tone(NEW, .08), caps: k === 7, chamfer: .006, up: [0, 0, 1] }); p = q; } } }
  for (const e of [-1, 1]) for (const [u, w, h] of [[.98, .1, .03], [.62, .07, .025], [.16, .15, .022], [.27, .15, .022]]) { let p = P(.02, u, e, .05); for (let k = 1; k <= 14; k++) { const q = P(.02 + (.96 * k) / 14, u, e, .05); g.beam(p, q, h, w, { color: g.tone(NEW, .05), caps: false, up: [0, 1, 0] }); p = q; } }
  g.box(0, .75, 0, .85, .75, 2.9); leave(K);
}
/** Planks stacked with laths between them, the steam box on its hearth, a bench, shavings on the ground. */
function stores(K) {
  let g = at(K, { x: 1351.8, z: 1099.8, yaw: Math.PI / 2 - .1 }); for (let j = 0; j < 5; j++) { for (const z of [-1.5, 0, 1.5]) g.beam([-.55, .06 + j * .11, z], [.55, .06 + j * .11, z], .05, .04, { color: C.drift }); for (let i = 0; i < 4 - (j > 3 ? 2 : 0); i++) g.beam([-.42 + i * .28, .11 + j * .11, -2 + .2 * g.r()], [-.42 + i * .28, .11 + j * .11, 2 + .2 * g.r()], .25, .05, { color: g.tone(NEW, .14) }); } g.box(0, .28, 0, .58, .32, 2.1);
  g = at(K, { x: 1364.6, z: 1106.8, yaw: 0 }); for (const x of [-1.2, 1.2]) for (const o of [-.16, .16]) g.beam([x + o, -.1, 0], [x - o * .5, .78, 0], .07, .07, { color: C.drift }); for (const [y, z] of [[.8, -.17], [.8, .17], [1.12, -.17], [1.12, .17]]) g.beam([-1.75, y, z], [1.75, y, z], .3, .035, { color: C.oak, vary: .2 }); for (const z of [-.34, .34]) g.beam([-1.75, .96, z], [1.75, .96, z], .035, .34, { color: C.oak, vary: .2 });
  g.lathe(-.1, 0, .05, [[0, .1], [.24, .1], [.28, .3], [.26, .5], [.1, .6], [.05, .62], [.05, .78]], [.12, .11, .10], { seg: 14, aux: [.6, .5, 0, 0] }); for (let i = 0; i < 7; i++) { const a = i * .9; g.stone(-.1 + .42 * Math.cos(a), .06, .05 + .42 * Math.sin(a), .24, .2, .2, a, { color: C.sand, jit: .12, round: .25 }); } g.box(0, .6, 0, 1.75, .7, .36);
  g = at(K, { x: 1356.6, z: 1107.6, yaw: 0 }); g.beam([-1.1, .8, 0], [1.1, .8, 0], .6, .08, { color: C.pine }); for (const x of [-.9, .9]) for (const z of [-.22, .22]) g.beam([x, 0, z], [x, .78, z], .09, .09, { color: C.oak }); g.box(0, .4, 0, 1.1, .44, .3); g.beam([-.7, .87, -.05], [-.35, .87, .02], .07, .07, { color: C.oak }); g.beam([.1, .855, .1], [.75, .855, .02], .12, .006, { ...IRON }); g.beam([.72, .86, .02], [.9, .86, 0], .1, .03, { color: C.pine });
  barrel(g, 1.6, 0, .1, 1.05); crate(g, -1.6, 0, 0, .6, .36, .42, .3); for (let i = 0; i < 40; i++) { const a = g.r() * 6.28, d = 2.4 * Math.sqrt(g.r()); K.a.ring(Math.cos(a) * d, .03, -1.6 + Math.sin(a) * d, .035 + .02 * g.r(), .008, g.r() < .5 ? 'x' : 'z', g.tone([.72, .56, .34], .2), { n: 7, m: 3, aux: LIN }); }
  leave(K);
}
export const YARD_SITES = [['harbour-trestles', 4501, trestles], ['harbour-ribs', 4511, ribs], ['harbour-yard', 4521, stores]];
/** 0...1 how bare the yard's ground is of people's feet, from metres to its edge. */
export const yardTrod = (d) => smoothstep(1.2, -.8, d);
