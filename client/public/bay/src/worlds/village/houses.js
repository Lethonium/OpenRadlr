// The houses of the village, each from its line in plan.js: walls, windows with shutters, a door, a clay roof, and what its people have added.
// Seen from inside its frame a house stands around the middle, its front along x at z0, looking to -z.
import { lerp, rng } from '../../core/noise.js';
import { bench, C, FE, foliage, LIN, pot, shutter } from '../bay/buildings-kit.js';
import { block, paving, voussoirs } from '../bay/buildings-parts.js';
import { doorLeaf, windowUnit } from '../bay/buildings-house.js';
import { bougainvillea, TINTS } from './climbers.js';
import { CHURCH, HOUSES } from './plan.js';

export const WALL = { white: [.80, .775, .71], ochre: [.72, .52, .29], rose: [.70, .47, .36], cream: [.78, .69, .52], sand: [.66, .55, .41], stone: [.60, .51, .39] };
export const PAINT = { green: C.green, blue: [.055, .15, .27], red: [.30, .06, .04], brown: [.20, .11, .06], grey: [.36, .38, .37], teal: [.06, .24, .23] };
/** Longer tiles for the many roofs of the village. */
export const TILES = { row: .5, lips: 1 };
const FLOOR = .16, STOREY = 2.75, T = .42, LOFT = .95, IRON = { ch: 'misc', color: C.iron, aux: FE }, UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Whether another house stands within reach (m) of a place given in the frame of h. */
function crowded(all, h, u, v, reach) {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw), x = h.x + c * u + s * v, z = h.z - s * u + c * v;
  return all.some((o) => { if (o === h) return false; const a = x - o.x, b = z - o.z, n = Math.cos(o.yaw), m = Math.sin(o.yaw); return Math.abs(a * n - b * m) < o.w / 2 + reach && Math.abs(a * m + b * n) < o.l / 2 + reach; });
}
/** Draws something with its own middle and direction, given in the frame of the house. */
function turned(K, g, x, y, z, yaw, draw) { const { ox, oy, oz, yaw: own, ground } = g, p = g.world(x, y, z); g.frame(p[0], p[1], p[2], own + yaw, ground - y); draw(); g.frame(ox, oy, oz, own, ground); }

// ---------- doors and windows ----------
/** A leaf of upright boards, hinged at x = 0, its front to -z. */
export function plankLeaf(g, w, h, col) {
  const n = Math.max(3, Math.round(w / .19)); for (let i = 0; i < n; i++) g.beam([w * (i + .5) / n, .01, 0], [w * (i + .5) / n, h, 0], w / n - .006, .045, { color: col, vary: .12, up: [0, 0, 1], chamfer: .006 });
  for (const y of [.28, h - .3]) g.beam([.02, y, -.03], [w * .7, y, -.03], .012, .045, { ...IRON, caps: false }); g.ring(w - .13, 1.03, -.045, .05, .009, 'z', C.iron, { n: 10, m: 4, aux: FE });
}
function door(K, z, o, col) {
  const g = K.s, w = o.a1 - o.a0, h = o.y1 - o.y0, c = (o.a0 + o.a1) / 2;
  if (o.arch && w > 1.4) for (const e of [-1, 1]) turned(K, g, c + e * w / 2, o.y0, z + .3, 0, () => { // a gate of two leaves under its arch
    const n = 5, q = w / 2; for (let i = 0; i < n; i++) { const u = q * (i + .5) / n, out = 1 - u / q, top = h - o.arch + o.arch * Math.sqrt(Math.max(0, 1 - out * out)); g.beam([-e * u, .01, 0], [-e * u, top, 0], q / n - .008, .05, { color: col, vary: .14, up: [0, 0, 1], chamfer: .006 }); }
    for (const y of [.4, 1.5]) g.beam([-e * .03, y, -.035], [-e * (q - .05), y, -.035], .014, .06, { ...IRON, caps: false });
  });
  else turned(K, g, o.a0, o.y0, z + .27, 0, () => (o.arch ? doorLeaf(g, w, h, col) : plankLeaf(g, w, h, col)));
  if (o.arch) voussoirs(g, [o.a1, 0, z - .015], [-1, 0, 0], { u0: 0, u1: w, y0: o.y0 - .02, y1: o.y1, arch: o.arch }, { w: w > 1.4 ? .3 : .22, h: .04, color: C.sand });
  else { for (const e of [-1, 1]) for (let i = 0, y = o.y0; y < o.y1 - .1; i++) { const t = Math.min(.42, o.y1 - y), l = .2 + (i & 1) * .12; g.stone(c + e * (w / 2 + l / 2), y + t / 2, z + .01, l, t - .012, .13, 0, { color: C.sand, jit: .03, round: .08, vary: .14 }); y += t; } g.stone(c, o.y1 + .13, z + .01, w + .62, .26, .15, 0, { color: C.lime, jit: .03, round: .08 }); }
  if (o.y0 < 1) g.stone(c, o.y0 / 2 - .07, z - .22, w + .5, o.y0 + .14, .52, 0, { color: C.lime, jit: .02, flat: true, round: .1 });
}
const AX = { f: Math.PI, b: 0, r: Math.PI / 2, l: -Math.PI / 2 };
/** Shutters closed over a window: its people are out, or asleep. */
function closed(K, side, plane, o, col) { const yaw = AX[side], cs = Math.cos(yaw), sn = Math.sin(yaw), along = side === 'f' || side === 'b', c = (o.a0 + o.a1) / 2, q = (o.a1 - o.a0) / 2; for (const u of [-q, .004]) { const x = (along ? c : plane) + cs * u - sn * .05, z = (along ? plane : c) - sn * u - cs * .05; shutter(K, x, o.y0, z, q - .008, o.y1 - o.y0, yaw, col); } }

