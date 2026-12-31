// The island's roads inside one square, made beside the page: the asphalt in pieces of 40 m, where its walls and edge stones stand, and what the
// ground's baked picture shows of it. No graphics card needed.
import { clamp, lerp, makeNoise, rng, smoothstep } from '../../core/noise.js';
import { areaAt } from '../../island/grid.js';
import { sandy } from '../../island/beachLand.js';
import { inGorge } from '../../island/gorge.js';
import { LOOPS } from '../../island/loops.js';
import { BEACH_LANE, BEACH_ROUND, CLIMB, CROSSING, FOREST_EAST, FOREST_LANE, FOREST_ROUND, LANE_HALF, LANES, nearRoad, ROAD_HALF, trodden, TURNS } from '../../island/roads.js';
import { WALLS as HARBOUR_WALLS } from '../harbour/plan.js';
import { LANE_WALLS, WAY_WALLS } from '../../island/laneLines.js';
import { islandShape } from '../../island/shape.js';
import { boardLift } from '../beach/plan.js';

const PIECE = 40, STEPS = [2, 4, 8], LIFT = 0.024, ACROSS = [-1, -0.55, 0, 0.55, 1].map((k) => k * (ROAD_HALF + 0.3));
/** The lane begins this far from its first and last point (m); the rest is the paved place's. */
const INTO_TURN = 1;
/** Metres from a wall's middle to the lane's, half its thickness, and the length its pieces have before they are fitted. */
export const WALL = Object.freeze({ off: 2.72, half: 0.27, piece: 2.4, high: 0.5 });
/** The same for the stones along both edges. */
export const EDGE = Object.freeze({ off: ROAD_HALF + 0.1, piece: 3, shapes: 5 });
export const WALL_SHAPES = 4;

const here = {}, one = {}, TURN_IN = 8;
/**
 * One road's asphalt, from and to its first and last metre: where it runs, what of it belongs to which square, and rows of points across it.
 * cuts: places where a piece has to end.
 */
