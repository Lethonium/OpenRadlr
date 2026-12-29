// The dry-stone walls that hold the olive terraces, the steps through them, and a hut for tools. Beside the road a wall is laid of single stones, further
// away it is one face with its coping on top. Where nobody works any more parts of it have come down.
import { clamp, makeNoise, smoothstep } from '../../core/noise.js';
import { nearRoad } from '../../island/roads.js';
import { HUT, STEPS_AT, WALL_LINES } from '../../island/terraceLines.js';
import { FLIGHT, wallAt, wildness } from '../../island/terraces.js';
import { C, capStone, laidStones, LIN, WALLS } from '../bay/buildings-kit.js';
import { block, crate, basket, treads } from '../bay/buildings-parts.js';
const N = makeNoise(913);

const COLORS = [WALLS[1], WALLS[5], WALLS[0], WALLS[7], [.55, .50, .42]], EARTH = [.34, .27, .19], BED = [.50, .445, .365], EDGE = [.60, .53, .43];
const THICK = 0.52, FILL = 2, LAID = 15, STEP_W = 1.6; // metres: the coping, the rubble behind it, how far from the road single stones are laid, the steps
const FORWARD = 0.3; // so far in front of its line a wall's face stands: the ground's cells are 0.74 m wide, and the slope with which they step down has to end behind it

