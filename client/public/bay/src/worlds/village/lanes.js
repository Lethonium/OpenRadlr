// The ways on foot through the village: broad steps and cobbles between the houses, with flowers on the walls, the washing place on the lower
// alley, garden walls in the gaps, and the last house's terrace over the sea.
import { bench, C, clayRoof, FE, fieldWall, laidStones, LIN, pot } from '../bay/buildings-kit.js';
import { basket, parasol, treads } from '../bay/buildings-parts.js';
import { chair } from '../bay/buildings-house.js';
import { bougainvillea, TINTS } from './climbers.js';
import { TILES, WALL } from './houses.js';
import { pillar } from './square.js';
import { ALLEYS, alleyDist, CHURCH, from, HOUSES, LINES, SQUARE, TERRACE, WASHING } from './plan.js';

const HEWN = [.60, .53, .41], WATER = [.045, .075, .062], IRON = { ch: 'misc', color: C.iron, aux: FE }, PALE = [[.60, .53, .42], [.55, .48, .38], [.63, .57, .46], [.50, .45, .37], [.56, .46, .34]];
const yawOf = (nx, nz) => Math.atan2(nx, nz); // of something that looks along +z when it is not turned
/** Makes the last quad smooth, so that it mirrors the sky. */
const still = (g) => { const { a } = g.ch.solid; for (let i = a.length - 16; i < a.length; i += 4) a[i + 1] = .035; };

