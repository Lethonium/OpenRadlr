// The timber bridge between Bay Island and Forest Island: a long trestle of dark, weathered logs on stone footings, whose middle is raised a little,
// with a trussed span over the channel. Measures along it (s) begin at its northern end, across it (w) right of the way to the forest, the west, is above 0.
import { clamp, lerp } from '../../core/noise.js';
import { FOREST_LANE } from '../../island/roads.js';
import { islandShape } from '../../island/shape.js';
import { bench, C } from '../bay/buildings-kit.js';

const { bridge: B } = FOREST_LANE, LINE = FOREST_LANE.points.filter(({ s }) => s >= B.from && s <= B.to), A = LINE[0], Z = LINE.at(-1);
export const LENGTH = Math.hypot(Z.x - A.x, Z.z - A.z);
const UX = (Z.x - A.x) / LENGTH, UZ = (Z.z - A.z) / LENGTH, YAW = Math.atan2(-UZ, UX), GAP = LENGTH / (LINE.length - 1);
/** Half the width of its boards; the rails stand outside of them. */
export const HALF_WIDTH = 1.5;
const RAIL = HALF_WIDTH + 0.08, HIGH = 1.1;
/** The place s metres along and w metres beside its middle. */
export const onTimber = (s, w = 0) => [A.x + UX * s - UZ * w, A.z + UZ * s + UX * w];
const local = (x, z) => [(x - A.x) * UX + (z - A.z) * UZ, (z - A.z) * UX - (x - A.x) * UZ];
const deck = (s) => { const u = clamp(s / GAP, 0, LINE.length - 1), i = Math.min(LINE.length - 2, u | 0); return lerp(LINE[i].y, LINE[i + 1].y, u - i); };

// ---------- where it stands ----------
const BAY = 9.6, START = 3, SPREAD = 0.1; // metres from bent to bent, from its end to the first; how far the outer logs lean out for each metre down
/** The wide opening over the channel. */
export const GREAT = Object.freeze({ from: LENGTH / 2 - 12, to: LENGTH / 2 + 12 });
const lowest = (s) => { let y = 99; for (const u of [-1.6, 0, 1.6]) for (const w of [-3.8, 0, 3.8]) y = Math.min(y, islandShape(...onTimber(clamp(s + u, 0, LENGTH), w))); return y; };
const highest = (s) => { let y = -99; for (const w of [-2.5, 0, 2.5]) y = Math.max(y, islandShape(...onTimber(s, w))); return y; };
/** What carries it: s; foot: the height its stone is built down to; base: where the timber begins; sea: whether it stands in the water. */
export const BENTS = Object.freeze((() => {
  const n = Math.round((GREAT.from - START) / BAY), at = Array.from({ length: n + 1 }, (_, i) => START + ((GREAT.from - START) * i) / n);
  return [...at, ...at.map((s) => LENGTH - s).reverse()].map((s) => { const low = lowest(s), sea = low < 0.8, base = sea ? 1.7 : Math.min(highest(s) + 0.3, deck(s) - 1); return Object.freeze({ s, sea, foot: low - 1, base }); });
})());
/** The roofed bench beside the great opening: from, to along the bridge, and how deep it is. */
const REST = { from: GREAT.from - 4.2, to: GREAT.from - 0.9, deep: 1.5 };

/** Height of the boards over a place, null beside the bridge. */
export function timberDeckAt(x, z) { const [s, w] = local(x, z); return s >= 0 && s <= LENGTH && Math.abs(w) <= HALF_WIDTH ? deck(s) : null; }
/** Free height (m) over the sea below it: Infinity beside it, 0 at a bent. */
export function timberAir(x, z) {
  const [s, w] = local(x, z); if (s < 0 || s > LENGTH || Math.abs(w) > 4.6) return Infinity; if (BENTS.some((b) => Math.abs(b.s - s) < 1.9)) return 0;
  return deck(s) - (s > GREAT.from && s < GREAT.to ? lerp(5, 1.3, clamp((GREAT.to - LENGTH / 2 - Math.abs(s - LENGTH / 2)) / 7)) : 2.7);
}

