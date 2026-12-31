// The boardwalks (decks.js): boards across, bearers and posts down to the ground, the jetty or the seabed, two ropes at either side where it stands high.
import { C } from './buildings-kit.js';
import { BALCONY, DECKS, deckOf, postGap } from './decks.js'; import { jettyTop } from './layout.js';
const { hypot, max, min, round } = Math, PIECE = 14, HIGH = 0.62, ROPES = [0.93, 0.5];

/** The boardwalks in pieces of about 14 m, each with a level of detail of its own: { id, from, to } in metres along. */
export const PIECES = DECKS.flatMap(({ id, length }) => { const n = max(1, round(length / PIECE)); return Array.from({ length: n }, (_, i) => ({ id, from: (length * i) / n, to: i === n - 1 ? length : (length * (i + 1)) / n })); });

/** The place `s` metres along: x, z, y of the planks, direction. */
function along({ points, length }, s) {
  const v = max(0, min(length, s)); let i = 0; while (i < points.length - 2 && points[i + 1].s < v) i++; const a = points[i], b = points[i + 1], t = (v - a.s) / (b.s - a.s), m = (k) => a[k] + (b[k] - a[k]) * t, l = hypot(m('dx'), m('dz')), dx = m('dx') / l, dz = m('dz') / l;
  return { s: v, x: m('x'), z: m('z'), y: m('y'), dx, dz, beside: (w) => [m('x') - dz * w, m('z') + dx * w] }; // beside: w metres to the right
}
/** Where a loop's way back meets its way out, the boards of the way out lie there already. */
const taken = ({ points, half }, s, x, z, more = 0) => points.some((p) => p.s < s - 12 && hypot(p.x - x, p.z - z) < half + more);

/** One board with its ends on the edges, narrower towards the inside of a bend. */
function board(g, deck, s0, s1, w0, w1) {
  const [a, b] = [along(deck, s0), along(deck, s1)], j = () => (g.r() - 0.5) * 0.05, dy = (g.r() - 0.5) * 0.008, l = w0 + (w0 === -deck.half ? j() : 0), r = w1 + (w1 === deck.half ? j() : 0), P = (p, w, d) => { const [x, z] = p.beside(w); return [x, p.y + dy - d, z]; };
  const c = g.tone(g.r() < 0.2 ? C.pine : C.bleach, 0.24), ax = [Math.floor(g.r() * 97), 0], u = g.r() * 9, v = g.r() * 9, w = r - l, e = s1 - s0, t = 0.05, face = (q, U) => g.poly('wood', q, U.map(([m, n]) => [u + m, v + n]), c, ax);
  const top = [P(a, l, 0), P(a, r, 0), P(b, r, 0), P(b, l, 0)], low = [P(a, l, t), P(a, r, t), P(b, r, t), P(b, l, t)], flat = [[0, 0], [0, w], [e, w], [e, 0]]; face(top, flat); face([...low].reverse(), [...flat].reverse());
  for (const [i, k, n] of [[1, 0, w], [2, 1, e], [3, 2, w], [0, 3, e]]) face([top[i], top[k], low[k], low[i]], n === w ? [[0, 0], [0, n], [t, n], [t, 0]] : [[0, 0], [n, 0], [n, t], [0, t]]);
}

