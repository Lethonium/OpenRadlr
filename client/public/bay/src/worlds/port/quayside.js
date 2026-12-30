// What lies and stands about on the quay: nets to dry, crates, floats, oars and an old anchor, lamps and seats, the ropes to the boats, and a signpost
// where one comes down from the road.
import { CIRCLE_POST, EDGE, AFLOAT, QUAY_Y as Y } from './plan.js';
import { bench, C, FE, lampPost, LIN, pot } from '../bay/buildings-kit.js';
import { barrel, basket, crate, net, signpost } from '../bay/buildings-parts.js';
import { SIGN_TO } from '../crossing/wayside.js';

export const at = (K, x, z, yaw = 0) => { K.frame(x, Y + .03, z, yaw, 0); return K.s; }, leave = (K) => K.frame(0, 0, 0, 0, 0), IRON = { ch: 'misc', color: C.iron, aux: FE, irr: 0 };
const NET = [[.10, .17, .17], [.20, .12, .07], [.08, .20, .13]];

/** A net hung to dry over a rail between posts: threads close by, a thin cloth from afar. */
export function drying(K, x, z, yaw, w, col) {
  const g = at(K, x, z, yaw), { a, b, c } = K, r = g.r, h = 1.75; for (const e of [-1, 0, 1]) { g.log([e * w / 2, -.3, 0], [e * w / 2, h + .08, 0], .05, .042, 8, { color: C.drift, irr: .12 }); g.post(e * w / 2, 0, .07, -.2, h); } g.log([-w / 2 - .25, h, 0], [w / 2 + .25, h, 0], .035, .03, 7, { color: C.drift, irr: .1 });
  const fold = (u, v) => .06 * Math.sin(u * 5.1 + v) + .05 * Math.sin(u * 11.3 + 2 * v), low = (u) => .18 + .14 * Math.sin(u * 2.3 + x), P = (u, t, e) => [u, h + .03 - (h - low(u)) * t, e * (.05 + .22 * t) + fold(u, e) * t];
  for (const e of [-1, 1]) { const n = Math.round(w / .085); for (let i = 0; i <= n; i++) { const u = -w / 2 + .1 + (i * (w - .2)) / n; let p = P(u, 0, e); for (let k = 1; k <= 7; k++) { const q = P(u + (k & 1 ? .04 : 0), k / 7, e); a.log(p, q, .005, .005, 3, { ch: 'misc', color: a.tone(col, .3), aux: LIN, caps: false, irr: 0 }); p = q; } } for (let k = 1; k <= 14; k++) { let p = null; for (let u = -w / 2 + .1; u <= w / 2 - .05; u += .2) { const q = P(u, k / 14, e); if (p) a.log(p, q, .004, .004, 3, { ch: 'misc', color: col, aux: LIN, caps: false, irr: 0 }); p = q; } }
    for (const k of [b, c]) { const m = Math.round(w / .4); for (let i = 0; i < m; i++) for (let j = 0; j < 3; j++) { const u0 = -w / 2 + .1 + (i * (w - .2)) / m, u1 = -w / 2 + .1 + ((i + 1) * (w - .2)) / m, Q = [P(u0, (j + 1) / 3, e), P(u1, (j + 1) / 3, e), P(u1, j / 3, e), P(u0, j / 3, e)], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; k.poly('misc', e > 0 ? Q : [...Q].reverse(), uv, col.map((v) => v * 1.5), LIN); } } }
  for (let i = 0; i < w * 3; i++) { const u = -w / 2 + .15 + (i * (w - .3)) / (w * 3), p = P(u, 1, i & 1 ? 1 : -1); g.soft(p[0], p[1], p[2], .09, .07, .07, r() < .7 ? [.55, .35, .18] : [.62, .20, .08], { nu: 7, nv: 4, e: .9, aux: LIN }); }
}
export function anchor(K, x, z, yaw) { const g = at(K, x, z, yaw), o = { ...IRON, color: C.rust, vary: .2 }; g.log([0, .08, .75], [0, .32, -.7], .05, .045, 8, o); g.log([-.55, .3, -.62], [.55, .3, -.62], .035, .035, 7, o); g.ring(0, .36, -.84, .12, .022, 'y', C.rust, { n: 12, m: 5, aux: FE }); let p = [0, .08, .78]; for (const [u, v] of [[.22, .72], [.42, .55], [.52, .3]]) { for (const e of [-1, 1]) g.log([e * p[0], .08, p[2]], [e * u, .08, v], .05, .04, 7, o); p = [u, .08, v]; } g.box(0, .15, .1, .4, .15, .7); }
/** Floats of glass and cork on a rope against a wall, oars and rods beside them. */
export function gear(g, x, z) { for (let i = 0; i < 9; i++) g.soft(x + (i % 3) * .2 + .04 * g.r(), .12 + ((i / 3) | 0) * .19, z + .05 * g.r(), .2, .2, .2, [[.12, .26, .22], [.62, .30, .07], [.60, .57, .48]][(g.r() * 3) | 0], { e: 1, aux: [.35, 0, 0, 0], nu: 10, nv: 7 }); for (let i = 0; i < 4; i++) { const u = x + .85 + i * .14; g.log([u, .02, z - .35], [u + .05, 2.3, z + .12], .021, .018, 7, { color: C.pine }); g.beam([u, .02, z - .36], [u + .01, .6, z - .24], .022, .15, { up: [0, 0, 1], color: [C.sea, C.canvas, C.geranium, C.green][i], vary: .1 }); } }

