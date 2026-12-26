// What grows by hand in the forest, where it is damp: ferns, ivy that hangs down the rock, and oleander; and what lies there of old trees.
import { lerp, rng } from '../../core/noise.js';
import { C, LIN, mix } from '../bay/buildings-kit.js';

const AX = [.8, 0, 0, 0], UV = [[0, 0], [1, 0], [1, 1], [0, 1]], FERN = [.085, .17, .035], IVY = [.05, .105, .03];
/** One leaf that is seen from both sides. */
const leaf = (g, p, col) => { g.poly('misc', p, UV, col, AX); g.poly('misc', [...p].reverse(), UV, col.map((c) => c * .72), AX); };

/**
 * A smooth surface over a grid of (n + 1) x (m + 1) points: i goes round or to the right, j up or to the back.
 * @param {object} g kit @param {string} ch its surface
 * @param {(i: number, j: number) => number[]} P point @param {(i: number, j: number) => number[]} col colour
 * @param {(i: number, j: number) => boolean} [has] whether there is anything between point i, j and the next ones
 */
export function skin(g, ch, n, m, P, col, has = () => true) {
  const h = g.chan(ch), at = (i, j) => P(Math.max(0, Math.min(n, i)), Math.max(0, Math.min(m, j))), id = new Map(), closed = Math.hypot(...P(0, 0).map((v, e) => v - P(n, 0)[e])) < 1e-6;
  const V = (i, j) => {
    const k = j * (n + 1) + i; if (id.has(k)) return id.get(k); const p = P(i, j), a = closed ? P((i + 1) % n, j) : at(i + 1, j), b = closed ? P((i + n - 1) % n, j) : at(i - 1, j), c = at(i, j + 1), d = at(i, j - 1), e = a.map((v, q) => v - b[q]), f = c.map((v, q) => v - d[q]);
    const N = [f[1] * e[2] - f[2] * e[1], f[2] * e[0] - f[0] * e[2], f[0] * e[1] - f[1] * e[0]], l = Math.hypot(...N) || 1; id.set(k, g.v(ch, p, N.map((v) => v / l), p[0] + p[1] * .3, p[2] + p[1], col(i, j))); return id.get(k);
  };
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) if (has(i, j)) h.i.push(V(i, j), V(i, j + 1), V(i + 1, j + 1), V(i, j), V(i + 1, j + 1), V(i + 1, j));
}

/** A fern: fronds in a ring that rise and bend over, each with its leaflets. */
export function fern(K, x, y, z, k = 1) {
  const r = rng(Math.round(Math.abs(x * 17 + z * 31) * 100)), n = 7 + Math.floor(r() * 4), turn = r() * 6;
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * 6.283 + r.range(-.25, .25), l = k * r.range(.55, .85), up = r.range(.75, 1.15), c = Math.cos(a), s = Math.sin(a), at = (t) => [x + c * l * t * (.55 + .45 * t), y + l * up * (1.25 * t - 1.05 * t * t), z + s * l * t * (.55 + .45 * t)], col = mix(FERN, [.16, .24, .06], r());
    for (const [g, m] of [[K.a, 9], [K.b, 3]]) for (let j = 0; j < m; j++) {
      const t0 = lerp(.12, 1, j / m), t1 = lerp(.12, 1, (j + 1.05) / m), p = at(t0), q = at(Math.min(1, t1)), w = .2 * l * Math.sin(Math.min(1, (t0 + t1) / 2 + .08) * 2.9) + .012, w1 = m > 4 ? w * .8 : .2 * l * Math.sin(Math.min(1, t1 + .02) * 2.9) + .01;
      for (const e of [-1, 1]) leaf(g, [p, [p[0] - s * w * e + (q[0] - p[0]) * .55, p[1] - .035 * l, p[2] + c * w * e + (q[2] - p[2]) * .55], [q[0] - s * w1 * e * .82, q[1] - .03 * l, q[2] + c * w1 * e * .82], q], col.map((v) => v * (.75 + .4 * t1)));
    }
  }
}

/**
 * Ivy in strands on a rock face: every leaf sits on the ground's own surface.
 * @param {object} K the site's kits
 * @param {{heightAt: (x: number, z: number) => number}} hf
 * @param {{x: number, z: number, nx: number, nz: number}} foot a place in front of the face, and the direction into it
 * @param {{w: number, from: number, to: number}} size how wide; between which heights
 */
export function ivy(K, hf, { x, z, nx, nz }, { w, from, to }) {
  const r = rng(Math.round(Math.abs(x * 13 + z * 7) * 100)), strands = Math.round(w * 5);
  const face = (u, y) => { let o = 0; while (o < 9 && hf.heightAt(x - nz * u + nx * o, z + nx * u + nz * o) < y) o += .12; return o; };
  for (let i = 0; i < strands; i++) {
    const u0 = r.range(-w / 2, w / 2), hang = Math.sqrt(1 - (2 * u0 / w) ** 2 * .8), top = lerp(from, to, r.range(.55, 1)), low = Math.max(from, top - (to - from) * hang * r.range(.3, .95)), n = Math.ceil((top - low) / .085); let u = u0;
    for (let j = 0; j < n; j++) {
      const y = top - j * .085; u += r.range(-.035, .035); const o = face(u, y) - r.range(.05, .16), size = r.range(.05, .085), col = mix(IVY, [.11, .18, .045], r()).map((c) => c * lerp(1.15, .75, j / n));
      for (const [g, every, k] of [[K.a, 1, 1], [K.b, 3, 2], [K.c, 8, 3.6]]) { if (j % every) continue; const v = u + r.range(-.07, .07), s = size * k, X = x - nz * v + nx * o, Z = z + nx * v + nz * o, P = (a, b, c) => [X - nz * a * s - nx * c * s, y + b * s, Z + nx * a * s - nz * c * s]; leaf(g, [P(0, 1, .1), P(-.95, .15, .3), P(0, -1.1, .15), P(.95, .15, .3)], col); }
    }
  }
}

