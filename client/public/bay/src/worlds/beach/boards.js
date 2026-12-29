// The boardwalks that carry the way through the dunes: weathered boards on the sand, and a rope between low posts that keeps people off the grass.
import { lerp } from '../../core/noise.js';
import { areaAt } from '../../island/grid.js';
import { LANE_HALF } from '../../island/roads.js';
import { C } from '../bay/buildings-kit.js';
import { wayAt } from '../road/make.js';
import { BOARDS, boardLift } from './plan.js';

const HALF = LANE_HALF + 0.05, POST = HALF + 0.22, APART = 3.2, HIGH = 0.82, PIECE = 28, THICK = 0.06;
/** The boards in pieces, each a site of its own, cut where one square ends too: [from, to] in metres along the way round the island. */
export const PIECES = Object.freeze(BOARDS.flatMap(([from, to]) => {
  const n = Math.round((to - from) / PIECE), cuts = Array.from({ length: n + 1 }, (_, i) => lerp(from, to, i / n));
  return cuts.slice(1).map((end, i) => Object.freeze([cuts[i], end]));
}));
const squareOf = ([from, to]) => { const { x, z } = wayAt('beach-round', (from + to) / 2); return areaAt(x, z).id; };
/** The place s metres along the way, off metres to the right of it, up metres above the boards. */
function at(s, off, up = 0) { const p = wayAt('beach-round', s); return [p.x - p.dz * off, p.y + boardLift(s) + up, p.z + p.dx * off]; }
/** Here and there a stretch of the rope is missing on one side: a sandy path goes down to the beach. */
const open = (s, side) => side < 0 && (s % 47) < 6;

function boards(K, ctx, from, to) {
  const { s: g, a, b, c } = K, r = g.r; K.frame(0, 0, 0, 0, -99);
  const piece = (k, u, v, col, { p = 0, q = 0, dy = 0, sides = false } = {}) => {
    const [A, B, D, E] = [at(u, HALF + q, dy), at(v, HALF + q, dy), at(v, -HALF + p, dy), at(u, -HALF + p, dy)], o = r() * 9, w = v - u, ax = [Math.floor(r() * 97), 0], low = (P) => [P[0], P[1] - THICK - 0.03, P[2]];
    k.poly('wood', [A, B, D, E], [[o, HALF], [o + w, HALF], [o + w, -HALF], [o, -HALF]], col, ax);
    if (sides) for (const [P, Q, l] of [[A, B, w], [D, E, w], [E, A, 2 * HALF], [B, D, 2 * HALF]]) k.poly('wood', [low(P), low(Q), Q, P], l > 1 ? [[o, 0], [o, l], [o + THICK, l], [o + THICK, 0]] : [[o, 0], [o + l, 0], [o + l, THICK], [o, THICK]], col.map((e) => e * 0.8), ax);
  };
  for (let s = from; s < to - 0.03;) { const w = Math.min(0.14 + 0.05 * r(), to - s); piece(a, s, s + w, a.tone(r() < 0.14 ? C.pine : C.bleach, 0.28).map((v) => v * 0.92), { p: (r() - 0.5) * 0.09, q: (r() - 0.5) * 0.09, dy: (r() - 0.5) * 0.01, sides: true }); s += w + 0.014; }
  for (const [k, step] of [[b, 0.7], [c, 2.8]]) { const n = Math.max(1, Math.round((to - from) / step)); for (let i = 0; i < n; i++) piece(k, lerp(from, to, i / n), lerp(from, to, (i + 1) / n), k.tone(C.bleach, step < 1 ? 0.18 : 0.06).map((v) => v * 0.88), { sides: step > 1 }); }
  const n = Math.ceil((to - from) / 2.4), l = (to - from) / n; for (let i = 0; i < n; i++) { const p = wayAt('beach-round', from + (i + 0.5) * l); g.box(p.x, p.y + boardLift(from + (i + 0.5) * l) - 0.1, p.z, l / 2 + 0.06, 0.1, HALF, Math.atan2(-p.dz, p.dx)); }
  // the posts, weathered and never quite upright, and two ropes between them that hang through
  const { heightfield: hf } = ctx, posts = Math.max(1, Math.round((to - from) / APART)), gap = (to - from) / posts;
  for (const side of [-1, 1]) for (let i = 0; i <= posts; i++) {
    const s = from + i * gap, [x, , z] = at(s, side * POST), y = hf.heightAt(x, z), base = wayAt('beach-round', s).y, top = base + HIGH; if (i < posts && !open(s, side)) {
      const [u, , w] = at(s + gap, side * POST), end = wayAt('beach-round', s + gap).y + HIGH;
      for (const [drop, sag] of [[0.09, 0.09], [0.4, 0.13]]) for (const [k, m, R] of [[a, 6, 0.014], [b, 3, 0.016], [c, 1, 0.02]]) for (let j = 0; j < m; j++) { const P = (t) => [lerp(x, u, t), lerp(top, end, t) - drop - 4 * sag * t * (1 - t), lerp(z, w, t)]; if (k !== c || drop < 0.2) k.log(P(j / m), P((j + 1) / m), R, R, k === a ? 6 : 4, { color: C.rope, vary: 0.08, irr: 0, caps: false }); }
    }
    if (i === posts && to < BOARDS.find(([f, e]) => from >= f - 0.01 && to <= e + 0.01)[1] - 0.01) continue; // the next piece's
    const lean = () => (r() - 0.5) * 0.07; g.log([x, Math.min(y, base) - 0.5, z], [x + lean(), top + (r() - 0.5) * 0.08, z + lean()], 0.052, 0.046, 8, { color: r() < 0.3 ? C.drift : C.bleach, vary: 0.16, irr: 0.07 }); g.post(x, z, 0.06, y - 0.4, top);
  }
}
/** The sites of one square. */
export const boardSites = (id) => PIECES.map((piece, i) => [piece, i]).filter(([piece]) => squareOf(piece) === id).map(([[from, to], i]) => [`boards-${i}`, 5101 + i * 7, boards, from, to]);
