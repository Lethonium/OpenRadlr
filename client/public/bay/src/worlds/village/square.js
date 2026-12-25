// The village square: stone flags on both sides of the lane, a fountain, the café's tables under three plane trees, lamps, and a low wall where one
// looks over the roofs to the sea. In its frame x runs along the lane towards the mountain and -z up the slope.
import { bench, C, FE, fieldWall, laidStones, lampPost, LIN, pot, WALLS } from '../bay/buildings-kit.js';
import { chair } from '../bay/buildings-house.js';
import { PLANE } from '../bay/vegetation-pines.js';
import { from, SQUARE } from './plan.js';

const YAW = Math.atan2(-SQUARE.dz, SQUARE.dx), HEWN = [.60, .53, .41], WATER = [.045, .075, .062], IRON = { ch: 'misc', color: C.iron, aux: FE }, PALE = [[.60, .53, .42], [.55, .48, .38], [.63, .57, .46], [.52, .46, .37], [.58, .50, .37]];
export const FOUNTAIN = Object.freeze({ u: 6.4, v: 6.1, r: 1.95 });
const at = (u, v) => { const [x, z] = from(u, v); return { x, z }; };
/** The three trees over the café's tables, and one across the lane with a seat around it. */
export const squareTrees = [[-11.2, -4.9, 1.08, .4], [-6.6, -5.2, 1.16, 2.1], [-2.0, -4.8, 1.05, 4.2], [-9.4, 5.6, 1.2, 3.3]].map(([u, v, s, yaw]) => ({ v: PLANE, ...at(u, v), s, yaw }));
/** In front of the café, looking over the square to the church. */
export const SQUARE_PLACE = Object.freeze({ id: 'square', ...at(-9, -7.4), yaw: YAW - .75 });
const stand = (K, u, v, turn = 0) => { const { x, z } = at(u, v); K.frame(x, 0, z, YAW + turn, 0); const y = K.H(0, 0); K.frame(x, y, z, YAW + turn, 0); return K.s; };

/** A pillar of hewn blocks that ends a wall: from the ground y (in world coordinates) up to h above it. */
export function pillar(g, x, z, y, h, yaw) { const n = Math.max(2, Math.round((h + .3) / .3)), t = (h + .3) / n; for (let i = 0; i < n; i++) g.stone(x, y - .3 + (i + .5) * t, z, .6, t - .01, .6, yaw, { color: g.tone(HEWN, .08), jit: .015, round: .06, vary: .1 }); g.stone(x, y + h + .04, z, .68, .1, .68, yaw, { color: HEWN, jit: .015, round: .04 }); g.box(x, y + h / 2, z, .3, h / 2 + .3, .3, yaw); }