// ---------- what the people have added ----------
function lantern(g, x, y, z) { g.lantern(x, y, z - .32, 1.05, 1.25); g.beam([x, y + .24, z + .02], [x, y + .24, z - .34], .022, .022, { ...IRON }); g.log([x, y - .05, z], [x, y + .22, z - .2], .009, .009, 5, { ...IRON, irr: 0 }); }
function balcony(g, x, y, z, w) {
  const d = .82; g.slab(x, y, z - d / 2, w, d, .13, 0, { ch: 'conc', color: C.lime, jit: .01 }); for (const e of [-1, 1]) { g.stone(x + e * (w / 2 - .25), y - .24, z - .22, .16, .26, .44, 0, { color: C.sand, jit: .03, round: .12 }); }
  const bar = (a, b, t = .016) => g.beam(a, b, t, t, { ...IRON, caps: false }), top = y + .98, n = Math.round(w / .13), m = Math.round(d / .13);
  for (let i = 0; i <= n; i++) { const u = x - w / 2 + .03 + (w - .06) * i / n; bar([u, y, z - d + .04], [u, top, z - d + .04]); } for (const e of [-1, 1]) { const u = x + e * (w / 2 - .03); for (let i = 1; i < m; i++) bar([u, y, z - d * i / m], [u, top, z - d * i / m]); bar([u, top, z], [u, top, z - d + .03], .035); } bar([x - w / 2, top, z - d + .04], [x + w / 2, top, z - d + .04], .035);
  for (const e of [-1, 1]) pot(g, x + e * (w / 2 - .24), y, z - d + .26, .85);
}
/** A vine led along the front on two wires. */
function vine(K, x0, x1, z, detail) {
  const g = K.s, r = g.r, y = 2.5, out = .5, L = x1 - x0; for (const [o, h] of [[out, y], [out * .5, y + .07]]) g.log([x0, h, z - o], [x1, h, z - o], .007, .007, 4, { ...IRON, irr: 0, caps: false }); for (let u = x0; u < x1 + .1; u += L / Math.ceil(L / 2)) g.beam([u, y + .1, z], [u, y - .01, z - out - .05], .03, .03, IRON);
  let p = [x0 + .12, -.15, z - .16]; for (const q of [[x0 + .2, .9, z - .1], [x0 + .08, 1.8, z - .14], [x0 + .3, y - .02, z - .3], [x0 + L * .4, y + .06, z - .34], [x0 + L * .8, y + .05, z - .28]]) { g.log(p, q, .05 - .008 * q[1], .04 - .008 * q[1], 6, { color: [.20, .14, .10], irr: .2 }); p = q; }
  for (let i = 0; i < L * 7; i++) { const u = r(), x = x0 + u * L, v = z - .08 - r() * (out + .1), h = y - .02 + .1 * r(); foliage(K.a, x, h, v, .3, .26, Math.round(17 * detail), .07, r() < .12 ? [.26, .2, .05] : [.11, .19, .045]); for (const k of [K.b, K.c]) if (k === K.b || i % 3 === 0) k.soft(x, h + .1, v, k === K.b ? .56 : .9, .16, .5, [.085, .145, .035], { nu: 6, nv: 3, e: 1, aux: LIN }); }
  for (let i = 0; i < L * .8; i++) { const x = x0 + r() * L, v = z - .15 - r() * .3; for (let j = 0; j < 7; j++) K.a.soft(x + (r() - .5) * .08, y - .05 - j * .028, v + (r() - .5) * .08 * (1 - j / 8), .036, .036, .036, [.13, .05, .13], { nu: 5, nv: 3, e: 1, aux: [.4, 0, 0, 0] }); }
}
function woodpile(g, x, z) {
  const r = g.r, w = 1.5, R = .075; for (let j = 0; j < 7; j++) for (let i = 0; i < 10 - (j & 1); i++) { const k = R * (.8 + .3 * r()); g.log([x - w / 2 + R + (i + (j & 1) / 2) * .15, .09 + j * .132, z - .5 - .05 * r()], [x - w / 2 + R + (i + (j & 1) / 2) * .15, .09 + j * .132, z - .04], k, k, 6, { color: r() < .4 ? C.oak : C.pine, vary: .3, irr: .1 }); }
  for (const e of [-1, 1]) g.beam([x + e * (w / 2 + .05), -.1, z - .26], [x + e * (w / 2 + .05), 1.15, z - .26], .07, .07, { color: C.drift }); g.box(x, .5, z - .27, w / 2 + .08, .55, .27);
}
function awning(g, x0, x1, z) {
  const y = 2.98, out = 2.1, low = 2.42, n = Math.round((x1 - x0) / .32) | 1, d = (x1 - x0) / n; for (let i = 0; i < n; i++) { const a = x0 + i * d, b = a + d, c = i & 1 ? [.76, .72, .63] : [.10, .24, .15], P = [[a, low, z - out], [a, y, z], [b, y, z], [b, low, z - out]], e = [[a, low - .2, z - out - .01], [a, low, z - out], [b, low, z - out], [b, low - .2, z - out - .01]]; for (const q of [P, e]) { g.poly('misc', q, UV, c, LIN); g.poly('misc', [...q].reverse(), UV, c.map((v) => v * .6), LIN); } }
  g.log([x0 - .05, low + .02, z - out], [x1 + .05, low + .02, z - out], .02, .02, 6, { ...IRON, irr: 0 }); for (const u of [x0 + .1, x1 - .1]) g.beam([u, 2.25, z], [u, low, z - out + .05], .025, .025, IRON);
}
/** Steps of stone along the side e (-1 or 1) of the house, up to a landing before the door of the upper floor. */
function stair(g, h, e, y) {
  const x0 = e * h.w / 2, wide = 1.08, n = 15, run = .275, rise = y / n, from = -h.l / 2 + .15, land = from + n * run, end = Math.min(h.l / 2, land + 1.35), X = x0 + e * wide / 2, face = x0 + e * wide;
  for (let i = 0; i < n; i++) { const top = rise * (i + 1), z = from + (i + .5) * run; g.stone(X, top - .1, z, wide + .06, .2, run + .05, 0, { color: g.tone(C.sand, .12), jit: .025, flat: true, round: .1 }); g.box(X, top / 2 - 1.5, z, wide / 2, top / 2 + 1.5, run / 2 + .02); }
  g.slab(X, y, (land + end) / 2, wide + .06, end - land, .12, 0, { color: C.sand, ch: 'grit' }); g.box(X, y / 2 - 1.5, (land + end) / 2, wide / 2, y / 2 + 1.5, (end - land) / 2);
  const L = end - from, top = (z) => Math.min(y - .1, Math.max(.05, (z - from) / run * rise - .06)); if (e > 0) g.wall('stone', [face, 0, end], [0, 0, -1], L, -3.2, y, WALL.stone, { top: (u) => top(end - u), bend: [end - land] }); else g.wall('stone', [face, 0, from], [0, 0, 1], L, -3.2, y, WALL.stone, { top: (u) => top(from + u), bend: [land - from] });
  g.wall('stone', e > 0 ? [x0, 0, end] : [face, 0, end], [1, 0, 0], wide, -3.2, y - .1, WALL.stone); // the end below the landing
  const rail = (a, b) => g.log(a, b, .016, .016, 6, { ...IRON, irr: 0 }), q = face - e * .06; for (const z of [from + run, (from + land) / 2, land]) rail([q, (z - from) / run * rise - .1, z], [q, (z - from) / run * rise + .92, z]); rail([q, rise + .92, from + run], [q, y + .92, land]); rail([q, y + .92, land], [q, y + .92, end - .04]); rail([q, y - .1, end - .04], [q, y + .92, end - .04]);
  g.box(q, y + .45, (land + end) / 2, .03, .5, (end - land) / 2); g.box(X, y + .45, end - .04, wide / 2, .5, .03); return { z: (land + end) / 2 };
}
/** A covered walk behind three arches, open to the front. */
function arcade(K, h, ops, ch, color, deep) {
  const g = K.s, x0 = -h.w / 2 + T, x1 = h.w / 2 - T, z = -h.l / 2, back = z + deep, top = FLOOR + STOREY - .14, dark = color.map((v) => v * .92);
  K.occ(.62); g.wall(ch, [x1, 0, back], [-1, 0, 0], x1 - x0, FLOOR, top, dark, { ops: [{ u0: x1 - ops.door.a1, u1: x1 - ops.door.a0, y0: FLOOR, y1: ops.door.y1 }] }); g.wall(ch, [x0, 0, back], [0, 0, -1], deep - T, FLOOR, top, dark); g.wall(ch, [x1, 0, z + T], [0, 0, 1], deep - T, FLOOR, top, dark); g.wall(ch, [x0, 0, z + T], [1, 0, 0], x1 - x0, FLOOR, top, dark, { ops: ops.arches.map((o) => ({ u0: o.a0 - x0, u1: o.a1 - x0, y0: o.y0, y1: o.y1 })) });
  g.quad('wood', [x0, top, z + T], [x1, top, z + T], [x1, top, back], [x0, top, back], C.oak); for (let x = x0 + .4; x < x1; x += .75) g.beam([x, top - .08, z + T], [x, top - .08, back], .12, .16, { color: C.oak, caps: false });
  K.occ(1); paving(g, x0, x1, z + .02, back, FLOOR, { size: .9, row: .7, color: C.sand, ch: 'grit' }); g.box(0, FLOOR - .5, z + deep / 2, h.w / 2 - .02, .5, deep / 2);
  g.box(0, 2, (back + h.l / 2) / 2, h.w / 2, 5, (h.l / 2 - back) / 2); for (const e of [-1, 1]) g.box(e * (h.w / 2 - T / 2), 2, z + deep / 2, T / 2, 5, deep / 2);
  let u = -h.w / 2; for (const o of [...ops.arches, { a0: h.w / 2 }]) { g.box((u + o.a0) / 2, 2, z + T / 2, (o.a0 - u) / 2, 5, T / 2); u = o.a1; }
}