function roadway({ points, length: LENGTH }, from, to, cutsAt = []) {
  const LAST = points.length - 1, SPAN = LENGTH / LAST;
  /** The lane's middle at s metres, its direction there and its rise per metre. */
  function laneAt(s, out = {}) {
    const u = clamp(s / SPAN, 0, LAST), i = Math.min(LAST - 1, u | 0), t = u - i, a = points[i], b = points[i + 1], p = points[Math.max(0, i - 1)], q = points[Math.min(LAST, i + 2)];
    const dx = (b.x - p.x) * (1 - t) + (q.x - a.x) * t, dz = (b.z - p.z) * (1 - t) + (q.z - a.z) * t, l = Math.hypot(dx, dz);
    out.x = a.x + (b.x - a.x) * t; out.z = a.z + (b.z - a.z) * t; out.y = a.y + (b.y - a.y) * t; out.dx = dx / l; out.dz = dz / l; out.rise = (b.y - a.y) / SPAN; return out;
  }
  /** A place beside the lane, off metres to the right. */
  const beside = (s, off) => { laneAt(s, here); return [here.x - here.dz * off, here.z + here.dx * off]; };

  // Where the line goes over a border between two squares: [{ s, axis: 'x' | 'z', at }]
  const BORDERS = [];
  for (let i = 1; i <= LAST; i++) { const a = points[i - 1], b = points[i], p = areaAt(a.x, a.z), q = areaAt(b.x, b.z); if (p === q) continue;
    const axis = p.x !== q.x ? 'x' : 'z', at = (p[axis] + q[axis]) / 2; BORDERS.push({ s: (i - 1 + (at - a[axis]) / (b[axis] - a[axis])) * SPAN, axis, at }); }
  const cuts = [from, to, ...cutsAt, ...BORDERS.map((b) => b.s).filter((s) => s < to)]; for (let s = PIECE; s < to - 8; s += PIECE) if (cuts.every((c) => Math.abs(c - s) > 6)) cuts.push(s); cuts.sort((a, b) => a - b);
  const STRETCHES = cuts.slice(1).map((to, i) => { laneAt((cuts[i] + to) / 2, here); return { from: cuts[i], to, area: areaAt(here.x, here.z).id }; });

  // A row of points across the lane. Near a border it turns until it lies along it, so that both squares end in the same points.
  function row(s) {
    const border = BORDERS.find((b) => Math.abs(b.s - s) < TURN_IN); if (!border) { laneAt(s, one); return ACROSS.map((u) => ({ x: one.x - one.dz * u, z: one.z + one.dx * u, u, s })); }
    const { axis, at } = border, w = smoothstep(TURN_IN, 0, Math.abs(border.s - s)), place = (q, u) => { laneAt(q, one); return { x: one.x - one.dz * u, z: one.z + one.dx * u }; };
    return ACROSS.map((u) => {
      let q = border.s; for (let k = 0; k < 5; k++) { const p = place(q, u); q -= (p[axis] - at) / (axis === 'x' ? one.dx : one.dz); } // where this line along the lane meets the border
      const own = s + (q - border.s) * w, p = place(own, u); if (w === 1) p[axis] = at; return { ...p, u, s: own };
    });
  }
  const along = (from, to, step) => { const n = Math.max(1, Math.round((to - from) / step)); return Array.from({ length: n + 1 }, (_, i) => row(i === n ? to : from + ((to - from) * i) / n)); };
  /** Pieces of about the given length one after the other, off metres beside the lane (a number, or one for each s); each knows its two ends. */
  function chain(from, to, off, piece) {
    const at0 = typeof off === 'number' ? () => off : off, rough = Math.max(1, Math.round((to - from) / 2)), line = [], sum = [0]; for (let i = 0; i <= rough; i++) { const s = from + ((to - from) * i) / rough; line.push(beside(s, at0(s))); if (i) sum.push(sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); }
    const n = Math.max(1, Math.round(sum.at(-1) / piece)), at = (d) => { let i = 1; while (i < rough && sum[i] < d) i++; const t = (d - sum[i - 1]) / (sum[i] - sum[i - 1]), [a, b] = [line[i - 1], line[i]]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    return Array.from({ length: n }, (_, i) => ({ a: at((sum.at(-1) * i) / n), b: at((sum.at(-1) * (i + 1)) / n), last: i === 0 || i === n - 1 }));
  }
  return { points, length: LENGTH, laneAt, beside, STRETCHES, along, chain };
}
/** Where a loop has left the paved place it goes out from (in metres along it), or the quay; before and after that the flags are its road. The way round the summit ends as soon as it lies wholly on the climb. */
const leaving = ({ points }, t) => points.findLast((p) => Math.hypot(p.x - t.x, p.z - t.z) < t.r - 0.6).s, [AT_PORT, AT_TOP] = TURNS;
const AROUND = [roadway(LOOPS['port-down'], leaving(LOOPS['port-down'], AT_PORT), 65), roadway(LOOPS['port-up'], 24, LOOPS['port-up'].length), roadway(LOOPS['top-round'], leaving(LOOPS['top-round'], AT_TOP), LOOPS['top-round'].length - 8)];
const UP = roadway(CLIMB, INTO_TURN, CLIMB.length - INTO_TURN), { bridge: BRIDGE } = CROSSING, OVER = roadway(CROSSING, 0, BRIDGE.to, [BRIDGE.from]);
/** The climb's middle at s metres, its direction there and its rise per metre. */
export const { laneAt } = UP;
/** The crossing's. */
export const crossingAt = OVER.laneAt;
const LINES = { 'forest-lane': FOREST_LANE, 'forest-round': FOREST_ROUND, 'forest-east-way': FOREST_EAST, 'beach-lane': BEACH_LANE, 'beach-round': BEACH_ROUND };
const EARTH = Object.fromEntries(Object.entries(LINES).map(([road, line]) => [road, roadway(line, 0, line.length)]));
/** The same for the ways to and on Forest Island and Beach Island: 'forest-lane', 'forest-round', 'forest-east-way', 'beach-lane' or 'beach-round'. */
export const wayAt = (road, s) => EARTH[road].laneAt(s, {});

/** Metres into the asphalt of another road, 0 where there is none. */
const into = (x, z, others) => [others].flat().reduce((most, other) => Math.max(most, ROAD_HALF - (nearRoad(x, z, ROAD_HALF, other)?.d ?? ROAD_HALF)), 0);

// ---------- the asphalt ----------
// position; lane = metres to the right of the middle, along the climb, and to the asphalt's edge (below 0 beyond it).
// height: of the surface at a point. Where the other road joins, neither has an edge.
function mesh(way, rows, height, lift, other = null) {
  const n = rows[0].length, position = new Float32Array(rows.length * n * 3), lane = new Float32Array(position.length), normal = new Int8Array(rows.length * n * 4), index = new Uint16Array((rows.length - 1) * (n - 1) * 6); let k = 0, o = 0;
  for (const cells of rows) for (const { x, z, u, s, rim = ROAD_HALF + 0.05 - Math.abs(u) } of cells) {
    const joins = other ? into(x, z, other) : 0; position.set([x, height(x, z, s) + lift, z], k * 3); lane.set([u, s, joins ? Math.max(rim, joins + 0.05) : rim], k * 3); way.laneAt(s, here); const g = s > 0 && s < way.length ? here.rise : 0, l = 127 / Math.hypot(1, g); normal.set([-here.dx * g * l, l, -here.dz * g * l], k * 4); k++;
  }
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + n; index.set([a, a + 1, b, a + 1, b + 1, b], o); o += 6; }
  return { position, lane, normal, index };
}

