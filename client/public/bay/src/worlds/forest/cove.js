// The pebble cove where the gorge meets the sea: a boathouse of rubble with its door to the water, nets that dry on poles, and a hearth between
// logs that the sea has brought. The boats on the beach are in worlds/bay/boats.js.
import { bench, C, LIN, WALLS } from '../bay/buildings-kit.js';
import { barrel, basket, block, crate, net, signpost, voussoirs } from '../bay/buildings-parts.js';
import { SIGN_TO } from '../crossing/wayside.js';
import { beside, BOATHOUSE } from './plan.js';
import { trunk } from './plants.js';

const RUBBLE = [.58, .5, .39], COVE_POST = beside(1184, 2.9), HEARTH = [97.6, 2246.4], RACK = [106.6, 2243.4];
function boathouse(K) {
  const { x, z, y, yaw, w, l } = BOATHOUSE, { s: g, a } = K, hw = w / 2, hl = l / 2; K.frame(x, y, z, yaw, 0);
  block(K, { x0: -hw, x1: hw, z0: -hl, z1: hl, eave: 2.65, pitch: .5, ridge: 'z', color: RUBBLE, ops: { f: [{ a0: -1.4, a1: 1.4, y0: 0, y1: 2.5, arch: .8 }], r: [{ a0: -.35, a1: .35, y0: 1.25, y1: 1.95 }], b: [{ a0: -.3, a1: .3, y0: 2.55, y1: 3.1 }] }, inner: { id: 0, ch: 'stone', color: [.5, .43, .34], occ: .42, open: true, step: 1.4 } });
  voussoirs(g, [hw, 0, -hl], [-1, 0, 0], { u0: hw - 1.4, u1: hw + 1.4, y0: 0, y1: 2.5, arch: .8 }, { w: .32 });
  K.occ(.5); g.quad('earth', [-hw + .4, .03, hl - .4], [hw - .4, .03, hl - .4], [hw - .4, .03, -hl], [-hw + .4, .03, -hl], [.3, .25, .19]); for (const q of [-2.2, 0, 2.2]) g.log([-hw + .3, 2.62, q], [hw - .3, 2.62, q], .09, .08, 8, { color: C.oak, irr: .1 }); g.log([0, 3.78, -hl], [0, 3.78, hl], .09, .09, 8, { color: C.oak });
  // what is kept inside
  barrel(g, hw - .85, .03, 2.3, 1); crate(g, hw - .9, .03, 1.3, .6, .4, .45); crate(g, hw - .9, .44, 1.35, .55, .34, .4, .2); net(g, -hw + 1.1, .03, 2, .6); for (let i = 0; i < 3; i++) { g.log([-hw + .65, .05, -1.7 + i * .25], [-hw + .55, 2.2, -1.6 + i * .25], .02, .018, 6, { color: C.pine }); g.beam([-hw + .62, .06, -1.7 + i * .25], [-hw + .6, .62, -1.67 + i * .25], .022, .15, { up: [0, 0, 1], color: [C.sea, C.geranium, C.canvas][i] }); } for (let i = 0; i < 5; i++) g.soft(-hw + .6, 1.7 + .12 * (i & 1), .1 + i * .4, .24, .3, .24, [[.62, .3, .05], [.6, .08, .05], [.66, .64, .58]][i % 3], { e: 1, aux: [.4, 0, 0, 0], nu: 9, nv: 6 }); K.occ(1);
  // two leaves of old green boards, one of them wide open
  for (const [side, turn] of [[-1, 1.35], [1, .45]]) { const X = side * 1.42, c = Math.cos(turn) * -side, s = -Math.sin(turn); for (let i = 0; i < 7; i++) { const o = .1 + i * .195, top = 2.42 - .75 * (1 - Math.sin(Math.acos(Math.max(0, Math.min(1, 1 - o / 1.4))))) ; g.beam([X + c * o, .08, -hl - .06 + s * o], [X + c * o, top, -hl - .06 + s * o], .19, .045, { up: [-s, 0, c], color: C.green, vary: .22, chamfer: .006 }); } for (const h of [.45, 1.45]) g.beam([X, h, -hl - .1], [X + c * 1.38, h, -hl - .1 + s * 1.38], .04, .13, { color: C.green, vary: .1 }); g.box(X + c * .7, 1.2, -hl - .06 + s * .7, .7, 1.2, .05, Math.atan2(-s, c)); }
  // rollers of wood to the water's edge, a bench on the sunny side, floats on the wall
  for (let i = 0; i < 6; i++) g.log([-.75, .07 - i * .055, -hl - 2.3 - i * 1.25], [.75, .07 - i * .055, -hl - 2.2 - i * 1.25], .08, .08, 8, { color: C.drift, irr: .08 }); g.frame(0, 0, 0, 0, -99); { const p = [x - 1.95, z + hl + .55]; bench(g, p[0], y, p[1], yaw, { w: 1.1, stone: false, back: false }); } K.frame(x, y, z, yaw, 0);
  for (let i = 0; i < 7; i++) a.soft(hw + .1, 1.75 + .16 * (i & 1), -2.6 + i * .3, .2, .24, .2, [[.6, .3, .06], [.64, .6, .5]][i % 2], { e: 1, aux: [.5, 0, 0, 0], nu: 8, nv: 6 }); K.frame(0, 0, 0, 0, 0);
}
/** Poles in a row with a net over them, crates and a basket of floats. */
function nets(K, { heightfield: hf }) {
  const { s: g, a, b } = K, [x, z] = RACK, y = hf.heightAt(x, z); K.frame(x, y, z, .22, 0); const P = [-2.4, -.8, .8, 2.4], top = (u) => 1.62 - .16 * Math.sin(((u + 2.4) / 1.6) * Math.PI) ** 2;
  for (const u of P) { g.log([u, -.4, 0], [u, 1.7, 0], .045, .038, 7, { color: C.drift }); g.post(u, 0, .06, -.4, 1.7); } for (let i = 1; i < 4; i++) g.rope([P[i - 1], 1.62, 0], [P[i], 1.62, 0], .16, .012);
  const col = [.14, .2, .185], ax = LIN, thread = (k, p, q, w) => { for (const e of [0, 1]) k.beam(p, q, w, w, { ch: 'misc', color: col, aux: ax, caps: false, vary: e * .1 }); };
  for (const [k, step, w] of [[a, .16, .007], [b, .4, .016]]) for (const sd of [-1, 1]) for (let u = -2.4; u < 2.4 - step; u += step) for (let v = 0; v < 1.2; v += step) { const at = (m, n) => [m, top(m) - n, sd * (.03 + n * .16) + .03 * Math.sin(m * 5)]; thread(k, at(u, v), at(u + step, v + step), w); thread(k, at(u + step, v), at(u, v + step), w); }
  crate(g, 3.3, 0, .3, .6, .36, .42, .2); crate(g, 3.35, .37, .28, .56, .33, .4, -.1); basket(g, -3.1, 0, .35, 1.3); for (let i = 0; i < 7; i++) g.soft(-3.1 + .3 * (g.r() - .5), .32 + .1 * g.r(), .35 + .3 * (g.r() - .5), .15, .15, .15, C.rust, { e: 1, nu: 7, nv: 5 }); net(g, -1.6, 0, .9, .5); K.frame(0, 0, 0, 0, 0);
}
/** A ring of stones with ash and burnt wood, and three logs to sit on. */
function hearth(K, { heightfield: hf }) {
  const g = K.s, [x, z] = HEARTH, y = hf.heightAt(x, z); K.frame(x, y, z, 0, 0); for (let i = 0; i < 10; i++) { const t = (i / 10) * 6.283; g.stone(Math.cos(t) * .55, .06, Math.sin(t) * .55, .3, .24, .22, -t + 1.57, { color: WALLS[4], jit: .14, round: .24, vary: .25 }); }
  g.poly('misc', Array.from({ length: 10 }, (_, i) => { const t = (-i / 10) * 6.283; return [Math.cos(t) * .5, .07, Math.sin(t) * .5]; }), Array.from({ length: 10 }, () => [0, 0]), [.1, .095, .09], LIN); for (let i = 0; i < 5; i++) { const t = i * 1.3; g.log([Math.cos(t) * .42, .1, Math.sin(t) * .42], [-Math.cos(t + .4) * .12, .22, -Math.sin(t + .4) * .12], .045, .03, 6, { ch: 'misc', color: [.03, .026, .024], aux: LIN }); }
  for (const [t, l] of [[.5, 1.1], [2.5, 1.3], [4.6, 1.2]]) { const c = Math.cos(t), s = Math.sin(t), at = (u) => { const X = c * 1.75 - s * u, Z = s * 1.75 + c * u; return [X, hf.heightAt(x + X, z + Z) - y + .2, Z]; }, m = at(0); trunk(g, [at(-l), m, at(l)], .22, .17, { stubs: 2 }); g.box(m[0], m[1] - .1, m[2], .2, .28, l, -t); for (const u of [-.45, .45]) { const p = at(u); g.seat(p[0], p[1] + .19, p[2], Math.atan2(c, s), 'bench'); } }
  K.frame(0, 0, 0, 0, 0);
}
function covePost(K, { heightfield }) { signpost(K, heightfield, COVE_POST.x, COVE_POST.z, [SIGN_TO.gorge, SIGN_TO.headlands, SIGN_TO.neck]); }
export const COVE_SITES = [['forest-boathouse', 5601, boathouse], ['forest-nets', 5611, nets], ['forest-hearth', 5621, hearth], ['forest-cove-post', 5631, covePost]];
export const COVE_FREE = [...[-2.4, 0, 2.4].map((v) => ({ x: BOATHOUSE.x, z: BOATHOUSE.z + v, r: 3.6 })), { x: RACK[0], z: RACK[1], r: 4 }, { x: HEARTH[0], z: HEARTH[1], r: 2.8 }, { x: 104, z: 2256, r: 4 }, { x: 98.6, z: 2253.4, r: 2.6 }, { x: 116.8, z: 2253.2, r: 3 }, { x: COVE_POST.x, z: COVE_POST.z, r: 1.1 }];
