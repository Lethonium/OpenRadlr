// The spring on the far side of the mountain: water from the rock runs into a stone trough, with a plane tree and a seat beside it. A level place
// beside the lane (island/pads.js) before the road goes on up.
import { PADS } from '../../island/pads.js';
import { C, fieldWall, FE, foliage, pot, WALLS } from '../bay/buildings-kit.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { paving, voussoirs } from '../bay/buildings-parts.js';
import { HOLM_OAK, PLANE } from '../bay/vegetation-pines.js';
import { bougainvillea } from '../village/climbers.js';

const P = PADS.spring, LANE = [P.dz * P.side, -P.dx * P.side], YAW = Math.atan2(-LANE[0], -LANE[1]), CS = Math.cos(YAW), SN = Math.sin(YAW);
const HEWN = [.55, .49, .40], WATER = [.045, .075, .062], IVY = [.075, .125, .035];
/** From the place's own measures to the island's: x along the wall, z away from the lane. */
const at = (x, z) => [P.x + CS * x + SN * z, P.z - SN * x + CS * z];
/** In front of the trough, looking over the lane and out to sea. */
export const SPRING = (() => { const [x, z] = at(0, -1.2); return Object.freeze({ x, z, yaw: YAW }); })();
export const springTrees = [(() => { const [x, z] = at(-4.75, .6); return { v: PLANE, x, z, s: 1.02, yaw: 1.3 }; })(), ...[[-1.6, 6.4, .95], [6.6, 5.6, .8]].map(([u, v, s]) => { const [x, z] = at(u, v); return { v: HOLM_OAK, x, z, s, yaw: u }; })];
/** The rock the water comes from, above the wall. */
export const springRocks = [[1.5, 4.1, 1.9, .2], [-3.4, 4.3, 1.5, -.3], [4.4, 3.8, 1.3, .5], [-6.2, 3.6, 1.6, -.6], [7.4, 3.2, 1.5, .8]].map(([u, v, s, turn]) => { const [x, z] = at(u, v); return { kind: 'crag', x, z, s, yaw: YAW + turn, sink: .62, high: .95 }; });