// ---------- walls and edge stones ----------
const BEND = 60, DROP = 1.5, REACH = ROAD_HALF + 6;
/** On the flights between the bends only a big drop (m) asks for a wall, and only on some stretches, so that the view opens again and again. */
const STEEP = 4, RUN = 90, runs = makeNoise(77), guarded = (s, side) => runs.n2(s / RUN, side * 9.7) > 0.02;
/** The outside of every bend tighter than 60 m where the land falls away, a little further at both ends, and stretches of the flights: [{ from, to, side }], side 1 = right on the way up. */
export const walledStretches = () => guards(UP);
function guards({ points, length: LENGTH, beside }) {
  const out = [], W = Math.round((10 * points.length) / LENGTH), LAST = points.length - 1;
  for (const side of [-1, 1]) {
    let from = -1, to = -1; const end = () => { if (from >= 0 && to - from > 8) out.push({ from: from - 5, to: to + 5, side }); from = -1; };
    for (let i = W; i <= LAST - W; i++) {
      const a = points[i - W], p = points[i], b = points[i + W], [ax, az, bx, bz] = [p.x - a.x, p.z - a.z, b.x - p.x, b.z - p.z], cross = ax * bz - az * bx; if (p.s < 16 || p.s > LENGTH - 16) continue;
      const r = (Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(b.x - a.x, b.z - a.z)) / (2 * Math.abs(cross)); const bend = r <= BEND && cross > 0 !== (side === 1); if (!bend && (r <= BEND || !guarded(p.s, side))) continue;
      const [x, z] = beside(p.s, side * REACH); if (p.y - islandShape(x, z) < (bend ? DROP : STEEP)) continue;
      if (from >= 0 && p.s - to > 14) end(); if (from < 0) from = p.s; to = p.s;
    }
    end();
  }
  return out.sort((a, b) => a.from - b.from);
}
let stretches; const walled = () => (stretches ??= walledStretches()), GUARDS = new Map(), guardsOf = (way) => { if (!GUARDS.has(way)) GUARDS.set(way, guards(way).map((w) => ({ ...w, from: Math.max(w.from, way.STRETCHES[0].from), to: Math.min(w.to, way.STRETCHES.at(-1).to - 3), off: WALL.off })).filter(({ from, to }) => to - from > 6)); return GUARDS.get(way); };

function placed({ a, b }, field) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = field.heightAt(...a), k = field.heightAt(...b); return { x: (a[0] + b[0]) / 2, y: (h + k) / 2, z: (a[1] + b[1]) / 2, yaw: Math.atan2(a[1] - b[1], b[0] - a[0]), rise: (k - h) / l, length: l }; }

/** The crossing's walls. Up to the bridge and just behind it they carry on its parapets, beside the lane they stand where the ground was cut or falls away. */
/** Where a bench or the shrine stands on the right (worlds/crossing/wayside.js) there is no wall. */
export const REST = [[684, 697], [931, 951]];
const PARAPET = 2.42, FLARE = 10, LANE_WALL = LANE_HALF + 0.75, BANK = 1.3;
export function crossingWalls() {
  const out = [-1, 1].flatMap((side) => [{ from: BRIDGE.from - 14, to: BRIDGE.from - 0.3, side, off: (s) => PARAPET + (WALL.off - PARAPET) * smoothstep(BRIDGE.from - 2, BRIDGE.from - 12, s) }, { from: BRIDGE.to + 0.3, to: BRIDGE.to + FLARE, side, off: (s) => PARAPET + (LANE_WALL - PARAPET) * smoothstep(BRIDGE.to, BRIDGE.to + FLARE, s) }]);
  for (const [side, from, to] of LANE_WALLS) out.push({ from, to, side, off: () => LANE_WALL });
  return out;
}
/**
 * Where the lane needs a wall: [side, from, to] in metres from the fork. Asking the bay's old ground for that takes most of a second, so tools/bay-lane.mjs
 * writes the answer to island/laneLines.js and rides read it there.
 */