// ---------- building it ----------
const LOG = [0.2, 0.155, 0.115], OLD = [0.29, 0.235, 0.18], STONE = [0.5, 0.44, 0.35], STOREY = 4.4;
/** The bridge in pieces of two openings, from bent to bent, each a site with its own levels of detail. */
const CUTS = [0, ...BENTS.filter((_, i) => i && i % 2 === 0 && i < BENTS.length - 1).map(({ s }) => s), LENGTH];

function part(K, ctx, i) {
  const [S0, S1] = [CUTS[i], CUTS[i + 1]], { s: g, a, b, c } = K, r = g.r, mine = BENTS.filter((p) => p.s >= S0 - 1e-6 && (p.s < S1 - 1e-6 || (S1 === LENGTH && p.s <= S1))), wood = () => (r() < 0.35 ? OLD : LOG), last = S1 === LENGTH; K.frame(A.x, 0, A.z, YAW, -99);
  const beam = (p, q, w, h, o = {}) => g.beam(p, q, w, h, { color: wood(), vary: 0.18, ...o }), log = (p, q, k, o = {}) => g.log(p, q, k, k * 0.94, 8, { color: wood(), vary: 0.18, irr: 0.05, ...o });
  boards(S0, S1, -HALF_WIDTH, HALF_WIDTH, deck);
  const n = Math.ceil((S1 - S0) / 2.4), l = (S1 - S0) / n; for (let k = 0; k < n; k++) { const m = S0 + (k + 0.5) * l; g.box(m, deck(m) - 0.12, 0, l / 2 + 0.05, 0.14, HALF_WIDTH + 0.12); }
  for (const p of mine) bent(p);
  // from bent to bent: three logs under the boards, struts that take their load down, and logs along both sides that keep the bents upright
  const ends = [S0, ...BENTS.map((p) => p.s).filter((s) => s > S0 + 0.01 && s < S1 - 0.01), S1];
  for (let k = 1; k < ends.length; k++) {
    const [u, v] = [ends[k - 1], ends[k]], great = u > GREAT.from - 0.1 && v < GREAT.to + 0.1, [p, q] = [u, v].map((s) => BENTS.find((o) => Math.abs(o.s - s) < 0.01)), cuts = great ? 6 : 2;
    for (const w of [-1.05, 0, 1.05]) for (let j = 0; j < cuts; j++) { const [s0, s1] = [lerp(u, v, j / cuts), lerp(u, v, (j + 1) / cuts)]; log([s0, deck(s0) - 0.24, w], [s1, deck(s1) - 0.24, w], great ? 0.2 : 0.17); }
    for (let s = Math.ceil(u / 2.4) * 2.4; s < v; s += 2.4) beam([s, deck(s) - 0.42, -1.85], [s, deck(s) - 0.42, 1.85], 0.14, 0.16);
    if (great) { truss(u, v); continue; } if (!p || !q) continue;
    for (const w of [-1.15, 1.15]) for (const [o, dir] of [[p, 1], [q, -1]]) if (deck(o.s) - o.base > 3.4) beam([o.s, deck(o.s) - 2.7, w], [o.s + dir * 2.4, deck(o.s + dir * 2.4) - 0.44, w], 0.13, 0.17);
    for (let d = 5; d < Math.min(deck(u) - p.base, deck(v) - q.base) - 1.2; d += 5.2) for (const sd of [-1, 1]) { const w = sd * (1.42 + SPREAD * d); log([u - 0.3, deck(u) - d, w], [v + 0.3, deck(v) - d, w], 0.11); if ((k + (sd > 0 ? 1 : 0)) % 2 && d + 4 < deck(u) - Math.max(p.base, q.base)) beam([u, deck(u) - d - 4, sd * (1.36 + SPREAD * (d + 4))], [v, deck(v) - d, w], 0.09, 0.15); }
  }
  for (const sd of [-1, 1]) rail(sd);
  if (REST.from > S0 && REST.to < S1 + 0.1) rest();
  // a pair of stout posts where it begins and ends
  for (const s of [S0 === 0 ? 0.25 : null, last ? LENGTH - 0.25 : null]) if (s !== null) for (const sd of [-1, 1]) { log([s, deck(s) - 1.6, sd * (RAIL + 0.1)], [s, deck(s) + 1.55, sd * (RAIL + 0.1)], 0.15, { color: OLD }); g.post(s, sd * (RAIL + 0.1), 0.16, deck(s) - 1.6, deck(s) + 1.55); }

  /** Boards across the way: one by one close by, further away a few at a time, then as one floor. */
  function boards(s0, s1, w0, w1, y, along = false) {
    const flat = (k, u, v, col, ends = false) => { const [p, q] = [y(u), y(v)], t = 0.055, o = r() * 9, ax = [Math.floor(r() * 97), 0]; k.poly('wood', [[u, p, w1], [v, q, w1], [v, q, w0], [u, p, w0]], [[o, w1], [o + v - u, w1], [o + v - u, w0], [o, w0]], col, ax); if (!ends) return;
      for (const [P, L] of [[[[u, p - t, w1], [v, q - t, w1], [v, q, w1], [u, p, w1]], v - u], [[[v, q - t, w0], [u, p - t, w0], [u, p, w0], [v, q, w0]], v - u], [[[u, p - t, w0], [u, p - t, w1], [u, p, w1], [u, p, w0]], w1 - w0], [[[v, q - t, w1], [v, q - t, w0], [v, q, w0], [v, q, w1]], w1 - w0]]) k.poly('wood', P, L > 1 ? [[o, w0], [o, w1], [o + t, w1], [o + t, w0]] : [[o, 0], [o + L, 0], [o + L, t], [o, t]], col, ax); };
    for (let s = s0; s < s1 - 0.03;) { const w = Math.min(0.15 + 0.06 * r(), s1 - s), dy = (r() - 0.5) * 0.012, [p, q] = [(r() - 0.5) * 0.07, (r() - 0.5) * 0.07]; const keep = [w0, w1]; if (!along) { w0 += p; w1 += q; } const h = y; y = (v) => h(v) + dy; flat(a, s, s + w, a.tone(r() < 0.16 ? C.pine : C.bleach, 0.3).map((v) => v * 0.8), true); y = h; [w0, w1] = keep; s += w + 0.012; }
    for (const [k, step] of [[b, 0.6], [c, 2.4]]) { const m = Math.max(1, Math.round((s1 - s0) / step)); for (let j = 0; j < m; j++) flat(k, lerp(s0, s1, j / m), lerp(s0, s1, (j + 1) / m), k.tone(C.bleach, step < 1 ? 0.2 : 0.06).map((v) => v * 0.76)); }
    const m = Math.max(1, Math.round((s1 - s0) / 5)); g.occ = 0.45; for (let j = 0; j < m; j++) { const [u, v] = [lerp(s0, s1, j / m), lerp(s0, s1, (j + 1) / m)]; g.poly('wood', [[u, y(u) - 0.07, w0], [v, y(v) - 0.07, w0], [v, y(v) - 0.07, w1], [u, y(u) - 0.07, w1]], [[u, w0], [v, w0], [v, w1], [u, w1]], C.oak, [3, 0]); } g.occ = 1; // seen from a boat
  }
  /** A pier or a footing of stone, and four logs on it, held together storey by storey. */
  function bent(p) {
    const top = deck(p.s) - 0.62, tall = top - p.base, w = 1.35 + SPREAD * tall, half = p.sea ? 1.25 : 0.55, wide = w + 0.6;
    const e = p.sea ? 0.03 * (p.base - p.foot) : 0.1, rows = Math.max(1, Math.round((p.base - p.foot) / 6)); for (let j = 0; j < rows; j++) { const [y0, y1] = [lerp(p.foot, p.base, j / rows), lerp(p.foot, p.base, (j + 1) / rows)], [e0, e1] = [e * (1 - j / rows), e * (1 - (j + 1) / rows)]; for (const sd of [-1, 1]) {
      const P = [[p.s - half - e0, y0, sd * (wide + e0)], [p.s + half + e0, y0, sd * (wide + e0)], [p.s + half + e1, y1, sd * (wide + e1)], [p.s - half - e1, y1, sd * (wide + e1)]], uv = P.map((q) => [q[0], q[1]]), Q = [[p.s + sd * (half + e0), y0, wide + e0], [p.s + sd * (half + e0), y0, -wide - e0], [p.s + sd * (half + e1), y1, -wide - e1], [p.s + sd * (half + e1), y1, wide + e1]], uq = Q.map((q) => [q[2], q[1]]); if (sd < 0) { P.reverse(); uv.reverse(); Q.reverse(); uq.reverse(); } g.poly('stone', P, uv, STONE, [0]); g.poly('stone', Q, uq, STONE, [0]); } }
    const stones = Math.ceil((2 * wide) / 1.1); for (let k = 0; k < stones; k++) for (const sd of p.sea ? [-1, 1] : [0]) g.stone(p.s + sd * half * 0.52, p.base - 0.08, -wide + ((k + 0.5) * 2 * wide) / stones, p.sea ? half * 1.08 : 2 * half + 0.16, 0.3, (2 * wide) / stones - 0.02, 0, { color: C.sand, jit: 0.04, round: 0.07, vary: 0.18 });
    g.box(p.s, (p.foot + p.base) / 2, 0, half + e / 2, (p.base - p.foot) / 2 + 0.05, wide + e / 2);
    if (tall < 0.4) { beam([p.s, top - 0.1, -1.7], [p.s, top - 0.1, 1.7], 0.3, 0.3); return; }
    const out = (y, sd) => sd * (1.35 + SPREAD * (top - y)); for (const sd of [-1, 1]) { log([p.s, p.base, out(p.base, sd)], [p.s, top, out(top, sd)], 0.19); log([p.s, p.base, sd * 0.5], [p.s, top, sd * 0.5], 0.17); g.post(p.s, out(p.base + 1, sd), 0.3, p.base, p.base + 2.4); }
    beam([p.s, top, -1.95], [p.s, top, 1.95], 0.3, 0.32);
    const storeys = Math.max(1, Math.round(tall / STOREY)); for (let j = 0; j < storeys; j++) {
      const [y0, y1] = [lerp(p.base, top, j / storeys), lerp(p.base, top, (j + 1) / storeys)]; if (j) for (const u of [-0.24, 0.24]) beam([p.s + u, y0, out(y0, -1) - 0.35], [p.s + u, y0, out(y0, 1) + 0.35], 0.1, 0.22);
      if (y1 - y0 > 1.4) for (const sd of [-1, 1]) beam([p.s + sd * 0.23, y0 + 0.25, out(y0, -sd)], [p.s + sd * 0.23, y1 - 0.25, out(y1, sd)], 0.08, 0.2);
    }
  }
  /** Over the channel: on both sides a truss that rises over the rails, and long struts from the bents below. */
  function truss(u, v) {
    const m = (u + v) / 2, q = 3.6, up = 2.95, w = RAIL + 0.32; for (const sd of [-1, 1]) {
      const at = (s, h) => [s, deck(s) + h, sd * w]; for (let j = 0; j < 6; j++) beam(at(lerp(u, v, j / 6), -0.42), at(lerp(u, v, (j + 1) / 6), -0.42), 0.26, 0.34, { color: LOG });
      beam(at(u + 0.1, -0.2), at(m - q, up), 0.24, 0.28, { color: LOG }); beam(at(v - 0.1, -0.2), at(m + q, up), 0.24, 0.28, { color: LOG }); beam(at(m - q - 0.25, up), at(m + q + 0.25, up), 0.26, 0.28, { color: LOG });
      for (const s of [m - q, m + q]) { beam(at(s, -0.6), at(s, up), 0.2, 0.2, { up: [1, 0, 0], color: OLD }); beam([s, deck(s) + up - 0.5, sd * (w + 0.05)], [s, deck(s) - 0.45, sd * (w + 0.95)], 0.1, 0.12); beam([s, deck(s) - 0.42, sd * w], [s, deck(s) - 0.42, sd * (w + 1.05)], 0.14, 0.16); }
      g.log(at(m, up), at(m, -0.6), 0.025, 0.025, 6, { ch: 'misc', color: C.iron, aux: [0.5, 0.75, 0, 0] }); for (const [s0, s1] of [[m - q, m], [m + q, m]]) beam(at(s0, up - 0.15), at(s1, -0.3), 0.12, 0.14);
      for (const [o, dir] of [[u, 1], [v, -1]]) beam([o, deck(o) - 5, sd * 1.2], [o + dir * 6.5, deck(o + dir * 6.5) - 0.5, sd * 1.2], 0.2, 0.24);
    }
  }
  /** Posts, a rail for the hand and two below it. */
  function rail(sd) {
    const open = (s) => sd > 0 && s > REST.from && s < REST.to, count = Math.max(1, Math.round((S1 - S0) / 2.4)), stops = Array.from({ length: count + 1 }, (_, k) => lerp(S0, S1, k / count)); if (sd > 0 && REST.from > S0 && REST.to < S1 + 0.1) { for (const s of [REST.from, REST.to]) { const near = stops.reduce((p, q) => (Math.abs(q - s) < Math.abs(p - s) ? q : p)); stops[stops.indexOf(near)] = s; } }
    stops.forEach((s, k) => {
      if (!open(s) && (k < count || last)) beam([s, deck(s) - 0.5, sd * RAIL], [s, deck(s) + HIGH - 0.02, sd * RAIL], 0.11, 0.12, { up: [1, 0, 0], color: OLD }); if (!k) return; const u = stops[k - 1]; if (open((u + s) / 2)) return;
      const y = [deck(u), deck(s)]; for (const [h, w, t, col] of [[HIGH, 0.15, 0.065, C.drift], [0.72, 0.05, 0.12, OLD], [0.36, 0.05, 0.12, OLD]]) beam([u, y[0] + h, sd * (RAIL - (h < 1 ? 0.07 : 0))], [s, y[1] + h, sd * (RAIL - (h < 1 ? 0.07 : 0))], w, t, { color: col }); g.box((u + s) / 2, (y[0] + y[1]) / 2 + 0.55, sd * RAIL, (s - u) / 2 + 0.03, 0.62, 0.07);
    });
  }
  /** A place to sit out of the way, under a small roof of boards. */
  function rest() {
    const { from, to, deep } = REST, y = deck((from + to) / 2), w0 = HALF_WIDTH + 0.02, w1 = w0 + deep, m = (from + to) / 2, floor = () => y; boards(from, to, w0, w1, floor, true); g.box(m, y - 0.12, (w0 + w1) / 2, (to - from) / 2, 0.14, deep / 2);
    for (const s of [from + 0.1, m, to - 0.1]) { beam([s, y - 0.3, 0.6], [s, y - 0.3, w1 + 0.1], 0.14, 0.2); beam([s, y - 1.9, 1.3], [s, y - 0.42, w1 - 0.1], 0.12, 0.14); }
    for (const s of [from, to]) { for (const [w, h] of [[w0 + 0.06, 2.62], [w1, 2.2]]) beam([s, y - 0.3, w], [s, y + h, w], 0.12, 0.12, { up: [1, 0, 0], color: OLD }); beam([s, y + 2.66, w0 - 0.14], [s, y + 2.16, w1 + 0.3], 0.1, 0.14); for (const h of [HIGH, 0.72, 0.36]) beam([s, y + h, w0 + 0.06], [s, y + h, w1], 0.05, 0.1, { color: OLD }); g.box(s, y + 0.55, (w0 + w1) / 2, 0.06, 0.62, deep / 2); }
    for (const h of [HIGH, 0.72, 0.36]) beam([from, y + h, w1], [to, y + h, w1], h > 1 ? 0.12 : 0.05, 0.1, { color: OLD }); g.box(m, y + 0.55, w1, (to - from) / 2, 0.62, 0.06);
    for (let j = 0; j < 7; j++) { const [t0, t1] = [j / 7 - 0.02, (j + 1) / 7 + 0.03], P = (t, lift) => [y + lerp(2.78, 2.2, t) + lift, lerp(w0 - 0.2, w1 + 0.4, t)]; const [y0, z0] = P(t0, 0.02), [y1, z1] = P(t1, 0.045); for (let s = from - 0.3; s < to + 0.3;) { const l = Math.min(to + 0.3 - s, 0.9 + 0.7 * r()); g.beam([s, (y0 + y1) / 2, (z0 + z1) / 2], [s + l - 0.01, (y0 + y1) / 2, (z0 + z1) / 2], z1 - z0, 0.03, { up: [0, 1, 0.31], color: OLD, vary: 0.3 }); s += l; } }
    K.frame(0, 0, 0, 0, 0); const [x, z] = onTimber(m, w1 - 0.36); bench(K.s, x, y, z, YAW, { w: 2.2, stone: false }); K.frame(A.x, 0, A.z, YAW, -99);
  }
}
/** The bridge as sites of the square south of the bay (island/sites.js). */
export const TIMBER_SITES = CUTS.slice(1).map((_, i) => [`timber-bridge-${i}`, 2501 + i * 7, part, i]);
/** Free ground under and beside it: no tree grows through its boards. */
export const TIMBER_FREE = Array.from({ length: Math.ceil(LENGTH / 5) + 1 }, (_, i) => { const [x, z] = onTimber(Math.min(LENGTH, i * 5)); return { x, z, r: 4.6, grass: true }; }).filter(({ x, z }) => islandShape(x, z) > -1);

