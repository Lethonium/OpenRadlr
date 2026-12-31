// The island's roads. Their line and height come first: the land (shape.js), the lane's picture, the route files (tools/bay-routes.mjs) and the
// riders all read them here. x east, z south, metres.
import { clamp, lerp, smoothstep } from '../core/noise.js';
import { CLIMB_LINE, SQUARE_AT } from './climbLine.js';
import { BEACH_LANE_LINE, BEACH_ROUND_LINE, STONE_AT } from './beachLines.js';
import { BRIDGE_AT, CROSSING_LINE } from './crossingLine.js';
import { LOOPS } from './loops.js';
import { FOREST_EAST_LINE, FOREST_LANE_LINE, FOREST_ROUND_LINE, TIMBER_AT } from './forestLines.js';
import { massifHeight } from './massif.js';

/** Half the width (m) of the asphalt lane, and of the unpaved one into the bay. */
export const ROAD_HALF = 2, LANE_HALF = 1.25;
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
/** The level places where the climb begins and ends, at the port and at the summit, with a loop of road (loops.js) going out from each; as wide as the lane they count as road: [{x, z, y, s, r, dx, dz}], the direction that of arriving. */
export const TURNS = Object.freeze([[CLIMB.points[0], CLIMB.points[4]], [CLIMB.points.at(-1), CLIMB.points.at(-5)]].map(([end, before]) => {
  const l = Math.hypot(end.x - before.x, end.z - before.z), dx = (end.x - before.x) / l, dz = (end.z - before.z) / l; return Object.freeze({ x: end.x + dx * 8.5, z: end.z + dz * 8.5, y: end.y, s: end.s, r: TURN_R, dx, dz });
}));

/** The places of a file with differences in centimetres. s: metres from the first. */
function read(line) { const points = []; for (let i = 0, x = 0, z = 0, y = 0, s = 0; i < line.length; i += 3) { const last = points.at(-1); x += line[i]; z += line[i + 1]; y += line[i + 2]; if (last) s += Math.hypot(x / 100 - last.x, z / 100 - last.z); points.push({ x: x / 100, z: z / 100, y: y / 100, s }); } return points; }
/** bridge: metres from the first place to its two ends. */
function withBridge(line, [from, to]) { const points = read(line); return Object.freeze({ points, length: points.at(-1).s, bridge: Object.freeze({ from: points[from].s, to: points[to].s }) }); }
/**
 * The crossing from the climb below the village to the bay's coast path: asphalt up to the high bridge, unpaved behind it.
 * bridge: metres from the fork to its two ends.
 */
export const CROSSING = withBridge(CROSSING_LINE, BRIDGE_AT);
/** From The Bay's south path over the ridge and the timber bridge to the landing on Forest Island: unpaved all the way. */
export const FOREST_LANE = withBridge(FOREST_LANE_LINE, TIMBER_AT);
/** Once round Forest Island, from the landing along the north coast, through the gorge and home over the western neck; its last place is its first. */
export const FOREST_ROUND = (() => { const points = read(FOREST_ROUND_LINE); return Object.freeze({ points, length: points.at(-1).s }); })();
/**
 * Through the east of the island: from the round at the gorge's north mouth along the north coast, over the eastern headland and round the southern tip, and back to it at the pebble cove.
 * leaves, joins: metres along the round to its two ends, between which that runs through the gorge.
 */
export const FOREST_EAST = (() => {
  const points = read(FOREST_EAST_LINE), at = ({ x, z }) => FOREST_ROUND.points.reduce((best, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z) ? p : best)).s;
  return Object.freeze({ points, length: points.at(-1).s, leaves: at(points[0]), joins: at(points.at(-1)) });
})();
/** From Forest Island's eastern way over two stone bridges and Bridge Island to the way round Beach Island. bridges: metres from its first place to their ends. */
export const BEACH_LANE = (() => { const points = read(BEACH_LANE_LINE); return Object.freeze({ points, length: points.at(-1).s, bridges: Object.freeze(STONE_AT.map(([from, to]) => Object.freeze({ from: points[from].s, to: points[to].s }))) }); })();
/** Once round Beach Island, clockwise: from the harbour behind the long beach to the lighthouse, over the salt pans to the cove, and home over the ridge and along the south coast. */
export const BEACH_ROUND = (() => { const points = read(BEACH_ROUND_LINE); return Object.freeze({ points, length: points.at(-1).s }); })();
/** What one rides on there, s metres from the fork. */
export const crossingKind = (s) => (s < CROSSING.bridge.from ? 'asphalt' : s <= CROSSING.bridge.to ? 'bridge' : 'lane');
/**
 * The unpaved ways, stretch by stretch, without their bridges: which road each belongs to, and its places there.
 * @type {readonly {road: 'crossing' | 'forest-lane' | 'forest-round' | 'forest-east-way' | 'beach-lane' | 'beach-round', points: {x: number, z: number, y: number, s: number}[]}[]}
 */
