// The charcoal burners' clearing near the neck of Forest Island: one stack of wood that smoulders under earth, one half built, cordwood, and the
// round hut of branches they sleep in; and the old lime kiln on the south coast.
import { lerp, makeNoise, rng, smoothstep } from '../../core/noise.js';
import { barrel, basket, voussoirs } from '../bay/buildings-parts.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { C, foliage, laidStones, LIN, WALLS } from '../bay/buildings-kit.js';
import { skin, stump } from './plants.js';
import { CLEARING, KILN } from './plan.js';

const BARK = [.21, .17, .13], CUT = [.42, .3, .18], COAL = [.022, .02, .019], EARTH = [.105, .078, .055];
const N = makeNoise(557), SOIL = [.235, .15, .088];
/** In the clearing's own measures: along the way, away from it. */
const SMOKING = [-5.3, 1.6], BUILT = [4.4, 2.2], HUT = [-.2, 4.6];
/** Where the smoke rises (life.js). */
export const SMOKE = (() => { const [x, z] = CLEARING.at(...SMOKING); return Object.freeze({ x, y: CLEARING.y + 2.25, z }); })();
/** 0...1 how black the ground is of coal and ash. */
export const burnt = (x, z) => Math.max(...[[SMOKING, 4.2], [BUILT, 3.4], [[.4, .6], 3]].map(([[u, v], R]) => { const [a, b] = CLEARING.at(u, v); return smoothstep(R, R * .45, Math.hypot(x - a, z - b)); }));