export function cutStretches() {
  const out = [], cm = (v) => +v.toFixed(2);
  for (const side of [-1, 1]) {
    let from = -1, to = -1; const end = () => { if (from >= 0 && to - from > 7) out.push([side, cm(from - 1.5), cm(to + 1.5)]); from = -1; };
    for (const { s, y } of CROSSING.points) { if (s < BRIDGE.to + FLARE + 4 || s > CROSSING.length - 14) continue; const bank = Math.abs(y - islandShape(...OVER.beside(s, side * (LANE_HALF + 4)))); if (bank < BANK || (side > 0 && REST.some(([a, b]) => s > a && s < b)) || runs.n2(s / 34, 40 + side * 9.7) < -0.12) continue; if (from >= 0 && s - to > 5) end(); if (from < 0) from = s; to = s; }
    end();
  }
  return out;
}
const inHarbour = (s) => s > HARBOUR_WALLS[0][0] && s < HARBOUR_WALLS.at(-1)[1];
/**
 * The same for the ways to and on Forest Island and Beach Island: beside the drops, and here and there against the bank that they were cut into. None in the
 * gorge and in the sand, none where two ways meet, and none in the harbour, which has its own.
 */
export function wayStretches() {
  const cm = (v) => +v.toFixed(2), all = {}, SEED = { 'forest-lane': 60, 'forest-round': 80, 'forest-east-way': 100, 'beach-lane': 120, 'beach-round': 140 }, MEETS = { 'forest-round': [FOREST_EAST.leaves, FOREST_EAST.joins] };
  for (const [road, { points, length, bridge, bridges = bridge ? [bridge] : [] }] of Object.entries(LINES)) {
    const out = (all[road] = []), meets = [...bridges.flatMap(({ from, to }) => [from, to]), 0, length, ...(MEETS[road] ?? [])];
    for (const side of [-1, 1]) {
      let from = -1, to = -1; const end = () => { if (from >= 0 && to - from > 7) out.push([side, cm(from - 1.5), cm(to + 1.5)]); from = -1; };
      for (const { s, x, z, y } of points) {
        if (meets.some((m) => Math.abs(m - s) < 16) || bridges.some((b) => s > b.from && s < b.to)) continue; const at = inGorge(x, z); if ((at && at.d < at.wide + 6 && at.s < 840) || sandy(x, z, y) > 0.1 || (road === 'beach-round' && inHarbour(s > length / 2 ? s - length : s))) continue;
        const bank = y - islandShape(...EARTH[road].beside(s, side * (LANE_HALF + 4))), gap = runs.n2(s / 30, SEED[road] + side * 9.7); if (bank > 0 ? bank < 1.4 || gap < -0.3 : bank > -1.6 || gap < 0.15) continue;
        if (from >= 0 && s - to > 5) end(); if (from < 0) from = s; to = s;
      }
      end();
    }
  }
  return all;
}
let across; const EARTH_WALLS = Object.fromEntries(Object.entries(WAY_WALLS).map(([road, list]) => [road, list.map(([side, from, to]) => ({ from, to, side, off: LANE_WALL }))])), CLIMB_WALLS = () => walled().map((w) => ({ ...w, off: WALL.off })), CROSSING_WALLS = () => (across ??= crossingWalls());

