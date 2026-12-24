// The island's roads. Their line and height come first: the land (shape.js), the lane's picture, the route files (tools/bay-routes.mjs) and the
// riders all read them here. x east, z south, metres.
import { clamp, lerp } from '../core/noise.js';
import { CLIMB_LINE, SQUARE_AT } from './climbLine.js';
import { massifHeight } from './massif.js';

/** Half the lane's width (m). */
export const ROAD_HALF = 2;
const STEP = 2;

/** The places of the file, with a rounded line through them. */
function rounded(n = 6) {
  const places = [], out = []; for (let i = 0, x = 0, z = 0, y = 0; i < CLIMB_LINE.length; i += 3) places.push([(x += CLIMB_LINE[i]) / 10, (z += CLIMB_LINE[i + 1]) / 10, (y += CLIMB_LINE[i + 2]) / 10]);
  const at = (i) => places[clamp(i, 0, places.length - 1)];
  for (let i = 0; i < places.length - 1; i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (let k = 0; k < n; k++) { const t = k / n; out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); out.at(-1)[2] = clamp(out.at(-1)[2], b[2], c[2]); } }
  out.push(places.at(-1)); return out;
}
/** The line as places the same distance apart. */
function evened(line) {
  const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const n = Math.round(s.at(-1) / STEP), out = [];
  for (let k = 0, i = 0; k <= n; k++) { const q = (s.at(-1) * k) / n; while (i < line.length - 2 && s[i + 1] < q) i++; const t = (q - s[i]) / (s[i + 1] - s[i]), [x, z, y] = line[i].map((v, j) => lerp(v, line[i + 1][j], t)); out.push({ x, z, y, s: q }); }
  return out;
}

/** The climb from the port (first point) to the summit (last). square: metres to the middle of the village square. */
export const CLIMB = (() => {
  const points = evened(rounded()), away = (p) => Math.hypot(p.x - SQUARE_AT[0], p.z - SQUARE_AT[1]), square = points.reduce((best, p) => (away(p) < away(best) ? p : best));
  return Object.freeze({ points, length: points.at(-1).s, square: square.s });
})();

const TURN_R = 10.5;
/** The level places where riders turn round, at the port and at the summit; as wide as the lane they count as road: [{x, z, y, s, r, dx, dz}], the direction that of arriving. */
export const TURNS = Object.freeze([[CLIMB.points[0], CLIMB.points[4]], [CLIMB.points.at(-1), CLIMB.points.at(-5)]].map(([end, before]) => {
  const l = Math.hypot(end.x - before.x, end.z - before.z), dx = (end.x - before.x) / l, dz = (end.z - before.z) / l; return Object.freeze({ x: end.x + dx * 8.5, z: end.z + dz * 8.5, y: end.y, s: end.s, r: TURN_R, dx, dz });
}));

// Which pieces of the road (from point i - 1 to i) pass through a cell of the plane.
const CELL = 32, cells = new Map(), key = (i, j) => i * 4096 + j;
for (let i = 1; i < CLIMB.points.length; i++) { const p = CLIMB.points[i], k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)), a = cells.get(k); if (a) a.push(i); else cells.set(k, [i]); }

const found = { d: 0, s: 0, y: 0 }; // handed out again and again
function measure(i, x, z) {
  const a = CLIMB.points[i - 1], b = CLIMB.points[i], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  if (d < found.d) { found.d = d; found.s = a.s + (b.s - a.s) * t; found.y = a.y + (b.y - a.y) * t; }
}
/**
 * The road nearest to a place, or null when there is none within reach. The answer is one object that the next call fills anew.
 * @returns {{d: number, s: number, y: number} | null} metres to its middle (in a turning place 0, or to 2 m inside its rim), along it, and its height
 */
export function nearRoad(x, z, reach = 260) {
  found.d = reach; const i = Math.floor(x / CELL), j = Math.floor(z / CELL), n = Math.ceil(reach / CELL) + 1;
  for (const t of TURNS) { const d = Math.max(0, Math.hypot(x - t.x, z - t.z) - t.r + ROAD_HALF); if (d < found.d) { found.d = d; found.s = t.s; found.y = t.y; } }
  // Ring by ring outwards: a ring further off than what was found cannot hold anything nearer.
  for (let r = 0; r <= n && (r - 1) * CELL - STEP <= found.d; r++) for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v += Math.abs(u) === r ? 1 : 2 * r || 1) { const a = cells.get(key(i + u, j + v)); if (a) for (const k of a) measure(k, x, z); }
  return found.d < reach ? found : null;
}

const PULL = 3, pulled = { lift: 0, near: 0 }; let lifts = null; // every sixth metre is enough for that
/**
 * How far the road wants the bare mountain (massif.js) raised or cut around a place: what its flights ask for, the near ones most.
 * @returns {{lift: number, near: number}} near: metres to the nearest point looked at
 */
export function roadPull(x, z) {
  const { points } = CLIMB; lifts ??= Float64Array.from({ length: Math.ceil(points.length / PULL) }, (_, i) => points[i * PULL].y - massifHeight(points[i * PULL].x, points[i * PULL].z)); let sum = 0, w = 0, best = Infinity;
  for (let i = 0, o = 0; i < points.length; i += PULL, o++) { const p = points[i], d = (p.x - x) ** 2 + (p.z - z) ** 2, k = 1 / (d + 60) ** 2; sum += lifts[o] * k; w += k; if (d < best) best = d; }
  pulled.lift = sum / w; pulled.near = Math.sqrt(best); return pulled;
}