const billet = (g, p, q, r, o = {}) => { g.log(p, q, r, r * .93, 7, { color: g.r() < .3 ? [.27, .22, .17] : BARK, vary: .2, irr: .1, ...o }); };
/** Cordwood between two posts: the sawn ends look at both sides. */
function cordwood(g, x, z, yaw, w, h) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, y, v) => [x + c * u + s * v, y, z - s * u + c * v]; for (let y = .09, row = 0; y < h; y += .165, row++) for (let u = -w / 2 + (row & 1 ? .1 : .02); u < w / 2; u += .19) { const r = .078 + .022 * g.r(), e = .03 * g.r(); g.log(P(u, y, -.5 + e), P(u + .02 * (g.r() - .5), y, .5 + e), r, r, 6, { color: g.r() < .35 ? CUT : BARK, vary: .22, irr: .12 }); }
  for (const e of [-1, 1]) for (const v of [-.3, .3]) g.log(P(e * (w / 2 + .12), -.3, v), P(e * (w / 2 + .17), h + .25, v), .045, .035, 6, { color: BARK }); g.box(x, h / 2, z, w / 2 + .1, h / 2, .5, yaw);
}
/** A dome of earth and turf over the wood, with smoke holes, and poles that hold the turf. */
function smoking(K, u, v) {
  const { s: g, a } = K, r = rng(77), n = 30, m = 9, R = 2.45, H = 2.2, P = (i, j) => { const t = (i / n) * 6.283, q = j / m, w = 1 + .05 * Math.sin(t * 3 + 1) + .03 * Math.sin(t * 7 + q * 5), rad = R * Math.cos(q * 1.42) ** .62 * w; return [u + Math.cos(t) * rad, -.15 + H * Math.sin(q * 1.571) ** .85, v + Math.sin(t) * rad]; };
  const tone = (i, j) => { const p = P(i, j), w = N.fbm(p[0] * 1.3, p[2] * 1.3 + p[1] * 2, 3), top = smoothstep(.72, .95, j / m + .12 * w); return EARTH.map((c, e) => lerp(c * (1 + .5 * w), COAL[e] * 1.8, top)); }; for (const [k, a, b] of [[K.a, 1, 1], [K.b, 2, 1], [K.c, 3, 3]]) skin(k, 'earth', n / a, m / b, (i, j) => P((i * a) % n, j * b), (i, j) => tone((i * a) % n, j * b));
  for (let i = 0; i < 9; i++) { const t = (i / 9) * 6.283 + .2, c = Math.cos(t), s = Math.sin(t); billet(g, [u + c * (R + .5), -.1, v + s * (R + .5)], [u + c * (R * .72), 1.62, v + s * (R * .72)], .05); }
  for (let i = 0; i < 40; i++) { const t = r() * 6.283, q = .12 + .5 * r(), p = [u + Math.cos(t) * R * Math.cos(q * 1.42) ** .62, H * Math.sin(q * 1.571) ** .85 - .16, v + Math.sin(t) * R * Math.cos(q * 1.42) ** .62]; foliage(a, p[0], p[1], p[2], .2, .1, 7, .075, [.08, .1, .035]); }
  for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.283; g.stone(u + Math.cos(t) * (R + .14), .03, v + Math.sin(t) * (R + .14), .5, .3, .34, -t + 1.57, { color: WALLS[4], jit: .13, round: .24, vary: .25 }); }
  // the ladder of one trunk with steps cut into it
  billet(g, [u + 1.2, -.1, v - 2.75], [u + .35, 2.25, v - .85], .11); for (let i = 1; i < 7; i++) { const t = i / 7.5; g.beam([u + lerp(1.2, .35, t) - .2, lerp(0, 2.25, t) + .1, v + lerp(-2.75, -.85, t) - .05], [u + lerp(1.2, .35, t) + .2, lerp(0, 2.25, t) + .1, v + lerp(-2.75, -.85, t) - .05], .06, .05, { color: CUT }); }
  for (const [rad, y0, y1] of [[2.4, -.4, .9], [1.8, .9, 1.7], [1, 1.7, 2.1]]) g.post(u, v, rad, y0, y1);
}
/** The next one: billets that lean against each other around a middle pole, open at the front, so one sees how it is made. */
function halfBuilt(K, u, v) {
  const g = K.s; billet(g, [u, -.2, v], [u, 2.9, v], .06); for (const [ring, count, y, len] of [[.5, 11, 0, 1.15], [.85, 17, 0, 1.12], [1.2, 23, 0, 1.08], [1.52, 29, 0, 1], [.42, 9, 1.08, 1], [.75, 14, 1.04, .92]]) for (let i = 0; i < count; i++) { const t = (i / count) * 6.283 + ring * 3; if (ring > 1 && Math.abs(Math.atan2(Math.sin(t + 1.75), Math.cos(t + 1.75))) < (ring - .8) * 1.25) continue; const c = Math.cos(t), s = Math.sin(t), top = Math.max(.1, ring - .3); billet(g, [u + c * ring, y - .04, v + s * ring], [u + c * top, y + len * (.93 + .1 * g.r()), v + s * top], .068 + .024 * g.r()); }
  g.post(u, v, 1.35, -.3, 1.1); g.post(u, v, .7, 1.1, 2);
}
/** Branches in a cone on a ring of stones, covered with brushwood; the opening looks at the smouldering stack. */
function hut(K, u, v) {
  const { s: g, a, b, c } = K, r = rng(9), R = 1.75, H = 3.05, door = -1.75, gap = (t) => Math.abs(Math.atan2(Math.sin(t - door), Math.cos(t - door))) < .42;
  for (let i = 0; i < 26; i++) { const t = (i / 26) * 6.283; if (gap(t)) continue; for (let j = 0; j < 3; j++) g.stone(u + Math.cos(t + (j & 1) * .12) * (R + .12), .02 + j * .23, v + Math.sin(t + (j & 1) * .12) * (R + .12), .46, .25, .36, -t + 1.57, { color: WALLS[(r() * 8) | 0], jit: .1, round: .18, vary: .2 }); g.post(u + Math.cos(t) * (R + .1), v + Math.sin(t) * (R + .1), .24, -.4, 1.5); }
  const at = (t, y) => { const q = 1 - y / H; return [u + Math.cos(t) * R * q, y, v + Math.sin(t) * R * q]; };
  for (let i = 0; i < 28; i++) { const t = (i / 28) * 6.283; if (gap(t)) continue; const lean = .16 * (r() - .5); billet(g, at(t, .5), [u - Math.cos(t + lean) * .16, H + .3 * r(), v - Math.sin(t + lean) * .16], .042); }
  for (const t of [door - .46, door + .46]) billet(g, at(t, -.1), at(t * 1, 2.1), .055); billet(g, at(door - .5, 1.75), at(door + .5, 1.75), .05);
  for (const [k, n, size] of [[a, 1500, .13], [b, 380, .25], [c, 110, .46]]) for (let i = 0; i < n; i++) { const t = r() * 6.283, y = .45 + (H - .55) * (1 - Math.sqrt(1 - r() * .96)); if (gap(t) && y < 1.85) continue; const [x, h, z] = at(t, y), o = .07 + .1 * r(), X = x + Math.cos(t) * o, Z = z + Math.sin(t) * o, w = size * .3, l = size * (1 + r()), sd = .5 * (r() - .5), dry = r(), col = (dry < .6 ? [.2, .145, .085] : dry < .85 ? [.15, .12, .07] : [.1, .115, .045]).map((q) => q * (.7 + .6 * r())), T = [-Math.sin(t), 0, Math.cos(t)], D = [Math.cos(t) * .5 + T[0] * sd, -.86, Math.sin(t) * .5 + T[2] * sd], p = [[X - T[0] * w, h, Z - T[2] * w], [X + D[0] * l, h + D[1] * l, Z + D[2] * l], [X + T[0] * w, h, Z + T[2] * w]]; k.poly('misc', p, [[0, 0], [.5, 1], [1, 0]], col, LIN); k.poly('misc', [...p].reverse(), [[0, 0], [.5, 1], [1, 0]], col.map((q) => q * .6), LIN); }
  for (const k of [a, b, c]) { const n = 14; for (let i = 0; i < n; i++) { const t0 = (i / n) * 6.283, t1 = ((i + 1) / n) * 6.283; if (gap((t0 + t1) / 2)) continue; k.poly('misc', [at(t0, .4), [u, H, v], at(t1, .4)], [[0, 0], [.5, 1], [1, 0]], [.075, .055, .037], LIN); } }
  g.poly('misc', Array.from({ length: 12 }, (_, i) => { const t = (-i / 12) * 6.283; return [u + Math.cos(t) * R, .035, v + Math.sin(t) * R]; }), Array.from({ length: 12 }, () => [0, 0]), [.05, .038, .027], LIN); g.post(u, v, 1, 1.5, 2.6);
}
function clearing(K) {
  const g = K.s, P = CLEARING; K.frame(P.x, P.y, P.z, P.yaw, 0); smoking(K, ...SMOKING); halfBuilt(K, ...BUILT); hut(K, ...HUT);
  cordwood(g, 8.6, 1, 1.35, 3.2, 1.15); cordwood(g, 6.6, 5.4, .25, 2.6, .85); for (let i = 0; i < 9; i++) billet(g, [2 + g.r() * 1.6, .07 + .1 * (i > 5), -1.1 + g.r() * .9], [2.6 + g.r() * 1.5, .08 + .1 * (i > 5), -.6 + g.r() * .9], .075);
  // the work place: a chopping block, a rake and a shovel, baskets with coal, a water barrel
  g.log([1.1, -.1, 1.2], [1.1, .52, 1.2], .3, .28, 11, { color: BARK, irr: .06 }); g.post(1.1, 1.2, .3, -.1, .52); g.log([1.05, .5, 1.15], [1.5, 1.02, 1.3], .018, .016, 6, { color: C.pine }); g.beam([.98, .5, 1.1], [1.06, .64, 1.2], .05, .16, { ch: 'misc', color: C.iron, aux: [.4, .8, 0, 0] });
  for (const [x, z, k] of [[-1.9, -.2, 1.15], [-1.3, .25, 1], [-2.4, .5, 1.05]]) { basket(g, x, 0, z, k * 1.5); g.soft(x, .36 * k, z, .62 * k, .22, .62 * k, COAL, { nu: 9, nv: 5, e: 1, vary: .3 }); } barrel(g, 2.1, 0, 5.3, 1.15);
  for (const e of [0, 1]) { g.log([-2.6 + e * .22, 0, 3.4 + e * .1], [-2.05 + e * .2, 1.75, 3.9], .02, .018, 6, { color: C.pine }); } g.beam([-2.9, .03, 3.3], [-2.3, .03, 3.35], .05, .06, { color: C.pine }); for (let i = 0; i < 6; i++) g.log([-2.86 + i * .1, .02, 3.31], [-2.86 + i * .1, -.05, 3.2], .012, .01, 4, { color: C.pine });
  // ground that is black of coal and ash: darkest around the stacks, running out unevenly, with crumbs of coal at its edge
  const spots = [[SMOKING, 4.3], [BUILT, 3.2], [[.4, .4], 2.9]], dark = (u, v) => { let d = 0; for (const [[a, b], R] of spots) d = Math.max(d, 1 - Math.hypot(u - a, v - b) / R); return d <= 0 ? 0 : smoothstep(.06, .62, d + .34 * N.fbm(u * .75, v * .75, 4)); };
  const U0 = -10, V0 = -3.4, wide = 18.6, deep = 9.6, black = (u, v) => { const d = dark(u, v), w = 1 + .5 * N.fbm(u * 3.1, v * 3.1, 2); return SOIL.map((c, e) => lerp(c, COAL[e] * 1.5, d) * w); }; for (const [k, step] of [[K.a, .2], [K.b, .4], [K.c, .8]]) { const n = Math.round(wide / step), m = Math.round(deep / step), at = (i, j) => [U0 + i * step, V0 + j * step]; skin(k, 'earth', n, m, (i, j) => { const [u, v] = at(i, j), d = dark(u, v); return [u, -.03 + .05 * smoothstep(0, .2, d) + .012 * N.fbm(u * 2, v * 2, 2) * d, v]; }, (i, j) => black(...at(i, j)), (i, j) => dark(...at(i + .5, j + .5)) > .02); }
  for (let i = 0; i < 420; i++) { const [[a, b], R] = spots[i % 3], t = g.r() * 6.283, d = R * (.35 + .75 * g.r()), s = .03 + .07 * g.r() ** 2; K.a.stone(a + Math.cos(t) * d, .02, b + Math.sin(t) * d, s * 1.5, s, s, t, { color: COAL, jit: .2, round: .1 }); }
  stump(g, 9.4, 0, -2.6, .3, .42); stump(g, -9.2, 0, -1.2, .26, .5); K.frame(0, 0, 0, 0, 0);
}
function kiln(K, { heightfield: hf }) {
  const { s: g, a, b, c } = K, P = KILN, V = 5.5, R = 2.45, H = 4.05; K.frame(P.x, P.y, P.z, P.yaw, 0);
  // a round tower of rough stone that leans in a little; at its foot an arch, in which another, smaller one leads to the fire
  const rad = (y) => R * (1.07 - .032 * y), half = Math.PI * R;
  const open = (u) => { const w = Math.abs(u - half); return w < .95 ? 1.15 + Math.sqrt(Math.max(0, .95 ** 2 - w * w)) : -.4; };
  laidStones(a, b, 2 * half, open, (u) => H + .06 * Math.sin(u * 1.9), (u, y, k) => { const t = Math.PI + (u - half) / R, q = rad(y) + k; return [Math.sin(t) * q, y, V + Math.cos(t) * q]; }, { w: .46, h: .27, colors: [WALLS[0], WALLS[1], WALLS[6], WALLS[7], WALLS[5]], bulge: .08 });
  const n = 40; for (let i = 0; i < n; i++) { const u0 = (i / n) * 2 * half, u1 = ((i + 1) / n) * 2 * half, Q = (k) => [[u0, open(u0)], [u1, open(u1)], [u1, H], [u0, H]].map(([u, y]) => { const t = Math.PI + (u - half) / R, q = rad(y) + k; return [Math.sin(t) * q, y, V + Math.cos(t) * q]; }); for (const k of [a, b]) k.poly('misc', Q(-.03), [[0, 0], [1, 0], [1, 1], [0, 1]], [.1, .08, .06], LIN); c.poly('stone', Q(.03), [[u0, 0], [u1, 0], [u1, H], [u0, H]], [.5, .44, .36], [0]); }
  for (let i = 0; i < 22; i++) { const t = (i / 22) * 6.283; g.stone(Math.sin(t) * (rad(H) - .2), H + .02, V + Math.cos(t) * (rad(H) - .2), .68, .26, .62, t, { color: WALLS[i % 3 ? 7 : 1], jit: .07, round: .14, vary: .2 }); }
  g.poly('misc', Array.from({ length: 16 }, (_, i) => { const t = (-i / 16) * 6.283; return [Math.cos(t) * 2, H - .55, V + Math.sin(t) * 2]; }), Array.from({ length: 16 }, () => [0, 0]), [.2, .19, .17], LIN);
  const F = V - rad(1) + .1; K.occ(.5); g.reveal('stone', [.95, 0, F], [-1, 0, 0], { u0: 0, u1: 1.9, y0: 0, y1: 2.1, arch: .95 }, 1.25, [.4, .34, .27], { sill: false, back: false }); const W = F + 1.25; g.wall('stone', [.95, 0, W], [-1, 0, 0], 1.9, -.2, 2.1, [.33, .28, .22], { ops: [{ u0: .55, u1: 1.35, y0: 0, y1: .95, arch: .4 }] }); g.quad('misc', [.5, 0, W + .3], [-.5, 0, W + .3], [-.5, 1.1, W + .3], [.5, 1.1, W + .3], [.012, .01, .009], LIN); K.occ(1); voussoirs(g, [.95, 0, F - .12], [-1, 0, 0], { u0: 0, u1: 1.9, y0: 0, y1: 2.1, arch: .95 }, { w: .34, h: .08, color: WALLS[1] });
  for (let i = 0; i < 12; i++) { const t = (i / 12) * 6.283; if (Math.cos(t) < -.8) continue; g.post(Math.sin(t) * (R - .5), V + Math.cos(t) * (R - .5), .62, -.4, H); } g.box(0, 3.1, F + .7, .95, .95, .7); g.box(0, .8, W + .2, .95, 1, .15);
  // burnt lime and stone for the next fire, long grown over; a seat in front
  for (const [x, z, k, col] of [[-3.7, 2.6, 1.2, [.68, .66, .61]], [3.6, 3, 1, WALLS[4]]]) for (let i = 0; i < 26; i++) { const t = g.r() * 6.283, d = Math.sqrt(g.r()) * k, s = .2 + .22 * g.r(); g.stone(x + Math.cos(t) * d, .05 + (k - d) * .45 * g.r(), z + Math.sin(t) * d * .8, s, s * .75, s * .85, t, { color: col, jit: .16, round: .2, vary: .16 }); } g.box(-3.7, .1, 2.6, .8, .3, .6); g.box(3.6, .1, 3, .7, .3, .5);
  { const [x, z] = P.at(4.4, .9); K.frame(0, 0, 0, 0, -99); g.frame(x, hf.heightAt(x, z), z, P.yaw, 0); stoneSeat(g); } K.frame(0, 0, 0, 0, 0);
}
export const BURNER_FREE = [[CLEARING, [[0, 0, 7.2], [-6, 0, 6], [6.2, 0, 6], [0, -6.5, 3.2]]], [KILN, [[0, 1.5, 5], [0, 5, 3.4], [3.6, 1, 2.6], [-3.6, 1, 2.6]]]].flatMap(([p, list]) => list.map(([u, v, r]) => { const [x, z] = p.at(u, v); return { x, z, r }; }));
export const clearingSites = [['forest-clearing', 5501, clearing]], kilnSites = [['forest-kiln', 5511, kiln]];
