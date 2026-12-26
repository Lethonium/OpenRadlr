// What lies and stands about at the water: the landing stage with its rowing boats, nets to dry, crates and ropes, the lines to the boats, and the signpost.
import { bench, C, FE, LIN, pot } from '../bay/buildings-kit.js';
import { barrel, basket, crate, net, planks, signpost } from '../bay/buildings-parts.js';
import { SIGN_TO } from '../crossing/wayside.js';
import { anchor, at, drying, gear, leave } from '../port/quayside.js';
import { AFLOAT, EDGE, HARBOUR_POST, QUAY_Y as Y, ROWBOATS, SHEDS, STAGE } from './plan.js';

const NET = [[.10, .17, .17], [.20, .12, .07], [.08, .20, .13]], IRON = { ch: 'misc', color: C.rust, aux: FE, irr: 0 };

/** The landing stage on its piles, two steps below the quay; the rowing boats lie along it. */
function stage(K) {
  const g = K.s, r = g.r, L = STAGE.from - STAGE.to, D = STAGE.y; K.frame(STAGE.x, 0, STAGE.from, 0, -99); const hw = STAGE.half; planks(g, 0, -L, hw, D);
  for (const x of [-hw + .16, 0, hw - .16]) g.beam([x, D - .14, 0], [x, D - .14, -L + .05], .1, .18, { color: C.drift, vary: .1 }); g.beam([-hw, D - .13, -L + .02], [hw, D - .13, -L + .02], .05, .22, { color: C.drift }); g.box(0, D - .16, -L / 2, hw, .16, L / 2);
  const n = Math.round(L / 3.1); for (let i = 0; i <= n; i++) { const z = -L + .3 + ((L - 1.1) * i) / n; for (const s of [-1, 1]) { const tall = i % 2 === 0, x = s * (hw + .09), T = tall ? D + .62 + .16 * r() : D + .05, lean = (r() - .5) * .08; g.log([x + lean, -5, z], [x, T, z], .1, .086, 10, { color: r() < .5 ? C.drift : C.oak, vary: .2, irr: .06 }); if (tall) { g.post(x, z, .11, -2, T); g.ring(x, T - .13, z, .105, .016, 'y', C.rope, { n: 10, m: 4, aux: LIN }); } } g.beam([-hw - .15, D - .3, z + .11], [hw + .15, D - .3, z + .11], .08, .16, { color: C.oak }); }
  { const x = -.3, z = -L - .06, o = { ...IRON }; for (const e of [-.2, .2]) g.log([x + e, -1.6, z], [x + e, D + .02, z], .022, .022, 7, o); for (let i = 0; i < 7; i++) g.log([x - .2, D - .16 - i * .28, z], [x + .2, D - .16 - i * .28, z], .018, .018, 6, o); }
  g.coil(.6, D, -L + 1.2, .2, 4); basket(g, -.7, D, -6, .9); // and a rope from each boat to the stage
  K.frame(0, 0, 0, 0, -99); for (const b of ROWBOATS) { const e = Math.sign(b.x - STAGE.x), x = STAGE.x + e * (hw - .1); for (const f of [-1, 1]) { g.mb(x, D + .05, b.z + f * 1.3, .05, .06, .05, C.iron, FE); g.rope([x, D + .06, b.z + f * 1.3], [b.x - e * .25, .42, b.z + f * 1.35], .05, .01); } } leave(K);
}
/** From each boat at the quay two ropes to the edge, slack enough for the swell. */
function moorings(K) {
  const g = K.s; K.frame(0, 0, 0, 0, -99); for (const b of AFLOAT) { if (Math.abs(b.yaw - Math.PI) > .2) continue; const i = b.x < 1466 ? 1 : b.x < 1500 ? 2 : 3, [x0, z0] = EDGE[i], [x1, z1] = EDGE[i + 1], half = b.kind === 'motor' ? 2.9 : 3.2; for (const e of [-1, 1]) { const x = b.x + e * 1.25, z = z0 + ((z1 - z0) * (x - x0)) / (x1 - x0) + .35; g.ring(x, Y + .04, z, .07, .013, 'y', C.rust, { n: 10, m: 4, aux: FE }); g.rope([x, Y + .04, z], [b.x + e * .12, .82, b.z + half], .1, .013); } } leave(K);
}
function westQuay(K) {
  drying(K, 1452.6, 1104.6, .06, 4.6, NET[0]); let g = at(K, 1449.2, 1101.2, .3); crate(g, 0, 0, 0, .62, .36, .42, .2); crate(g, .04, .37, 0, .55, .32, .38, -.15); crate(g, .75, 0, .1, .6, .34, .42, .6); basket(g, -.7, 0, .25, 1.2);
  g = at(K, 1459.4, 1101.8); net(g, 0, 0, 0, .75); net(g, 1.2, 0, .7, .5); g.coil(-1.2, 0, -.6, .28, 6); barrel(g, 2.3, 0, 2.6, 1); bench(at(K, 1464.8, 1105.6, 0), 0, 0, 0, 0, { col: C.sea, w: 1.9 }); leave(K);
}
function middleQuay(K) {
  drying(K, 1473.4, 1104.4, -.05, 5, NET[1]); anchor(K, 1480.6, 1103.6, .7); let g = at(K, 1478.2, 1100.8, .1); crate(g, 0, 0, 0, .62, .36, .42, .1); crate(g, .7, 0, .1, .6, .34, .42, -.2); crate(g, .3, .37, .05, .55, .32, .4, .3); basket(g, -.7, 0, .3, 1.15); g.coil(1.7, 0, .2, .26, 5);
  g = at(K, 1483.6, 1105.8, Math.PI); gear(g, -.4, -.28); bench(at(K, 1494.4, 1105.4, 0), 0, 0, 0, 0, { col: C.green, w: 1.9 }); g = at(K, 1497.4, 1101.2); net(g, 0, 0, 0, .65); crate(g, 1, 0, .4, .6, .36, .42, 1); barrel(g, -1, 0, .6, .95); drying(K, 1502.2, 1103.6, .1, 3.6, NET[2]); leave(K);
}
function eastQuay(K) { let g = at(K, 1521.8, 1101.6, .2); crate(g, 0, 0, 0, .62, .36, .42, .2); crate(g, .1, .37, 0, .58, .34, .4, -.1); g.coil(-1.1, 0, -.6, .28, 5); g = at(K, 1524.4, 1101); barrel(g, 0, 0, 0, 1.05); basket(g, .6, 0, .3, 1.1); pot(at(K, 1505.6, 1104.9), 0, 0, 0, 1.2); leave(K); }
/** Before the sheds: nets on the hard, oars against the wall. */
function shedFront(K) { K.frame(SHEDS.x, SHEDS.y, SHEDS.z, SHEDS.yaw, 0); const g = K.s, z = -SHEDS.l / 2; net(g, -13.4, .02, z + .6, .7); barrel(g, 12.8, .02, z + .5, 1); crate(g, 13.5, .02, z + .9, .6, .36, .42, .4); g.coil(12.9, .02, z - .5, .26, 5); leave(K); }
function post(K, { heightfield }) { signpost(K, heightfield, HARBOUR_POST.x, HARBOUR_POST.z, [SIGN_TO.sands, SIGN_TO.light, SIGN_TO.farm, SIGN_TO.stones]); }
export const QUAYSIDE_SITES = [['harbour-stage', 4601, stage], ['harbour-moorings', 4611, moorings], ['harbour-west', 4621, westQuay], ['harbour-middle', 4631, middleQuay], ['harbour-east', 4641, eastQuay], ['harbour-shed-front', 4651, shedFront], ['harbour-post', 4661, post]];
