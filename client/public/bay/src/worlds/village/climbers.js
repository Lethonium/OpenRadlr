// Plants that climb the walls of the village.
import { rng, clamp, lerp } from '../../core/noise.js';
import { LIN, mix } from '../bay/buildings-kit.js';

/** Colours of the bracts, the papery leaves around the small white flowers. */
export const TINTS = { magenta: [.56, .045, .24], violet: [.36, .07, .40], brick: [.62, .13, .09], white: [.74, .70, .62] };
const GREEN = [.10, .165, .045], STEM = [.23, .17, .12], AX = [.8, 0, 0, 0], UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const DEPTH = .38, SHARE = { a: 105, b: 26, c: 7 }, SIZE = { a: .062, b: .125, c: .25 }; // leaves per square metre and their half length at the three distances

/**
 * A bougainvillea on a wall: a knotted stem, a mass of bracts and leaves that hangs over it, and shoots that stand out.
 * @param {object} K the site's kits (s, a, b, c)
 * @param {{x: number, y: number, z: number, yaw: number}} wall the middle of its foot on the face of the wall; it looks along +z at yaw 0
 * @param {{w: number, h: number, tint?: number[]}} options how far it spreads, how high it climbs, the colour of its bracts
 */
export function bougainvillea(K, { x, y, z, yaw }, { w, h, tint = TINTS.magenta }) {
  const r = rng(Math.round(Math.abs(x * 31 + z * 57 + y * 13) * 10) + 1), cs = Math.cos(yaw), sn = Math.sin(yaw), P = (u, v, o) => [x + cs * u + sn * o, y + v, z - sn * u + cs * o], D = (u, v, o) => [cs * u + sn * o, v, -sn * u + cs * o];
  // the crown on the wall: some cushions that overlap, the largest at the top
  const pads = [], foot = r.range(-.25, .25) * w; for (let i = 0, n = Math.max(4, Math.round(w * h * .9)); i < n; i++) { const t = (i + .5) / n, v = h * lerp(.34, .86, Math.sqrt(t)), side = i & 1 ? 1 : -1, R = lerp(.2, .3, t) * Math.min(w, h * .8) * r.range(.85, 1.15); pads.push({ u: clamp(side * r.range(.05, .5) * w * lerp(.45, .8, t), -w / 2 + R * .8, w / 2 - R * .8), v: Math.min(v, h - R * .8), R, k: r() }); }
  const stems = [K.s, K.a]; for (const [i, q] of pads.entries()) { const a = P(foot * .6 + r.range(-.04, .04), i ? h * .22 : -.25, .05), m = P(lerp(foot * .6, q.u, .4) + r.range(-.08, .08), lerp(h * .22, q.v, .5), .07), e = P(q.u, q.v, .09), R = .032 * (1 - .5 * i / pads.length), c = { ch: 'misc', color: STEM, aux: LIN, irr: .02, caps: false }; stems[i ? 1 : 0].log(a, m, R, R * .8, 5, c); K.a.log(m, e, R * .8, R * .4, 5, c); }
  K.s.log(P(foot, -.3, .1), P(foot * .6, h * .24, .05), .05, .034, 6, { ch: 'misc', color: STEM, aux: LIN, irr: .05, caps: false });
  const area = pads.reduce((s, q) => s + Math.PI * q.R * q.R, 0);
  for (const id of ['a', 'b', 'c']) {
    const g = K[id], size = SIZE[id], n = Math.round(Math.min(area, w * h) * SHARE[id]); if (id !== 'a') for (const q of pads) shade(g, P, q);
    for (let i = 0; i < n; i++) {
      const q = pads[i % pads.length], a = r() * 6.283, d = Math.sqrt(r()), hang = r() < .16 ? r() * .45 * q.R : 0, u = clamp(q.u + Math.cos(a) * d * q.R, -w / 2, w / 2), v = Math.max(.12, q.v + Math.sin(a) * d * q.R * .85 - hang), dome = Math.sqrt(1 - d * d * .9), o = .05 + (DEPTH - .1) * dome * r.range(.5, 1.05) * Math.min(1, q.R / .5);
      const deep = 1 - o / DEPTH, bract = r() < .74 - .35 * deep, tone = bract ? mix(tint, [tint[0] * 1.5 + .06, tint[1] * 1.6 + .03, tint[2] * 1.4 + .05], r()) : mix(GREEN, [.17, .24, .07], r()), k = lerp(1.06, .42, clamp(deep * 1.1)) * (.86 + .26 * (v / h)), col = tone.map((c) => c * k);
      const t = r() * 6.283, s = size * r.range(.75, 1.25), up = r.range(-.5, .7), N = D(Math.cos(a) * d * .8 + r.range(-.4, .4), up + Math.sin(a) * d * .5, 1), l = Math.hypot(...N), X = [N[0] / l, N[1] / l, N[2] / l], A0 = Math.abs(X[1]) > .9 ? [1, 0, 0] : [0, 1, 0], A = unit(cross(A0, X)), B = cross(X, A), c1 = Math.cos(t) * s, s1 = Math.sin(t) * s, U = A.map((q, j) => q * c1 + B[j] * s1), V = A.map((q, j) => (-q * s1 + B[j] * c1) * .8), O = P(u, v, o), at = (m, e, f) => O.map((q, j) => q + U[j] * m + V[j] * e + X[j] * f * s), leaf = [at(-1, 0, .25), at(0, -1, -.12), at(1, 0, .25), at(0, 1, -.12)];
      g.poly('misc', leaf, UV, col, AX); g.poly('misc', [leaf[3], leaf[2], leaf[1], leaf[0]], UV, col.map((c) => c * .8), AX);
    }
  }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// From some way off the wall may not look through the leaves: a dark shield behind every cushion.
function shade(g, P, { u, v, R }) { const p = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return P(u + Math.cos(a) * R * .8, Math.max(v + Math.sin(a) * R * .66, v - R), .06); }); g.poly('misc', p, p.map((_, i) => [Math.cos(i), Math.sin(i)]), [.06, .05, .035], LIN); }