/** An oleander: a bush of straight shoots with long narrow leaves, pink flowers at their ends. */
export function oleander(K, x, y, z, k = 1, tint = [.68, .16, .29]) {
  const r = rng(Math.round(Math.abs(x * 11 + z * 23) * 100)), n = 13;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, out = r.range(.25, 1) * k, tall = k * r.range(1.5, 2.3) * lerp(1.1, .75, out / k), P = (t) => [x + Math.cos(a) * out * t ** 1.4, y + tall * t, z + Math.sin(a) * out * t ** 1.4]; K.a.log([x + Math.cos(a) * .1, y - .15, z + Math.sin(a) * .1], P(.9), .016 * k, .007 * k, 4, { ch: 'misc', color: [.24, .22, .14], aux: LIN, irr: 0, caps: false });
    for (const [g, m, big] of [[K.a, 26, 1], [K.b, 9, 1.8], [K.c, 3, 3.4]]) for (let j = 0; j < m; j++) {
      const t = lerp(.18, 1, (j + r()) / m), p = P(t), b = r() * 6.283, l = .16 * k * big * r.range(.8, 1.2), w = .03 * k * big * (big > 1 ? 1.5 : 1), c = Math.cos(b), s = Math.sin(b), rise = r.range(.35, 1.1), tip = [p[0] + c * l, p[1] + l * rise, p[2] + s * l], m2 = [p[0] + c * l * .5, p[1] + l * rise * .62, p[2] + s * l * .5]; leaf(g, [p, [m2[0] - s * w, m2[1], m2[2] + c * w], tip, [m2[0] + s * w, m2[1], m2[2] - c * w]], mix([.07, .125, .04], [.13, .2, .07], r()).map((v) => v * lerp(.6, 1.15, t)));
    }
    if (r() < .72) for (const [g, m, size] of [[K.a, 9, .055], [K.b, 3, .1], [K.c, 1, .19]]) for (let j = 0; j < m; j++) { const p = P(1), q = [p[0] + r.range(-.13, .13) * k, p[1] + r.range(-.04, .13) * k, p[2] + r.range(-.13, .13) * k], b = r() * 6.283, s = size * k, c = Math.cos(b) * s, d = Math.sin(b) * s; leaf(g, [[q[0] - c, q[1], q[2] - d], [q[0] + d, q[1] + s * .5, q[2] - c], [q[0] + c, q[1], q[2] + d], [q[0] - d, q[1] + s * .3, q[2] + c]], mix(tint, [.85, .45, .52], r() * .6)); }
  }
}

const BARK = [.23, .185, .145], GREY = [.36, .33, .29];
/** A dead trunk through some points, thinner towards its end, with the stubs of its limbs. */
export function trunk(g, points, r0, r1, { color = GREY, stubs = 5 } = {}) {
  const n = points.length - 1, at = (i) => lerp(r0, r1, i / n); for (let i = 0; i < n; i++) g.log(points[i], points[i + 1], at(i), at(i + 1), 10, { color, vary: .08, irr: .07 });
  for (let i = 0; i < stubs; i++) { const t = lerp(.35, .95, (i + g.r()) / stubs) * n, k = Math.min(n - 1, t | 0), p = mix(points[k], points[k + 1], t - k), a = g.r() * 6.283, l = .35 + .8 * g.r(), up = g.r() * .9 - .15, R = at(t); g.log(p, [p[0] + Math.cos(a) * l, p[1] + l * up + R, p[2] + Math.sin(a) * l], R * .38, R * .13, 6, { color, vary: .12 }); }
}
/** A stump, sawn long ago, with roots that run into the ground. */
export function stump(g, x, y, z, R = .3, h = .45) {
  g.log([x, y - .3, z], [x + .02, y + h, z], R * 1.16, R, 12, { color: BARK, irr: .09, vary: .1 }); g.log([x + .02, y + h - .01, z], [x + .02, y + h + .012, z], R * .9, R * .88, 12, { color: C.drift, irr: .05, vary: .1 });
  for (let i = 0; i < 5; i++) { const a = i * 1.257 + g.r() * .7, l = R * (1.7 + g.r()); g.log([x + Math.cos(a) * R * .6, y + h * .35, z + Math.sin(a) * R * .6], [x + Math.cos(a) * l, y - .1, z + Math.sin(a) * l], R * .34, R * .14, 6, { color: BARK, vary: .12, irr: .1 }); } g.post(x, z, R, y - .3, y + h);
}
