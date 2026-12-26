// The port's houses, built like the village's; the boat sheds with their wide doors to the water; and the bar under a roof of reeds.
import { bench, C, FE, pot } from '../bay/buildings-kit.js';
import { barrel, block, crate, net, voussoirs } from '../bay/buildings-parts.js';
import { chair } from '../bay/buildings-house.js';
import { house, PAINT, TILES } from '../village/houses.js';
import { table } from '../village/square.js';
import { BAR, PORT_HOUSES, SHEDS } from './plan.js';

const LIME = [.79, .765, .70], IRON = { ch: 'misc', color: C.iron, aux: FE }, INSIDE = [.20, .17, .14];
const PAINTED = [{ col: PAINT.blue }, { col: PAINT.green, open: true }, { col: PAINT.teal }, { col: PAINT.green }, { col: PAINT.red }];
/** One leaf of a wide door under a round head, hinged at x on the side e; turned: how far it stands open (radians). */
function leaf(g, x, z, e, w, h, rise, col, turned) {
  const c = Math.cos(turned), s = Math.sin(turned), n = 6, P = (u, y, k = 0) => [x - e * u * c + e * k * s, y, z - u * s - k * c];
  for (let i = 0; i < n; i++) { const u = (w * (i + .5)) / n, off = 1 - u / w, top = h - rise + rise * Math.sqrt(Math.max(0, 1 - off * off)) - .02; g.beam(P(u, .03), P(u, top), w / n - .008, .05, { color: col, vary: .16, up: [e * s, 0, -c], chamfer: .006 }); }
  for (const y of [.45, 1.5]) g.beam(P(.03, y, .04), P(w - .06, y, .04), .035, .12, { color: col, vary: .1 }); g.ring(...P(w - .16, 1.05, .06), .05, .009, 'z', C.iron, { n: 10, m: 4, aux: FE });
}
/** A row of boat sheds: white walls, one long roof, five doors; the second stands open. */
export function sheds(K, ctx, SHEDS) {
  const g = K.s, { w, l, n, each } = SHEDS, x0 = -w / 2, z0 = -l / 2, mid = (i) => x0 + each * (i + .5), DOORS = PAINTED.slice(0, n), row = (...at) => at.filter((i) => i < n), W = 1.55, H = 2.75, rise = 1.05; K.tiles = TILES; K.frame(SHEDS.x, SHEDS.y, SHEDS.z, SHEDS.yaw, 0);
  const doors = DOORS.map((d, i) => ({ a0: mid(i) - W, a1: mid(i) + W, y0: .02, y1: H, arch: rise }));
  block(K, { x0, x1: -x0, z0, z1: -z0, y0: -2.6, eave: 3.35, pitch: .34, ridge: 'x', t: .42, ch: 'plaster', color: LIME, corners: false, doors: false, over: .3, verge: .14, plinth: 0, ops: { f: doors, r: [{ a0: -.35, a1: .35, y0: 1.7, y1: 2.3 }] } });
  for (const [i, { col, open }] of DOORS.entries()) {
    const x = mid(i), o = doors[i]; voussoirs(g, [-x0, 0, z0 - .012], [-1, 0, 0], { u0: -x0 - o.a1, u1: -x0 - o.a0, y0: 0, y1: H, arch: rise }, { w: .3, h: .04, color: C.sand });
    for (const e of [-1, 1]) leaf(g, x + e * W, z0 + (open ? -.02 : .24), e, W - .01, H, rise, col, open ? 1.75 : 0);
    if (!open) { g.box(x, 1.4, z0 + .21, W, 1.5, .21); continue; }
    // the open one: a dark room with somebody's things in it
    K.occ(.42); const b = z0 + 4.4, top = 3.1; g.quad('grit', [x - W, .03, b], [x + W, .03, b], [x + W, .03, z0 + .3], [x - W, .03, z0 + .3], [.34, .29, .23]); g.quad('plaster', [x + W, .03, b], [x - W, .03, b], [x - W, top, b], [x + W, top, b], INSIDE); g.quad('plaster', [x - W, .03, b], [x - W, .03, z0 + .42], [x - W, top, z0 + .42], [x - W, top, b], INSIDE); g.quad('plaster', [x + W, .03, z0 + .42], [x + W, .03, b], [x + W, top, b], [x + W, top, z0 + .42], INSIDE); g.quad('wood', [x - W, top, z0 + .42], [x + W, top, z0 + .42], [x + W, top, b], [x - W, top, b], C.dark);
    crate(g, x - 1.05, .04, z0 + 1.5, .6, .36, .42, .1); crate(g, x - 1.05, .41, z0 + 1.52, .55, .32, .4, -.2); barrel(g, x + 1.15, .04, z0 + 1.4, .95); net(g, x + .2, .04, z0 + 3.3, .7); for (let k = 0; k < 4; k++) { const u = x - 1.35 + k * .13; g.log([u + .25, .05, b - .5], [u, 2.5, b - .08], .02, .018, 7, { color: C.pine }); g.beam([u + .27, .05, b - .53], [u + .2, .62, b - .42], .022, .15, { up: [0, 0, 1], color: [C.sea, C.geranium, C.canvas, C.green][k], vary: .1 }); }
    g.lantern(x + .6, 2.5, z0 + 1.6, 1, .8); K.occ(1); g.box(x, 1.5, b + 1.1, W, 1.5, 1.1); for (const e of [-1, 1]) g.box(x + e * (W + .1), 1.5, z0 + 2.2, .1, 1.5, 2.2);
  }
  // the walls between the doors, and the roof one may land on
  for (let i = 0; i <= n; i++) { const a = i ? mid(i - 1) + W : x0, b = i < n ? mid(i) - W : -x0; g.box((a + b) / 2, 1, 0, (b - a) / 2, 2.4, l / 2); } for (const i of row(0, 2, 3, 4)) g.box(mid(i), 1, .25, W, 2.4, l / 2 - .25);
  for (const i of row(1, 2, 4)) { const x = x0 + each * i; g.lantern(x, 2.55, z0 - .3, 1, 1.3); g.beam([x, 2.8, z0], [x, 2.8, z0 - .32], .022, .022, IRON); } for (const i of row(1, 3)) g.ring(x0 + each * i, 1.1, z0 - .03, .09, .014, 'z', C.rust, { n: 12, m: 5, aux: FE });
  if (n > 4) { crate(g, mid(2) + 2.25, .03, z0 - .5, .6, .36, .42, .12); crate(g, mid(2) + 2.3, .4, z0 - .5, .5, .3, .4, -.2); net(g, mid(3) + 2.4, .03, z0 - .7, .55); bench(g, mid(4) - 2.4, .03, z0 - .4, 0, { w: 1.3, back: false }); } pot(g, x0 + .35, .03, z0 - .35, 1.15); K.frame(0, 0, 0, 0, 0);
}

