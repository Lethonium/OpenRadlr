// The climb's lane inside one square, made beside the page: the asphalt in pieces of 40 m, where its walls and edge stones stand, and what the
// ground's baked picture shows of it. No graphics card needed.
import { clamp, rng, smoothstep } from '../../core/noise.js';
import { areaAt } from '../../island/grid.js';
import { CLIMB, nearRoad, ROAD_HALF, TURNS } from '../../island/roads.js';
import { islandShape } from '../../island/shape.js';

const PIECE = 40, STEPS = [2, 4, 8], LIFT = 0.024, ACROSS = [-1, -0.55, 0, 0.55, 1].map((k) => k * (ROAD_HALF + 0.3));
/** The lane begins this far from its first and last point (m); the rest is the turning place's. */
const INTO_TURN = 1;
/** Metres from a wall's middle to the lane's, half its thickness, and the length its pieces have before they are fitted. */
export const WALL = Object.freeze({ off: 2.72, half: 0.27, piece: 2.4, high: 0.5 });
/** The same for the stones along both edges. */
export const EDGE = Object.freeze({ off: ROAD_HALF + 0.1, piece: 3, shapes: 5 });
export const WALL_SHAPES = 4;
/** Walls that no bend asks for, and places where a wall would stand in a view: metres along the climb, side 1 = right on the way up. */
const MORE = [[2875, 2945, -1], [3350, 3415, 1], [3490, 3560, 1], [3825, 3900, -1], [4120, 4260, 1], [4290, 4375, 1], [4665, 4745, -1], [5025, 5095, 1]].map(([from, to, side]) => ({ from, to, side })), OPEN = [{ from: 4216, to: 4234, side: 1 }]; // the way to the balcony

const { points, length: LENGTH } = CLIMB, LAST = points.length - 1, SPAN = LENGTH / LAST;
/** The lane's middle at s metres, its direction there and its rise per metre. */
export function laneAt(s, out = {}) {
  const u = clamp(s / SPAN, 0, LAST), i = Math.min(LAST - 1, u | 0), t = u - i, a = points[i], b = points[i + 1], p = points[Math.max(0, i - 1)], q = points[Math.min(LAST, i + 2)];
  const dx = (b.x - p.x) * (1 - t) + (q.x - a.x) * t, dz = (b.z - p.z) * (1 - t) + (q.z - a.z) * t, l = Math.hypot(dx, dz);
  out.x = a.x + (b.x - a.x) * t; out.z = a.z + (b.z - a.z) * t; out.y = a.y + (b.y - a.y) * t; out.dx = dx / l; out.dz = dz / l; out.rise = (b.y - a.y) / SPAN; return out;
}
const here = {};
/** A place beside the lane, off metres to the right. */
const beside = (s, off) => { laneAt(s, here); return [here.x - here.dz * off, here.z + here.dx * off]; };

// ---------- which part of the climb belongs to which square ----------
// Where the line goes over a border between two squares: [{ s, axis: 'x' | 'z', at }]
const BORDERS = (() => {
  const out = []; for (let i = 1; i <= LAST; i++) { const a = points[i - 1], b = points[i], p = areaAt(a.x, a.z), q = areaAt(b.x, b.z); if (p === q) continue;
    const axis = p.x !== q.x ? 'x' : 'z', at = (p[axis] + q[axis]) / 2; out.push({ s: (i - 1 + (at - a[axis]) / (b[axis] - a[axis])) * SPAN, axis, at }); }
  return out;
})();
const STRETCHES = (() => {
  const cuts = [INTO_TURN, LENGTH - INTO_TURN, ...BORDERS.map((b) => b.s)]; for (let s = PIECE; s < LENGTH - 8; s += PIECE) if (cuts.every((c) => Math.abs(c - s) > 6)) cuts.push(s); cuts.sort((a, b) => a - b);
  return cuts.slice(1).map((to, i) => { laneAt((cuts[i] + to) / 2, here); return { from: cuts[i], to, area: areaAt(here.x, here.z).id }; });
})();

// A row of points across the lane. Near a border it turns until it lies along it, so that both squares end in the same points.
const TURN_IN = 8, one = {};
function row(s) {
  const border = BORDERS.find((b) => Math.abs(b.s - s) < TURN_IN); if (!border) { laneAt(s, one); return ACROSS.map((u) => ({ x: one.x - one.dz * u, z: one.z + one.dx * u, u, s })); }
  const { axis, at } = border, w = smoothstep(TURN_IN, 0, Math.abs(border.s - s)), place = (q, u) => { laneAt(q, one); return { x: one.x - one.dz * u, z: one.z + one.dx * u }; };
  return ACROSS.map((u) => {
    let q = border.s; for (let k = 0; k < 5; k++) { const p = place(q, u); q -= (p[axis] - at) / (axis === 'x' ? one.dx : one.dz); } // where this line along the lane meets the border
    const own = s + (q - border.s) * w, p = place(own, u); if (w === 1) p[axis] = at; return { ...p, u, s: own };
  });
}