/** The bridge as it is seen from another area. @returns {{position: number[], normal: number[], color: number[], index: number[]}} */
export function timberForm() {
  const out = { position: [], normal: [], color: [], index: [] }, put = (P, [ns, ny, nw], col) => { const n = out.position.length / 3; for (const [s, y, w] of P) { const [x, z] = onTimber(s, w); out.position.push(x, y, z); out.normal.push(ns * UX - nw * UZ, ny, ns * UZ + nw * UX); out.color.push(...col); } out.index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const box = (s0, s1, y0, y1, w0, w1, col) => { put([[s0, y0, w1], [s1, y0, w1], [s1, y1, w1], [s0, y1, w1]], [0, 0, 1], col); put([[s1, y0, w0], [s0, y0, w0], [s0, y1, w0], [s1, y1, w0]], [0, 0, -1], col); put([[s0, y1, w1], [s1, y1, w1], [s1, y1, w0], [s0, y1, w0]], [0, 1, 0], col); put([[s1, y0, w1], [s1, y0, w0], [s1, y1, w0], [s1, y1, w1]], [1, 0, 0], col); put([[s0, y0, w0], [s0, y0, w1], [s0, y1, w1], [s0, y1, w0]], [-1, 0, 0], col); };
  const stops = [0, ...BENTS.map(({ s }) => s), LENGTH]; for (let k = 1; k < stops.length; k++) { const [u, v] = [stops[k - 1], stops[k]], y = deck((u + v) / 2); box(u, v, y - 0.5, y, -1.6, 1.6, OLD); for (const sd of [-1, 1]) for (const h of [0.55, 1.1]) box(u, v, y + h - 0.07, y + h + 0.05, sd * RAIL - 0.05, sd * RAIL + 0.05, OLD); }
  for (const { s, sea, foot, base } of BENTS) { const top = deck(s) - 0.5, w = 1.35 + SPREAD * (top - base); if (sea) box(s - 1.25, s + 1.25, foot, base, -w - 0.6, w + 0.6, STONE); if (top - base < 0.4) continue; for (const sd of [-1, 1]) for (const [w0, w1] of [[w, 1.35], [0.5, 0.5]]) put(sd > 0 ? [[s - 0.2, base, w0], [s + 0.2, base, w0], [s + 0.2, top, w1], [s - 0.2, top, w1]] : [[s + 0.2, base, -w0], [s - 0.2, base, -w0], [s - 0.2, top, -w1], [s + 0.2, top, -w1]], [0, 0, sd], LOG); box(s - 0.12, s + 0.12, (base + top) / 2 - 0.12, (base + top) / 2 + 0.12, -(w + 1.35) / 2, (w + 1.35) / 2, LOG); for (const dir of [-1, 1]) put(dir > 0 ? [[s, base, w + 0.18], [s, base, w - 0.18], [s, top, 1.17], [s, top, 1.53]] : [[s, base, -w - 0.18], [s, base, -w + 0.18], [s, top, -1.17], [s, top, -1.53]], [dir, 0, 0], LOG); }
  const m = LENGTH / 2; for (const sd of [-1, 1]) { const w = sd * (RAIL + 0.32), line = [[GREAT.from, deck(GREAT.from) - 0.2], [m - 3.6, deck(m) + 2.95], [m + 3.6, deck(m) + 2.95], [GREAT.to, deck(GREAT.to) - 0.2]]; for (let k = 1; k < 4; k++) { const [[s0, y0], [s1, y1]] = [line[k - 1], line[k]]; for (const d of [-1, 1]) { const P = [[s0, y0 - 0.16, w], [s1, y1 - 0.16, w], [s1, y1 + 0.16, w], [s0, y0 + 0.16, w]]; put(d > 0 ? P : P.reverse(), [0, 0, d], LOG); } } }
  return out;
}
