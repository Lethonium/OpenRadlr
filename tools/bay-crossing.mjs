/**
 * Finds the crossing of the bay's islands, from the climb below the village over the high bridge and the ridge to the bay's coast path, and writes its
 * line to client/public/bay/src/island/crossingLine.js. Road and bridge are drawn from a few places; the lane over the ridge is looked for on the
 * real ground, as a mule track is: gently, along the slopes, with little digging. Run it with `make bay-crossing` after changing the land there
 * or the numbers here, then `make bay-ground` and `make bay-routes`. With DRY=file it also writes the line every 2 m as JSON.
 */
import { writeFileSync } from "node:fs";

import { clamp, lerp, smoothstep } from "../client/public/bay/src/core/noise.js";
import { CLIMB } from "../client/public/bay/src/island/roads.js";
import { wildShape } from "../client/public/bay/src/island/shape.js";
import { isClear } from "../client/public/bay/src/worlds/bay/layout.js";
import { heightAt, placeAt } from "../client/public/js/bay/pathLoop.js";

const OUT = process.env.OUT ?? new URL("../client/public/bay/src/island/crossingLine.js", import.meta.url);

/** Where the road leaves the climb (metres from the port), and the bridge: straight between its two ends, x, z, height. */
const FORK = 440;
const BRIDGE = [[-1290, 503.4, 26.5], [-752, 448, 45]];
/** Where the lane may meet the coast path, in metres along the bay's lap, and the headings it may arrive with: square to the path. */
const MEET = { from: 60, to: 150, headings: [14, 15] };
/** The steepest it may be (rise per metre), and how far it may lie above or below the ground (m); more at the bridge head, where a cliff is cut. */
const MOST = 0.08, DIG = 6, DIG_AT_BRIDGE = 9;
const STEP = 2;

const CELL = 8;
const [X0, Z0, W, H] = [-840, -240, 84, 108];
let ground = Float64Array.from({ length: W * H }, (_, k) => wildShape(X0 + (k % W) * CELL, Z0 + Math.floor(k / W) * CELL));
ground = ground.map((v, k, from) =>
  k % W && k % W < W - 1 && k >= W && k < W * (H - 1)
    ? (4 * v + 2 * (from[k - 1] + from[k + 1] + from[k - W] + from[k + W]) + from[k - W - 1] + from[k - W + 1] + from[k + W - 1] + from[k + W + 1]) / 16
    : v,
);
// Sixteen headings, each one step on the grid.
const STEPS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];
const goals = Array.from({ length: MEET.to - MEET.from }, (_, i) => ({ ...placeAt(MEET.from + i), y: heightAt(MEET.from + i) }));

function* neighbours(state, y, start) {
  const k = state >> 4;
  for (let turn = -2; turn <= 2; turn++) {
    const heading = (state + turn + 16) & 15;
    const [i, j] = STEPS[heading];
    const u = (k % W) + i;
    const v = Math.floor(k / W) + j;
    if (u < 1 || v < 1 || u > W - 2 || v > H - 2) continue;
    const to = v * W + u;
    const [x, z] = [X0 + u * CELL, Z0 + v * CELL];
    const metres = Math.hypot(i, j) * CELL;
    const next = y + clamp(ground[to] - y, -MOST * metres, MOST * metres);
    const off = Math.abs(next - ground[to]);
    const nearPath = goals.some((g) => Math.hypot(g.x - x, g.z - z) < 40);
    if (ground[to] < 1.5 || off > (Math.hypot(x - start.x, z - start.z) < 50 ? DIG_AT_BRIDGE : DIG)) continue;
    if (Math.abs(x) < 640 && !nearPath && !isClear(x, z, 4, 7)) continue;
    const slope = Math.hypot(ground[to + 1] - ground[to - 1], ground[to + W] - ground[to - W]) / (2 * CELL);
    const grade = Math.abs(next - y) / metres;
    yield { state: to * 16 + heading, y: next, cost: metres * (1 + 0.12 * off * off + 1.2 * Math.max(0, slope - 0.4) + 50 * Math.max(0, grade - 0.065)) + (9 * turn * turn * CELL) / metres };
  }
}

