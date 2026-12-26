// The fish market on the quay: a roof of tiles on pillars of hewn stone, open on all sides, over long tables of pale stone with the morning's catch.
import { C, clayRoof, FE, laidStones, LIN, tileLine } from '../bay/buildings-kit.js';
import { basket, crate } from '../bay/buildings-parts.js';
import { TILES } from '../village/houses.js';
import { FISH_HALL as HALL } from './plan.js';

const { w, l } = HALL, EAVE = 2.7, PITCH = .42, STONE = [.72, .67, .57], ICE = [.80, .84, .86], IRON = { ch: 'misc', color: C.iron, aux: FE, irr: 0 };
const FISH = [[[.36, .42, .47], .3], [[.52, .30, .22], .24], [[.44, .46, .42], .36], [[.30, .36, .44], .2]];
/** Four crates in a row on a table, each with fish on ice. */
function catchOf(g, x, y, z, k) {
  crate(g, x, y, z, .7, .13, .46, 0, C.bleach); g.soft(x, y + .1, z, .62, .07, .38, ICE, { nu: 10, nv: 4, e: .8, aux: [.2, 0, 0, 0] });
  const [col, len] = FISH[k % FISH.length], n = Math.round(1.5 / len); for (let i = 0; i < n; i++) g.soft(x - .27 + (.54 * (i + .5)) / n, y + .145, z + (g.r() - .5) * .05, .07, .05, len, g.tone(col, .2), { nu: 7, nv: 4, e: 1, aux: [.2, 0, 0, 0], yaw: (g.r() - .5) * .3 });
}
export function hall(K) {
  const g = K.s, X = w / 2 - .3, Z = l / 2 - .3; K.tiles = TILES; K.frame(HALL.x, HALL.y, HALL.z, HALL.yaw, 0);
  for (const u of [-1, -1 / 3, 1 / 3, 1]) for (const e of [-1, 1]) {
    const x = u * X, z = e * Z; for (let i = 0; i < 6; i++) g.stone(x, .2 + i * .4 - .02, z, .44, .39, .44, 0, { color: g.tone(STONE, .08), jit: .015, round: .06, vary: .1 }); g.stone(x, 2.44, z, .56, .14, .56, 0, { color: C.lime, jit: .012, round: .05 }); g.box(x, 1.2, z, .22, 1.35, .22);
  }
  // beams, the roof and its boarded ends
  for (const e of [-1, 1]) g.beam([-w / 2, 2.62, e * Z], [w / 2, 2.62, e * Z], .2, .22, { color: C.oak, vary: .12, chamfer: .02 }); const rise = (l / 2) * PITCH; for (const u of [-1, -1 / 3, 1 / 3, 1]) { const x = u * X; g.beam([x, 2.62, -Z], [x, 2.62, Z], .16, .2, { color: C.oak, chamfer: .02 }); g.beam([x, 2.7, 0], [x, 2.7 + rise, 0], .14, .14, { color: C.oak }); for (const e of [-1, 1]) g.beam([x, 2.72, e * Z * .55], [x, 2.7 + rise * .82, 0], .1, .1, { color: C.oak }); }
  const q = Math.hypot(1, PITCH), cs = 1 / q, sn = PITCH / q, over = .55, len = (l / 2 + over) * q, ye = EAVE - over * PITCH + .13; K.occ(.7); for (const e of [-1, 1]) clayRoof(K, [-w / 2 - .4, ye, e * (l / 2 + over)], [1, 0, 0], [0, sn, -e * cs], w + .8, len); K.occ(1); tileLine(K, [-w / 2 - .4, EAVE + rise + .16, 0], [w / 2 + .4, EAVE + rise + .16, 0]);
  for (const e of [-1, 1]) for (let i = 0; i < 24; i++) { const z = -l / 2 + ((i + .5) * l) / 24, top = EAVE + rise - Math.abs(z) * PITCH - .06; if (top > 2.76) g.beam([e * (w / 2 - .05), 2.7, z], [e * (w / 2 - .05), top, z], .035, l / 24 - .012, { color: C.sea, vary: .2, up: [1, 0, 0], chamfer: .005 }); }
  // two long tables, sloping a little so that the melting ice runs off
  for (const [z, first] of [[-.95, 0], [.95, 2]]) {
    for (const x of [-3.4, -1.15, 1.15, 3.4]) { g.stone(x, .4, z, .3, .82, .66, 0, { color: g.tone(C.sand, .08), jit: .025, round: .08 }); }
    for (const x of [-2.3, 0, 2.3]) { g.slab(x, .92, z, 2.28, .92, .11, 0, { ch: 'conc', color: STONE, jit: .012 }); } g.box(0, .45, z, 3.65, .48, .47);
    for (let i = 0; i < 8; i++) if ((i + first) % 4 !== 3) catchOf(g, -3.05 + i * .87, .93, z, i + first);
  }
  { const x = .05, z = -.95; g.lathe(x + .1, .93, z, [[0, 0], [.13, 0], [.13, .03], [.03, .06], [.025, .34], [0, .35]], C.iron, { seg: 10, aux: FE }); g.log([x - .16, 1.27, z], [x + .36, 1.27, z], .011, .011, 5, IRON); for (const e of [-.16, .36]) { for (const o of [-.07, .07]) g.log([x + e, 1.27, z], [x + e + o, 1.09, z], .004, .004, 3, IRON); g.lathe(x + e, 1.07, z, [[0, 0], [.09, .01], [.11, .03], [.09, .02], [0, .012]], [.5, .38, .16], { seg: 12, aux: [.3, .8, 0, 0] }); } } // a pair of scales
  for (const x of [-2.4, 2.4]) { g.log([x, 2.55, 0], [x, 2.2, 0], .007, .007, 4, IRON); g.lantern(x, 2.0, 0, 1, 1.4); }
  basket(g, -4.3, 0, -.2, 1.25); basket(g, -4.45, 0, .5, 1.05); crate(g, 4.5, 0, .3, .62, .36, .42, .1); crate(g, 4.5, .37, .3, .58, .34, .4, -.2); crate(g, 4.45, 0, -.4, .6, .36, .42, .5);
  // its floor of small slabs, a hand's breadth above the quay's
  laidStones(K.a, K.b, w - .1, () => 0, () => l - .1, (u, v, k) => [-w / 2 + .05 + u, .04 + k - .03, l / 2 - .05 - v], { w: .7, h: .7, colors: [STONE, C.lime, C.sand], bulge: .02, joint: .014, vary: .1, rough: .5, bev: .012, chop: .04, flat: 1 }); for (const k of [K.a, K.b, K.c]) k.poly('grit', [[-w / 2, .03, l / 2], [w / 2, .03, l / 2], [w / 2, .03, -l / 2], [-w / 2, .03, -l / 2]], [[0, 0], [w, 0], [w, l], [0, l]], [.5, .45, .37], LIN); g.box(0, -.2, 0, w / 2, .24, l / 2);
  K.frame(0, 0, 0, 0, 0);
}