/** Cobbles along an alley, and steps wherever it climbs. */
export const alley = (K, ctx, { line, w }) => cobbles(K, ctx, line.map((p) => from(...p)), w);
/** The same along a line of places [x, z]; steps: false for a ramp. */
export function cobbles(K, ctx, P, w, { steps = true } = {}) {
  const hf = ctx.heightfield; if (steps) treads(K, hf, P, w, { slope: .13, kerb: false });
  K.frame(0, 0, 0, 0, -99); let s = 0; for (let i = 1; i < P.length; i++) {
    const [a, b] = [P[i - 1], P[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, M = (u, v, k) => { const x = a[0] + dx * u + dz * (v - w / 2), z = a[1] + dz * u - dx * (v - w / 2); return [x, hf.heightAt(x, z) + k - .035, z]; };
    laidStones(K.a, K.b, l, (u) => .07 * Math.sin(u * 1.7 + s), (u) => w + .07 * Math.sin(u * 1.3 + s + 2), M, { w: .42, h: .27, colors: PALE, bulge: .06, joint: .02, vary: .18, bev: .035, chop: .2, flat: 1 });
    const n = Math.ceil(l / 1.5); for (const [k, h, col] of [[K.a, .016, [.36, .30, .23]], [K.b, .016, [.36, .30, .23]], [K.c, .055, [.53, .46, .37]]]) for (let j = 0; j < n; j++) { const p = l * j / n, q = l * (j + 1) / n; k.poly('grit', [M(p, 0, h), M(q, 0, h), M(q, w, h), M(p, w, h)], [[p, 0], [q, 0], [q, w], [p, w]], col, [1]); } s += l;
  }
  K.frame(0, 0, 0, 0, 0);
}
/** The stairs of flowers: both walls beside the steps up to the church's side are grown over. */
export function flowers(K, ctx) {
  const H = (x, z) => ctx.heightfield.heightAt(x, z), up = { x: SQUARE.dx, z: SQUARE.dz }; K.frame(0, 0, 0, 0, 0);
  for (const [u, v, side, w, h, tint] of [[14.1, 11.9, 1, 1.9, 3.6, 'magenta'], [14.1, 15.4, 1, 2.4, 4.4, 'magenta'], [17.75, 5.6, -1, 2.2, 4.2, 'violet'], [17.75, 9.0, -1, 1.9, 3.2, 'magenta']]) { const [x, z] = from(u, v); bougainvillea(K, { x, y: H(x, z), z, yaw: yawOf(up.x * side, up.z * side) }, { w, h, tint: TINTS[tint] }); }
  for (const [u, v, k, plant] of [[14.75, 10.2, 1.2, 'geranium'], [14.7, 13.6, 1, 'geranium'], [17.1, 7.4, 1.1, 'geranium'], [17.15, 10.6, .9, 'herb'], [14.75, 17.2, 1.15, 'geranium'], [17.1, 4.1, 1.2, 'geranium']]) { const [x, z] = from(u, v); pot(K.s, x, H(x, z) + .02, z, k, plant); }
}

/** Two basins under a roof on pillars, where people washed and talked. Its open front looks to the alley. */
export function washing(K) {
  const g = K.s, { w, l } = WASHING, X = w / 2 - .25, Z = l / 2 - .25, eave = 2.35; K.tiles = TILES; K.frame(WASHING.x, WASHING.y, WASHING.z, WASHING.yaw, 0);
  g.wall('stone', [-w / 2, 0, l / 2], [1, 0, 0], w, -2.4, eave + .7, WALL.stone); g.wall('stone', [w / 2, 0, l / 2 - .4], [-1, 0, 0], w, -.2, eave + .7, [.55, .47, .37]); for (const e of [-1, 1]) g.wall('stone', e > 0 ? [w / 2, 0, l / 2] : [-w / 2, 0, l / 2 - .4], [0, 0, -e], .4, -2.4, eave + .7, WALL.stone); g.box(0, .6, l / 2 - .2, w / 2, 3, .2);
  for (const x of [-X, 0, X]) { for (let i = 0, y = -.4; y < eave - .1; i++) { const h = Math.min(.42 + .08 * g.r(), eave - y); g.stone(x, y + h / 2, -Z, .4, h - .012, .4, 0, { color: HEWN, jit: .02, round: .08, vary: .14 }); y += h; } g.box(x, 1, -Z, .2, 1.5, .2); g.beam([x, eave + .08, -Z - .3], [x, eave + .62, l / 2 - .2], .14, .16, { color: C.oak }); }
  g.beam([-w / 2, eave + .06, -Z], [w / 2, eave + .06, -Z], .18, .2, { color: C.oak }); K.occ(.6); clayRoof(K, [-w / 2 - .2, eave + .12, -Z - .5], [1, 0, 0], [0, .17, .985], w + .4, l + .35); K.occ(1);
  // the basins: a rim of slabs that slope inwards, a wall between washing and rinsing water
  const x0 = -w / 2 + .5, x1 = w / 2 - .5, z0 = -.75, z1 = l / 2 - .45, y = .72; for (const [a, b, c, d] of [[x0, x1, z0, z0 + .22], [x0, x1, z1 - .2, z1], [x0, x0 + .2, z0, z1], [x1 - .2, x1, z0, z1], [.5, .68, z0, z1]]) { const n = Math.max(1, Math.round(Math.max(b - a, d - c) / .9)), along = b - a > d - c; for (let i = 0; i < n; i++) g.stone(along ? a + (i + .5) * (b - a) / n : (a + b) / 2, y / 2 - .1, along ? (c + d) / 2 : c + (i + .5) * (d - c) / n, along ? (b - a) / n - .01 : b - a, y + .2, along ? d - c : (d - c) / n - .01, 0, { color: g.tone(HEWN, .08), jit: .015, flat: true, round: .06 }); }
  for (let i = 0, n = 5; i < n; i++) { const a = x0 + (x1 - x0) * i / n + .02, b = x0 + (x1 - x0) * (i + 1) / n - .02, q = [[a, y + .09, z0 - .16], [a, y - .06, z0 + .34], [b, y - .06, z0 + .34], [b, y + .09, z0 - .16]]; g.poly('grit', q, [[a, 0], [a, .5], [b, .5], [b, 0]], g.tone(C.sand, .1), [1]); g.poly('grit', [[a, y - .05, z0 - .16], [a, y + .09, z0 - .16], [b, y + .09, z0 - .16], [b, y - .05, z0 - .16]], [[a, 0], [a, .14], [b, .14], [b, 0]], g.tone(C.sand, .1), [1]); }
  for (const [a, b] of [[x0 + .2, .5], [.68, x1 - .2]]) { g.quad('misc', [a, y - .2, z1 - .2], [b, y - .2, z1 - .2], [b, y - .2, z0 + .2], [a, y - .2, z0 + .2], WATER); still(g); } g.box((x0 + x1) / 2, .2, (z0 + z1) / 2, (x1 - x0) / 2, .55, (z1 - z0) / 2 + .08);
  g.log([-1.4, 1.35, l / 2 - .38], [-1.4, 1.3, l / 2 - .66], .035, .03, 7, { ...IRON, irr: 0 }); let p = [-1.4, 1.29, l / 2 - .66]; for (const q of [[-1.4, 1.22, l / 2 - .76], [-1.4, 1.0, l / 2 - .84], [-1.4, .52, l / 2 - .9]]) { g.log(p, q, .016, .013, 6, { ch: 'misc', color: [.62, .70, .72], aux: [.08, 0, 0, 0], irr: .1, caps: false, vary: .05 }); p = q; }
  // the floor, a basket with linen, soap
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) g.slab(-w / 2 + (i + .5) * w / 6, .035, -Z - .1 + j * .72, w / 6 - .015, .7, .1, 0, { color: g.tone(j ? [.30, .27, .22] : HEWN, .1), jit: .02 }); basket(g, 1.9, .04, -1.15, 1.25); for (const [x, c] of [[1.86, [.80, .77, .70]], [1.96, [.34, .44, .56]]]) g.soft(x, .36, -1.15, .3, .16, .26, c, { nu: 9, nv: 5, e: .8, aux: LIN }); g.stone(-.3, y + .1, z0 + .02, .12, .05, .08, .3, { color: [.72, .66, .48], round: .3 }); g.soft(-.95, y + .1, z0 + .05, .5, .07, .3, [.70, .66, .58], { nu: 10, nv: 4, e: .8, aux: LIN });
  pot(g, -w / 2 - .35, 0, -Z - .1, 1.1); K.frame(0, 0, 0, 0, 0);
}

/** Behind the last house: flags, a low wall, a table for two under a parasol and nothing but slope and sea ahead. */
export function terrace(K, ctx) {
  const { w, l, way } = TERRACE, g = K.s, H = (x, z) => ctx.heightfield.heightAt(x, z), c = Math.cos(TERRACE.yaw), s = Math.sin(TERRACE.yaw), at = (x, z) => [TERRACE.x + c * x + s * z, TERRACE.z - s * x + c * z];
  K.frame(TERRACE.x, TERRACE.y, TERRACE.z, TERRACE.yaw, 0); for (const [x0, x1, z0, z1] of [[-w / 2, w / 2, -l / 2, l / 2], [way.x, w / 2, way.z, -l / 2]]) {
    laidStones(K.a, K.b, x1 - x0, () => 0, () => z1 - z0, (u, v, k) => [x0 + u, .02 + k, z1 - v], { w: .7, h: .55, colors: PALE, bulge: .04, joint: .02, vary: .14, rough: .7, bev: .02, chop: .08, flat: 1 });
    for (const k of [K.a, K.b, K.c]) k.poly('grit', [[x0, .035, z1], [x1, .035, z1], [x1, .035, z0], [x0, .035, z0]], [[0, 0], [x1 - x0, 0], [x1 - x0, z1 - z0], [0, z1 - z0]], [.46, .39, .30], [1]); g.box((x0 + x1) / 2, -.45, (z0 + z1) / 2, (x1 - x0) / 2, .5, (z1 - z0) / 2);
  }
  parasol(g, -1.2, .04, .2, true, [.66, .30, .16]); g.lathe(-1.2, .04, .95, [[.2, 0], [.2, .03], [.04, .06], [.03, .68], [.1, .71]], C.iron, { seg: 9, aux: FE }); g.lathe(-1.2, .75, .95, [[0, 0], [.42, 0], [.43, .015], [.42, .035], [0, .036]], [.70, .67, .60], { seg: 18, aux: [.25, 0, 0, 0] }); g.post(-1.2, .95, .34, 0, .78); chair(g, -1.95, .04, .95, -1.2, { col: C.green }); chair(g, -.45, .04, .95, 1.2, { col: C.green });
  g.lathe(-1.1, .79, .9, [[0, 0], [.045, 0], [.055, .06], [.04, .12], [.05, .15], [0, .1]], [.62, .57, .47], { seg: 10, aux: [.3, 0, 0, 0] }); for (let i = 0; i < 7; i++) g.soft(-1.1 + (g.r() - .5) * .14, .98 + .06 * g.r(), .9 + (g.r() - .5) * .14, .045, .04, .045, i % 3 ? TINTS.violet : [.78, .74, .62], { nu: 6, nv: 4, e: 1 });
  bench(g, 2.6, .04, 1.1, Math.PI, { col: C.bleach, w: 1.9 }); for (const [x, z, k] of [[-w / 2 + .7, -l / 2 + .6, 1.3], [way.x - .5, -l / 2 + .4, 1.2], [w / 2 - .7, l / 2 - .8, 1.1]]) pot(g, x, .04, z, k);
  K.frame(0, 0, 0, 0, 0); const line = (P) => { let L = 0; const seg = P.slice(1).map((b, i) => { const l = Math.hypot(b[0] - P[i][0], b[1] - P[i][1]), q = { from: L, l, a: P[i], b }; L += l; return q; }); return [L, (u) => { const q = seg.find((e) => u <= e.from + e.l) ?? seg.at(-1), t = (u - q.from) / q.l, x = q.a[0] + (q.b[0] - q.a[0]) * t, z = q.a[1] + (q.b[1] - q.a[1]) * t, [X, Z] = at(x, z); return [X, Z, TERRACE.yaw - Math.atan2(q.b[1] - q.a[1], q.b[0] - q.a[0])]; }]; };
  const [L, walk] = line([[-way.x + .1, -l / 2], [-w / 2, -l / 2], [-w / 2, l / 2], [w / 2, l / 2], [w / 2, way.z + .9]]); fieldWall(K, walk, L, () => TERRACE.y + .62, H, { th: .46 }); pillar(g, ...at(w / 2, way.z + .85), TERRACE.y, .8, TERRACE.yaw);
}

/** The posts of the washing lines that hang in the open. */
export function posts(K, ctx) { K.frame(0, 0, 0, 0, 0); for (const { a, b, posts: own } of LINES) if (own) for (const p of [a, b]) { const y = ctx.heightfield.heightAt(p.x, p.z), g = K.s; g.ground = y; g.log([p.x, y - .4, p.z], [p.x, p.y + .12, p.z], .055, .045, 8, { color: C.drift, irr: .08 }); g.beam([p.x - .02, p.y, p.z - .24], [p.x + .02, p.y, p.z + .24], .05, .06, { color: C.drift }); g.post(p.x, p.z, .07, y - .3, p.y); } K.s.ground = 0; }
/** Walls as high as a person close the gaps between neighbours, some with a gate. */
export function gaps(K, ctx) {
  const g = K.s, all = [...HOUSES, CHURCH], corner = (h, e) => { const c = Math.cos(h.yaw), s = Math.sin(h.yaw), x = e * h.w / 2, z = -h.l / 2 + .5; return [h.x + c * x + s * z, h.z - s * x + c * z]; }; K.frame(0, 0, 0, 0, -99);
  for (const a of all) for (const b of all) {
    if (a === b || Math.abs(Math.sin((a.yaw - b.yaw) / 2)) > .2) continue; const p = corner(a, 1), q = corner(b, -1), l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 3.1 || l < .15) continue; const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (alleyDist(...m) < 1.4) continue;
    const y = Math.min(a.y, b.y), yaw = Math.atan2(p[1] - q[1], q[0] - p[0]), top = y + 2.05 + .1 * Math.sin(m[0]); fieldWall(K, (u) => [p[0] + (q[0] - p[0]) * u / l, p[1] + (q[1] - p[1]) * u / l, yaw], l, () => top, (x, z) => Math.min(y, ctx.heightfield.heightAt(x, z)), { th: .42 });
    if (l < 1.2) { const deep = Math.min(a.l, b.l) / 2, c = Math.cos(yaw), n = Math.sin(yaw); g.box(m[0] + n * deep, y + 1.5, m[1] + c * deep, l / 2, 3.5, deep, yaw); } // too narrow for a person
    if (l > 1.5) { const f = .24, w = Math.min(.95, l - .5); g.frame(m[0], y, m[1], yaw, 0); for (let i = 0; i < 5; i++) g.beam([-w / 2 + (i + .5) * w / 5, .02, -f - .03], [-w / 2 + (i + .5) * w / 5, 1.75, -f - .03], w / 5 - .008, .05, { color: i & 1 ? C.drift : C.bleach, vary: .16, up: [0, 0, 1], chamfer: .006 }); for (const h of [.4, 1.4]) g.beam([-w / 2, h, -f - .065], [w / 2 - .1, h, -f - .065], .015, .05, { ...IRON, caps: false }); g.frame(0, 0, 0, 0, -99); }
  }
  K.frame(0, 0, 0, 0, 0);
}
export const laneSites = [...ALLEYS.map((way, i) => [`alley-${way.id}`, 1801 + i * 5, alley, way]), ['flower-stairs', 1841, flowers], ['washing-place', 1851, washing], ['last-terrace', 1861, terrace], ['garden-walls', 1871, gaps], ['line-posts', 1881, posts]];
