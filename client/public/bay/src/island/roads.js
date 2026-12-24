// The island's roads. Their line and height come first: the land (shape.js), the lane's picture, the route files (tools/bay-routes.mjs) and the
// riders all read them here. x east, z south, metres.
import { clamp, lerp, smoothstep } from '../core/noise.js';

/** Half the lane's width (m). */
export const ROAD_HALF = 2;
const STEP = 2, FROM = 6, TO = 370, BEND_R = 35, IN_BENDS = 0.45;

// Corners of the climb: from the harbour to the village square, and on up the hairpins to the summit.
const LOW = [[-20, 1262], [-150, 1210], [-300, 1130], [-480, 1165], [-640, 1060], [-800, 1090], [-930, 960], [-900, 820], [-1040, 760], [-1200, 790], [-1290, 690], [-1200, 590], [-1255, 490], [-1280, 400]];
const HIGH = [[-1320, 290], [-1430, 180], [-1300, 95], [-1110, 60], [-1090, -30], [-1250, -70], [-1450, -90], [-1480, -190], [-1300, -235], [-1110, -260], [-1100, -360], [-1270, -400], [-1430, -430], [-1440, -530], [-1290, -575], [-1150, -610],
  [-1150, -705], [-1280, -745], [-1400, -790], [-1385, -880], [-1260, -920], [-1180, -985], [-1240, -1075], [-1350, -1130], [-1330, -1220], [-1280, -1265]];

function rounded(corners, n = 40) {
  const out = [], at = (i) => corners[clamp(i, 0, corners.length - 1)];
  for (let i = 0; i < corners.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) { const t = k / n, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); out.push([f(0), f(1)]); }
  }
  out.push(corners.at(-1)); return out;
}
/** The line as places the same distance apart. */
function evened(line) {
  const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const n = Math.round(s.at(-1) / STEP), out = [];
  for (let k = 0, i = 0; k <= n; k++) { const q = (s.at(-1) * k) / n; while (i < line.length - 2 && s[i + 1] < q) i++; const t = (q - s[i]) / (s[i + 1] - s[i]); out.push({ x: lerp(line[i][0], line[i + 1][0], t), z: lerp(line[i][1], line[i + 1][1], t), y: 0, s: q }); }
  return out;
}
/** Metres at either end in which the grade comes and goes: where riders turn round it is level. */
const EASE = 36;
/** The rise shared out evenly up to the village and ever more of it from there to the top, so the summit stands over the hairpins; less in sharp bends. */
function risen(points, square) {
  const n = points.length - 1, W = 6, later = (p) => lerp(0.7, 1.48, smoothstep(0, 1, (p.s - square) / (points[n].s - square))) ** (p.s > square), turn = (a, b, c) => { const u = Math.atan2(b.z - a.z, b.x - a.x), v = Math.atan2(c.z - b.z, c.x - b.x); return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))); };
  let w = points.map((p, i) => { const a = points[Math.max(0, i - W)], b = points[Math.min(n, i + W)]; return lerp(1, IN_BENDS, smoothstep(0.5 / BEND_R, 1 / BEND_R, i && i < n ? turn(a, p, b) / (W * STEP) : 0)); });
  for (let k = 0; k < 40; k++) w = w.map((v, i) => (w[Math.max(0, i - 1)] + 2 * v + w[Math.min(n, i + 1)]) / 4);
  w = w.map((v, i) => v * later(points[i]) * lerp(0.02, 1, smoothstep(0, EASE, Math.min(points[i].s, points[n].s - points[i].s))));
  let sum = 0; for (let i = 1; i <= n; i++) sum += w[i]; points[0].y = FROM; for (let i = 1; i <= n; i++) points[i].y = points[i - 1].y + ((TO - FROM) * w[i]) / sum;
  return points;
}

/** The climb from the harbour (first point) to the summit (last). square: metres to the middle of the village square. */
export const CLIMB = (() => {
  const points = evened(rounded([...LOW, ...HIGH])), [x, z] = LOW.at(-1); let square = points[0]; for (const p of points) if (Math.hypot(p.x - x, p.z - z) < Math.hypot(square.x - x, square.z - z)) square = p;
  risen(points, square.s); return Object.freeze({ points, length: points.at(-1).s, square: square.s });
})();

const TURN_R = 10.5;
/** The level places where riders turn round, at the harbour and at the summit; as wide as the lane they count as road: [{x, z, y, s, r, dx, dz}], the direction that of arriving. */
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

const PULL = 5, BROAD = 90, TILT = 1.5, pulled = { y: 0, near: 0 }; // every tenth metre is enough for that
// The slope that all flights lie on, seen from afar: the heights around a place averaged over about 90 m.
function broad(x, z) { let sum = 0, w = 0; const { points } = CLIMB; for (let i = 0; i < points.length; i += PULL) { const p = points[i], k = 1 / ((p.x - x) ** 2 + (p.z - z) ** 2 + BROAD ** 2) ** 2; sum += p.y * k; w += k; } return sum / w; }
let own = null; // of every point looked at: its height without the slope's
/**
 * The height that the road asks of the land around a place: all its flights together, the near ones most, and across each of them the slope runs on.
 * @returns {{y: number, near: number}} near: metres to the nearest point looked at
 */
export function roadPull(x, z) {
  let sum = 0, w = 0, best = Infinity, all = 0, v = 0; const { points } = CLIMB; own ??= Float64Array.from({ length: Math.ceil(points.length / PULL) }, (_, i) => points[i * PULL].y - TILT * broad(points[i * PULL].x, points[i * PULL].z));
  for (let i = 0, o = 0; i < points.length; i += PULL, o++) { const p = points[i], d = (p.x - x) ** 2 + (p.z - z) ** 2, k = 1 / (d + 100) ** 2, b = 1 / (d + BROAD ** 2) ** 2; sum += own[o] * k; w += k; all += p.y * b; v += b; if (d < best) best = d; }
  pulled.y = sum / w + (TILT * all) / v; pulled.near = Math.sqrt(best); return pulled;
}