const off = (off, side) => (typeof off === 'number' ? side * off : (s) => side * off(s));
// What stands beside one road must leave the others free.
const free = (w, others, half) => [others].flat().every((other) => !(nearRoad(w.x, w.z, 20, other)?.d < half));
function wallsOf(way, stretches, id, field, other) {
  const walls = [], colliders = []; for (const { from, to, side, off: beside } of stretches) {
    const r = rng(9100 + Math.round(from)); way.chain(from, to, off(beside, side), WALL.piece).forEach((q) => { const shape = Math.floor(r() * WALL_SHAPES), high = q.last ? 0.62 : r.range(0.92, 1.12), turned = r() < 0.5, w = placed(q, field); if (areaAt(w.x, w.z).id !== id || !free(w, other, WALL.off + 1)) return;
      walls.push({ ...w, shape, high, turned }); colliders.push({ kind: 'obb', x: w.x, y: w.y - 0.3, z: w.z, hx: w.length / 2 + 0.02, hy: 0.3 + WALL.high * high, hz: WALL.half, yaw: w.yaw }); });
  }
  return { walls, colliders };
}
function stonesOf(way, stretches, id, field, other, seed) {
  const out = [], put = (w, r) => { const shape = Math.floor(r() * EDGE.shapes), gone = r() < 0.07, turned = r() < 0.5; if (!gone && areaAt(w.x, w.z).id === id && free(w, other, ROAD_HALF + 0.35)) out.push({ ...w, shape, high: 1, turned }); };
  stretches.forEach(({ from, to, area }, k) => { if (area !== id) return; for (const side of [-1, 1]) { const r = rng(seed + k * 2 + side); for (const q of way.chain(from + (k ? 0 : 1), to, side * EDGE.off, EDGE.piece)) put(placed(q, field), r); } });
  if (way === UP) for (const [k, t] of TURNS.entries()) { if (areaAt(t.x, t.z).id !== id) continue; const r = rng(4900 + k), R = t.r + 0.1, n = Math.round((2 * Math.PI * R) / EDGE.piece), on = (a) => [t.x + Math.cos(a) * R, t.z + Math.sin(a) * R]; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, w = placed({ a: on(a), b: on(a + (2 * Math.PI) / n) }, field); if ((w.x - t.x) * t.dx + (w.z - t.z) * t.dz > -R * 0.93) put(w, r); } }
  return out;
}
const asphalt = (way, stretches, id, height, lift, other) => stretches.filter((q) => q.area === id).map(({ from, to }) => ({ from, to, levels: STEPS.map((step) => mesh(way, way.along(from, to, step), height, lift, other)) }));

/** One road inside a square: 'climb', 'crossing', or one of the unpaved ways. The same as makeLane, with empty lists where it does not run. */
export function makeRoad(road, area, field) {
  const { id } = area, ground = (x, z) => field.heightAt(x, z);
  if (EARTH[road]) return { pieces: [], stones: [], ...wallsOf(EARTH[road], EARTH_WALLS[road], id, field, Object.keys(EARTH).filter((name) => name !== road)) }; // all earth and stone: the ground's picture shows them
  if (road === 'climb') {
    // the loops at its ends lie a little below it where they join
    const others = ['crossing', 'loops'], own = [{ stones: stonesOf(UP, UP.STRETCHES, id, field, others, 4000), ...wallsOf(UP, CLIMB_WALLS(), id, field, others) }];
    for (const [i, way] of AROUND.entries()) if (way.STRETCHES.some((q) => q.area === id)) own.push({ stones: stonesOf(way, way.STRETCHES, id, field, 'main', 4500 + 50 * i), ...wallsOf(way, guardsOf(way), id, field, 'main') });
    const pieces = [...asphalt(UP, UP.STRETCHES, id, ground, LIFT + 0.012, others), ...AROUND.flatMap((way) => asphalt(way, way.STRETCHES, id, ground, LIFT, 'main').map((piece) => ({ ...piece, loop: true })))];
    return { pieces, ...Object.fromEntries(['stones', 'walls', 'colliders'].map((k) => [k, own.flatMap((one) => one[k])])) };
  }
  const onLand = OVER.STRETCHES.filter((q) => q.to <= BRIDGE.from), onBridge = OVER.STRETCHES.filter((q) => q.from >= BRIDGE.from), deck = (x, z, s) => OVER.laneAt(s, here).y;
  // at the fork it lies a little below the climb, on the bridge on the deck
  return { pieces: [...asphalt(OVER, onLand, id, ground, LIFT - 0.012, 'climb'), ...asphalt(OVER, onBridge, id, deck, LIFT, null)], stones: stonesOf(OVER, onLand, id, field, 'climb', 5000), ...wallsOf(OVER, CROSSING_WALLS(), id, field, 'climb') };
}
/**
 * Everything of the roads inside a square, or null where there is none.
 * @returns {{pieces: {from: number, to: number, levels: object[]}[], walls: object[], stones: object[], colliders: object[]} | null}
 *   pieces: metres along the road and the asphalt at three levels of detail; the places at both ends are paved (rounds.js).
 *   walls, stones: middle, yaw (their length runs along x), rise per metre, length, shape, high (share of the full height), turned (end for end)
 */
