// The two ends of the climb, where riders turn round: a small paved place each, with something in its middle to ride round. At the port an old plane
// tree in a ring of seats, at the summit a pillar with a wheel on top. Riders keep to a ring between 6 and 9 m from the middle (js/bay/climbLoop.js);
// what stands here leaves that free. Angles are measured from east towards south.
import { ROAD_HALF, TURNS } from '../../island/roads.js';
import { bench, C, FE, fieldWall, laidStones, lampPost, LIN, pot, WALLS } from '../bay/buildings-kit.js';
import { PLANE } from '../bay/vegetation-pines.js';

const { cos, sin, PI, atan2, hypot, ceil, max, min } = Math, [PORT, SUMMIT] = TURNS, SECTORS = 4;
const WARM = [[.60, .53, .42], [.55, .48, .38], [.63, .57, .46], [.52, .46, .37]], GREY = [[.55, .51, .44], [.50, .47, .41], [.58, .53, .45], [.47, .44, .39]], DARK = [[.40, .36, .30], [.36, .33, .29], [.43, .38, .31]], HEWN = [.60, .53, .41];
/** Rings of flags, from the middle outwards: metres from it, and whether it is one of the narrow dark ones. */
const RINGS = [[2.9, 3.4, true], [3.4, 5.5], [5.5, 5.95, true], [5.95, 8.2], [8.2, 8.65, true], [8.65, 10.4]];

export const onRound = (turn) => (x, z) => hypot(x - turn.x, z - turn.z) < turn.r;
/** The way in: where the road's asphalt begins, the flags end. */
const reach = (turn, a, r) => { const off = a - atan2(-turn.dz, -turn.dx), across = 10.4 * sin(off); return cos(off) > 0 && Math.abs(across) < ROAD_HALF ? min(r, 9.55 / cos(off)) : r; };

/** The flags of a quarter of the place. */
function flags(K, ctx, turn, quarter, colors) {
  const H = (x, z) => ctx.heightfield.heightAt(x, z), a0 = (quarter / SECTORS) * 2 * PI, wide = (2 * PI) / SECTORS; K.frame(0, 0, 0, 0, -99);
  for (const [r0, r1, dark] of RINGS) {
    const mid = (r0 + r1) / 2, L = wide * mid, deep = (u) => reach(turn, a0 + u / mid, r1) - r0, M = (u, v, k) => { const a = a0 + u / mid, x = turn.x + cos(a) * (r0 + v), z = turn.z + sin(a) * (r0 + v); return [x, H(x, z) + k - .025, z]; };
    laidStones(K.a, K.b, L, () => .01, deep, M, dark ? { w: .5, h: r1 - r0, colors: DARK, bulge: .04, joint: .018, vary: .12, rough: .15, bev: .02, chop: .06, flat: 1 } : { w: .84, h: .6, colors, bulge: .045, joint: .02, vary: .14, rough: .7, bev: .02, chop: .08, flat: 1 });
    const n = ceil(L / 1.2); for (const [k, h, color] of [[K.a, .012, [.38, .33, .26]], [K.b, .012, [.38, .33, .26]], [K.c, .05, dark ? DARK[0] : colors[1]]]) for (let i = 0; i < n; i++) { const a = (L * i) / n, b = (L * (i + 1)) / n; k.poly('grit', [M(a, 0, h), M(b, 0, h), M(b, deep(b), h), M(a, deep(a), h)], [[a, r0], [b, r0], [b, r1], [a, r1]], color, [1]); }
  }
  K.frame(0, 0, 0, 0, 0);
}
/** A place on the rim, r metres from the middle, with the yaw that looks outwards. */
const rim = (turn, a, r) => ({ x: turn.x + cos(a) * r, z: turn.z + sin(a) * r, yaw: atan2(-cos(a), -sin(a)) });
const stand = (K, turn, a, r, inwards = false) => { const { x, z, yaw } = rim(turn, a, r); K.frame(x, turn.y, z, yaw + (inwards ? PI : 0), 0); return K.s; };
/** Eight hewn stones in a ring, its outside r metres from the middle, from y up by h. */
export function ringOf(g, n, r, y, h, deep, color) { for (let i = 0; i < n; i++) { const a = ((i + .5) / n) * 2 * PI, l = 2 * r * Math.tan(PI / n); g.stone(cos(a) * (r - deep / 2), y + h / 2, sin(a) * (r - deep / 2), l - .012, h, deep, PI / 2 - a, { color: g.tone(color, .1), jit: .015, flat: true, round: .08 }); } }
/** A rail to lean bicycles on. */
function rack(g) { for (const e of [-1.1, 1.1]) { g.log([e, -.3, 0], [e, .92, 0], .06, .052, 8, { color: C.drift, irr: .08 }); g.post(e, 0, .07, -.3, .9); } g.log([-1.4, .88, 0], [1.4, .88, 0], .045, .04, 8, { color: C.drift, irr: .06 }); }