/** @param piece one of PIECES */
export function boardwalk(K, ctx, { id, from, to }) {
  const deck = deckOf(id), { half } = deck, hf = ctx.heightfield, g = K.s, r = g.r, last = to === deck.length, ground = (x, z) => max(hf.heightAt(x, z), jettyTop(x, z)); K.frame(0, 0, 0, 0, -99);
  for (let s = from; s < to - 0.04;) { const w = min(0.125 + 0.035 * r(), to - s), m = along(deck, s + w / 2); let a = -half, b = half; while (a < b && taken(deck, m.s, ...m.beside(a))) a += 0.1; while (b > a && taken(deck, m.s, ...m.beside(b))) b -= 0.1; if (b - a > 0.15) board(g, deck, s, s + w, a, b); s += w + 0.009 + 0.007 * r(); }
  const slabs = max(1, round((to - from) / 0.7)); for (let i = 0; i < slabs; i++) { const l = (to - from) / slabs, p = along(deck, from + l * (i + 0.5)); g.box(p.x, p.y - 0.12, p.z, half + 0.04, 0.12, l / 2 + 0.06, Math.atan2(p.dx, p.dz)); }
  // posts in pairs; the same places whichever piece builds them
  const gap = postGap(deck), bays = round(deck.length / gap), open = (k, side) => side === 1 && id === BALCONY.id && k >= BALCONY.first && k < BALCONY.first + BALCONY.bays, pair = (k) => { const p = along(deck, k * gap); return { ...p, sides: [-1, 1].map((e) => { const [x, z] = p.beside(e * (half + 0.09)), [ox, oz] = p.beside(e * (half + 0.9)), h = ground(x, z), free = !taken(deck, p.s, x, z, 0.4) && !deck.points.some((q) => q.s > p.s + 12 && hypot(q.x - x, q.z - z) < half + 0.4), drop = p.y - min(h, ground(ox, oz)); return { x, z, h, e, free, high: free && drop > HIGH, drop: p.y - h }; }) }; };
  for (let k = 0; k <= bays; k++) {
    if (k * gap < from - 1e-6 || (k * gap >= to - 1e-6 && !(last && k === bays))) continue; const p = pair(k), next = k < bays ? pair(k + 1) : null;
    for (const q of p.sides) { if (!q.free || (!q.high && q.drop < 0.3)) continue; const T = p.y + (open(k, +(q.e > 0)) && open(k - 1, +(q.e > 0)) ? -0.02 : q.high ? 1.02 + 0.08 * r() : 0.03), l = (r() - 0.5) * 0.06, foot = q.h - 0.6; g.log([q.x + l, foot, q.z], [q.x, T, q.z], 0.082, 0.07, 9, { color: r() < 0.6 ? C.drift : C.oak, vary: 0.2, irr: 0.06 }); g.post(q.x, q.z, 0.08, foot, T); }
    const [L, R] = p.sides, depth = min(L.drop, R.drop); if (L.free && R.free && max(L.drop, R.drop) > 0.4) { g.beam([L.x, p.y - 0.24, L.z], [R.x, p.y - 0.24, R.z], 0.08, 0.16, { color: C.oak }); if (depth > 2.4) { const d = min(depth - 0.3, 2.2), [a, b] = k % 2 ? [L, R] : [R, L]; g.beam([a.x, p.y - 0.4, a.z], [b.x, p.y - d, b.z], 0.05, 0.12, { color: C.oak }); } }
    if (!next) continue;
    for (const w of [-half + 0.22, half - 0.22]) for (let i = 0; i < 2; i++) { const a = along(deck, (k + i / 2) * gap), b = along(deck, (k + (i + 1) / 2) * gap), [ax, az] = a.beside(w), [bx, bz] = b.beside(w); if (taken(deck, b.s, bx, bz) || a.y - ground(ax, az) < 0.12) continue; g.beam([ax, a.y - 0.115, az], [bx, b.y - 0.115, bz], 0.09, 0.13, { color: C.drift, vary: 0.1 }); }
    p.sides.forEach((a, i) => { const b = next.sides[i]; if (!a.high || !b.high || open(k, i)) return; for (const h of ROPES) g.rope([a.x, p.y + h, a.z], [b.x, next.y + h, b.z], 0.05 + 0.04 * r(), 0.017); g.cols.push({ kind: 'obb', x: (a.x + b.x) / 2, y: (p.y + next.y) / 2 + 0.5, z: (a.z + b.z) / 2, hx: hypot(a.x - b.x, a.z - b.z) / 2, hy: 0.5 + Math.abs(p.y - next.y) / 2, hz: 0.05, yaw: Math.atan2(-(b.z - a.z), b.x - a.x) }); });
  }
}
