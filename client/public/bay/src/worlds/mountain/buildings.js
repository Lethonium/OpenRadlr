// What people have left on the mountain: a chapel in ruins on the summit with the path up to it, a place to sit, a balcony over the hairpins, and a
// store for snow. Built from the bay's kit; heights and lengths in metres, a building's front looks along -z.
import { clamp, makeNoise } from '../../core/noise.js';
import { TURNS } from '../../island/roads.js';
import { SUMMIT } from '../../island/massif.js';
import { CHAPEL_Y } from '../../island/shape.js';
import { C, FE, fieldWall, WALLS } from '../bay/buildings-kit.js';
import { stoneSeat, surveyPillar } from '../bay/buildings-hill.js';
import { treads } from '../bay/buildings-parts.js';
const N = makeNoise(88), TOP = TURNS[1], LIMESTONE = [[.52, .47, .39], [.56, .51, .44], [.46, .42, .36], [.58, .50, .39]], BEDDING = [.50, .455, .385];

/** The ruin's floor in the middle; it looks down at the bay. */
export const CHAPEL = Object.freeze({ x: SUMMIT.x, y: CHAPEL_Y + 0.3, z: SUMMIT.z, yaw: -2.36, w: 5.6, l: 8.4 });
const FOOT = -4.6;

/** A wall from a to b that has lost its top: top(u) = height at u metres, ops = openings as in BayKit.wall. */
function brokenWall(K, [ax, az], [bx, bz], thick, top, { ops = [], y0 = FOOT } = {}) {
  const { s: g } = K, L = Math.hypot(bx - ax, bz - az), U = [(bx - ax) / L, 0, (bz - az) / L], n = [-U[2], U[0]], h = thick / 2, at = (u, y, k) => [ax + U[0] * u + n[0] * k, y, az + U[2] * u + n[1] * k], yaw = Math.atan2(-U[2], U[0]);
  const bend = Array.from({ length: Math.ceil(L / .5) }, (_, i) => i * .5), O = at(0, 0, h), P = at(L, 0, -h), turned = ops.map((o) => ({ ...o, u0: L - o.u1, u1: L - o.u0 }));
  g.wall('stone', O, U, L, y0, 7, BEDDING, { ops, top, bend }); g.wall('stone', P, [-U[0], 0, -U[2]], L, y0, 7, BEDDING, { ops: turned, top: (u) => top(L - u), bend: bend.map((u) => L - u) }); for (const o of ops) g.reveal('stone', O, U, o, thick, BEDDING);
  for (const [u, e] of [[0, -1], [L, 1]]) { const q = [at(u, y0, h), at(u, y0, -h), at(u, top(u), -h), at(u, top(u), h)]; g.quad('stone', ...(e > 0 ? q : [q[1], q[0], q[3], q[2]]), BEDDING); }
  for (let u = 0; u < L - .05;) { const l = Math.min(.28 + .34 * g.r(), L - u), m = u + l / 2, y = top(m), p = at(m, 0, 0); g.quad('stone', at(u, top(u), h), at(u + l, top(u + l), h), at(u + l, top(u + l), -h), at(u, top(u), -h), BEDDING); g.stone(p[0] + (g.r() - .5) * .06, y - .02 + .06 * g.r(), p[2] + (g.r() - .5) * .06, l - .02, .26 + .1 * g.r(), thick * (.82 + .24 * g.r()), yaw + (g.r() - .5) * .1, { color: LIMESTONE[Math.floor(g.r() * 4)], jit: .12, round: .16, vary: .16 }); u += l; }
  const n2 = Math.max(1, Math.round(L / 1.2)); for (let i = 0; i < n2; i++) { const m = (i + .5) * L / n2; if (ops.some((o) => o.y0 < .4 && m > o.u0 && m < o.u1)) continue; const p = at(m, 0, 0), y = top(m); g.box(p[0], (y + y0) / 2, p[2], L / n2 / 2 + .02, (y - y0) / 2, h, yaw); }
}
/** A round arch of single stones over the nave, inner radius R, from the height y on. */
function standingArch(K, z, R, y, deep) {
  const { s: g } = K, n = 17; for (let i = 0; i < n; i++) {
    const a = Math.PI * i / n + .008, b = Math.PI * (i + 1) / n - .008, w = .46 + .1 * g.r(), f = z - deep / 2 - .03 * g.r(), e = z + deep / 2 + .03 * g.r(), color = g.tone(LIMESTONE[i % 3], .14), p = (t, r, q) => [Math.cos(t) * r, y + Math.sin(t) * r, q], q = (...c) => g.quad('stone', ...c, color);
    q(p(a, R, f), p(b, R, f), p(b, R + w, f), p(a, R + w, f)); q(p(b, R, e), p(a, R, e), p(a, R + w, e), p(b, R + w, e)); q(p(a, R + w, f), p(b, R + w, f), p(b, R + w, e), p(a, R + w, e)); q(p(b, R, f), p(a, R, f), p(a, R, e), p(b, R, e)); q(p(a, R, e), p(a, R, f), p(a, R + w, f), p(a, R + w, e)); q(p(b, R, f), p(b, R, e), p(b, R + w, e), p(b, R + w, f));
  }
}
export function chapelRuin(K) {
  const { s: g, a } = K, r = g.r, X = CHAPEL.w / 2, Z = CHAPEL.l / 2, T = .6, x = X - T / 2, z = Z - T / 2, rough = (u, k) => .22 * N.n2(u * .9 + k, k * 3.1) + .12 * N.n2(u * 2.3, k), ARCH = -.4; K.frame(CHAPEL.x, CHAPEL.y, CHAPEL.z, CHAPEL.yaw, 0);
  // Beside the arch the long walls still stand; towards both ends they have come down.
  const side = (at, k) => (u) => Math.max(.45, 2.75 - .52 * Math.max(0, Math.abs(at(u) - ARCH) - .55) + rough(u, k));
  brokenWall(K, [x, z], [x, -z], T, side((u) => z - u, 1), { ops: [{ u0: 2.1, u1: 2.55, y0: 1.05, y1: 1.6 }] }); brokenWall(K, [-x, -z], [-x, z], T, side((u) => u - z, 2));
  brokenWall(K, [-X, z], [X, z], T, (u) => 1.05 + 2.5 * Math.exp(-(((u - 3.1) / 1.35) ** 2)) + rough(u, 3), { ops: [{ u0: 2.85, u1: 3.4, y0: 1.35, y1: 2.35, arch: .275 }] });
  brokenWall(K, [X, -z], [.68, -z], T, (u) => 1.95 - .35 * u + rough(u, 4)); brokenWall(K, [-.68, -z], [-X, -z], T, (u) => 1.15 - .2 * u + rough(u, 5));
  standingArch(K, ARCH, X - T, 2.72, .58);
  g.log([0, 2.72 + X - T + .3, ARCH], [0, 2.72 + X + .75, ARCH], .025, .02, 6, { ch: 'misc', color: C.rust, aux: FE, irr: 0 }); g.log([-.24, 2.72 + X + .5, ARCH], [.24, 2.72 + X + .53, ARCH], .02, .02, 6, { ch: 'misc', color: C.rust, aux: FE, irr: 0 });
  // floor: flags with gaps where grass comes up, over trodden earth
  g.poly('earth', [[-X + T, -.05, Z - T], [X - T, -.05, Z - T], [X - T, -.05, -Z], [-X + T, -.05, -Z]], [[0, 0], [4.4, 0], [4.4, 8], [0, 8]], [.50, .45, .37]); g.box(0, FOOT / 2, 0, X, -FOOT / 2, Z);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 10; j++) if (r() < .74) g.slab(-X + T + (i + .5) * .733, .01 + .02 * r(), -Z + T + (j + .5) * .72 - .06, .71, .7, .12, (r() - .5) * .06, { ch: 'conc', color: g.tone([.47, .43, .36], .14), jit: .06, chop: .1, tilt: .03 });
  // altar, and what has fallen down
  g.stone(0, .42, 2.95, 1.25, .86, .55, 0, { color: C.sand, jit: .05, round: .08 }); g.stone(.04, .93, 2.93, 1.66, .16, .8, .03, { color: [.60, .55, .47], jit: .04, flat: true, round: .1 }); g.box(0, .5, 2.95, .8, .5, .4);
  for (let i = 0; i < 26; i++) { const left = i % 2, q = left ? [-1.5 - .55 * r(), 1.2 + 2 * r()] : [1.2 + .8 * r(), -2.9 + 1.6 * r()], k = .18 + .34 * r(); (i < 14 ? g : a).stone(q[0], .08 + k * .28 + (i % 5 === 0 ? .22 : 0), q[1], k * 1.3, k * .8, k, r() * 6.28, { color: LIMESTONE[i % 4], jit: .16, round: .2, vary: .16 }); }
  g.box(-1.75, .2, 2.2, .4, .22, .9);
  // steps down from the door to the rock
  for (let i = 0; i < 9; i++) { const y = -.27 * i, d = -Z - .2 - i * .4; if (i && y < K.H(0, d) - .1) break; for (const e of [-1, 1]) g.stone(e * .52, y - .62, d, 1.02, 1.2, .46, (r() - .5) * .03, { color: LIMESTONE[(i + e + 1) % 4], jit: .03, flat: true, round: .06 }); g.box(0, y - .62, d, 1.04, .6, .22); }
  g.frame(CHAPEL.x, 0, CHAPEL.z, CHAPEL.yaw, 0); const [px, , pz] = g.world(-4.9, 0, 3.4), y = K.H(-4.9, 3.4); g.frame(px, y, pz, .4, 0); surveyPillar(g); g.frame(0, 0, 0, 0);
}
/** Steps in the rock from the lane's end up to the chapel. */
export function pathUp(K, ctx) {
  const door = [CHAPEL.x - Math.sin(CHAPEL.yaw) * 7.6, CHAPEL.z - Math.cos(CHAPEL.yaw) * 7.6], dx = door[0] - TOP.x, dz = door[1] - TOP.z, l = Math.hypot(dx, dz), from = [TOP.x + dx / l * (TOP.r + 1.4), TOP.z + dz / l * (TOP.r + 1.4)], bend = (t, off) => [from[0] + (door[0] - from[0]) * t - dz / l * off, from[1] + (door[1] - from[1]) * t + dx / l * off];
  treads(K, ctx.heightfield, [from, bend(.3, 1.6), bend(.62, -1.3), door], 1.5, { slope: .2, from: .3 });
}
/** A stone seat at the south-western rim of the level place, beside the lane that comes in from the west: the sunset over the sea. */
export const SEAT = Object.freeze({ x: TOP.x - 7.2, z: TOP.z + 7.3 });
export function summitSeat(K, ctx) { const g = K.s, { x, z } = SEAT; g.frame(x, ctx.heightfield.heightAt(x, z), z, Math.PI / 2, 0); stoneSeat(g); g.frame(0, 0, 0, 0); }