// ---------- a house ----------
/** @param {object} K the site's kits @param {object} ctx heights and quality @param {object} h its line in plan.js @param {object[]} all what stands around it */
export function house(K, ctx, h, all = [...HOUSES, CHURCH]) {
  const r = rng(Math.round((h.x * 7 + h.z * 13 + h.w * 101) * 3) >>> 0), g = K.s, has = (what) => h.extras.includes(what), detail = ctx.quality.detail;
  K.tiles = TILES; K.frame(h.x, h.y, h.z, h.yaw, 0);
  const stone = h.wall === 'stone', ch = stone ? 'stone' : 'plaster', color = g.tone(WALL[h.wall], .05), col = PAINT[h.shutters], x0 = -h.w / 2, x1 = h.w / 2, z0 = -h.l / 2, z1 = h.l / 2, eave = FLOOR + h.floors * STOREY + .12 + (has('loft') ? LOFT : 0);
  const n = Math.max(2, Math.floor((h.w - .7) / 2.3)), wide = (h.w - .9) / n, bay = (i) => x0 + .45 + wide * (i + .5), upper = FLOOR + STOREY, ground = (x, z) => K.H(x, z);
  // the door, and what stands in the other bays
  const dBay = Math.floor(r() * n), gate = has('arch'), dw = gate ? 1.9 + .2 * r() : 1.05, round = gate || (!has('arches') && r() < .45), dr = { a0: bay(dBay) - dw / 2, a1: bay(dBay) + dw / 2, y0: FLOOR, y1: FLOOR + (gate ? 2.5 : round ? 2.22 : 2.12), arch: gate ? dw / 2 * .9 : round ? .6 : 0 };
  const others = Array.from({ length: n }, (_, i) => i).filter((i) => i !== dBay).sort((a, b) => Math.abs(b - dBay) - Math.abs(a - dBay)), taken = new Set(), take = () => { const i = others.find((q) => !taken.has(q)); if (i !== undefined) taken.add(i); return i; };
  const flowersAt = has('flowers') ? take() : undefined, pileAt = has('woodpile') ? take() : undefined, benchAt = has('bench') ? take() ?? others[0] : undefined, bare = new Set([flowersAt, pileAt]);
  const ops = { f: [], b: [], l: [], r: [] }, win = (c, f, small) => { const w = small ? .72 : lerp(.86, .98, r()), low = FLOOR + f * STOREY + (small ? 1.15 : f ? .8 : .98), high = low + (small ? .85 : f && f === h.floors - 1 && h.floors > 2 ? .95 : 1.22); return { a0: c - w / 2, a1: c + w / 2, y0: low, y1: high, glass: true }; };
  // the front
  let arches = null; if (has('arches')) { const w = (h.w - 1.1) / 3 - .45; arches = [-1, 0, 1].map((i) => ({ a0: i * (w + .45) - w / 2, a1: i * (w + .45) + w / 2, y0: FLOOR, y1: FLOOR + 2.4, arch: Math.min(.85, w / 2) })); ops.f.push(...arches); } else { ops.f.push(dr); for (const i of others) if (!bare.has(i)) ops.f.push(win(bay(i), 0, stone && r() < .3)); }
  const out = has('balcony') ? { a0: bay(dBay) - .52, a1: bay(dBay) + .52, y0: upper + .02, y1: upper + 2.12, glass: true, tall: true } : null; for (let f = 1; f < h.floors; f++) for (let i = 0; i < n; i++) ops.f.push(out && f === 1 && i === dBay ? out : win(bay(i), f, false));
  if (has('loft')) { const m = Math.max(3, Math.floor(h.w / 1.25)), y = eave - LOFT - .02; for (let i = 0; i < m; i++) { const c = x0 + h.w * (i + .5) / m; ops.f.push({ a0: c - .27, a1: c + .27, y0: y, y1: y + .62, arch: .27, dark: true }); } }
  // the sides and the back, where there is room to see them
  const sideOf = (e) => (e > 0 ? 'r' : 'l'), stairSide = has('stair') ? (crowded(all, h, x1 + 1.1, -1, .2) || crowded(all, h, x1 + 1.1, 2, .2) ? -1 : 1) : 0;
  for (const e of [-1, 1]) if (!crowded(all, h, e * (h.w / 2 + 1.1), 0, 0)) for (let f = 0; f < h.floors; f++) { if (e === stairSide) continue; for (const c of h.l > 6.8 && r() < .7 ? [-h.l / 4, h.l / 4] : [r.range(-1, 1)]) { const o = win(c, f, r() < .4); if (o.y0 > ground(e * (h.w / 2 + .3), c) + .7) ops[sideOf(e)].push(o); } }
  for (let f = 0; f < h.floors; f++) for (let i = 0; i < n; i++) { const o = win(bay(i), f, f === 0 || r() < .3); if (r() < .78 && o.y0 > ground(bay(i), z1 + .4) + .8 && !crowded(all, h, bay(i), z1 + .8, 0)) ops.b.push(o); }
  const up = stairSide ? stair(g, h, stairSide, upper) : null; if (up) ops[sideOf(stairSide)].push({ a0: up.z - .45, a1: up.z + .45, y0: upper, y1: upper + 2.02, upstairs: true });
  block(K, { x0, x1, z0, z1, y0: -3.1, eave, pitch: lerp(.34, .43, r()), ridge: h.ridge, t: T, ch, color, corners: stone, ops, over: .42, verge: .18, doors: false });
  // windows, their lintels, and the dark of the loft
  const plane = { f: z0, b: z1, l: x0, r: x1 }; for (const [side, list] of Object.entries(ops)) for (const o of list) {
    if (o.dark) { const z = z0 + T - .02; g.quad('misc', [o.a1, o.y0, z], [o.a0, o.y0, z], [o.a0, o.y1, z], [o.a1, o.y1, z], [.035, .028, .022]); continue; } if (!o.glass) continue;
    if (!o.tall && r() < .16) { closed(K, side, plane[side], o, col); const y = o.y0 - .05, c = (o.a0 + o.a1) / 2, w = o.a1 - o.a0 + .24; if (side === 'f' || side === 'b') g.stone(c, y, plane[side], w, .1, .3, 0, { color: C.sand, jit: .02, flat: true, round: .12 }); else g.stone(plane[side], y, c, .3, .1, w, 0, { color: C.sand, jit: .02, flat: true, round: .12 }); }
    else windowUnit(K, side, plane[side], o.a0, o.a1, o.y0, o.y1, { room: false, bars: o.tall ? 3 : 2, col, sill: !o.tall, open: r() < .2 ? .4 : .06, em: r() < .55 ? lerp(.35, .95, r()) : .012 });
    if (stone && !o.tall && (side === 'f' || side === 'b')) g.stone((o.a0 + o.a1) / 2, o.y1 + .11, plane[side] + (side === 'f' ? -.005 : .005), o.a1 - o.a0 + .3, .22, .1, 0, { color: C.lime, jit: .03, round: .1 });
  }
  // a painted foot along the front of the plastered ones
  if (!stone && !arches) { const foot = color.map((v, i) => v * [.80, .76, .72][i]), gaps = [{ u0: x1 - dr.a1 - (round ? .3 : .22), u1: x1 - dr.a0 + (round ? .3 : .22), y0: -1, y1: 2 }]; g.wall('plaster', [x1, 0, z0 - .022], [-1, 0, 0], h.w, -.6, .72, foot, { ops: gaps }); for (const [a, b] of [[x0, dr.a0 - .3], [dr.a1 + .3, x1]]) if (b > a) g.quad('plaster', [a, .72, z0 - .022], [b, .72, z0 - .022], [b, .72, z0], [a, .72, z0], foot); }
  // the door and the walls one cannot walk through
  const deep = 1.85, z = arches ? z0 + deep : z0, own = arches ? { ...dr, a0: -.55, a1: .55 } : dr; if (arches) { arcade(K, h, { door: own, arches }, ch, color, deep); for (const o of arches) voussoirs(g, [x1, 0, z0 - .015], [-1, 0, 0], { u0: x1 - o.a1, u1: x1 - o.a0, y0: 0, y1: o.y1, arch: o.arch }, { w: .24, h: .04 }); } else g.box(0, 1.5, 0, h.w / 2, 4.6, h.l / 2);
  if (arches) { turned(K, g, 0, 0, 0, 0, () => door(K, z, { ...own, y0: FLOOR + .001 }, col)); g.quad('misc', [own.a1, FLOOR, z + .4], [own.a0, FLOOR, z + .4], [own.a0, own.y1, z + .4], [own.a1, own.y1, z + .4], [.03, .025, .02]); } else door(K, z, own, gate && stone ? C.oak : col);
  if (up) { const o = ops[sideOf(stairSide)].at(-1), e = stairSide; turned(K, g, e * h.w / 2, 0, up.z, -e * Math.PI / 2, () => { turned(K, g, -.45, upper, .22, 0, () => plankLeaf(g, .9, 2.02, col)); g.stone(0, o.y1 + .12, 0, 1.4, .24, .12, 0, { color: C.lime, jit: .03, round: .08 }); }); }
  // the chimney
  { const e = r() < .5 ? -1 : 1, x = h.ridge === 'x' ? e * (h.w / 2 - .9) : e * .7, c = h.ridge === 'x' ? .75 : r.range(-1, 1) * (h.l / 2 - 1.2), s = .27, top = eave + (h.ridge === 'x' ? h.l : h.w) / 2 * .42 + .55; for (const [O, U] of [[[x + s, 0, c - s], [-1, 0, 0]], [[x - s, 0, c + s], [1, 0, 0]], [[x + s, 0, c + s], [0, 0, -1]], [[x - s, 0, c - s], [0, 0, 1]]]) g.wall(ch, O, U, 2 * s, eave - .2, top, color); g.slab(x, top + .07, c, .7, .7, .08, 0, { color: C.clay }); for (const a of [-1, 1]) for (const b of [-1, 1]) g.stone(x + a * .2, top + .16, c + b * .2, .11, .2, .11, 0, { color: C.clay, jit: .04 }); g.slab(x, top + .33, c, .74, .74, .07, .04, { color: C.clay }); }
  // what else they have
  const c = (own.a0 + own.a1) / 2, half = (own.a1 - own.a0) / 2, beside = c > 0 ? -1 : 1;
  if (has('lantern')) lantern(g, c + beside * (half + .48), 2.28, z0); if (out) balcony(g, (out.a0 + out.a1) / 2, upper, z0, 2.1); if (has('awning')) awning(g, x0 + .5, x1 - .5, z0); if (has('vine')) vine(K, x0 + .2, x1 - .2, z0, detail);
  if (has('pots')) for (const [u, k, plant] of [[half + .5, 1.15, 'geranium'], [-half - .46, .95, 'geranium'], [half + .95, .8, 'herb']]) { const x = c + beside * u; if (Math.abs(x) < h.w / 2 - .1) pot(g, x, ground(x, z0 - .25), z0 - .25, k, plant); }
  if (benchAt !== undefined) bench(g, bay(benchAt), ground(bay(benchAt), z0 - .5), z0 - .45, 0, { col: r() < .5 ? C.bleach : col, stone: r() < .6 });
  if (pileAt !== undefined) woodpile(g, bay(pileAt), z0);
  if (flowersAt !== undefined) { const u = bay(flowersAt), [x, , zz] = g.world(u, 0, z0), at = { x, y: h.y + ground(u, z0 - .2), z: zz, yaw: h.yaw + Math.PI }; K.frame(0, 0, 0, 0, 0); bougainvillea(K, at, { w: 1.9, h: h.floors > 1 ? 3.3 : 2.5, tint: [TINTS.magenta, TINTS.violet, TINTS.brick, TINTS.white][Math.floor(r() * 4)] }); }
  K.frame(h.x, h.y, h.z, h.yaw, 0); { const [x, , zz] = g.world(c, 0, z0 - .75); K.door = { x, z: zz }; } K.frame(0, 0, 0, 0, 0);
}
/** The village's houses as sites of an area (island/areaLayout.js). */
export const houseSites = HOUSES.map((h, i) => [h.id, 1400 + i * 7, house, h]);