/** Flags over one quarter of the square, laid on the ground as it is. */
export function flags(K, ctx, u0, u1, v0, v1) {
  const H = (x, z) => ctx.heightfield.heightAt(x, z), M = (u, v, k) => { const [x, z] = from(u0 + u, v0 + v); return [x, H(x, z) + k - .03, z]; }; K.frame(0, 0, 0, 0, -99);
  const L = u1 - u0, wide = v1 - v0;
  laidStones(K.a, K.b, L, () => 0, () => wide, M, { w: .86, h: .62, colors: PALE, bulge: .045, joint: .02, vary: .14, rough: .7, bev: .02, chop: .08, flat: 1 });
  const n = Math.ceil(L / 3), m = Math.ceil(wide / 2); for (const [k, h, col] of [[K.a, .012, [.40, .34, .26]], [K.b, .012, [.40, .34, .26]], [K.c, .05, [.56, .49, .39]]]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = L * i / n, b = L * (i + 1) / n, c = wide * j / m, d = wide * (j + 1) / m; k.poly('grit', [M(a, c, h), M(b, c, h), M(b, d, h), M(a, d, h)], [[a, c], [b, c], [b, d], [a, d]], col, [1]); }
}
/** A basin of eight sides with a pillar, four spouts and a bowl. */
export function fountain(K) {
  const g = stand(K, FOUNTAIN.u, FOUNTAIN.v), R = FOUNTAIN.r, ring = (r, y, h, d, col) => { for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * 6.2832, l = 2 * r * Math.tan(Math.PI / 8); g.stone(Math.cos(a) * (r - d / 2), y + h / 2, Math.sin(a) * (r - d / 2), l - .012, h, d, Math.PI / 2 - a, { color: g.tone(col, .1), jit: .015, flat: true, round: .1 }); } };
  ring(R + .42, -.42, .58, .75, HEWN); ring(R, .1, .52, .26, HEWN); ring(R + .06, .62, .12, .38, C.sand); const disc = (r, y) => { g.poly('misc', Array.from({ length: 16 }, (_, i) => { const t = -i / 16 * 6.2832; return [Math.cos(t) * r, y, Math.sin(t) * r]; }), Array.from({ length: 16 }, (_, i) => [Math.cos(i), Math.sin(i)]), WATER, LIN); const h = g.ch.solid, n = h.a.length; for (let i = n - 64; i < n; i += 4) h.a[i + 1] = .035; }; disc(R - .2, .55); // smooth: it mirrors the sky
  g.lathe(0, 0, 0, [[.52, .1], [.52, .62], [.42, .68], [.30, .76], [.27, 1.1], [.31, 1.62], [.36, 1.7], [.36, 1.78], [.2, 1.84], [.2, 1.95], [.72, 2.12], [.80, 2.22], [.78, 2.26], [.68, 2.2], [0, 2.16]], HEWN, { seg: 16, aux: LIN, vary: .04 }); disc(.69, 2.215); g.lathe(0, 2.2, 0, [[.13, 0], [.1, .12], [.14, .28], [.17, .36], [.09, .5], [0, .54]], C.sand, { seg: 12, aux: LIN });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .39, c = Math.cos(a), s = Math.sin(a), P = (d, y) => [c * d, y, s * d]; g.log(P(.28, 1.3), P(.5, 1.27), .03, .024, 7, { ...IRON, irr: 0 }); let p = P(.5, 1.265); for (const [d, y] of [[.6, 1.2], [.68, 1.02], [.73, .8], [.75, .55]]) { const q = P(d, y); g.log(p, q, .012, .010, 5, { ch: 'misc', color: [.62, .70, .72], aux: [.08, 0, 0, 0], irr: .1, caps: false, vary: .05 }); p = q; } g.ring(c * .75, .556, s * .75, .09, .011, 'y', [.62, .70, .72], { n: 12, m: 4, aux: [.08, 0, 0, 0], squash: .5 }); }
  g.post(0, 0, R + .03, -.5, .74); g.post(0, 0, .4, 0, 2.6); g.post(0, 0, R + .43, -.6, .16); for (let i = 0; i < 6; i++) { const a = i * 1.047 + .3; g.seat(Math.cos(a) * (R - .05), .76, Math.sin(a) * (R - .05), -a - Math.PI / 2, 'bench'); }
  for (const [a, k] of [[.2, 1.1], [2.3, 1], [4.4, 1.15]]) pot(g, Math.cos(a) * (R + .24), .16, Math.sin(a) * (R + .24), k); K.frame(0, 0, 0, 0, 0);
}
export function table(g, x, z, seats, turn) {
  g.lathe(x, 0, z, [[.21, 0], [.22, .02], [.05, .06], [.03, .12], [.03, .68], [.09, .71]], C.iron, { seg: 9, aux: FE }); g.lathe(x, .71, z, [[0, 0], [.35, 0], [.36, .012], [.36, .028], [.35, .035], [0, .036]], [.70, .67, .60], { seg: 18, aux: [.25, 0, 0, 0] }); g.post(x, z, .3, 0, .74);
  for (let i = 0; i < seats; i++) { const a = turn + i / seats * 6.2832; chair(g, x + Math.cos(a) * .62, 0, z + Math.sin(a) * .62, Math.PI / 2 - a, { col: i & 1 ? C.green : C.oak }); }
  for (let i = 0; i < seats; i++) { const a = turn + i / seats * 6.2832 + .3, X = x + Math.cos(a) * .2, Z = z + Math.sin(a) * .2; g.lathe(X, .748, Z, [[0, 0], [.055, .004], [.062, .012], [.03, .01], [.032, .05], [.028, .05], [0, .035]], [.82, .80, .74], { seg: 10, aux: [.25, 0, 0, 0] }); } g.lathe(x, .748, z, [[0, 0], [.03, 0], [.034, .06], [.02, .1], [.024, .11], [0, .1]], [.20, .32, .46], { seg: 8, aux: [.3, 0, 0, 0] }); for (let i = 0; i < 4; i++) g.soft(x + (g.r() - .5) * .07, .9 + .03 * g.r(), z + (g.r() - .5) * .07, .035, .035, .035, i & 1 ? C.geranium : [.78, .74, .62], { nu: 5, nv: 3, e: 1 });
}
/** The café's tables, and its name over the awning. */
export function cafe(K) {
  for (const [u, v, n, t] of [[-10.6, -7.4, 3, .5], [-8.3, -6.2, 2, 1.2], [-6.3, -8.0, 3, 2.4], [-4.2, -6.4, 2, .2], [-3.2, -8.1, 3, 1.9], [-8.9, -8.9, 2, 2.8]]) { const g = stand(K, u, v); table(g, 0, 0, n, t); }
  { const g = stand(K, -6.9, -10.5); g.beam([-1.3, 3.55, -.05], [1.3, 3.55, -.05], .05, .56, { color: [.66, .58, .44], vary: .06, chamfer: .01 }); g.picture('Café', [1.1, 3.31, -.082], [-2.2, 0, 0], [0, .48, 0]); }
  for (const u of [-12.4, -1.4]) { const g = stand(K, u, -8.7); g.lathe(0, 0, 0, [[0, 0], [.24, 0], [.30, .42], [.33, .46], [.30, .48], [.27, .42], [0, .4]], C.clay, { seg: 14, aux: [.85, 0, 0, 0] }); g.post(0, 0, .3, 0, .5); g.log([0, .4, 0], [.02, 1.25, .01], .03, .024, 6, { color: [.24, .18, .12] }); for (let i = 0; i < 3; i++) for (const k of [K.a, K.b, K.c]) if (k !== K.a) k.soft(0, 1.4 + i * .22, 0, .75 - i * .12, .42, .75 - i * .12, [.07, .13, .035], { nu: 8, nv: 5, e: 1, aux: LIN }); leaves(K.a); }
  K.frame(0, 0, 0, 0, 0);
}
function leaves(g) { const r = g.r; for (let i = 0; i < 190; i++) { const a = r() * 6.283, b = Math.acos(2 * r() - 1), R = .42 * (.75 + .25 * r()), n = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)], p = [n[0] * R, 1.6 + n[1] * R * 1.15, n[2] * R], t = r() * 6.283, s = .055, u = [Math.cos(t) * s, .4 * s, Math.sin(t) * s], w = [-Math.sin(t) * s * .6, .8 * s, Math.cos(t) * s * .6], q = [[-1, -.2], [.1, -1], [1, .1], [-.1, 1]].map(([m, k]) => p.map((v, e) => v + m * u[e] + k * w[e])), c = g.tone([.095, .17, .04], .3); g.poly('misc', q, [[0, 0], [1, 0], [1, 1], [0, 1]], c, [.7, 0, 0, 0]); g.poly('misc', [...q].reverse(), [[0, 0], [1, 0], [1, 1], [0, 1]], c, [.7, 0, 0, 0]); } }
/** Lamps, seats, the ring around the tree by the rectory, and the low wall at the view. */
export function furniture(K, ctx) {
  for (const [u, v] of [[-3.6, 3.9], [11.6, 3.7], [4.2, -3.9], [-13, 3.6]]) { const g = stand(K, u, v); lampPost(g, 0, 0, 0, 1.6, 3.0); }
  { const g = stand(K, -9.4, 5.6), n = 10; for (let i = 0; i < n; i++) { const a = i / n * 6.2832; g.stone(Math.cos(a) * 1.05, .2, Math.sin(a) * 1.05, .66, .5, .42, Math.PI / 2 - a, { color: WALLS[i % WALLS.length], jit: .03, flat: true, round: .12 }); if (i % 2) g.seat(Math.cos(a) * 1.05, .46, Math.sin(a) * 1.05, -a - Math.PI / 2, 'bench'); } g.lathe(0, .34, 0, [[.95, 0], [0, .05]], [.26, .20, .14], { seg: 12, aux: LIN }); g.post(0, 0, 1.24, -.3, .45); }
  for (const [u, v, turn] of [[9.8, -9.3, 0], [12.4, 6.4, 1.57]]) { const g = stand(K, u, v, turn); bench(g, 0, 0, 0, Math.PI, { col: C.green, w: 1.9 }); }
  K.frame(0, 0, 0, 0, 0); const H = (x, z) => ctx.heightfield.heightAt(x, z), y = (u) => { const [x, z] = from(6.4 + u, -9.6); return H(x, z); }; fieldWall(K, (u) => [...from(6.4 + u, -10.35), YAW], 7.2, (u) => y(u) + .62, H, { th: .5 });
  for (const e of [-1, 1]) { const at = (v) => { const [x, z] = from(e * 13.3, v); return H(x, z); }; fieldWall(K, (v) => [...from(e * 13.7, -4 - v), YAW - Math.PI / 2], 6.6, (v) => at(-4 - Math.min(v, 5.8)) + .5, H, { th: .5 }); pillar(K.s, ...from(e * 13.7, -3.9), at(-4), .74, YAW); if (e < 0) pillar(K.s, ...from(e * 13.7, -10.6), at(-9.8), .74, YAW); } // and its two lower sides
  for (const u of [7.4, 12.6]) { const g = stand(K, u, -10.35); pot(g, 0, .62, 0, 1.1); } K.frame(0, 0, 0, 0, 0);
}
export const squareSites = [['flags-1', 1701, flags, -13.3, 0, 2.35, 10.5], ['flags-2', 1702, flags, 0, 13.3, 2.35, 10.5], ['flags-3', 1703, flags, -13.3, 0, -10.4, -2.35], ['flags-4', 1704, flags, 0, 13.3, -10.4, -2.35], ['fountain', 1711, fountain], ['cafe-tables', 1721, cafe], ['square-things', 1731, furniture]];