export const LANES = Object.freeze([
  { road: 'crossing', points: CROSSING.points.filter(({ s }) => crossingKind(s) === 'lane') },
  { road: 'forest-lane', points: FOREST_LANE.points.filter(({ s }) => s <= FOREST_LANE.bridge.from) }, { road: 'forest-lane', points: FOREST_LANE.points.filter(({ s }) => s >= FOREST_LANE.bridge.to) },
  { road: 'forest-round', points: FOREST_ROUND.points }, { road: 'forest-east-way', points: FOREST_EAST.points },
  ...[0, ...BEACH_LANE.bridges.map(({ to }) => to)].map((from, i) => ({ road: 'beach-lane', points: BEACH_LANE.points.filter(({ s }) => s >= from && s <= (BEACH_LANE.bridges[i]?.from ?? Infinity)) })), { road: 'beach-round', points: BEACH_ROUND.points },
].map(Object.freeze));
/** 0...1 how bare the unpaved lane has made the ground, d metres from its middle. */
export const trodden = (d) => 1 - smoothstep(LANE_HALF * 0.75, LANE_HALF + 1.1, d);

// Which pieces of a road (from point i - 1 to i) pass through a cell of the plane. The bridge is no ground, so it is in none.
const CELL = 32, cells = new Map(), key = (i, j) => i * 4096 + j;
/** Every piece of a road; kindAt: what one rides on at a place of it. part: 'main' or 'loops' of the climb. A piece may be asked for by its road's name, and an unpaved one also as one of the 'lanes', those of the 'forest', of the 'beach', or of the 'isles', which are both. */
function lay(road, { points }, kindAt, part = null) {
  for (let i = 1; i < points.length; i++) {
    const p = points[i], kind = kindAt((p.s + points[i - 1].s) / 2); if (kind === 'bridge') continue; const names = [road, ...(part ? [part] : []), ...(kind === 'lane' ? ['lanes'] : []), ...(/^(forest|beach)/.test(road) ? [road.split('-')[0], 'isles'] : [])];
    const piece = { a: points[i - 1], b: p, road, names, half: road === 'climb' || kindAt(p.s) === 'asphalt' ? ROAD_HALF : LANE_HALF }, k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)), own = cells.get(k); if (own) own.push(piece); else cells.set(k, [piece]);
  }
}
const { from: TIMBER, to: BEHIND } = FOREST_LANE.bridge;
lay('climb', CLIMB, () => 'asphalt', 'main'); lay('crossing', CROSSING, crossingKind); lay('forest-lane', FOREST_LANE, (s) => (s >= TIMBER && s <= BEHIND ? 'bridge' : 'lane')); lay('beach-lane', BEACH_LANE, (s) => (BEACH_LANE.bridges.some(({ from, to }) => s >= from && s <= to) ? 'bridge' : 'lane'));
for (const [road, way] of [['forest-round', FOREST_ROUND], ['forest-east-way', FOREST_EAST], ['beach-round', BEACH_ROUND]]) lay(road, way, () => 'lane');

// Whoever asks how far along the climb a place on a loop is, hears of the end that it goes out from.
for (const [id, { points, ground: [from, to] }] of Object.entries(LOOPS)) lay('climb', { points: points.filter((p) => p.s >= from && p.s <= to).map((p) => ({ ...p, s: id === 'top-round' ? CLIMB.length : 0 })) }, () => 'asphalt', 'loops');

