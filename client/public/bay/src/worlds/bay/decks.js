// The boardwalks: timber decks on posts where the old footpaths are no way for a bicycle. One swings out to meet the stone bridge head on, one
// makes a loop over the rocks and the water at the end of the island's path, one a loop over the edge of the outer point. Pure: the rider's
// line (js/bay/pathLoop.js), the builder, the plants and the stones all read it. x east, z south, y up, metres.
const { cos, sin, hypot, round } = Math, STEP = 0.5, ROUND = 4, RAD = Math.PI / 180;

/** A line of bends from a place and a heading (degrees: 0 east, 90 south). bends: [degrees, radius], degrees > 0 to the right; or [0, metres] straight on. */
export function bends([x, z], heading, list) {
  const line = [[x, z]]; let a = heading * RAD;
  for (const [turn, r] of list) {
    const length = turn ? Math.abs(turn) * RAD * r : r, n = Math.max(1, round(length / STEP)), d = length / n, da = (turn * RAD) / n;
    for (let i = 0; i < n; i++) { const m = a + da / 2, c = turn ? 2 * r * sin(Math.abs(da) / 2) : d; x += cos(m) * c; z += sin(m) * c; a += da; line.push([x, z]); }
  }
  return line;
}

/** heights: [share of the length, metres above the sea][], straight between them and rounded where they meet; the first and last a little above the ground there. */
function deck(id, half, line, heights) {
  const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); const length = s.at(-1);
  const at = (v) => { const t = v / length; let k = 1; while (k < heights.length - 1 && t > heights[k][0]) k++; const [a, p] = heights[k - 1], [b, q] = heights[k]; return p + ((q - p) * (t - a)) / (b - a); };
  const y = s.map((v) => { const w = Math.min(ROUND, v, length - v); let sum = 0; for (let k = -8; k <= 8; k++) sum += at(v + (w * k) / 8); return sum / 17; });
  const points = Object.freeze(line.map(([x, z], i) => { const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]], l = hypot(b[0] - a[0], b[1] - a[1]); return Object.freeze({ s: s[i], x, z, y: y[i], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }); })), xs = points.map((p) => p.x), zs = points.map((p) => p.z), m = half + 6;
  return Object.freeze({ id, half, length, points, box: Object.freeze([Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m]) });
}

/** half: half its width, the rails outside of it. The two loops are ridden one way, the way to the bridge both ways. */
export const DECKS = Object.freeze([
  deck('yard', 1.4, bends([-136.7, 184.2], -158.7, [[9.9, 121]]), [[0, 4.36], [0.33, 4.15], [1, 1.92]]),
  deck('slip', 1.4, bends([-161.6, 171.4], -151, [[9.7, 124]]), [[0, 1.8], [0.1, 1.98], [0.84, 3.76], [1, 3.76]]),
  deck('bridge', 1.45, [...bends([361.2, -242.64], 155.9, [[24.1, 48], [0, 47], [18, 45], [-18, 45], [0, 5]]).reverse(), ...bends([361.2, -242.64], -24.1, [[-65.8, 20.26], [142.6, 7]]).slice(1)], [[0, 16.55], [0.068, 16.52], [0.475, 9.25], [0.567, 7.42], [0.624, 6.6], [0.68, 6.3], [0.745, 6.3], [0.865, 8.85], [0.968, 9.62], [1, 9.06]]),
  deck('quay', 1.4, bends([434.6, -129], 88.8, [[0, 19], [13, 40]]), [[0, 2.98], [0.36, 3.02], [0.77, 4.62], [1, 4.74]]),
  deck('cove', 1.4, bends([431.6, -90], 70, [[50, 11], [0, 14], [-270, 13]]), [[0, 4.72], [0.045, 4.62], [0.115, 4.6], [0.2, 4.85], [0.8, 4.8], [1, 3.6]]),
  deck('point', 1.4, bends([378, 285], -12, [[57.4, 14], [-294.8, 12], [57.4, 14]]), [[0, 12.05], [0.03, 12.3], [0.13, 13.15], [0.87, 13.15], [0.97, 12.3], [1, 12.05]]),
]);
export const deckOf = (id) => DECKS.find((d) => d.id === id);

/** Metres from the nearest boardwalk's edge, below 0 on it, 99 when none is near; `under`: how high its planks are there. */
export function nearDeck(x, z) {
  let best = 99, at = null, line = null;
  for (const { half, points, box } of DECKS) { if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) continue; for (const p of points) { const d = hypot(x - p.x, z - p.z) - half; if (d < best) { best = d; at = p; line = points; } } }
  if (!at) return { d: 99, under: 0 };
  const i = line.indexOf(at), a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], on = (x - at.x) * at.dx + (z - at.z) * at.dz;
  return { d: best, under: at.y + (on * (b.y - a.y)) / (b.s - a.s) };
}
/** True for a thing that stands in a boardwalk: `reach` metres around x, z, its top at the height `top`. What lies below the planks may stay. */
export const inTheWay = (x, z, reach, top) => { const { d, under } = nearDeck(x, z); return d < reach && top > under - 0.12; };
/** Free height (m) over the sea under a boardwalk and its ropes, Infinity beside it. */
export const deckAir = (x, z) => { const { d, under } = nearDeck(x, z); return d < 0.4 ? under - 0.4 : Infinity; };

// What riders go round on the two loops (buildings-ends.js).
/** The middle of the round part of a boardwalk: as far from three of its places. */
function middleOf(id) {
  const { points, length } = deckOf(id), [a, b, c] = [.35, .5, .7].map((k) => points.find(({ s }) => s >= length * k)), d = 2 * (a.x * (b.z - c.z) + b.x * (c.z - a.z) + c.x * (a.z - b.z)), [p, q, r] = [a, b, c].map(({ x, z }) => x * x + z * z);
  return { x: (p * (b.z - c.z) + q * (c.z - a.z) + r * (a.z - b.z)) / d, z: (p * (c.x - b.x) + q * (a.x - c.x) + r * (b.x - a.x)) / d, y: b.y };
}
export const LOOKOUT = Object.freeze({ ...middleOf('point'), r: 3.3 });
/** On the highest rock inside the loop. */
export const QUAY_LIGHT = Object.freeze({ x: 438.6, z: -67.6, r: 1.5, h: 6 });
/** Where nothing may grow or lie. */
export const END_FREE = [{ id: 'lookout', x: LOOKOUT.x, z: LOOKOUT.z, r: LOOKOUT.r + 2.4 }, { id: 'quay-light', x: QUAY_LIGHT.x, z: QUAY_LIGHT.z, r: QUAY_LIGHT.r + 1 }];
