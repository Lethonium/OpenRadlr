// The port's stonework: the quay with its flags, the mole with its light, the slip, the hard in front of the boat sheds, and the ways down from the
// road. A stretch is built in a frame of its own: x along it, on the quay z inland from the edge, on the mole z out to the open sea.
import { TURNS } from '../../island/roads.js';
import { C, FE, fieldWall, laidStones, lampPost, LIN, WALLS } from '../bay/buildings-kit.js';
import { paving } from '../bay/buildings-parts.js';
import { cobbles } from '../village/lanes.js';
import { EDGE, LIGHT, MOLE, QUAY_Y as Y, RAMP, SHEDS, SLIP, STEPS } from './plan.js';

const PALE = [[.58, .51, .41], [.52, .46, .37], [.61, .55, .45], [.49, .44, .36], [.55, .48, .37]], BLOCKS = [C.conc, C.sand, WALLS[7], WALLS[1]], WET = [.36, .33, .28], DEEP = -7, [CIRCLE] = TURNS;
/** The frame of a stretch from a to b at height y; returns its length. */
function stretch(K, [x0, z0], [x1, z1], y = 0) { K.frame(x0, y, z0, Math.atan2(z0 - z1, x1 - x0), -99); return Math.hypot(x1 - x0, z1 - z0); }
const leave = (K) => K.frame(0, 0, 0, 0, 0);

/** The face of a quay wall over the water along x from u0 to u1 at z, looking to -z (n = -1) or to +z: coping, courses of blocks, rubble below. */
function face(g, u0, u1, z, n) {
  const r = g.r, along = (each) => { let q = u0; while (q < u1 - .05) { let l = each(); if (u1 - q - l < .4) l = u1 - q; stone(q + l / 2, l); q += l; } }; let stone;
  stone = (x, l) => g.stone(x, Y - .15 + (r() - .5) * .012, z - n * .27, l - .014, .34, .58, 0, { color: r() < .3 ? C.lime : C.conc, jit: .035, flat: true, round: .11, vary: .14 }); along(() => .85 + .6 * r());
  for (let y = Y - .32; y > -.6;) { const h = .34 + .1 * r(); stone = (x, l) => g.stone(x, y - h / 2, z - n * .23, l - .016, h - .014, .5, 0, { color: BLOCKS[(r() * 4) | 0], jit: .05, round: .12, vary: .18 }); along(() => .7 + .75 * r()); y -= h; }
  if (n < 0) g.wall('stone', [u1, 0, z + .1], [-1, 0, 0], u1 - u0, DEEP, Y - .4, WET); else g.wall('stone', [u0, 0, z - .1], [1, 0, 0], u1 - u0, DEEP, Y - .4, WET);
}
/** An iron bollard, sometimes with a rope laid around it. */
function bollard(g, x, z) { g.lathe(x, Y - .02, z, [[.17, 0], [.17, .03], [.11, .06], [.095, .22], [.13, .29], [.185, .33], [.18, .38], [.10, .42], [0, .43]], C.iron, { seg: 12, aux: [.55, .7, 0, 0] }); g.post(x, z, .15, Y, Y + .42); if (g.r() < .7) for (const h of [.12, .16]) g.ring(x, Y + h, z, .125, .02, 'y', C.rope, { n: 12, m: 5, aux: LIN }); }
function ladder(g, x, z) { const o = { ch: 'misc', color: C.rust, aux: FE, irr: 0 }; for (const e of [-.22, .22]) { g.log([x + e, -1.7, z - .1], [x + e, Y + .5, z - .1], .022, .022, 7, o); g.log([x + e, Y + .5, z - .1], [x + e, Y + .5, z + .35], .022, .022, 7, o); g.log([x + e, Y + .5, z + .35], [x + e, Y - .02, z + .35], .022, .022, 7, o); } for (let i = 0; i < 8; i++) g.log([x - .22, Y - .12 - i * .3, z - .1], [x + .22, Y - .12 - i * .3, z - .1], .018, .018, 6, o); }

