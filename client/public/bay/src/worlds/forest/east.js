// What stands beside the way through the east of Forest Island: the signpost at the gorge's north mouth, a sheepfold with its hut, a quarry of
// yellow sandstone, and high above it an old watchtower on the end of the ridge, with a footpath and a signpost of its own.
import { lerp, makeNoise, smoothstep } from '../../core/noise.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { C, fieldWall, laidStones, LIN, WALLS } from '../bay/buildings-kit.js';
import { signpost, voussoirs } from '../bay/buildings-parts.js';
import { SIGN_TO } from '../crossing/wayside.js';
import { beside, besideEast, FOLD, QUARRY, TOWER_PATH, WATCHTOWER } from './plan.js';
import { skin } from './plants.js';
import { freeAlong } from './rests.js';

const GREY = [WALLS[0], WALLS[1], WALLS[6], WALLS[7], WALLS[5]], DARK = [.1, .08, .06], SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** Laid stones along a line, with the dark of their joints behind them and one plain face for afar. at(u, y, k): k metres out of the wall. */
export function faced({ a, b, c }, long, low, top, at, { plain = [.5, .44, .36], step = 1, ...stones }) {
  laidStones(a, b, long, low, top, at, stones); const n = Math.ceil(long / step);
  for (let i = 0; i < n; i++) { const u0 = (i / n) * long, u1 = ((i + 1) / n) * long, Q = (k) => [at(u0, low(u0), k), at(u1, low(u1), k), at(u1, top(u1), k), at(u0, top(u0), k)]; for (const k of [a, b]) k.poly('misc', Q(-.03), SQUARE, DARK, LIN); c.poly('stone', Q(.03), [[u0, low(u0)], [u1, low(u1)], [u1, top(u1)], [u0, top(u0)]], plain, [0]); }
}
/** The same round a middle, seen from outside; u = 0 lies behind it, half way round it looks at the way. */
const round = (x, z, rad) => (half, R) => (u, y, k) => { const t = Math.PI + (u - half) / R, q = rad(y) + k; return [x + Math.sin(t) * q, y, z + Math.cos(t) * q]; };

// ---------- the signpost where the ways part ----------
const POST = beside(303, 2.9);
function mouthPost(K, { heightfield }) { signpost(K, heightfield, POST.x, POST.z, [SIGN_TO.gorge, SIGN_TO.headlands, SIGN_TO.bay]); }
/** Where the footpath to the watchtower begins. */
const TOWER_POST = besideEast(850, 2.9);
function towerPost(K, { heightfield }) { signpost(K, heightfield, TOWER_POST.x, TOWER_POST.z, [SIGN_TO.tower, SIGN_TO.cove, SIGN_TO.headlands]); }