/** Where the slope breaks off below a hairpin; it looks at the bay. */
export const BALCONY = Object.freeze({ x: -1860, z: -296, yaw: -1.77 });
export function balcony(K, ctx) {
  const { x, z, yaw } = BALCONY, hf = ctx.heightfield, R = 4.6, half = 1.25, L = 2 * half * R, toView = Math.atan2(-Math.sin(yaw), -Math.cos(yaw)), at = (u) => { const t = toView - half + u / R; return [x + Math.sin(t) * R, z + Math.cos(t) * R, t]; };
  const lowest = Math.min(...[0, .25, .5, .75, 1].map((q) => hf.heightAt(...at(q * L)))), high = (u) => { const [a, b] = at(u); return Math.max(hf.heightAt(a, b), lowest) + .62 - .3 * (1 - clamp(Math.min(u, L - u) / 1.4)) + .04 * Math.sin(u * 1.7); };
  K.frame(0, 0, 0, 0, -99); fieldWall(K, at, L, high, (a, b) => hf.heightAt(a, b)); const g = K.s, [sx, sz] = [x + Math.sin(yaw) * .8, z + Math.cos(yaw) * .8]; g.frame(sx, hf.heightAt(sx, sz), sz, yaw, 0); stoneSeat(g); g.frame(0, 0, 0, 0);
}
/** A round store without its roof, where snow was pressed into ice for the summer. */
export const SNOW_PIT = Object.freeze({ x: -1876, z: -528, r: 4.4, yaw: Math.PI / 2 });
export function snowPit(K, ctx) {
  const { x, z, yaw } = SNOW_PIT, hf = ctx.heightfield, R = 3.7, door = Math.atan2(-Math.sin(yaw), -Math.cos(yaw)), gap = .2, L = (2 * Math.PI - 2 * gap) * R, y = hf.heightAt(x, z), at = (u) => { const t = door + gap + u / R; return [x + Math.sin(t) * R, z + Math.cos(t) * R, t]; }, g = K.s;
  K.frame(0, 0, 0, 0, -99); fieldWall(K, at, L, (u) => y + 1.75 + .1 * Math.sin(u * .8) - .75 * Math.exp(-(((u - L * .62) / 1.7) ** 2)), (a, b) => Math.min(y, hf.heightAt(a, b)), { th: .8, w: .38, h: .24, colors: [...LIMESTONE, WALLS[1], WALLS[4]] });
  g.frame(x, y, z, yaw, 0); // the door looks along -z
  for (const e of [-1, 1]) { g.stone(e * .93, .55, -R + .02, .36, 1.5, .84, 0, { color: C.sand, jit: .05, round: .07 }); g.box(e * .93, .55, -R + .02, .18, .75, .42); } g.stone(0, 1.42, -R + .02, 2.3, .28, .8, .01, { color: LIMESTONE[1], jit: .05, flat: true, round: .1 }); g.box(0, 1.46, -R + .02, 1.1, .12, .4);
  const n = 26; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, k = R - .3; g.poly('earth', [[0, .07, 0], [Math.sin(a) * k, .05, Math.cos(a) * k], [Math.sin(b) * k, .05, Math.cos(b) * k]], [[0, 0], [Math.sin(a) * k, Math.cos(a) * k], [Math.sin(b) * k, Math.cos(b) * k]], [.30, .27, .22]); }
  for (let i = 0; i < 15; i++) { const a = g.r() * 6.28, d = 2.7 * Math.sqrt(g.r()), k = .2 + .3 * g.r(); g.stone(Math.sin(a) * d, .1 + k * .2, Math.cos(a) * d + .4, k * 1.3, k * .7, k, a, { color: LIMESTONE[i % 4], jit: .16, round: .2 }); } g.frame(0, 0, 0, 0);
}