const BACK = 1.95, HALF = 5.5, WING = 2.6, LONG = 2 * HALF + 2 * WING;
/** The wall that holds the slope, seen from above: straight, with both ends turned towards the lane. */
function line(u) {
  const turn = .95, end = u < WING ? -1 : u > LONG - WING ? 1 : 0; if (!end) return [...at(u - WING - HALF, BACK), YAW];
  const over = end < 0 ? WING - u : u - (LONG - WING); return [...at(end * (HALF + Math.cos(turn) * over), BACK - Math.sin(turn) * over), YAW + end * turn];
}
export function spring(K) {
  const g = K.s; K.frame(0, 0, 0, 0, -99);
  fieldWall(K, line, LONG, (u) => P.y + 1.95 + .07 * Math.sin(u * 1.1) - 1.15 * Math.max(0, 1 - Math.min(u, LONG - u) / WING), () => P.y, { th: .62 });
  K.frame(P.x, P.y, P.z, YAW, 0);
  // the fountain's own wall, hewn, with a niche
  const W = 1.45, F = 1.02, TOP = 2.55, O = [W, 0, F], U = [-1, 0, 0], niche = { u0: W - .62, u1: W + .62, y0: .5, y1: 1.92, arch: .62 };
  g.wall('stone', O, U, 2 * W, -.4, TOP, HEWN, { ops: [niche] }); g.reveal('stone', O, U, niche, .42, HEWN, { sill: false }); g.quad('stone', [.7, .3, F + .42], [-.7, .3, F + .42], [-.7, 2, F + .42], [.7, 2, F + .42], [.36, .33, .27]); voussoirs(g, O, U, niche, { w: .24, h: .045, color: C.sand });
  for (const e of [-1, 1]) { const q = [[e * W, -.4, F], [e * W, -.4, BACK + .4], [e * W, TOP, BACK + .4], [e * W, TOP, F]]; g.quad('stone', ...(e < 0 ? [q[1], q[0], q[3], q[2]] : q), HEWN); }
  g.quad('stone', [-W, TOP, F], [W, TOP, F], [W, TOP, BACK + .4], [-W, TOP, BACK + .4], HEWN); g.box(0, 1.1, 1.75, W, 1.5, .73);
  for (let i = 0; i < 4; i++) g.stone(-W + (i + .5) * W / 2, TOP + .09, 1.6, W / 2 - .012, .2, 1.42, 0, { color: g.tone(C.sand, .12), jit: .03, flat: true, round: .08 }); g.stone(0, TOP + .36, 1.6, 1.5, .36, .9, .01, { color: C.sand, jit: .05, flat: true, round: .1 }); g.stone(0, TOP + .68, 1.6, .42, .34, .42, .1, { color: WALLS[1], jit: .06, round: .3 });
  // trough, spout and water
  const X = 1.62, z0 = .16, z1 = F, y = .56; for (let i = 0; i < 2; i++) g.stone((i - .5) * X, y / 2 - .06, z0 + .09, X - .01, y + .12, .2, 0, { color: g.tone(HEWN, .1), jit: .025, flat: true, round: .1 }); for (const e of [-1, 1]) g.stone(e * (X - .09), y / 2 - .06, (z0 + z1) / 2 + .08, .2, y + .1, z1 - z0 - .12, 0, { color: g.tone(HEWN, .1), jit: .025, flat: true, round: .1 }); g.box(0, .25, (z0 + z1) / 2, X, .34, (z1 - z0) / 2);
  g.quad('misc', [-X + .16, y - .11, z1], [X - .16, y - .11, z1], [X - .16, y - .11, z0 + .17], [-X + .16, y - .11, z0 + .17], WATER); { const h = g.ch.solid, n = h.a.length; for (let i = n - 16; i < n; i += 4) h.a[i + 1] = .035; } // smooth: it mirrors the sky
  g.log([0, 1.02, F + .45], [0, .98, F - .2], .03, .026, 8, { ch: 'misc', color: C.iron, aux: FE, irr: 0 }); let a = [0, .965, F - .2]; for (const b of [[.004, .9, F - .29], [-.003, .76, F - .36], [0, y - .11, F - .41]]) { g.log(a, b, .013, .011, 6, { ch: 'misc', color: [.62, .70, .72], aux: [.08, 0, 0, 0], irr: .1, caps: false, vary: .05 }); a = b; }
  g.ring(0, y - .1, F - .41, .085, .012, 'y', [.62, .70, .72], { n: 12, m: 4, aux: [.08, 0, 0, 0], squash: .5 });
  // the ground in front of it: worn slabs, dark where water is spilt
  paving(g, -2.7, 2.7, -1.75, z0 - .02, .045, { size: .95, row: .62, color: [.49, .44, .36], h: .12 }); paving(g, -1.3, 1.1, -.62, z0 - .03, .062, { size: .8, row: .7, color: [.23, .205, .165], h: .12 });
  // a seat on either side, a ring of stones around the tree
  for (const x of [3.35]) { const [wx, wz] = at(x, 1.05); g.frame(wx, P.y, wz, YAW, 0); stoneSeat(g); } g.frame(P.x, P.y, P.z, YAW, 0); { const [wx, wz] = at(-2.6, .95); g.frame(wx, P.y, wz, YAW, 0); stoneSeat(g); g.frame(P.x, P.y, P.z, YAW, 0); }
  for (let i = 0; i < 11; i++) { const t = i / 11 * 6.283; g.stone(-4.75 + Math.cos(t) * .82, .08, .6 + Math.sin(t) * .82, .42, .26, .26, -t + Math.PI / 2, { color: WALLS[i % WALLS.length], jit: .1, round: .22, vary: .2 }); }
  g.poly('earth', Array.from({ length: 10 }, (_, i) => { const t = -i / 10 * 6.283; return [-4.75 + Math.cos(t) * .8, .1, .6 + Math.sin(t) * .8]; }), Array.from({ length: 10 }, (_, i) => [Math.cos(i * .6283), Math.sin(i * .6283)]), [.30, .25, .18]);
  // what grows where it is wet
  for (const [x, z, R, n] of [[1.95, .82, .34, 46], [-1.9, .85, .3, 40], [2.35, 1.25, .26, 26]]) foliage(K.a, x, 0, z, R, .42, n, .085, [.075, .16, .035]); for (const [x, k] of [[4.85, .95], [4.55, .7]]) pot(K.a, x, 0, 1.2 - (k < .9 ? .35 : 0), k);
  K.frame(0, 0, 0, 0, 0); for (const [x, w, h] of [[2.75, 2.2, 1.9], [-4.6, 1.7, 1.75], [5.2, 1.2, 1.6]]) { const [wx, wz] = at(x, BACK - .33); bougainvillea(K, { x: wx, y: P.y, z: wz, yaw: YAW + Math.PI }, { w, h, tint: IVY }); }
}
