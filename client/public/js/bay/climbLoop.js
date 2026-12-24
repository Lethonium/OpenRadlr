/**
 * The line riders follow on The Climb: from the harbour up the island's road, round the turning place at the summit,
 * down the same road and round at the harbour. `routes/drafts/the-climb.json` is made from this line
 * (tools/bay-routes.mjs). x east, z south, metres.
 */
import { clamp, lerp } from "../../bay/src/core/noise.js";
import { CLIMB, TURNS } from "../../bay/src/island/roads.js";

/** Radius (m) of the circle ridden on a turning place, and how far beyond the road's end its middle lies. */
const CIRCLE = { r: 6.5, ahead: 9 };

/** Round a turning place: a drop-shaped bend from the road's end back to it, with the traffic (out on the right). */
function bend({ x, z, y, dx, dz }) {
  const end = { x: x - dx * 8.5, z: z - dz * 8.5 };
  const rough = [[-6, 0], [-3, 0], [0, 0.5], [2.4, 2]];
  for (let angle = 140; angle >= -140; angle -= 10) rough.push([CIRCLE.ahead + CIRCLE.r * Math.cos((angle * Math.PI) / 180), CIRCLE.r * Math.sin((angle * Math.PI) / 180)]);
  rough.push([2.4, -2], [0, -0.5], [-3, 0], [-6, 0]);
  let line = rough.flatMap(([a, b], i) => {
    const next = rough[i + 1];
    if (!next) return [[a, b]];
    const steps = Math.max(1, Math.round(Math.hypot(next[0] - a, next[1] - b) / 0.5));
    return Array.from({ length: steps }, (_, k) => [lerp(a, next[0], k / steps), lerp(b, next[1], k / steps)]);
  });
  for (let n = 0; n < 12; n++) line = line.map((p, i) => (i && i < line.length - 1 ? [0, 1].map((j) => (line[i - 1][j] + 2 * p[j] + line[i + 1][j]) / 4) : p));
  // Ahead along the road, and to its right.
  return line.map(([ahead, right]) => ({ x: end.x + dx * ahead - dz * right, z: end.z + dz * ahead + dx * right, y }));
}

const [HARBOUR, SUMMIT] = TURNS;
/** The road without its last metres at either end: the bends begin there. */
const ROAD = CLIMB.points.filter(({ s }) => s > 7 && s < CLIMB.length - 7);
const beside = bend(HARBOUR);
/** The lap begins half way round at the harbour. */
const half = beside.length >> 1;
const LINE = [...beside.slice(half), ...ROAD, ...bend(SUMMIT), ...[...ROAD].reverse(), ...beside.slice(0, half)];
const ALONG = LINE.reduce((sum, a, i) => {
  const b = LINE[(i + 1) % LINE.length];
  sum.push(sum[i] + Math.hypot(b.x - a.x, b.z - a.z));
  return sum;
}, [0]);
const LENGTH = ALONG[LINE.length];

/** `top`: half way round at the summit; `square`: at the village square on the way up; `points` as in the route file. */
export const CLIMB_LOOP = Object.freeze({ length: LENGTH, top: LENGTH / 2, square: ALONG[LINE.findIndex(({ s }) => s >= CLIMB.square)], points: LINE });

const wrap = (s) => ((s % LENGTH) + LENGTH) % LENGTH;

function pieceAt(s) {
  const at = wrap(s);
  let low = 0;
  let high = LINE.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (ALONG[middle] <= at) low = middle;
    else high = middle - 1;
  }
  const length = ALONG[low + 1] - ALONG[low] || 1;
  return { a: LINE[low], b: LINE[(low + 1) % LINE.length], length, t: clamp((at - ALONG[low]) / length) };
}

/** The place `s` metres along the lap, and the direction of the way there. */
export function climbPlaceAt(s) {
  const { a, b, length, t } = pieceAt(s);
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), dx: (b.x - a.x) / length, dz: (b.z - a.z) / length };
}

/** Height of the road at `s`. */
export function climbHeightAt(s) {
  const { a, b, t } = pieceAt(s);
  return lerp(a.y, b.y, t);
}