/** Bundles of reed laid in rows over poles, ragged along the edges. */
function reeds(K, w, l, low, high) {
  const { s, a, b, c } = K, r = a.r, T = [.50, .41, .25], n = Math.ceil(w / .16), P = (x, t) => [x, low + (high - low) * t, -l / 2 + l * t];
  for (let t = .06; t < 1; t += .22) s.log([-w / 2 - .1, P(0, t)[1] - .06, P(0, t)[2]], [w / 2 + .1, P(0, t)[1] - .06, P(0, t)[2]], .04, .035, 7, { color: C.drift, irr: .12 });
  for (let row = 0; row < 4; row++) for (let i = 0; i < n; i++) { const x = -w / 2 + ((i + .5) * w) / n + (r() - .5) * .06, t0 = row / 4 - .05 - .05 * r(), t1 = row / 4 + .3, p = P(x, t0), q = P(x + (r() - .5) * .08, t1); a.log([p[0], p[1] + .02 + .02 * r(), p[2]], [q[0], q[1] + .07, q[2]], .06, .045, 5, { color: a.tone(T, .3), irr: .2, vary: .25 }); }
  for (const [k, lift] of [[a, .0], [b, .06], [c, .07]]) { const m = 6; for (let i = 0; i < m; i++) { const x = -w / 2 + (w * i) / m, y = -w / 2 + (w * (i + 1)) / m, e = (v) => (k === a ? 0 : .03 * Math.sin(v * 7)); k.poly('grit', [[x, low + lift + e(x), -l / 2], [y, low + lift + e(y), -l / 2], [y, high + lift, l / 2], [x, high + lift, l / 2]].reverse(), [[x, 0], [y, 0], [y, l], [x, l]].reverse(), T, [1]); k.poly('grit', [[x, low - .02, -l / 2], [y, low - .02, -l / 2], [y, high - .02, l / 2], [x, high - .02, l / 2]], [[x, 0], [y, 0], [y, l], [x, l]], T.map((v) => v * .45), [1]); } }
}
/** The bar: posts of driftwood, a counter of boards with bottles behind it, tables that look over the boats. */
export function bar(K, ctx, BAR) {
  const g = K.s, r = g.r, { w, l } = BAR, X = w / 2 - .3, Z = l / 2 - .35, low = 2.35, high = 2.95; K.frame(BAR.x, BAR.y, BAR.z, BAR.yaw, 0);
  for (const x of [-X, 0, X]) for (const e of [-1, 1]) { if (e > 0 && !x) continue; const top = e < 0 ? low - .06 : high - .12; g.log([x, -.4, e * Z], [x + .03, top, e * Z], .085, .07, 9, { color: C.drift, irr: .14 }); g.post(x, e * Z, .11, -.3, 2.3); g.beam([x, top - .5, e * Z], [x + (x ? -Math.sign(x) : .5) * .5, top - .02, e * Z], .06, .06, { color: C.drift }); } for (const e of [-1, 1]) { const y = e < 0 ? low - .1 : high - .16; g.log([-w / 2, y, e * Z], [w / 2, y, e * Z], .07, .065, 8, { color: C.drift, irr: .1 }); }
  K.occ(.8); reeds(K, w + .7, l + .9, low - .05, high + .05); K.occ(1);
  // counter and shelves
  const zc = Z - 1.75, half = 2.5; for (let i = 0; i < 24; i++) { const x = -half + ((i + .5) * 2 * half) / 24; g.beam([x, .02, zc], [x, 1.02, zc], (2 * half) / 24 - .008, .04, { up: [0, 0, 1], color: i % 7 === 3 ? [.74, .72, .64] : [.12, .30, .36], vary: .18, chamfer: .006 }); } g.beam([-half - .15, 1.07, zc + .08], [half + .15, 1.07, zc + .08], .62, .06, { color: C.pine, chamfer: .012 }); g.box(0, .55, zc + .05, half + .1, .55, .3);
  for (let i = 0; i < 26; i++) { const x = -w / 2 + .35 + ((i + .5) * (w - .7)) / 26; g.beam([x, .02, Z + .06], [x, 2.55, Z + .06], (w - .7) / 26 - .01, .03, { up: [0, 0, 1], color: C.bleach, vary: .22, chamfer: .005 }); } g.box(0, 1.3, Z + .06, w / 2 - .35, 1.3, .06);
  for (const h of [1.15, 1.55, 1.95]) { g.beam([-half, h, Z - .14], [half, h, Z - .14], .28, .03, { color: C.pine }); for (let x = -half + .15; x < half - .1; x += .16 + .1 * r()) { const c = [[.55, .18, .05], [.12, .30, .14], [.60, .50, .12], [.55, .52, .46], [.10, .22, .34]][(r() * 5) | 0]; g.lathe(x, h + .015, Z - .14, [[0, 0], [.04, .002], [.04, .16], [.016, .21], [.016, .27], [0, .27]], c, { seg: 7, aux: [.15, 0, 0, 0] }); } }
  for (const x of [-1.7, -.6, .6, 1.7]) { const z = zc - .62; g.lathe(x, 0, z, [[.15, 0], [.16, .02], [.03, .05], [.03, .7], [.17, .73], [.17, .78], [0, .79]], C.pine, { seg: 12, aux: [.6, 0, 0, 1] }); g.post(x, z, .17, 0, .78); }
  { const x = half + .75, z = -Z - .5, a = Math.PI + .3, cs = Math.cos(a), sn = Math.sin(a), P = (u, h, v) => [x + cs * u + sn * v, h, z - sn * u + cs * v]; for (const e of [-.34, .34]) for (const q of [-1, 1]) g.beam(P(e, 0, q * .26), P(e, 1.12, q * .02), .05, .035, { color: C.oak }); g.picture('menu', P(-.32, .16, .245), [.64 * cs, 0, -.64 * sn], [sn * -.185, .86, cs * -.185]); g.box(x, .5, z, .36, .5, .2, a); }
  // lamps on a rope along the front, tables outside and under the roof
  const L = [[-w / 2, low + .05, -l / 2 - .2], [0, low - .1, -l / 2 - .25], [w / 2, low + .05, -l / 2 - .2]]; for (let i = 1; i < 3; i++) g.rope(L[i - 1], L[i], .16, .009); for (const x of [-w / 4 - .5, w / 4 + .5]) g.lantern(x, low - .28, -l / 2 - .22, .9, 1.1); g.lantern(0, 2.35, zc - .1, 1, 1.2);
  for (const [x, z, n, t] of [[-2.5, -Z + .9, 3, .4], [2.4, -Z + .8, 2, 1.1], [-3.0, -l / 2 - 1.9, 2, 2.2], [-.4, -l / 2 - 2.0, 3, .9], [2.6, -l / 2 - 1.8, 2, 0]]) table(g, x, z, n, t); chair(g, 3.6, 0, zc + .9, 1.2, { col: C.sea }); pot(g, -w / 2 - .3, 0, -l / 2 + .2, 1.3); pot(g, w / 2 + .35, 0, -l / 2 + .1, 1.15); barrel(g, -w / 2 + .5, .02, zc + .2, 1.05);
  K.frame(0, 0, 0, 0, 0);
}
export const HOUSE_SITES = [...PORT_HOUSES.map((h, i) => [h.id, 2201 + i * 7, house, h, [...PORT_HOUSES, SHEDS]]), ['boat-sheds', 2271, sheds, SHEDS], ['bar', 2281, bar, BAR]];