export function makeLane(area, field) {
  const own = ['climb', 'crossing', ...Object.keys(EARTH)].map((road) => makeRoad(road, area, field)), all = Object.fromEntries(Object.keys(own[0]).map((k) => [k, own.flatMap((one) => one[k])])); return all.pieces.length || all.walls.length ? all : null;
}
/** 0...1 how much of its earth an unpaved way shows: in the wood needles lie on it, and where it runs on boards there is only sand. */
function bare({ road, d, s, y }, x, z) {
  if (road === 'crossing') return trodden(d); const needles = NEEDLES + 0.14 * runs.n2(s / 7, 5); if (road === 'beach-round' && boardLift(s) > 0) return 0;
  return trodden(d) * (road.startsWith('beach') ? lerp(1, needles, smoothstep(5, 14, y)) : lerp(needles, 1, smoothstep(26, 12, inGorge(x, z)?.d ?? 99)));
}
const NEEDLES = 0.62;
/** The parts of a way inside a square, each as a line. */
function within(points, x, z) { const area = areaAt(x, z), out = []; let last = -2; points.forEach((p, i) => { if (areaAt(p.x, p.z) !== area) return; if (i !== last + 1) out.push({ p: [] }); out.at(-1).p.push([p.x, p.z]); last = i; }); return out; }
/** The roads' lines inside a square and a little beyond, for the ground's tiles: exact under it. */
export const laneLines = ({ x, z }) => [...[UP, OVER, ...AROUND].flatMap((way) => way.STRETCHES.filter((q) => q.area === areaAt(x, z).id && (way !== OVER || q.to <= BRIDGE.from)).map(({ from, to }) => ({ p: way.along(from, to, 4).map((r) => [r[2].x, r[2].z]) }))), ...LANES.flatMap(({ points }) => within(points, x, z)), ...TURNS.filter((t) => areaAt(t.x, t.z) === areaAt(x, z)).map((t) => ({ p: Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * 2 * Math.PI, r = t.r - 1; return [t.x + Math.cos(a) * r, t.z + Math.sin(a) * r]; }) }))];

/** What the ground's picture (n x n) shows of the roads: red = trodden and sandy beside it, blue = asphalt; null where it does not run. */
export function laneMap(x0, z0, size, n) {
  const out = new Uint8Array(n * n * 4), seen = new Uint8Array(n * n), px = size / n, H = size / 2; let any = false;
  const stamp = (cx, cz, r) => { const a = Math.floor((cx - r - x0 + H) / px), b = Math.floor((cz - r - z0 + H) / px), m = Math.ceil((2 * r) / px);
    for (let j = Math.max(0, b); j <= Math.min(n - 1, b + m); j++) for (let i = Math.max(0, a); i <= Math.min(n - 1, a + m); i++) { const o = j * n + i; if (seen[o]) continue; seen[o] = 1; const road = nearRoad(x0 - H + (i + 0.5) * px, z0 - H + (j + 0.5) * px, 9); if (!road) continue; any = true;
      const lane = road.half < ROAD_HALF; out[o * 4] = 255 * (lane ? bare(road, x0 - H + (i + 0.5) * px, z0 - H + (j + 0.5) * px) : 0.8 * smoothstep(5, 2.2, road.d)); if (!lane) out[o * 4 + 2] = 255 * clamp((ROAD_HALF - road.d) / px + 0.5); } };
  for (const { points } of [CLIMB, CROSSING, ...Object.values(LINES), ...Object.values(LOOPS)]) for (let i = 0; i < points.length; i += 2) if (Math.abs(points[i].x - x0) < H + 8 && Math.abs(points[i].z - z0) < H + 8) stamp(points[i].x, points[i].z, 7); for (const t of TURNS) if (Math.abs(t.x - x0) < H + 16 && Math.abs(t.z - z0) < H + 16) stamp(t.x, t.z, t.r + 5);
  return any ? out : null;
}