/** Where Island Hopping (js/bay/hoppingLoop.js) turns from one way onto another its riders cut the corner; there the ground is the way's too. road, s: whose corner it is; [x, z, y][] along the cut. */
const CORNERS = [
  { road: 'forest-lane', s: FOREST_LANE.length, places: [[-223.24, 1436.64, 17.59], [-223.38, 1438.63, 17.66], [-224.08, 1440.49, 17.74], [-225.47, 1441.9, 17.81], [-227.29, 1442.7, 17.87]] },
  { road: 'forest-east-way', s: 0, places: [[63.16, 1576.56, 17.74], [64.31, 1574.93, 17.76], [65.69, 1573.49, 17.78], [67.23, 1572.21, 17.8], [68.87, 1571.07, 17.82], [70.58, 1570.03, 17.84], [72.33, 1569.07, 17.85], [74.12, 1568.18, 17.86], [75.94, 1567.35, 17.87], [77.78, 1566.55, 17.89], [79.63, 1565.79, 17.9]] },
  { road: 'beach-lane', s: BEACH_LANE.length, places: [[1263.4, 1383.67, 3.85], [1265.27, 1382.96, 3.87], [1267.24, 1382.68, 3.89], [1269.21, 1382.95, 3.89], [1271.01, 1383.79, 3.9]] },
  { road: 'beach-lane', s: BEACH_LANE.length, places: [[1266.05, 1375.04, 3.93], [1266.54, 1376.97, 3.92], [1266.5, 1378.96, 3.91], [1265.84, 1380.83, 3.89], [1264.65, 1382.43, 3.87]] },
];
for (const { road, s, places } of CORNERS) lay(road, { points: places.map(([x, z, y]) => ({ x, z, y, s })) }, () => 'lane');

const found = { d: 0, s: 0, y: 0, half: ROAD_HALF, road: 'climb' }; // handed out again and again
function measure({ a, b, road, half }, x, z) {
  const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)), u = x - a.x - dx * t, v = z - a.z - dz * t, d = Math.sqrt(u * u + v * v); // asked so often that Math.hypot is too slow
  if (d < found.d) { found.d = d; found.s = a.s + (b.s - a.s) * t; found.y = a.y + (b.y - a.y) * t; found.road = road; found.half = half; }
}
/**
 * The road nearest to a place, or null when there is none within reach. The answer is one object that the next call fills anew.
 * @param {'climb' | 'crossing' | 'forest-lane' | 'forest-round' | 'forest-east-way' | 'beach-lane' | 'beach-round' | 'forest' | 'beach' | 'isles' | 'lanes' | 'main' | 'loops'} [only] only this road, or only the unpaved ones, or those of Forest Island, of Beach Island, or of both; 'main' and 'loops': the climb without the loops at its ends, and only these
 * @returns {{d: number, s: number, y: number, half: number, road: 'climb' | 'crossing' | 'forest-lane' | 'forest-round' | 'forest-east-way' | 'beach-lane' | 'beach-round'} | null} metres to its middle (in one of the TURNS 0, or to 2 m inside its rim), along it, its height and half its width
 */
export function nearRoad(x, z, reach = 260, only = null) {
  found.d = reach; const i = Math.floor(x / CELL), j = Math.floor(z / CELL), n = Math.ceil(reach / CELL) + 1;
  if (!only || only === 'climb' || only === 'main') for (const t of TURNS) { const d = Math.max(0, Math.hypot(x - t.x, z - t.z) - t.r + ROAD_HALF); if (d < found.d) { found.d = d; found.s = t.s; found.y = t.y; found.road = 'climb'; found.half = ROAD_HALF; } }
  // Ring by ring outwards: a ring further off than what was found cannot hold anything nearer.
  for (let r = 0; r <= n && (r - 1) * CELL - STEP <= found.d; r++) for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v += Math.abs(u) === r ? 1 : 2 * r || 1) { const own = cells.get(key(i + u, j + v)); if (own) for (const piece of own) if (!only || piece.names.includes(only)) measure(piece, x, z); }
  return found.d < reach ? found : null;
}
/** Metres to the nearest road's edge, below 0 on it; `reach` where there is none so near. */
export const besideRoad = (x, z, reach) => { const road = nearRoad(x, z, reach + ROAD_HALF); return road ? Math.min(reach, road.d - road.half) : reach; };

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
