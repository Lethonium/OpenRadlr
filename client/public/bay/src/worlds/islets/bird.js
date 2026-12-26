// Bird Island: a landing of boards in its cove, a footpath, and on the top a hide from where one watches the gulls without scaring them.
import { smoothstep } from '../../core/noise.js';
import { bench, C, FE, WALLS } from '../bay/buildings-kit.js';
import { planks } from '../bay/buildings-parts.js';
import { along, lineDist } from '../beach/shore.js';
import { BIRD_PATH, HAUNTS, HIDE, LANDING, PERCHES } from './plan.js';

function landing(K) {
  const { x, y, half, from, to } = LANDING, L = to - from, g = K.s, r = g.r, o = { color: C.drift, vary: .22, irr: .07 }; K.frame(x, y, from, Math.PI, -99); // its -z runs out over the water
  planks(g, .2, -L, half, 0); for (const e of [-half + .18, half - .18]) g.beam([e, -.14, .1], [e, -.14, -L + .05], .11, .17, { color: C.oak, vary: .15 }); g.box(0, -.1, -L / 2 + .1, half, .1, L / 2 + .1);
  for (let i = 0; i < 5; i++) { const v = -1.4 - i * 2.7, foot = (e) => Math.min(-.5, K.H(e, v)) - .5; g.beam([-half - .12, -.28, v], [half + .12, -.28, v], .13, .13, { color: C.oak, vary: .15 }); for (const e of [-1, 1]) { const u = e * (half + .02), top = i % 2 || e < 0 ? .12 + .1 * r() : .82 + .1 * r(); g.log([u, foot(u), v], [u + (r() - .5) * .06, top, v + (r() - .5) * .06], .085, .072, 9, o); g.post(u, v, .09, foot(u), top); if (top > .5) for (let k = 0; k < 4; k++) g.ring(u, top - .3 + k * .034, v, .088, .017, 'y', C.rope, { n: 12, m: 5 }); } }
  for (const e of [-.24, .24]) g.log([half + .1, -2.1, -L + 1.6 + e], [half + .1, .75, -L + 1.6 + e], .03, .028, 7, { color: C.pine, vary: .15 }); for (let i = 0; i < 8; i++) g.log([half + .1, -1.9 + i * .3, -L + 1.34], [half + .1, -1.9 + i * .3, -L + 1.86], .021, .021, 6, { color: C.pine, vary: .15 }); // a ladder for swimmers
  // stones that lead up from it
  for (let i = 0; i < 5; i++) { const v = .55 + i * .62, u = (r() - .5) * .3; g.stone(u, K.H(u, v) - .04, v, 1.05 + .3 * r(), .2, .5, (r() - .5) * .3, { color: WALLS[(r() * 3) | 0], jit: .07, flat: true, round: .14 }); }
  K.frame(0, 0, 0, 0, 0);
}

/** Of weathered boards on stone feet: a slit for the eyes all along its front, open behind, a bench inside. */
function hide(K) {
  const { x, y, z, yaw, w, l } = HIDE, g = K.s, r = g.r, W = w / 2, D = l / 2, front = 2.28, back = 1.98, F = .12, wood = () => ({ color: g.tone(r() < .2 ? C.pine : C.bleach, .2), vary: .2, chamfer: .006 }); K.frame(x, y, z, yaw, 0);
  for (const [a, b] of [[-W, -D], [W, -D], [-W, D], [W, D]]) { g.stone(a, -.12, b, .42, .4, .42, r() * 3, { color: WALLS[(r() * 3) | 0], jit: .07, round: .14 }); g.beam([a, .05, b], [a, b < 0 ? front : back, b], .1, .1, { color: C.drift, vary: .15, chamfer: .01 }); }
  planks(g, D, -D, W, F); g.box(0, F - .1, 0, W, .1, D);
  const lap = (A, B, lo, hi) => { for (let h = lo; h < hi - .03; h += .155) { const j = () => (r() - .5) * .03; g.beam([A[0], h + .08, A[1]], [B[0], h + .08 + j() * .4, B[1]], .024, .168, wood()); } };
  lap([-W - .02, -D - .06], [W + .02, -D - .06], .06, .72); lap([-W - .02, -D - .06], [W + .02, -D - .06], 1.6, front - .1); g.beam([-W, .76, -D - .12], [W, .76, -D - .12], .22, .035, { color: C.pine, vary: .12 }); // the sill, for elbows and glasses
  for (const e of [-1, 1]) lap([e * (W + .06), -D], [e * (W + .06), D], .06, back - .05); lap([-W, D + .06], [.55, D + .06], .06, back - .1);
  for (let u = -W - .3; u < W + .28; u += .2) g.beam([u + .1, front + .1, -D - .38], [u + .1, back + .06, D + .3], .192, .03, wood()); for (const b of [-D, 0, D]) g.beam([-W - .28, front + .03 - ((b + D) / l) * .3, b], [W + .28, front + .03 - ((b + D) / l) * .3, b], .08, .09, { color: C.oak }); for (const b of [-.8, .5]) g.beam([-W - .3, front + .135 - ((b + D) / l) * .3, b], [W + .3, front + .135 - ((b + D) / l) * .3, b], .06, .03, { color: C.drift });
  bench(g, 0, F, .02, 0, { w: 2.5, stone: false, back: false, seats: [-.7, .1, .8] });
  g.box(0, .4, -D - .06, W, .38, .06); g.box(0, 1.95, -D - .06, W, .34, .06); for (const e of [-1, 1]) g.box(e * (W + .06), 1, 0, .06, 1, D); g.box((-W + .55) / 2, 1, D + .06, (W + .55) / 2, 1, .06); g.box(0, 2.28, 0, W + .3, .06, D + .3);
  // a hook with a lamp nobody lights, a pail
  g.lathe(W - .35, F, D - .3, [[0, .01], [.12, 0], [.15, .24], [.14, .25], [.11, .03], [0, .03]], C.iron, { seg: 12, aux: FE }); K.frame(0, 0, 0, 0, 0);
}

export const BIRD_SITES = [['bird-landing', 7101, landing], ['bird-hide', 7111, hide]];
const { sin, cos } = Math, out = (u) => ({ x: HIDE.x - sin(HIDE.yaw) * u, z: HIDE.z - cos(HIDE.yaw) * u });
export const BIRD_FREE = [{ ...out(0), r: 3.4 }, { ...out(5), r: 4 }, { ...out(11), r: 4.5, grass: true }, ...along(BIRD_PATH, 1.5), { x: LANDING.x, z: LANDING.from + 1, r: 3 }, ...PERCHES.map(([x, z]) => ({ x, z, r: 1.6, grass: true }))];
export const BIRD_PLACES = [{ id: 'bird-hide', ...out(-4.5), yaw: HIDE.yaw }];
/** How bare feet have made the ground: a narrow line, and the place in front of the hide's door. */
export const birdTrod = (x, z) => Math.max(.9 * smoothstep(1.6, .35, lineDist(BIRD_PATH, x, z)), .75 * smoothstep(3.2, 1.6, Math.hypot(x - out(-1.5).x, z - out(-1.5).z)));
export const BIRD_BLOCKS = [{ x: HIDE.x, z: HIDE.z, y: HIDE.y, yaw: HIDE.yaw, w: HIDE.w, l: HIDE.l, h: 2.2, color: [.42, .34, .25] }];
/** The gulls: some sit on the slope, the others are in the air, and now and then they change places. */
export const birdLife = (ctx, ground, parts) => parts.life?.colony(ground, { gulls: 54, seated: 32, haunts: HAUNTS, perches: PERCHES });