/** The cheapest lane from the bridge head: [x, z] on the grid, ending on the coast path. */
function lane(start) {
  const size = W * H * 16;
  const best = new Float64Array(size).fill(Infinity);
  const from = new Int32Array(size).fill(-1);
  const high = new Float64Array(size);
  // Costs are sorted into buckets one metre wide: near enough to the cheapest.
  const buckets = [];
  const push = (cost, state) => (buckets[Math.floor(cost)] ??= []).push([cost, state]);
  const first = (Math.round((start.z - Z0) / CELL) * W + Math.round((start.x - X0) / CELL)) * 16;
  best[first] = 0;
  high[first] = start.y;
  push(0, first);
  for (let b = 0; b < buckets.length; b++) {
    for (const [cost, state] of buckets[b] ?? []) {
      if (cost > best[state]) continue;
      const k = state >> 4;
      const [x, z] = [X0 + (k % W) * CELL, Z0 + Math.floor(k / W) * CELL];
      const goal = MEET.headings.includes(state & 15) && goals.find((g) => Math.hypot(g.x - x, g.z - z) < CELL && Math.abs(g.y - high[state]) < 1.5);
      if (goal) {
        const way = [[goal.x, goal.z]];
        for (let s = from[state]; s >= 0; s = from[s]) way.push([X0 + ((s >> 4) % W) * CELL, Z0 + Math.floor((s >> 4) / W) * CELL]);
        return { way: way.reverse(), goal };
      }
      for (const n of neighbours(state, high[state], start)) {
        if (cost + n.cost >= best[n.state]) continue;
        best[n.state] = cost + n.cost;
        from[n.state] = state;
        high[n.state] = n.y;
        push(cost + n.cost, n.state);
      }
    }
  }
  throw new Error("no way over the ridge");
}