/** How far inland the flags reach on each stretch of the quay. */
const REACH = [11.1, 13.3, 12.3, 0];
const turn = (i) => { const [a, b, c] = [EDGE[i - 1], EDGE[i], EDGE[i + 1]]; return a && c ? Math.tan((Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])) / 2) : 0; };
/** A stretch of the quay's wall. */
export function quayWall(K, ctx, i) {
  const g = K.s, L = stretch(K, EDGE[i], EDGE[i + 1]); face(g, 0, L, 0, -1); g.box(L / 2, (Y + DEEP) / 2, 1, L / 2, (Y - DEEP) / 2, 1);
  if (i < 3) { for (let u = 2.4; u < L - 1; u += 4.6) bollard(g, u, .5); ladder(g, L * .55, 0); for (let u = 1.2; u < L; u += 1.9 + .5 * g.r()) { const R = .24, y = Y - .52, x = u; g.ring(x, y, -.12, R, .085, 'z', C.rubber, { n: 14, m: 7, squash: 1.1 }); for (const e of [-.05, .05]) g.log([x + e, y + R, -.12], [x + e * 2, Y, .06], .014, .014, 5, { ch: 'misc', color: C.rope, aux: LIN, caps: false, irr: 0 }); } }
  leave(K);
}
/** The flags of a stretch from u0 to u1 (shares of its length), cut to a mitre where it meets the next one. */
export function quayFlags(K, ctx, i, u0, u1) {
  const L = stretch(K, EDGE[i], EDGE[i + 1]), from = u0 * L, l = (u1 - u0) * L, [s, e] = [turn(i), turn(i + 1)], deep = (u) => { const at = from + l - u; return Math.max(.7, Math.min(REACH[i], s > 0 ? at / s : 99, e > 0 ? (L - at) / e : 99)); }, M = (u, v, k) => [from + l - u, Y + k - .03, v];
  laidStones(K.a, K.b, l, () => .52, deep, M, { w: 1.05, h: .74, colors: PALE, bulge: .045, joint: .02, vary: .15, rough: .7, bev: .02, chop: .1, flat: 1 });
  const n = Math.ceil(l / 2.5); for (const [k, h, col] of [[K.a, .012, [.38, .33, .26]], [K.b, .012, [.38, .33, .26]], [K.c, .05, [.54, .48, .39]]]) for (let q = 0; q < n; q++) { const a = (l * q) / n, b = (l * (q + 1)) / n, [da, db] = [deep(a), deep(b)]; k.poly('grit', [M(a, .5, h), M(b, .5, h), M(b, db, h), M(a, da, h)], [[a, 0], [b, 0], [b, db], [a, da]], col, [1]); }
  leave(K);
}
/** A stretch of the mole: flags between a quay wall inside and a parapet towards the open sea, with boulders thrown against its foot. */
export function moleStretch(K, ctx, i) {
  const { s: g } = K, r = g.r, W = MOLE.half, y = i * .008, last = i === MOLE.line.length - 2, L = stretch(K, MOLE.line[i], MOLE.line[i + 1]) + (last ? 1.6 : .4), from = i ? -.4 : 2.2;
  face(g, from, L, -W, -1); paving(g, from, L, -W + .55, W - .65, Y + y, { size: 1.5, row: 1.1, color: C.sand }); g.box((from + L) / 2, (Y + DEEP) / 2, 0, (L - from) / 2, (Y - DEEP) / 2, W);
  if (last) { for (let q = -W; q < W - .05;) { let l = .8 + .4 * r(); if (W - q - l < .4) l = W - q; g.stone(L - .27, Y - .15, q + l / 2, .58, .34, l - .014, 0, { color: C.conc, jit: .035, flat: true, round: .11, vary: .14 }); g.stone(L - .23, Y - .5, q + l / 2, .5, .36, l - .02, 0, { color: C.sand, jit: .05, round: .12 }); g.stone(L - .23, Y - .9, q + l / 2, .5, .4, l - .02, 0, { color: WALLS[7], jit: .05, round: .12 }); g.stone(L - .23, Y - 1.32, q + l / 2, .5, .42, l - .02, 0, { color: C.conc, jit: .05, round: .12 }); q += l; } g.wall('stone', [L - .1, 0, W], [0, 0, -1], 2 * W, DEEP, Y - .4, WET); }
  // the parapet: two courses of large blocks and a coping
  const end = last ? L - 4.2 : L, z = W - .34; for (const [h, y0, d, col] of [[.5, Y - .03, .62, C.sand], [.42, Y + .47, .56, C.conc], [.14, Y + .89, .74, C.lime]]) for (let q = from; q < end - .05;) { let l = .9 + .7 * r(); if (end - q - l < .5) l = end - q; g.stone(q + l / 2, y0 + h / 2, z, l - .014, h - .01, d, 0, { color: g.tone(col, .1), jit: .03, flat: true, round: .1, vary: .16 }); q += l; } g.box((from + end) / 2, Y + .5, z, (end - from) / 2, .53, .34);
  g.wall('stone', [from, 0, W], [1, 0, 0], L - from, DEEP, Y, WET);
  for (const [out, top, size] of [[.55, .35, 1.25], [1.6, -.15, 1.45], [2.7, -.85, 1.6]]) for (let q = from - .3; q < L + .4; q += size * (.72 + .3 * r())) { const h = size * (.7 + .3 * r()); g.stone(q, top - h / 2 + .3 * r(), W + out + .3 * (r() - .5), size * (.8 + .4 * r()), h, size * (.8 + .4 * r()), r() * 6.3, { color: g.tone([C.sand, WALLS[7], [.5, .45, .38]][(r() * 3) | 0], .14), jit: .16, round: .22, vary: .2 }); }
  g.box((from + L) / 2, -3.2, W + 1.1, (L - from) / 2, 3.3, 1.2);
  for (let q = from + 4; q < L - 3; q += 6.5) bollard(g, q, -W + .5); if (i === 1) { ladder(g, L * .5, -W); lampPost(g, 3, Y, W - 1.05, 1.4); lampPost(g, L - 4, Y, W - 1.05, 1.4); } if (!i) lampPost(g, 13, Y, W - 1.05, 1.4);
  leave(K);
}
/** The harbour light: a small white tower with a green band and a gallery. */
export function light(K) {
  const g = K.s, H = LIGHT.h; K.frame(LIGHT.x, Y, LIGHT.z, .6, -99); const W = [.78, .76, .70], G = [.07, .24, .14];
  for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * 6.2832; g.stone(Math.cos(a) * .72, .16, Math.sin(a) * .72, .66, .36, .42, Math.PI / 2 - a, { color: C.sand, jit: .02, flat: true, round: .1 }); }
  g.lathe(0, .3, 0, [[.62, 0], [.6, .1], [.5, .3], [.46, 1.2], [.445, 1.21], [.42, 2.0], [.415, 2.01], [.385, H - 1.55], [.5, H - 1.45], [.62, H - 1.38], [.62, H - 1.28], [0, H - 1.28]], W, { seg: 18, aux: [.75, 0, 0, 0], vary: .05, band: (i, j, c) => (j === 5 || j === 6 ? G : c) });
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832, P = [Math.cos(a) * .57, H - .98, Math.sin(a) * .57]; g.log(P, [P[0], H - .5, P[2]], .011, .011, 5, { ch: 'misc', color: C.iron, aux: FE, irr: 0 }); } g.ring(0, H - .5, 0, .57, .014, 'y', C.iron, { n: 20, m: 5, aux: FE });
  g.lathe(0, H - .98, 0, [[.24, 0], [.24, .12], [.2, .14], [0, .14]], G, { seg: 12, aux: [.5, 0, 0, 0] }); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; g.log([Math.cos(a) * .2, H - .85, Math.sin(a) * .2], [Math.cos(a) * .2, H - .28, Math.sin(a) * .2], .013, .013, 5, { ch: 'misc', color: G, aux: FE, irr: 0 }); } g.lathe(0, H - .3, 0, [[.27, 0], [.27, .04], [.14, .2], [.05, .26], [.04, .36], [0, .38]], G, { seg: 12, aux: [.5, 0, 0, 0] });
  g.lantern(0, H - .74, 0, 1.15, 2); g.beam([-.2, .45, -.545], [-.2, 1.5, -.5], .02, .05, { color: G }); g.beam([0, .42, -.56], [0, 1.62, -.475], .46, .05, { color: G, up: [0, 0, 1], chamfer: .01 }); g.post(0, 0, .62, 0, H); leave(K);
}

