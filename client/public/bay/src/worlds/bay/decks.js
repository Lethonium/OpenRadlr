// The boardwalks: timber decks on posts where the old footpaths are no way for a bicycle. One swings out to meet the stone bridge head on, one
// leads from the pebble cove along the foot of the island's cliffs back to the bridge, one round the outer point along its edge, and one from the path down to the ferry. Pure: the rider's
// line (rideLine.js), the builder, the plants and the stones all read it. x east, z south, y up, metres.
import { through } from '../../core/line.js';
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

/** half: half its width, the rails outside of it. The two loops are ridden one way, left round. New ones come last: a boardwalk's place in the list is the seed of its boards. */
export const DECKS = Object.freeze([
  deck('yard', 1.4, bends([-136.7, 184.2], -158.7, [[9.9, 121]]), [[0, 4.36], [0.33, 4.15], [1, 1.92]]),
  deck('slip', 1.4, bends([-161.6, 171.4], -151, [[9.7, 124]]), [[0, 1.8], [0.1, 1.98], [0.84, 3.76], [1, 3.76]]),
  deck('bridge', 1.45, [...bends([361.2, -242.64], 155.9, [[24.1, 48], [0, 47], [18, 45], [-18, 45], [0, 5]]).reverse(), ...bends([361.2, -242.64], -24.1, [[-65.8, 20.26], [142.6, 7]]).slice(1)], [[0, 16.55], [0.068, 16.52], [0.475, 9.25], [0.567, 7.42], [0.624, 6.6], [0.68, 6.3], [0.745, 6.3], [0.865, 8.85], [0.968, 9.62], [1, 9.06]]),
  deck('quay', 1.4, bends([434.6, -129], 88.8, [[0, 19], [13, 40]]), [[0, 2.98], [0.36, 3.02], [0.77, 4.62], [1, 4.74]]),
  // over the pebbles of the cove, round the rocks and along the cliffs, over the water most of the way
  deck('cliffs', 1.4, through([[447, -73.7], [454, -72], [461, -68.6], [468, -63.8], [475, -60.5], [483, -58], [491, -58.6], [499, -64.5], [506, -74.5], [512, -86], [517, -97], [519.5, -108], [517.5, -120], [516, -132], [513, -144], [507.5, -156], [499, -167], [489, -175.5], [478, -181], [467, -184.5], [456, -185.6], [448, -186.4], [442.5, -189.5], [440, -194]], STEP), [[0, 3.2], [0.04, 3.15], [0.1, 3.9], [0.18, 4.35], [0.62, 4.35], [0.81, 6.3], [0.945, 8.2], [0.985, 8.65], [1, 8.8]]),
  // along the edge of the cape, highest over its southern rocks, lowest over the water in the north-east
  deck('point', 1.4, through([[364, 286.4], [371, 288.8], [378.1, 296.8], [388, 302.6], [399, 306.5], [410, 307], [419, 301.5], [424.5, 292], [424, 281], [419.5, 270.5], [413, 260.5], [403, 255.5], [392, 258], [383, 266], [376, 276], [369.5, 283], [360, 286]], STEP), [[0, 12.35], [0.1, 14.08], [0.14, 14.05], [0.18, 13.65], [0.34, 12], [0.5, 10.2], [0.62, 9.6], [0.74, 11.3], [0.83, 11.85], [0.93, 13], [1, 12.3]]),
  // the way down to the ferry: over the slope beside the path, the jetty's landing and its steps
  deck('ferry', 1.2, bends([-128.37, 186.19], -60, [[0, 8], [-50.05, 7], [0, 12.4]]), [[0, 4.85], [0.06, 4.84], [0.5, 2.98], [0.55, 2.78], [0.945, 1.23], [1, 1.17]]),
]);
export const deckOf = (id) => DECKS.find((d) => d.id === id);

/** How far apart the posts of a boardwalk stand (metres), so that they come out even. */
export const postGap = ({ length }) => length / Math.max(1, round(length / 2.1));

/**
 * A balcony to the right of the boardwalk round the cape, where it is lowest and level: riders take a break there, with the sea at
 * their feet and the island in front. Between the posts `first` and `first + bays` the ropes are open towards it.
 * x, z: the middle of its open side; y: its floor; posts: where the boardwalk's own posts stand to its right and left (x, floor, z); −Z of its `yaw` points out to sea; `half` its width, `deep` how far it reaches out.
 */
export const BALCONY = Object.freeze((() => {
  const id = 'point', first = 50, bays = 2, boardwalk = deckOf(id), gap = postGap(boardwalk), at = (s) => boardwalk.points.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a));
  const [a, b, m] = [first, first + bays, first + bays / 2].map((k) => at(k * gap)), l = hypot(b.x - a.x, b.z - a.z), out = [(a.z - b.z) / l, (b.x - a.x) / l], posts = [a, b].map((p) => [p.x - p.dz * (boardwalk.half + 0.09), p.y, p.z + p.dx * (boardwalk.half + 0.09)]), edge = boardwalk.half + 0.02;
  return { id, first, bays, posts, x: m.x + out[0] * edge, z: m.z + out[1] * edge, y: Math.min(a.y, b.y, m.y), yaw: Math.atan2(-out[0], -out[1]), half: l / 2 + 0.05, deep: 2.5 };
})());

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

// What stands inside the two loops (buildings-ends.js).
/** On the cape, y the floor's height. */
export const LOOKOUT = Object.freeze({ x: 399.1, z: 281, y: 13.15, r: 3.3 });
/** On the highest rock beside the cove. */
export const QUAY_LIGHT = Object.freeze({ x: 438.6, z: -67.6, r: 1.5, h: 6 });
/** Where nothing may grow or lie. */
export const END_FREE = [{ id: 'lookout', x: LOOKOUT.x, z: LOOKOUT.z, r: LOOKOUT.r + 2.4 }, { id: 'quay-light', x: QUAY_LIGHT.x, z: QUAY_LIGHT.z, r: QUAY_LIGHT.r + 1 }];