/** Places every `gap` metres. */
function evened(points, gap) {
  const s = [0];
  for (let i = 1; i < points.length; i++) s.push(s[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const n = Math.round(s.at(-1) / gap);
  let i = 0;
  return Array.from({ length: n + 1 }, (_, k) => {
    const q = (s.at(-1) * k) / n;
    while (i < points.length - 2 && s[i + 1] < q) i++;
    const t = (q - s[i]) / (s[i + 1] - s[i] || 1);
    return points[i].map((v, j) => lerp(v, points[i + 1][j], t));
  });
}

const [west, east] = BRIDGE;
const l = Math.hypot(east[0] - west[0], east[1] - west[1]);
const [dx, dz] = [(east[0] - west[0]) / l, (east[1] - west[1]) / l];
/** The road leaves the climb in its direction and swings into the bridge's. */
const at = CLIMB.points.reduce((a, b) => (Math.abs(b.s - FORK) < Math.abs(a.s - FORK) ? b : a));
const before = CLIMB.points[CLIMB.points.indexOf(at) - 3];
const off = Math.hypot(at.x - before.x, at.z - before.z);
const pull = 0.42 * Math.hypot(west[0] - at.x, west[1] - at.z);
const curve = [[at.x, at.z], [at.x + ((at.x - before.x) / off) * pull, at.z + ((at.z - before.z) / off) * pull], [west[0] - dx * pull, west[1] - dz * pull], [west[0], west[1]]];
const road = evened(Array.from({ length: 101 }, (_, i) => {
  const t = i / 100;
  return [0, 1].map((j) => (1 - t) ** 3 * curve[0][j] + 3 * (1 - t) ** 2 * t * curve[1][j] + 3 * (1 - t) * t * t * curve[2][j] + t ** 3 * curve[3][j]);
}), STEP);
const { way, goal } = lane({ x: east[0], z: east[1], y: east[2] });
// The grid's corners are rounded off. The first metres go on straight from the bridge.
let track = evened([[east[0], east[1]], [east[0] + dx * 14, east[1] + dz * 14], ...way.slice(3)], STEP);
for (let n = 0; n < 90; n++) track = track.map((p, i) => (i > 3 && i < track.length - 1 ? p.map((v, j) => (track[i - 1][j] + 2 * v + track[i + 1][j]) / 4) : p));
track = evened(track, STEP);

/** Radius of the bend at a place (m), from places 12 m before and after it. */
function radiusAt(line, i) {
  const at = (k) => line[clamp(k, 0, line.length - 1)];
  const [a, b, c] = [at(i - 6), at(i), at(i + 6)];
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  return area < 1e-6 ? 1e6 : (Math.hypot(a[0] - b[0], a[1] - b[1]) * Math.hypot(b[0] - c[0], b[1] - c[1]) * Math.hypot(c[0] - a[0], c[1] - a[1])) / (4 * area);
}
/** Heights along a line between two given ones: near the ground, evened, never too steep. The first `level` places keep the ground's height. */
function graded(line, first, last, level = 1) {
  const own = line.map(([x, z]) => wildShape(x, z));
  const y = own.slice();
  // Rounding the grid's corners has made the way shorter, so it may be a little steeper here; tight bends are flatter.
  const most = line.map((_, i) => lerp(0.055, 0.092, smoothstep(12, 35, Math.min(...[-5, -3, 0, 3, 5].map((k) => radiusAt(line, i + k))))) * STEP);
  for (let n = 0; n < 12000; n++) {
    for (let i = 1; i < level; i++) y[i] = own[i];
    [y[0], y[y.length - 1]] = [first, last];
    const hold = n < 6000 ? 0.012 : 0;
    for (let i = 1; i < y.length - 1; i++) y[i] += hold * (own[i] - y[i]) + (n < 7000 ? 0.25 * (y[i - 1] + y[i + 1] - 2 * y[i]) : 0);
    for (let i = 1; i < y.length; i++) {
      const rise = y[i] - y[i - 1];
      const over = rise - clamp(rise, -most[i], most[i]);
      y[i - 1] += over / 2;
      y[i] -= over / 2;
    }
  }
  for (let i = 1; i < level; i++) y[i] = own[i];
  [y[0], y[y.length - 1]] = [first, last];
  return line.map(([x, z], i) => [x, z, y[i]]);
}
const parts = [graded(road, at.y, west[2], 6), evened(BRIDGE, STEP), graded(track, east[2], goal.y)];
const line = [...parts[0], ...parts[1].slice(1), ...parts[2].slice(1)];

const s = [0];
for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
const [bridgeFrom, bridgeTo] = [s[parts[0].length - 1], s[parts[0].length + parts[1].length - 2]];
const grade = (i) => Math.abs(line[i][2] - line[i - 1][2]) / (s[i] - s[i - 1]);
const digs = line.map(([x, z, y], i) => (s[i] > bridgeFrom && s[i] < bridgeTo ? 0 : y - wildShape(x, z)));
console.log(`${s.at(-1).toFixed(0)} m, bridge ${bridgeFrom.toFixed(0)} to ${bridgeTo.toFixed(0)}, top ${Math.max(...line.map((p) => p[2])).toFixed(0)} m, steepest ${(100 * Math.max(...line.slice(1).map((_, i) => grade(i + 1)))).toFixed(1)} %, cut ${Math.min(...digs).toFixed(1)}, fill ${Math.max(...digs).toFixed(1)}, ends at ${line.at(-1).map((v) => v.toFixed(0))}`);
if (process.env.DRY) writeFileSync(process.env.DRY, JSON.stringify(line));

const cm = line.flat().map((v) => Math.round(v * 100));
const steps = cm.map((v, i) => (i < 3 ? v : v - cm[i - 3]));
const rows = Array.from({ length: Math.ceil(steps.length / 36) }, (_, i) => `  ${steps.slice(i * 36, i * 36 + 36).join(", ")},`);
writeFileSync(
  OUT,
  `// Made by tools/bay-crossing.mjs (\`make bay-crossing\`), do not edit: the crossing from the climb to the bay's coast path, a place about every 2 m, as x, z,
// height in centimetres, each the difference to the one before.
/** Between which places of the line the bridge stands. */
export const BRIDGE_AT = Object.freeze([${parts[0].length - 1}, ${parts[0].length + parts[1].length - 2}]);
export const CROSSING_LINE = [\n${rows.join("\n")}\n];
`,
);