/** Cobbles down into the water, with greased logs across for the keels, and the winch at the head. */
export function slip(K, { heightfield: hf }) {
  const g = K.s, [A, B] = SLIP.line, L = stretch(K, A, B), W = SLIP.w / 2, H = (u, v) => { const [x, , z] = g.world(u, 0, v); return hf.heightAt(x, z); }, M = (u, v, k) => [u, H(u, W - v) + k - .03, W - v];
  laidStones(K.a, K.b, L - 1, () => .1, () => 2 * W - .1, M, { w: .46, h: .32, colors: PALE, bulge: .06, joint: .025, vary: .2, bev: .04, chop: .2, flat: 1 });
  const n = Math.ceil(L / 1.5); for (const [k, h, col] of [[K.a, .016, WET], [K.b, .016, WET], [K.c, .05, [.46, .41, .33]]]) for (let j = 0; j < n; j++) { const p = ((L - 1) * j) / n, q = ((L - 1) * (j + 1)) / n; k.poly('grit', [M(p, 0, h), M(q, 0, h), M(q, 2 * W, h), M(p, 2 * W, h)], [[p, 0], [q, 0], [q, 5], [p, 5]], col, [1]); }
  for (let u = 1.6; u < L - 3; u += 1.25) g.log([u, H(u, -1.5) + .06, -1.5 + .1 * g.r()], [u, H(u, 1.5) + .06, 1.5 + .1 * g.r()], .075, .07, 8, { color: C.oak, vary: .3, irr: .1 });
  { const u = -.6, y = H(u, 0); for (const e of [-.55, .55]) { g.beam([u - .5, y - .1, e], [u, y + .95, e], .12, .12, { color: C.oak }); g.beam([u + .5, y - .1, e], [u, y + .95, e], .12, .12, { color: C.oak }); } g.log([u, y + .85, -.8], [u, y + .85, .8], .12, .12, 12, { color: C.drift, irr: .05 }); for (let i = 0; i < 9; i++) g.ring(u, y + .85, -.32 + i * .08, .14, .02, 'z', C.rope, { n: 12, m: 5, aux: LIN }); for (const a of [0, 1.57]) g.log([u - Math.cos(a) * .7, y + .85 - Math.sin(a) * .7, .92], [u + Math.cos(a) * .7, y + .85 + Math.sin(a) * .7, .92], .03, .03, 7, { color: C.pine }); g.box(u, y + .5, 0, .35, .6, .85); }
  leave(K);
}
/** The hard: slabs from the boat sheds' doors down into the water. */
export function hard(K, { heightfield: hf }) {
  const g = K.s, W = SHEDS.w + .6; K.frame(SHEDS.x, 0, SHEDS.z, SHEDS.yaw, -99); const z0 = -SHEDS.l / 2, H = (x, z) => { const [X, , Z] = g.world(x, 0, z); return hf.heightAt(X, Z); }, M = (u, v, k) => [u - W / 2, H(u - W / 2, z0 - v) + k - .03, z0 - v];
  laidStones(K.a, K.b, W, () => .02, () => 9.2, M, { w: .8, h: .56, colors: PALE, bulge: .05, joint: .022, vary: .18, rough: .7, bev: .025, chop: .12, flat: 1 });
  const n = 12, m = 7; for (const [k, h, col] of [[K.a, .012, WET], [K.b, .012, WET], [K.c, .05, [.50, .45, .36]]]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = (W * i) / n, b = (W * (i + 1)) / n, c = (9.2 * j) / m, d = (9.2 * (j + 1)) / m; k.poly('grit', [M(a, c, h), M(b, c, h), M(b, d, h), M(a, d, h)], [[a, c], [b, c], [b, d], [a, d]], col, [1]); }
  leave(K);
}
/** The cobbled ramp and the flight of steps from the circle, with walls where it falls away beside them. */
export function waysDown(K, ctx) {
  const H = (x, z) => ctx.heightfield.heightAt(x, z), R = CIRCLE.r + 1.7; cobbles(K, ctx, RAMP.line, RAMP.w, { steps: false }); cobbles(K, ctx, STEPS.line, STEPS.w); K.frame(0, 0, 0, 0, -99);
  for (const [a0, a1] of [[-.66, -.12], [.3, 1.35]]) fieldWall(K, (s) => { const a = a0 + s / R; return [CIRCLE.x + Math.cos(a) * R, CIRCLE.z + Math.sin(a) * R, Math.atan2(-Math.cos(a), -Math.sin(a))]; }, (a1 - a0) * R, () => CIRCLE.y + .62, H, { th: .46 });
  { const [a, b] = RAMP.line, l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, off = RAMP.w / 2 + .45, yaw = Math.atan2(-dz, dx), at = (u) => [a[0] + dx * u - dz * off, a[1] + dz * u + dx * off]; fieldWall(K, (s) => [...at(3 + s), yaw], l - 6, (s) => { const [x, z] = [a[0] + dx * (3 + s), a[1] + dz * (3 + s)]; return H(x, z) + .5; }, H, { th: .42 }); }
  leave(K);
}
const flags = (i, n) => Array.from({ length: n }, (_, k) => [`quay-flags-${i}-${k}`, 2441 + i * 20 + k * 3, quayFlags, i, k / n, (k + 1) / n]);
export const QUAY_SITES = [...[0, 1, 2, 3].map((i) => [`quay-${i}`, 2401 + i * 7, quayWall, i]), ...flags(0, 2), ...flags(1, 3), ...flags(2, 2), ...[0, 1, 2].map((i) => [`mole-${i}`, 2511 + i * 7, moleStretch, i]), ['harbour-light', 2541, light], ['slip', 2551, slip], ['hard', 2561, hard], ['ways-down', 2571, waysDown]];

/** The mole and the quay as they are seen from another area. @returns {{position: number[], normal: number[], color: number[], index: number[]}} */
export function quayForm() {
  const out = { position: [], normal: [], color: [], index: [] }, quad = (P, n, col) => { const k = out.position.length / 3; for (const p of P) { out.position.push(...p); out.normal.push(...n); out.color.push(...col); } out.index.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  for (const [line, w0, w1, top] of [[EDGE, 0, 9, Y], [MOLE.line, -MOLE.half, MOLE.half, Y + .5]]) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, P = ([x, z], w, y) => [x - dz * w, y, z + dx * w], side = C.conc.map((v) => v * .9);
    quad([P(b, w0, -2), P(a, w0, -2), P(a, w0, top), P(b, w0, top)], [dz, 0, -dx], side); quad([P(a, w1, -2), P(b, w1, -2), P(b, w1, top), P(a, w1, top)], [-dz, 0, dx], side); quad([P(a, w1, top), P(b, w1, top), P(b, w0, top), P(a, w0, top)], [0, 1, 0], C.sand);
  }
  return out;
}