/** For each point of a line the way down the slope. */
const normals = (line) => line.map((_, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
/** Where the face of a wall on such a line stands (terraceLines.js). */
export const faceOf = (line) => { const turn = normals(line); return line.map(([x, z], i) => [x + turn[i][0] * FORWARD, z + turn[i][1] * FORWARD]); };

/** A line as pt(u) -> [x, z, nx, nz]; n looks down the slope. */
function along(line) {
  const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const turn = normals(line);
  return { L: at[at.length - 1], pt(u) { let i = 1; while (i < line.length - 1 && at[i] < u) i++; const t = clamp((u - at[i - 1]) / (at[i] - at[i - 1])), p = line[i - 1], q = line[i], n = turn[i - 1], m = turn[i]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, n[0] + (m[0] - n[0]) * t, n[1] + (m[1] - n[1]) * t]; } };
}
/**
 * One stretch of wall with earth behind it. top(u), foot(u): heights; back: how far the rubble behind it reaches (m); ends: whether it stops there;
 * fallen(u): how much of its height it has lost, there it has no coping.
 */
function holding(K, line, top, foot, { laid = true, back = FILL, ends = [1, 1], w = .56, h = .34, fallen = null } = {}) {
  if (laid) K.walled = true; const { a, b, c, s } = K, r = a.r, { L, pt } = along(line), M = (u, v, k) => { const [x, z, nx, nz] = pt(u), t = k - .05 - .09 * clamp((v - foot(u)) / 1.5); return [x + nx * t, v, z + nz * t]; }; // leaning a little against the slope
  const n = Math.max(1, Math.round(L / (fallen ? .5 : 2.4))), each = (f) => { for (let i = 0; i < n; i++) f(L * i / n, L * (i + 1) / n); }, T = (u) => top(u) - .06;
  if (laid) { laidStones(a, b, L, foot, T, M, { w, h, colors: COLORS, bulge: .075, joint: .016, bev: .07, chop: 0 }); each((u, v) => { for (const [k, deep] of [[a, -.02], [b, .02]]) k.poly('misc', [M(u, foot(u), deep), M(v, foot(v), deep), M(v, T(v), deep), M(u, T(u), deep)], [[0, 0], [1, 0], [1, 1], [0, 1]], [.11, .085, .06], LIN); }); }
  each((u, v) => { for (const k of laid ? [c] : [a, b, c]) k.poly('stone', [M(u, foot(u), .03), M(v, foot(v), .03), M(v, T(v), .03), M(u, T(u), .03)], [[u, foot(u)], [v, foot(v)], [v, T(v)], [u, T(u)]], BED, [0]); });
  const lid = (k, ch, from, to, y, color) => each((u, v) => { const P = [[u, from], [v, from], [v, to], [u, to]].map(([q, t]) => { const [x, z, nx, nz] = pt(q); return [x - nx * t, top(q) + y, z - nz * t]; }); k.poly(ch, P, P.map((p) => [p[0], p[2]]), color, ch === 'grit' ? [1] : []); });
  for (const [k, y] of [[b, laid ? -.05 : 0], [c, 0]]) lid(k, 'grit', -.02, THICK, y, [.52, .46, .37]); if (back > THICK) for (const k of [a, b, c]) lid(k, 'earth', THICK - .12, back, -.09, EARTH);
  for (const k of laid ? [c] : [b, c]) each((u, v) => { if (!(fallen?.((u + v) / 2) > .05)) k.poly('grit', [M(u, top(u) - .12, .06), M(v, top(v) - .12, .06), M(v, top(v), .06), M(u, top(u), .06)], [[u, 0], [v, 0], [v, .12], [u, .12]], EDGE, [1]); }); // from further away the coping is a pale edge
  for (let u = 0; u < L - .05;) { // the coping
    const l = Math.min(laid || fallen ? .34 + .4 * r() : .65 + .6 * r(), L - u); if (fallen?.(u + l / 2) > .05) { u += l; continue; }
    const [x, z, nx, nz] = pt(u + l / 2), e = l / 2 - .008, q = THICK / 2 + .05 * r(), y = top(u + l / 2) - .12, o = THICK / 2 - .03, P = laid ? [[-e, -q * .85], [-e * .3, -q], [e, -q * .8], [e, q * .8], [e * .3, q], [-e, q * .85]] : [[-e, -q * .8], [e, -q], [e, q * .8], [-e, q]];
    const at = (m, d, k) => [x + nz * m - nx * (o + d), y + k, z - nx * m - nz * (o + d)], h = .12 + .06 * r(), color = a.tone(COLORS[(r() * COLORS.length) | 0], .2); a.cell(P, at, { h, bev: .05, color, chop: 0, tilt: .1 }); if (laid) capStone(b, at, e, q * .92, h * .93, color); u += l;
  }
  for (const [e, u] of [[0, .16], [1, L - .16]]) if (ends[e]) { const [x, z, nx, nz] = pt(u), yaw = Math.atan2(nx, nz); for (let y = foot(u); y < top(u) - .1; y += .38) a.stone(x - nx * .2, y + .19, z - nz * .2, .42 + .12 * r(), .37, .6, yaw, { color: COLORS[(r() * 5) | 0], jit: .05, round: .1 }); }
  // What one stands on and runs into: the wall itself, and the rubble behind it down to where the ground of the strip begins. Fallen parts in short pieces, as high as they still are.
  const piece = fallen ? 1 : 2; for (let u = 0; u < L; u += piece) {
    const l = Math.min(piece, L - u), [x, z, nx, nz] = pt(u + l / 2), yaw = Math.atan2(nx, nz), y0 = foot(u + l / 2), y1 = fallen ? top(u + l / 2) : Math.max(top(u), top(u + l));
    for (const [from, to, y] of back > THICK ? [[0, .6, y1], [.3, back, y1 - .09]] : [[0, .6, y1]]) { const m = (from + to) / 2; s.cols.push({ kind: 'obb', x: x - nx * m, y: (y0 + y) / 2, z: z - nz * m, hx: l / 2 + (from ? .3 : .04), hy: (y - y0) / 2, hz: (to - from) / 2, yaw }); }
  }
}

const DEEP = 0.45; // metres of wall in the ground
function wall(K, ctx, { k, ends, line: own }) {
  const line = faceOf(own), { foot, top } = wallAt(k), { L, pt } = along(line), hf = ctx.heightfield, mid = line[line.length >> 1], laid = atRoad(line[0], mid, line[line.length - 1]);
  // Where the terraces end the wall follows the slope down; where it has fallen it lies in front of itself.
  const down = (u) => { const [x, z] = pt(u), wild = wildness(x, z); return wild * smoothstep(.12, .5, N.n2(x * .16, z * .16 + k)) * .85; };
  const tops = (u) => { const [x, z, nx, nz] = pt(u), behind = hf.heightAt(x - nx * 1.8, z - nz * 1.8); return Math.min(top + .1, behind + .16) + .05 * N.n2(x * .5, z * .5) - down(u); };
  const feet = (u) => { const [x, z, nx, nz] = pt(u); return Math.min(foot, hf.heightAt(x + nx * .7, z + nz * .7), tops(u) - .1) - DEEP; };
  K.frame(0, 0, 0, 0, -99); const wild = Math.max(...line.map(([x, z]) => wildness(x, z))) > .05; holding(K, line, tops, feet, { laid, ends, fallen: wild ? down : null });
  const { s: g } = K; for (let u = .4; u < L; u += .55) { const own = down(u); if (own < .3) continue; const [x, z, nx, nz] = pt(u); for (let i = 0; i < 3; i++) { const off = .35 + 1.3 * g.r(), k2 = .2 + .24 * g.r(), X = x + nx * off, Z = z + nz * off; g.stone(X, hf.heightAt(X, Z) + k2 * .2 + (off < .8 ? .2 * own : 0), Z, k2 * 1.3, k2 * .8, k2, g.r() * 6.28, { color: COLORS[(g.r() * 5) | 0], jit: .15, round: .2 }); } }
}
/** Whether a wall at these places is seen from the road close by. */
const atRoad = (...places) => places.some(([x, z]) => nearRoad(x, z, LAID, 'climb'));
/** Steps let into the strip above, between two low cheeks. */
function flight(K, ctx, [x, z, dx, dz, k]) {
  const hf = ctx.heightfield, { foot, top } = wallAt(k), half = STEP_W / 2, at = (u, off) => [x + dx * u - dz * off, z + dz * u + dx * off];
  treads(K, hf, [at(-.7 - FORWARD, 0), at(FLIGHT.long + .5, 0)], STEP_W, { slope: .2, kerb: false }); K.frame(0, 0, 0, 0, -99);
  for (const e of [-1, 1]) { const line = [at(e < 0 ? -.05 - FORWARD : FLIGHT.long, e * half), at(e < 0 ? FLIGHT.long : -.05 - FORWARD, e * half)], up = (u) => (e < 0 ? u - FORWARD : FLIGHT.long - u); holding(K, line, () => top + .1, (u) => foot - DEEP + (top - foot) * clamp(up(u) / FLIGHT.long), { laid: atRoad([x, z]), back: .9, w: .42, h: .27 }); }
}
/** A hut for tools, its door towards the sea. */
function hut(K, ctx) {
  const hf = ctx.heightfield, { x, z, yaw } = HUT, y = hf.heightAt(x, z), g = K.s; K.frame(x, y, z, yaw, 0);
  block(K, { x0: -2.1, x1: 2.1, z0: -1.6, z1: 1.6, y0: -1, eave: 2.15, ridge: 'x', pitch: .36, color: BED, over: .22, verge: .1, ops: { f: [{ a0: .2, a1: 1.15, y0: 0, y1: 1.85 }], r: [{ a0: -.25, a1: .25, y0: 1.05, y1: 1.5 }] } });
  g.box(0, .8, .15, 2, 1.6, 1.4); g.stone(.68, 1.93, -1.62, 1.35, .2, .3, 0, { color: C.sand, jit: .04 }); g.quad('misc', [1.1, 0, -1.3], [.25, 0, -1.3], [.25, 1.83, -1.3], [1.1, 1.83, -1.3], [.05, .04, .03]);
  g.stone(.68, -.06, -1.95, 1.2, .24, .6, .03, { color: WALLS[1], flat: true });
  // the harvest: crates, a basket, a ladder against the wall and a rolled-up net
  crate(g, -.75, 0, -2, .55, .3, .4, .1); crate(g, -1.4, 0, -1.95, .55, .3, .4, -.15); crate(g, -1.08, .31, -1.97, .55, .3, .4, .3); basket(g, -.1, 0, -2.05);
  for (const e of [-.2, .2]) g.log([-1.7 + e, 0, -2.35], [-1.7 + e * .7, 2.5, -1.75], .028, .024, 6, { color: C.drift }); for (let i = 1; i < 8; i++) { const t = i / 8; g.log([-1.7 - .2 * (1 - .3 * t), 2.5 * t, -2.35 + .6 * t], [-1.7 + .2 * (1 - .3 * t), 2.5 * t, -2.35 + .6 * t], .016, .016, 5, { color: C.drift }); }
  g.log([1.5, .13, -2.1], [2.7, .13, -1.9], .13, .13, 9, { ch: 'misc', color: [.10, .2, .12], aux: LIN, irr: .2 }); g.frame(0, 0, 0, 0, 0);
}

/** @param {(z: number) => boolean} ours which part of the terraces, by z */
export const terraceSites = (ours) => [
  ...WALL_LINES.flatMap((own, i) => (ours(own.line[own.line.length >> 1][1]) ? [[`terrace-wall-${i}`, 3000 + i * 10, wall, own]] : [])),
  ...STEPS_AT.flatMap((own, i) => (ours(own[1]) ? [[`terrace-steps-${i}`, 6000 + i * 10, flight, own]] : [])),
  ...(ours(HUT.z) ? [['terrace-hut', 7001, hut]] : []),
];