/** The old plane tree of the port, for its area's layout. */
export const PORT_TREE = Object.freeze({ v: PLANE, x: PORT.x, z: PORT.z, s: 1.3, yaw: 1.1 });
function treeSeat(K) {
  const g = K.s, R = 2.5; K.frame(PORT.x, PORT.y, PORT.z, .2, 0);
  ringOf(g, 14, R + .3, -.35, .47, .9, HEWN); ringOf(g, 14, R, .1, .4, .5, C.sand); g.lathe(0, .3, 0, [[R - .4, 0], [1.2, .1], [0, .16]], [.26, .20, .14], { seg: 18, aux: LIN }); g.post(0, 0, R, -.3, .5);
  for (let i = 0; i < 14; i += 2) { const a = ((i + .5) / 14) * 2 * PI; g.seat(cos(a) * (R - .2), .5, sin(a) * (R - .2), -a - PI / 2, 'bench'); }
  for (const [a, k] of [[.5, 1.1], [2.1, 1.25], [3.6, 1.05], [5.2, 1.2]]) pot(g, cos(a) * 1.65, .36, sin(a) * 1.65, k); K.frame(0, 0, 0, 0, 0);
}
function portRim(K) {
  for (const a of [-1.45, -2.5, 1.7, 3]) lampPost(stand(K, PORT, a, 10.1), 0, 0, 0, 1.6, 3);
  for (const [a, col] of [[2.05, C.sea], [2.65, C.green]]) bench(stand(K, PORT, a, 10, true), 0, 0, 0, 0, { col, w: 1.9 });
  rack(stand(K, PORT, -2.95, 10.1)); for (const a of [1.85, 2.35]) pot(stand(K, PORT, a, 10.2), 0, 0, 0, 1.3); K.frame(0, 0, 0, 0, 0);
}

/** Three steps, a pillar of hewn blocks and an old wheel: who has come up here has done it. */
function summitPillar(K) {
  const g = K.s, STEPS = [[2.7, .24], [2.05, .46], [1.45, .68]]; K.frame(SUMMIT.x, SUMMIT.y, SUMMIT.z, atan2(SUMMIT.dx, SUMMIT.dz), 0); // its front looks at who arrives
  for (const [r, top] of STEPS) { ringOf(g, 8, r, top - .5, .5, .8, HEWN); g.post(0, 0, r, -.4, top); }
  let y = .66; for (let i = 0; i < 9; i++) { const w = 1.16 - i * .062, h = .4; g.stone(0, y + h / 2, 0, w, h - .012, w, 0, { color: g.tone(i % 3 ? HEWN : C.sand, .1), jit: .012, flat: true, round: .05, vary: .12 }); y += h; }
  g.stone(0, y + .06, 0, .86, .14, .86, 0, { color: C.lime, jit: .012, flat: true, round: .08 }); g.box(0, y / 2, 0, .5, y / 2 + .1, .5); y += .12;
  const iron = { ch: 'misc', color: C.iron, aux: FE, irr: 0 }, R = .5, m = y + .16 + R; g.log([0, y - .1, 0], [0, m, 0], .035, .03, 7, iron); g.ring(0, m, 0, R, .032, 'z', C.rust, { n: 28, m: 6, aux: FE }); g.ring(0, m, 0, .05, .035, 'z', C.iron, { n: 10, m: 5, aux: FE });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI; g.log([cos(a) * .05, m + sin(a) * .05, 0], [cos(a) * R, m + sin(a) * R, 0], .007, .007, 4, { ...iron, caps: false }); }
  g.beam([-.72, 2.28, -.53], [.72, 2.28, -.53], .05, .36, { color: [.66, .58, .44], vary: .06, chamfer: .01 }); g.picture('Summit', [.68, 2.13, -.56], [-1.36, 0, 0], [0, .3, 0]); K.frame(0, 0, 0, 0, 0);
}
function summitRim(K, ctx) {
  const H = (x, z) => ctx.heightfield.heightAt(x, z), R = SUMMIT.r + 1.3, [a0, a1] = [.3, 1.95], L = (a1 - a0) * R; K.frame(0, 0, 0, 0, -99);
  fieldWall(K, (s) => { const { x, z, yaw } = rim(SUMMIT, a0 + s / R, R); return [x, z, yaw]; }, L, (s) => SUMMIT.y + .6 + .05 * sin(s * 1.4) - .25 * (1 - min(1, max(0, min(s, L - s)) / 1.4)), (x, z) => min(SUMMIT.y, H(x, z)), { th: .5, colors: [...GREY, WALLS[1], WALLS[4]] });
  for (const a of [.75, 1.45]) bench(stand(K, SUMMIT, a, 10.3), 0, 0, 0, 0, { col: C.drift, back: false, w: 1.8 }); rack(stand(K, SUMMIT, -.5, 10.2)); K.frame(0, 0, 0, 0, 0);
}
const paving = (turn, seed, colors) => Array.from({ length: SECTORS }, (_, i) => [`round-flags-${i}`, seed + i * 7, flags, turn, i, colors]);
export const PORT_ROUND = [...paving(PORT, 2701, WARM), ['round-tree', 2731, treeSeat], ['round-rim', 2741, portRim]];
export const SUMMIT_ROUND = [...paving(SUMMIT, 2751, GREY), ['round-pillar', 2781, summitPillar], ['round-rim', 2791, summitRim]];