// ---------- the sheepfold ----------
const PEN = { u: -1.6, v: .3, a: 6.2, b: 4.9 }, GATE = .24, HUT = { u: 6.2, v: 1.2, r: 1.75 };
/** Once round the pen, from one post of its gate to the other: x, z and which way the wall runs. */
const PEN_AT = (() => { const n = 96, P = Array.from({ length: n + 1 }, (_, i) => { const t = -Math.PI / 2 + GATE + ((2 * Math.PI - 2 * GATE) * i) / n; return FOLD.at(PEN.u + Math.cos(t) * PEN.a * (1 + .05 * Math.sin(3 * t)), PEN.v + Math.sin(t) * PEN.b * (1 + .06 * Math.cos(2 * t + 1))); }), S = [0]; for (let i = 1; i <= n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return { long: S[n], at: (u) => { let i = 1; while (i < n && S[i] < u) i++; const [a, b] = [P[i - 1], P[i]], t = (u - S[i - 1]) / (S[i] - S[i - 1]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(-(b[1] - a[1]), b[0] - a[0])]; } }; })();
function fold(K, { heightfield: hf }) {
  const { s: g } = K, P = FOLD, ground = (x, z) => hf.heightAt(x, z); K.frame(0, 0, 0, 0, -99);
  fieldWall(K, PEN_AT.at, PEN_AT.long, (u) => { const [x, z] = PEN_AT.at(u); return ground(x, z) + 1.12 + .07 * Math.sin(u * .9) - (u > 19 && u < 21.4 ? .42 * Math.sin(((u - 19) / 2.4) * Math.PI) : 0); }, ground, { th: .55, span: 1.2, w: .44, h: .26 }); // a few stones have fallen from it at the back
  K.frame(P.x, P.y, P.z, P.yaw, 0);
  for (let i = 0; i < 9; i++) { const u = -1.6 + g.r.range(-1.4, 1.4); g.stone(u, .08, PEN.v + PEN.b + g.r.range(.5, 1.3), .3, .2, .24, g.r() * 6, { color: GREY[i % 5], jit: .14, round: .2, vary: .2 }); }
  // the gate: two posts and a hurdle that stands open
  const w = PEN.a * Math.sin(GATE), v = PEN.v - PEN.b * 1.03; for (const e of [-1, 1]) { g.log([PEN.u + e * w, -.4, v], [PEN.u + e * w, 1.35, v], .075, .065, 9, { color: C.drift }); g.post(PEN.u + e * w, v, .1, -.4, 1.35); }
  for (let i = 0; i < 4; i++) g.log([PEN.u - w, .25 + i * .28, v + .08], [PEN.u - w - .55, .27 + i * .28, v - 2.3], .028, .024, 6, { color: C.drift, irr: .06 }); for (const t of [.12, .92]) g.log([PEN.u - w - .55 * t, .1, v + .08 - 2.38 * t], [PEN.u - w - .55 * t, 1.25, v + .08 - 2.38 * t], .03, .028, 6, { color: C.drift });
  // a trough hewn from one stone
  g.stone(-4.6, .1, 1.6, 1.5, .5, .62, .5, { color: C.sand, jit: .03, flat: true, round: .1 }); { const c = Math.cos(.5), s = Math.sin(.5), Q = [[-.6, -.2], [-.6, .2], [.6, .2], [.6, -.2]].map(([a, b]) => [-4.6 + a * c + b * s, .357, 1.6 - a * s + b * c]); g.poly('misc', Q, SQUARE, [.05, .075, .06], [.06, 0, 0, 0]); } g.box(-4.6, .1, 1.6, .75, .3, .31, .5);
  // the hut: a round of stones that closes to a dome, a low door, a slab over it
  const { u: X, v: Z, r: R } = HUT, wide = .42, H = 1.75, half = Math.PI * R, rad = (y) => (y < H ? R * (1.04 - .03 * y) : R * .985 * Math.sqrt(Math.max(0, 1 - ((y - H) / 1.35) ** 2))), at = round(X, Z, rad)(half, R), door = (u) => (Math.abs(u - half) < wide ? 1.42 : -.4);
  faced(K, 2 * half, door, () => H, at, { w: .36, h: .2, colors: GREY, step: .28 });
  for (let j = 0; j < 7; j++) { const y0 = H + j * .185, y1 = y0 + .2, q = rad(y0), n = Math.max(5, Math.round((q * 6.283) / .52)); for (let i = 0; i < n; i++) { const t = ((i + (j & 1) * .5) / n) * 6.283; g.stone(X + Math.sin(t) * (q - .2), y0 + .07, Z + Math.cos(t) * (q - .2), .58, .24, .5, t, { color: GREY[(i * 3 + j) % 5], jit: .07, round: .13, vary: .2 }); } g.lathe(X, y0, Z, [[Math.max(.02, q - .12), 0], [Math.max(.01, rad(y1) - .12), .2]], DARK, { seg: 14, aux: LIN }); } g.stone(X, H + 1.34, Z, .75, .16, .7, .4, { color: WALLS[1], jit: .06, flat: true, round: .1 });
  { const F = Z - rad(.7), D = F + .5; g.stone(X, 1.4, F + .16, 1.35, .2, .5, 0, { color: WALLS[1], jit: .04, flat: true, round: .1 }); K.occ(.45); for (const e of [-1, 1]) g.quad('stone', ...(e < 0 ? [[X - wide, -.2, F - .04], [X - wide, -.2, D], [X - wide, 1.42, D], [X - wide, 1.42, F - .04]] : [[X + wide, -.2, D], [X + wide, -.2, F - .04], [X + wide, 1.42, F - .04], [X + wide, 1.42, D]]), [.3, .26, .2]); g.quad('misc', [X + wide, -.2, D], [X - wide, -.2, D], [X - wide, 1.42, D], [X + wide, 1.42, D], [.014, .012, .01]); K.occ(1); }
  g.post(X, Z, R + .1, -.4, 3.1); K.frame(0, 0, 0, 0, -99); { const [x, z] = P.at(3.4, -4.6); g.frame(x, ground(x, z), z, P.yaw, 0); stoneSeat(g); } K.frame(0, 0, 0, 0, 0);
}

// ---------- the watchtower ----------
function watchtower(K) {
  const { s: g } = K, P = WATCHTOWER, R = 2.95, H = 9.4; K.frame(P.x, P.y, P.z, P.yaw, 0);
  const rad = (y) => R * (1.06 - .017 * y), half = Math.PI * R, at = round(0, 0, rad)(half, R), top = (u) => H - (u > 3 && u < 6.2 ? 1.3 * Math.sin(((u - 3) / 3.2) * Math.PI) : 0) + .05 * Math.sin(u * 2.1); // behind, a piece of its edge has come down
  faced(K, 2 * half, () => -1.2, top, at, { w: .66, h: .36, colors: [WALLS[0], WALLS[1], WALLS[5], WALLS[1], WALLS[6]], bulge: .07, step: .7 });
  // the edge from inside, and the platform a little below it
  const n = 30; for (let i = 0; i < n; i++) { const u0 = (i / n) * 2 * half, u1 = ((i + 1) / n) * 2 * half, o = -.62; g.quad('stone', at(u1, H - 1.45, o), at(u0, H - 1.45, o), at(u0, top(u0), o), at(u1, top(u1), o), [.42, .37, .3]); g.quad('stone', at(u0, top(u0), .02), at(u1, top(u1), .02), at(u1, top(u1), o), at(u0, top(u0), o), [.5, .44, .36]); if (g.r() < .8) { const m = (u0 + u1) / 2, [x, y, z] = at(m, top(m), -.3); g.stone(x, y + .05, z, .6, .2, .62, Math.PI + (m - half) / R, { color: GREY[i % 5], jit: .06, round: .13, vary: .2 }); } }
  g.poly('stone', Array.from({ length: 20 }, (_, i) => { const t = (-i / 20) * 6.283; return [Math.cos(t) * 2.5, H - 1.45, Math.sin(t) * 2.5]; }), Array.from({ length: 20 }, (_, i) => { const t = (i / 20) * 6.283; return [Math.cos(t) * 2.5, Math.sin(t) * 2.5]; }), [.4, .35, .28]);
  // a ring of corbels under the edge
  for (let i = 0; i < 26; i++) { const t = (i / 26) * 6.283, q = rad(H - 2) + .1; g.stone(Math.sin(t) * q, H - 2.05, Math.cos(t) * q, .3, .3, .42, t, { color: C.sand, jit: .03, flat: true, round: .1 }); }
  // the door lies high above the ground, as in all of them: whoever was inside drew the ladder up
  { const y = 3.5, F = -rad(y) - .16; voussoirs(g, [.5, 0, F], [-1, 0, 0], { u0: 0, u1: 1, y0: y, y1: y + 1.75, arch: .5 }, { w: .26, h: .1, color: C.sand }); g.poly('misc', [[.5, y, F - .02], [-.5, y, F - .02], ...Array.from({ length: 9 }, (_, i) => { const t = Math.PI - (i / 8) * Math.PI; return [Math.cos(t) * .5, y + 1.25 + Math.sin(t) * .5, F - .02]; })], Array.from({ length: 11 }, () => [0, 0]), [.013, .011, .01], LIN); g.stone(0, y - .1, F, 1.35, .2, .4, 0, { color: C.sand, jit: .02, flat: true, round: .08 });
    for (const e of [-1, 1]) { for (let k = 0; k < 5; k++) g.stone(e * (.64 + .06 * (k & 1)), y + .13 + k * .26, F + .02, .3 + .1 * (k & 1), .24, .16, 0, { color: C.sand, jit: .02, flat: true, round: .06 }); g.log([e * .24, -.1, F - 1.25], [e * .24, y + .5, F - .1], .045, .038, 7, { color: C.drift, irr: .05 }); } for (let k = 0; k < 11; k++) { const t = (k + .7) / 12, z = F - 1.25 + 1.15 * t, h = -.1 + (y + .6) * t; g.log([-.3, h, z], [.3, h, z], .024, .022, 6, { color: C.drift, irr: .06 }); } g.box(0, 1.6, F - .7, .32, 1.8, .55); }
  for (const [t, y] of [[Math.PI + 1.1, 5.6], [Math.PI - 1.25, 6.3], [.4, 5.8]]) { const q = rad(y) + .03, x = Math.sin(t), z = Math.cos(t); g.stone(x * q, y, z * q, .5, .95, .14, t, { color: C.sand, jit: .02, round: .08 }); g.beam([x * (q + .08), y - .34, z * (q + .08)], [x * (q + .08), y + .34, z * (q + .08)], .13, .02, { ch: 'misc', up: [x, 0, z], color: [.012, .011, .01], aux: LIN }); }
  // what has fallen lies behind it
  for (let i = 0; i < 26; i++) { const t = -.35 + g.r.range(-.55, .55), d = R + .6 + 2.1 * g.r() ** 1.5, s = .28 + .3 * g.r(); g.stone(Math.sin(t) * d, s * .2, Math.cos(t) * d, s * 1.2, s * .7, s, g.r() * 6, { color: GREY[i % 5], jit: .14, round: .16, vary: .2 }); }
  g.post(0, 0, R + .12, -1.2, H); K.frame(...(() => { const [x, z] = P.at(3.9, -3.4); return [x, P.y, z, P.yaw - .5]; })(), 0); stoneSeat(g); K.frame(0, 0, 0, 0, 0);
}

// ---------- the quarry ----------
const LONG = .92, HIGH = .42;
/** A face from which blocks were sawn: every one left its outline in the rock, row above row. */
function sawn({ a, b, c }, long, low, top, at) {
  const n = Math.max(1, Math.round(long / LONG)), w = long / n, rows = Math.round((STEPS.at(-1)[1] + 1) / HIGH), r = a.r;
  for (let i = -1; i < n; i++) for (let j = Math.floor(low / HIGH); j < rows; j++) {
    const u0 = Math.max(0, (i + (j & 1) * .5) * w), u1 = Math.min(long, (i + 1 + (j & 1) * .5) * w), y0 = Math.max(low, j * HIGH), y1 = (j + 1) * HIGH; if (u1 - u0 < .1 || y1 > top((u0 + u1) / 2) + .1 || y1 - y0 < .1) continue;
    const g = .012, P = [[u0 + g, y0 + g], [u1 - g, y0 + g], [u1 - g, y1 - g], [u0 + g, y1 - g]], color = a.tone(YELLOW[(r() * 4) | 0], .13), deep = .02 + .05 * r();
    a.cell(P, at, { h: deep, bev: .012, color, chop: .02, tilt: .006, flat: 1, ch: 'grit' }); b.poly('grit', P.map(([u, y]) => at(u, y, deep * .7)), P, color, [1]);
    for (const k of [a, b]) k.poly('misc', [[u0, y0], [u1, y0], [u1, y1], [u0, y1]].map(([u, y]) => at(u, y, 0)), SQUARE, [.34, .26, .16], LIN);
  }
  for (let i = 0; i < n; i++) { const y = top((i + .5) * w); if (y > low + .1) c.poly('stone', [[i * w, low], [(i + 1) * w, low], [(i + 1) * w, y], [i * w, y]].map(([u, v]) => at(u, v, .02)), [[i, low], [i + 1, low], [i + 1, y], [i, y]], [.7, .56, .37], [0]); }
}
const N = makeNoise(577), DUST = [.62, .5, .33], SOIL = [.235, .15, .088];
const YELLOW = [[.74, .6, .39], [.7, .55, .35], [.77, .65, .45], [.72, .58, .4]], STEPS = [[0, 4.4], [1.5, 7.8], [2.6, 10.6]];
function quarry(K, { heightfield: hf }) {
  const { s: g } = K, P = QUARRY, hw = P.long / 2 - .3, hd = P.deep / 2 - .3, front = 3 - hd; K.frame(P.x, P.y, P.z, P.yaw, 0);
  const land = (u, v) => { const [x, z] = P.at(u, v); return hf.heightAt(x, z) - P.y; };
  // three steps, each sawn straight down: along the left side, the back and the right side, as high as the hill is there
  STEPS.forEach(([out, high], j) => {
    const w = hw + out, d = hd + out, low = j ? STEPS[j - 1][1] - .1 : -.3, side = d - front, long = 2 * (side + w), corner = (u) => (u < side ? [w, front + u, -1, 0] : u < side + 2 * w ? [w - (u - side), d, 0, -1] : [-w, d - (u - side - 2 * w), 1, 0]);
    const top = (u) => { const [x, z, nx, nz] = corner(Math.max(0, Math.min(long - .01, u))), back = j < 2 ? STEPS[j + 1][0] - out : 1.2; return Math.max(low, Math.min(high, Math.ceil(land(x - nx * back, z - nz * back) / HIGH) * HIGH)); };
    const at = (u, y, k) => { const [x, z, nx, nz] = corner(Math.max(0, Math.min(long - .001, u))); return [x + nx * k, y, z + nz * k]; };
    for (const [u0, u1] of [[0, side], [side, side + 2 * w], [side + 2 * w, long]]) sawn(K, u1 - u0, low, (u) => top(u0 + u), (u, y, k) => at(u0 + .001 + u * ((u1 - u0 - .002) / (u1 - u0)), y, k));
    // what one could stand on above it, and what keeps walkers out of the rock
    for (let u = LONG / 2; u < long; u += LONG) { const [x, z, nx, nz] = corner(u), y = top(u), back = j < 2 ? STEPS[j + 1][0] - out : 1.2, tx = nz, tz = -nx; if (y <= low + .05) continue; g.poly('stone', [[x + tx * .47, y, z + tz * .47], [x - tx * .47, y, z - tz * .47], [x - tx * .47 - nx * back, y, z - tz * .47 - nz * back], [x + tx * .47 - nx * back, y, z + tz * .47 - nz * back]], [[u, 0], [u + .92, 0], [u + .92, back], [u, back]], [.6, .53, .41], [0]); if (!j) g.box(x - nx * .3, y / 2, z - nz * .3, .3 + .17 * Math.abs(nz), y / 2 + .2, .3 + .17 * Math.abs(nx)); }
  });
  // its floor: stone trodden to dust, that runs out towards the way
  { const U = 2 * hw + 1, V = P.deep - 1.2, dust = (u, v) => smoothstep(0, 2.2, Math.min(v + hd - .2, hw + .5 - Math.abs(u) + Math.max(0, v - front) * 2) + 1.6 * N.fbm(u * .4, v * .4, 3)); for (const [k, step] of [[K.a, .4], [K.b, .8], [K.c, 1.6]]) { const n = Math.round(U / step), m = Math.round(V / step), at = (i, j) => [-U / 2 + (i * U) / n, -hd + (j * V) / m]; skin(k, 'earth', n, m, (i, j) => { const [u, v] = at(i, j), t = dust(u, v), [x, z] = P.at(u, v); return [u, hf.heightAt(x, z) - P.y - .05 + .07 * smoothstep(0, .3, t), v]; }, (i, j) => { const [u, v] = at(i, j), w = 1 + .35 * N.fbm(u * 1.7, v * 1.7, 3); const t = smoothstep(0, .75, dust(u, v)); return DUST.map((c, e) => lerp(SOIL[e], c, t) * w); }, (i, j) => dust(...at(i + .5, j + .5)) > .04); } }
  // blocks as they came out of it: a stack, some that lie about, and one that is sawn half free
  const saw = (u, y, v, yaw = 0, k = 1) => g.stone(u, y, v, .9 * k, .4, .42, yaw, { color: YELLOW[(g.r() * 4) | 0], jit: .015, flat: true, round: .02, vary: .12 });
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5 - j; i++) for (const e of [0, 1]) if (!(j === 3 && e)) saw(-6.6 + i * .95 + j * .47, .2 + j * .41, 1.9 + e * .46, g.r.range(-.02, .02)); g.box(-4.7, .8, 2.1, 2.4, .85, .5);
  for (const [u, v, a, k] of [[3.1, 2.6, .5, 1], [4.4, 1.2, 1.9, 1], [1.7, 3.9, -.3, .8], [6.8, 3, .9, 1], [6.2, -2.4, 2.5, .7]]) { saw(u, .18, v, a, k); g.box(u, .1, v, .45 * k, .28, .22, a); } for (let i = 0; i < 40; i++) g.stone(g.r.range(-8.5, 8.5), .02, g.r.range(-1, 5), .1 + .16 * g.r(), .08, .1 + .1 * g.r(), g.r() * 6, { color: YELLOW[i % 4], jit: .2, round: .15 });
  // sheer legs with a pulley, that lifted them
  const legs = [[-1.4, 1.2], [1.4, 1.2], [0, 4.3]], tip = [0, 4.6, 2.1]; for (const [u, v] of legs) { g.log([u, -.15, v], [tip[0] - u * .06, tip[1] + .25, tip[2] - (v - 2.1) * .06], .085, .065, 8, { color: C.drift, irr: .06 }); g.box(u * .86, .9, 2.1 + (v - 2.1) * .86, .16, 1, .16); } for (let i = 0; i < 5; i++) g.rope([-.12, tip[1] - .02 + i * .03, 2.02], [.12, tip[1] + i * .03, 2.2], .01, .02); g.rope([0, 4.5, 2.1], [0, 1.15, 2.1], .001, .016); saw(0, .72, 2.1, .3); g.rope([-.3, .95, 2.1], [0, 1.25, 2.1], .001, .014); g.rope([.3, .95, 2.1], [0, 1.25, 2.1], .001, .014); g.box(0, .7, 2.1, .46, .3, .24, .3); g.rope([0, 4.45, 2.1], [2.6, .1, 3.6], .06, .014);
  g.frame(...(() => { const [x, z] = P.at(8, -3.6); return [x, hf.heightAt(x, z), z, P.yaw + .4]; })(), 0); stoneSeat(g); K.frame(0, 0, 0, 0, 0);
}

const north = [['forest-mouth-post', 5641, mouthPost], ['forest-fold', 5651, fold], ['forest-tower-post', 5681, towerPost]], south = [['forest-watchtower', 5661, watchtower], ['forest-quarry', 5671, quarry]];
/** North and south of the squares' border. */
export const eastSites = (isNorth) => (isNorth ? north : south);
const PLACES = [[FOLD, [[-1.6, .3, 6.6], [-4.4, .3, 5], [6.2, 1.2, 3.2], [3.4, -4.6, 1.6]]], [WATCHTOWER, [[0, 0, 5.2], [0, -4.6, 2.6]]], [QUARRY, [[0, 0, 7], [-6.5, 0, 6.5], [6.5, 0, 6.5], [-6, 6, 5], [0, 7, 5], [6, 6, 5]]]];
export const EAST_FREE = [{ x: POST.x, z: POST.z, r: 1.2 }, { x: TOWER_POST.x, z: TOWER_POST.z, r: 1.2 }, ...freeAlong(TOWER_PATH, 1.4), ...PLACES.flatMap(([P, list]) => list.map(([u, v, r]) => { const [x, z] = P.at(u, v); return { x, z, r, grass: P !== QUARRY }; }))];