// ---------- the asphalt ----------
// position; lane = metres to the right of the middle, along the climb, and to the asphalt's edge (below 0 beyond it).
function mesh(rows, field, lift) {
  const n = rows[0].length, position = new Float32Array(rows.length * n * 3), lane = new Float32Array(position.length), normal = new Int8Array(rows.length * n * 4), index = new Uint16Array((rows.length - 1) * (n - 1) * 6); let k = 0, o = 0;
  for (const cells of rows) for (const { x, z, u, s, rim = ROAD_HALF + 0.05 - Math.abs(u) } of cells) {
    position.set([x, field.heightAt(x, z) + lift, z], k * 3); lane.set([u, s, rim], k * 3); laneAt(s, here); const g = s > 0 && s < LENGTH ? here.rise : 0, l = 127 / Math.hypot(1, g); normal.set([-here.dx * g * l, l, -here.dz * g * l], k * 4); k++;
  }
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + n; index.set([a, a + 1, b, a + 1, b + 1, b], o); o += 6; }
  return { position, lane, normal, index };
}
const along = (from, to, step) => { const n = Math.max(1, Math.round((to - from) / step)); return Array.from({ length: n + 1 }, (_, i) => row(i === n ? to : from + ((to - from) * i) / n)); };

/** The turning place: rings around its middle. The lane's own measures go on in it, so that the asphalt looks the same on both. */
function disc(turn, field) {
  const up = turn.s > 0 ? 1 : -1, [tx, tz] = [turn.dx * up, turn.dz * up], end = laneAt(turn.s, {}), rings = [0.01, 3, 6, 8, turn.r - 1.2, turn.r - 0.6, turn.r, turn.r + 0.5], n = 64;
  return mesh(rings.map((r) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (-i / n) * 2 * Math.PI, x = turn.x + Math.cos(a) * r, z = turn.z + Math.sin(a) * r, dx = x - end.x, dz = z - end.z, on = dx * tx + dz * tz, u = dz * tx - dx * tz;
    return { x, z, u, s: turn.s + on, rim: Math.max(turn.r - r, on * up < 0 ? ROAD_HALF + 0.05 - Math.abs(u) : -1) };
  })), field, LIFT + 0.006);
}

// ---------- walls and edge stones ----------
const BEND = 60, DROP = 1.5, REACH = ROAD_HALF + 6;
/** The outside of every bend tighter than 60 m where the land falls away, a little further at both ends: [{ from, to, side }], side 1 = right on the way up. */
export function walledStretches() {
  const out = [], W = 5;
  for (const side of [-1, 1]) {
    let from = -1, to = -1; const end = () => { if (from >= 0 && to - from > 8) out.push({ from: from - 5, to: to + 5, side }); from = -1; };
    for (let i = W; i <= LAST - W; i++) {
      const a = points[i - W], p = points[i], b = points[i + W], [ax, az, bx, bz] = [p.x - a.x, p.z - a.z, b.x - p.x, b.z - p.z], cross = ax * bz - az * bx; if (cross > 0 === (side === 1) || p.s < 16 || p.s > LENGTH - 16) continue;
      const r = (Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(b.x - a.x, b.z - a.z)) / (2 * Math.abs(cross)); if (r > BEND) continue;
      const [x, z] = beside(p.s, side * REACH); if (p.y - islandShape(x, z) < DROP) continue;
      if (from >= 0 && p.s - to > 14) end(); if (from < 0) from = p.s; to = p.s;
    }
    end();
  }
  const cut = (w) => OPEN.reduce((list, o) => list.flatMap((q) => (o.side !== q.side || o.to <= q.from || o.from >= q.to ? [q] : [{ ...q, to: o.from }, { ...q, from: o.to }].filter((p) => p.to - p.from > 6))), [w]);
  return [...out, ...MORE].flatMap(cut).sort((a, b) => a.from - b.from);
}
let stretches; const walled = () => (stretches ??= walledStretches());

// Pieces of about the given length one after the other, off metres beside the lane; each knows its middle, direction and rise.
function chain(from, to, off, piece) {
  const rough = Math.max(1, Math.round((to - from) / 2)), line = [], sum = [0]; for (let i = 0; i <= rough; i++) { line.push(beside(from + ((to - from) * i) / rough, off)); if (i) sum.push(sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); }
  const n = Math.max(1, Math.round(sum.at(-1) / piece)), at = (d) => { let i = 1; while (i < rough && sum[i] < d) i++; const t = (d - sum[i - 1]) / (sum[i] - sum[i - 1]), [a, b] = [line[i - 1], line[i]]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  return Array.from({ length: n }, (_, i) => ({ a: at((sum.at(-1) * i) / n), b: at((sum.at(-1) * (i + 1)) / n), last: i === 0 || i === n - 1 }));
}
function placed({ a, b }, field) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = field.heightAt(...a), k = field.heightAt(...b); return { x: (a[0] + b[0]) / 2, y: (h + k) / 2, z: (a[1] + b[1]) / 2, yaw: Math.atan2(a[1] - b[1], b[0] - a[0]), rise: (k - h) / l, length: l }; }