export function northQuay(K) {
  drying(K, -1617.6, 784.6, 1.22, 3.6, NET[0]); let g = at(K, -1615.6, 790.6, .3); crate(g, 0, 0, 0, .62, .36, .42, .2); crate(g, .04, .37, 0, .55, .32, .38, -.15); crate(g, .75, 0, .1, .6, .34, .42, .6); basket(g, -.7, 0, .25, 1.2); net(g, -.4, 0, 1.4, .55);
  g = at(K, -1614.3, 797, 0); g.coil(0, 0, 0, .26, 6); basket(g, -.3, 0, 1.0, 1.05); for (let i = 0; i < 9; i++) g.soft(-.3 + (g.r() - .5) * .24, .22, 1 + (g.r() - .5) * .24, .24, .05, .07, [.36, .41, .44], { nu: 7, nv: 4, e: 1, aux: [.22, 0, 0, 0], yaw: g.r() * 3 }); barrel(g, -.6, 0, 3.4, 1); lampPost(g, .1, 0, 5.2, 1.5);
  g = at(K, -1624.1, 804.6, -Math.PI / 2); gear(g, 0, -.28); leave(K);
}
export function middleQuay(K) {
  drying(K, -1614.2, 808.8, 1.5, 4.4, NET[1]); let g = at(K, -1614.2, 813.4, 0); net(g, 0, 0, 0, .75); net(g, .9, 0, 1.1, .5); crate(g, -1.1, 0, .3, .6, .36, .42, 1.1); lampPost(g, 0, 0, 2.6, 1.5); anchor(K, -1613.9, 820.6, .5);
  g = at(K, -1614.2, 823.6, .2); g.coil(0, 0, 0, .3, 6); g.coil(.7, 0, .5, .24, 4); crate(g, -.6, 0, 1.3, .62, .36, .42, .1); bench(at(K, -1622.4, 826.6, -Math.PI / 2), 0, 0, 0, 0, { col: C.sea, w: 1.9 }); g = at(K, -1624.1, 824, -Math.PI / 2); gear(g, -.4, -.28); leave(K);
}
export function southQuay(K) {
  drying(K, -1614.4, 827.6, 1.56, 3.2, NET[2]); let g = at(K, -1614.4, 831.6, .1); crate(g, 0, 0, 0, .62, .36, .42, .1); crate(g, .7, 0, .1, .6, .34, .42, -.2); crate(g, .3, .37, .05, .55, .32, .4, .3); barrel(g, -.8, 0, .3, .95); basket(g, .1, 0, 1, 1.1); g = at(K, -1614.4, 839.2, 0); lampPost(g, 0, 0, 0, 1.5); net(g, 0, 0, -1.8, .6); bench(at(K, -1622.4, 834.4, -Math.PI / 2), 0, 0, 0, 0, { col: C.green, w: 1.7 }); pot(at(K, -1623.9, 832.4), 0, 0, 0, 1.1); leave(K);
}
/** From each boat at the quay two ropes to the edge, slack enough for the swell. */
export function moorings(K) {
  const g = K.s; leave(K); g.ground = -99; for (const b of AFLOAT) { if (Math.abs(b.yaw - Math.PI / 2) > .2 || b.x > -1600) continue; const i = b.z < 822 ? 1 : 2, [x0, z0] = EDGE[i], [x1, z1] = EDGE[i + 1], half = b.kind === 'motor' ? 2.9 : 3.2; for (const e of [-1, 1]) { const z = b.z + e * 1.25, x = x0 + ((x1 - x0) * (z - z0)) / (z1 - z0) - .35; g.ring(x, Y + .04, z, .07, .013, 'y', C.rust, { n: 10, m: 4, aux: FE }); g.rope([x, Y + .04, z], [b.x - half, .82, b.z + e * .12], .1, .013); } } g.ground = 0;
}
function post(K, { heightfield }) { signpost(K, heightfield, CIRCLE_POST.x, CIRCLE_POST.z, [SIGN_TO.village, SIGN_TO.bridge, SIGN_TO.bay, SIGN_TO.summit]); }
export const QUAYSIDE_SITES = [['quay-north', 2601, northQuay], ['quay-middle', 2611, middleQuay], ['quay-south', 2621, southQuay], ['moorings', 2631, moorings], ['port-post', 2641, post]];