function wallsOf(id, field) {
  const walls = [], colliders = []; for (const { from, to, side } of walled()) {
    const r = rng(9100 + Math.round(from)); chain(from, to, side * WALL.off, WALL.piece).forEach((q) => { const shape = Math.floor(r() * WALL_SHAPES), high = q.last ? 0.62 : r.range(0.92, 1.12), turned = r() < 0.5, w = placed(q, field); if (areaAt(w.x, w.z).id !== id) return;
      walls.push({ ...w, shape, high, turned }); colliders.push({ kind: 'obb', x: w.x, y: w.y - 0.3, z: w.z, hx: w.length / 2 + 0.02, hy: 0.3 + WALL.high * high, hz: WALL.half, yaw: w.yaw }); });
  }
  return { walls, colliders };
}
function stonesOf(id, field) {
  const out = [], put = (w, r) => { const shape = Math.floor(r() * EDGE.shapes), gone = r() < 0.07, turned = r() < 0.5; if (!gone && areaAt(w.x, w.z).id === id) out.push({ ...w, shape, high: 1, turned }); };
  STRETCHES.forEach(({ from, to, area }, k) => { if (area !== id) return; for (const side of [-1, 1]) { const r = rng(4000 + k * 2 + side); for (const q of chain(from + (k ? 0 : 1), to, side * EDGE.off, EDGE.piece)) put(placed(q, field), r); } });
  for (const [k, t] of TURNS.entries()) { if (areaAt(t.x, t.z).id !== id) continue; const r = rng(4900 + k), R = t.r + 0.1, n = Math.round((2 * Math.PI * R) / EDGE.piece), on = (a) => [t.x + Math.cos(a) * R, t.z + Math.sin(a) * R]; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, w = placed({ a: on(a), b: on(a + (2 * Math.PI) / n) }, field); if ((w.x - t.x) * t.dx + (w.z - t.z) * t.dz > -R * 0.93) put(w, r); } }
  return out;
}

/**
 * Everything of the climb inside a square, or null where it does not run.
 * @returns {{pieces: {from: number, to: number, levels: object[]}[], walls: object[], stones: object[], colliders: object[]} | null}
 *   pieces: metres along the climb and the asphalt at three levels of detail; a turning place has from = to.
 *   walls, stones: middle, yaw (their length runs along x), rise per metre, length, shape, high (share of the full height), turned (end for end)
 */
export function makeLane(area, field) {
  const own = STRETCHES.filter((q) => q.area === area.id), turns = TURNS.filter((t) => areaAt(t.x, t.z) === area || areaAt(t.x, t.z).id === area.id); if (!own.length && !turns.length) return null;
  const pieces = own.map(({ from, to }) => ({ from, to, levels: STEPS.map((step) => mesh(along(from, to, step), field, LIFT)) })); for (const t of turns) { const whole = disc(t, field); pieces.push({ from: t.s, to: t.s, levels: [whole, whole, whole] }); }
  return { pieces, stones: stonesOf(area.id, field), ...wallsOf(area.id, field) };
}
/** The lane's line inside a square and a little beyond, for the ground's tiles: exact under it. */
export const laneLines = ({ x, z }) => [...STRETCHES.filter((q) => q.area === areaAt(x, z).id).map(({ from, to }) => ({ p: along(from, to, 4).map((r) => [r[2].x, r[2].z]) })), ...TURNS.filter((t) => areaAt(t.x, t.z) === areaAt(x, z)).map((t) => ({ p: Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * 2 * Math.PI, r = t.r - 1; return [t.x + Math.cos(a) * r, t.z + Math.sin(a) * r]; }) }))];

/** What the ground's picture (n x n) shows of the climb: red = trodden and sandy beside it, blue = asphalt; null where it does not run. */
export function laneMap(x0, z0, size, n) {
  const out = new Uint8Array(n * n * 4), seen = new Uint8Array(n * n), px = size / n, H = size / 2; let any = false;
  const stamp = (cx, cz, r) => { const a = Math.floor((cx - r - x0 + H) / px), b = Math.floor((cz - r - z0 + H) / px), m = Math.ceil((2 * r) / px);
    for (let j = Math.max(0, b); j <= Math.min(n - 1, b + m); j++) for (let i = Math.max(0, a); i <= Math.min(n - 1, a + m); i++) { const o = j * n + i; if (seen[o]) continue; seen[o] = 1; const road = nearRoad(x0 - H + (i + 0.5) * px, z0 - H + (j + 0.5) * px, 9); if (!road) continue; any = true;
      out[o * 4] = 255 * 0.8 * smoothstep(5, 2.2, road.d); out[o * 4 + 2] = 255 * clamp((ROAD_HALF - road.d) / px + 0.5); } };
  for (let i = 0; i <= LAST; i += 2) if (Math.abs(points[i].x - x0) < H + 8 && Math.abs(points[i].z - z0) < H + 8) stamp(points[i].x, points[i].z, 7); for (const t of TURNS) if (Math.abs(t.x - x0) < H + 16 && Math.abs(t.z - z0) < H + 16) stamp(t.x, t.z, t.r + 5);
  return any ? out : null;
}
