/**
 * Finds the climb of the bay's islands on the bare mountain (client/public/bay/src/island/massif.js) and writes its line to
 * client/public/bay/src/island/climbLine.js. It looks for a road the way its builders would: from place to place (VIA) at a gentle grade, along
 * the slopes rather than against them, with as few bends as it can. Run it with `make bay-climb` after changing the mountain's form or the
 * numbers here, then `make bay-ground` and `make bay-routes`. With DRY=file it also writes the line every 2 m as JSON, to draw it on a map.
 */
import { writeFileSync } from "node:fs";

import { clamp, lerp, smoothstep } from "../client/public/bay/src/core/noise.js";
import { broadShoreDist, shoreDist } from "../client/public/bay/src/island/coast.js";
import { massifHeight, SUMMIT } from "../client/public/bay/src/island/massif.js";

const OUT = process.env.OUT ?? new URL("../client/public/bay/src/island/climbLine.js", import.meta.url);

/** Where the road starts and which way it sets out. */
const PORT = { x: -1655, z: 805, y: 4, heading: [0.15, -1] };
/** The village square: the road passes over it. */
const SQUARE = [-1390, 410];
/** What it passes on the way, within `r` metres of the place, and not further `north` or `east` than that: the village, once round the mountain, then hairpins up the southern shoulder to the summit. */
const VIA = [
  [{ at: SQUARE, r: 14 }, { at: [-1500, -700], r: 120 }, { at: [-1950, -1380], r: 100 }, { at: [-2350, -800], r: 60 }, { at: [-1880, -310], r: 25 }],
  [{ at: [-2070, -420], r: 25, north: -520 }],
  [{ at: [-1880, -520], r: 25, north: -620 }],
  [{ at: [-2075, -745], r: 30, north: -800 }],
  [{ at: [SUMMIT.x, SUMMIT.z], r: 62, east: -1955 }], // clear of the border between two areas, which it would graze
];
/** The grade it likes best and the one it never passes (rise per metre), as the mountain gives it. */
const GRADE = { good: 0.06, most: 0.085 };

// The mountain on the grid the road is looked for on, its small shapes smoothed away: the road cuts through those.
const CELL = 14;
const [X0, Z0, W, H] = [-2900, -1800, 146, 206];
let ground = Float64Array.from({ length: W * H }, (_, k) => massifHeight(X0 + (k % W) * CELL, Z0 + Math.floor(k / W) * CELL));
for (let n = 0; n < 3; n++) {
  const from = ground;
  ground = from.map((v, k) => (k % W && k % W < W - 1 && k >= W && k < W * (H - 1) ? (4 * v + 2 * (from[k - 1] + from[k + 1] + from[k - W] + from[k + W]) + from[k - W - 1] + from[k - W + 1] + from[k + W - 1] + from[k + W + 1]) / 16 : v));
}
const slope = ground.map((_, k) => (k % W && k % W < W - 1 && k >= W && k < W * (H - 1) ? Math.hypot(ground[k + 1] - ground[k - 1], ground[k + W] - ground[k - W]) / (2 * CELL) : 9));
/** Whether a road may go there: not along the edge of the sea, except at the port. */
const open = ground.map((_, k) => {
  const [x, z] = [X0 + (k % W) * CELL, Z0 + Math.floor(k / W) * CELL];
  return broadShoreDist(x, z) > 25 || (Math.hypot(x - PORT.x, z - PORT.z) < 230 && shoreDist(x, z) > 12);
});

// Sixteen headings, each one step on the grid.
const STEPS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];
const TURN = Math.PI / 8;
/** Metres from the road found so far, without its last piece. */
const beside = new Float64Array(W * H).fill(1e6);
/** Two flights are never closer than the first (m), and rather further apart than the second. */
const APART = [22, 44];
const stepped = { y: 0, cost: 0 };
/** A step from a place with the road at height y: where the road is then, and what that costs in metres of road; Infinity where no road can go. */
function step(y, to, heading, turn) {
  const metres = Math.hypot(...STEPS[heading]) * CELL;
  stepped.y = y + clamp(ground[to] - y, 0.004 * metres, GRADE.most * metres);
  const grade = (stepped.y - y) / metres;
  const off = Math.abs(stepped.y - ground[to]); // to be cut or filled
  const steep = 1.7 * Math.max(0, (grade - GRADE.good) / (GRADE.most - GRADE.good));
  const side = 1.6 * smoothstep(0.35, 0.9, slope[to]);
  stepped.cost = !open[to] || off > 8 || beside[to] < APART[0] ? Infinity : metres * (1 + steep + side + 0.07 * off * off + 4 * smoothstep(APART[1], APART[0], beside[to])) + 20 * turn ** 2 * (CELL / metres);
  return stepped;
}

/** The cheapest way from a place through all those of `via`: the states (place * 16 + heading) passed, and the road's height at the last. */
function find(start, height, via) {
  const size = W * H * 16;
  let begin = [[0, start]];
  const legs = [];
  let high = new Float64Array(size).fill(height); // the road's height on the cheapest way to a place
  for (const { at, r, north = -Infinity, east = Infinity } of via) {
    const best = new Float64Array(size).fill(Infinity);
    const from = new Int32Array(size).fill(-1);
    const before = high;
    high = new Float64Array(size);
    const heap = [];
    const push = (c, s) => {
      let i = heap.push([c, s]) - 1;
      while (i && heap[(i - 1) >> 1][0] > heap[i][0]) {
        [heap[i], heap[(i - 1) >> 1]] = [heap[(i - 1) >> 1], heap[i]];
        i = (i - 1) >> 1;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (!heap.length) return top;
      heap[0] = last;
      for (let i = 0; ; ) {
        let c = 2 * i + 1;
        if (c >= heap.length) return top;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[i][0] <= heap[c][0]) return top;
        [heap[i], heap[c]] = [heap[c], heap[i]];
        i = c;
      }
    };
    for (const [c, s] of begin) {
      best[s] = c;
      high[s] = before[s];
      push(c, s);
    }
    const reached = [];
    while (heap.length) {
      const [c, s] = pop();
      if (c > best[s]) continue;
      const k = s >> 4;
      if (Math.hypot(X0 + (k % W) * CELL - at[0], Z0 + Math.floor(k / W) * CELL - at[1]) <= Math.max(r, CELL * 0.8)) {
        reached.push([c, s]);
        continue; // the next leg goes on from here
      }
      for (let turn = -2; turn <= 2; turn++) {
        const heading = (s + turn + 16) & 15;
        const [i, j] = STEPS[heading];
        const u = (k % W) + i;
        const v = Math.floor(k / W) + j;
        if (u < 1 || v < 1 || u > W - 2 || v > H - 2) continue;
        if (Z0 + v * CELL < north || X0 + u * CELL > east) continue;
        const to = v * W + u;
        const { y, cost } = step(high[s], to, heading, turn);
        const next = c + cost;
        const state = to * 16 + heading;
        if (next < best[state]) {
          best[state] = next;
          from[state] = s;
          high[state] = y;
          push(next, state);
        }
      }
    }
    if (!reached.length) throw new Error(`no way to ${at}`);
    legs.push(from);
    begin = reached;
  }
  let [, s] = begin.reduce((a, b) => (b[0] < a[0] ? b : a));
  const end = high[s];
  const way = [];
  for (const from of legs.reverse()) {
    while (from[s] >= 0) {
      way.push(s);
      s = from[s];
    }
  }
  return { way: way.reverse(), height: end };
}

/** The whole road as places on the grid. Where it winds, flight after flight is laid, each with the ones before in mind. */
function build() {
  const first = Math.round(Math.atan2(PORT.heading[1], PORT.heading[0]) / TURN + 16) % 16;
  let height = PORT.y;
  const road = [(Math.round((PORT.z - Z0) / CELL) * W + Math.round((PORT.x - X0) / CELL)) * 16 + first];
  for (const via of VIA) {
    const leg = find(road.at(-1), height, via);
    road.push(...leg.way);
    height = leg.height;
    for (const s of road.slice(0, -4)) for (let k = 0; k < W * H; k++) beside[k] = Math.min(beside[k], Math.hypot((k % W) - ((s >> 4) % W), Math.floor(k / W) - Math.floor((s >> 4) / W)) * CELL);
  }
  return road.map((s) => [X0 + ((s >> 4) % W) * CELL, Z0 + Math.floor((s >> 4) / W) * CELL]);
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
const STEP = 2;
let line = evened([[PORT.x, PORT.z], ...build().slice(1)], STEP);
// The corners of the grid are rounded off.
for (let n = 0; n < 150; n++) line = line.map((p, i) => (i && i < line.length - 1 ? p.map((v, j) => (line[i - 1][j] + 2 * v + line[i + 1][j]) / 4) : p));
line = evened(line, STEP);

/** Radius of the bend at a place (m), from places 12 m before and after it. */
const radiusAt = (i) => {
  const [a, b, c] = [line[Math.max(0, i - 6)], line[i], line[Math.min(line.length - 1, i + 6)]];
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  return area < 1e-6 ? 1e6 : (Math.hypot(a[0] - b[0], a[1] - b[1]) * Math.hypot(b[0] - c[0], b[1] - c[1]) * Math.hypot(c[0] - a[0], c[1] - a[1])) / (4 * area);
};
const radii = line.map((_, i) => radiusAt(i));

// Its height: as near to the mountain as it can be, never down, gentler in tight bends, level where riders turn round.
const EASE = 36;
const own = line.map(([x, z]) => massifHeight(x, z));
const most = line.map((_, i) => Math.min(0.08, lerp(0.022, 0.08, smoothstep(20, 45, Math.min(...radii.slice(Math.max(0, i - 4), i + 5))))) * smoothstep(0, EASE, Math.min(i, line.length - 1 - i) * STEP));
const least = most.map((v) => Math.min(v, 0.004));
let y = own.slice();
y[0] = PORT.y;
for (let n = 0; n < 6000; n++) {
  const hold = n < 5000 ? 0.004 : 0;
  for (let i = 1; i < y.length; i++) y[i] += hold * (own[i] - y[i]);
  if (n < 5000) for (let i = 1; i < y.length - 1; i++) y[i] += 0.25 * (y[i - 1] + y[i + 1] - 2 * y[i]);
  for (let i = 1; i < y.length; i++) {
    const rise = y[i] - y[i - 1];
    const off = rise - clamp(rise, least[i] * STEP, most[i] * STEP);
    if (i > 1) y[i - 1] += off / 2;
    y[i] -= i > 1 ? off / 2 : off;
  }
}
for (let i = 1; i < y.length; i++) y[i] = y[i - 1] + clamp(y[i] - y[i - 1], least[i] * STEP, most[i] * STEP);

const square = line.reduce((best, p, i) => (Math.hypot(p[0] - SQUARE[0], p[1] - SQUARE[1]) < Math.hypot(line[best][0] - SQUARE[0], line[best][1] - SQUARE[1]) ? i : best), 0);
const cut = own.map((v, i) => y[i] - v).sort((a, b) => a - b);
console.log(`${(line.length - 1) * STEP} m, square at ${square * STEP} m and ${y[square].toFixed(0)} m high, end ${line.at(-1).map((v) => v.toFixed(0))} at ${y.at(-1).toFixed(0)} m, tightest bend ${Math.min(...radii.slice(6, -6)).toFixed(1)} m, cut ${cut[0].toFixed(1)}, fill ${cut.at(-1).toFixed(1)}`);
if (process.env.DRY) writeFileSync(process.env.DRY, JSON.stringify(line.map(([x, z], i) => [x, z, y[i]])));

// Decimetres, each as the difference to the one before.
const dm = evened(line.map(([x, z], i) => [x, z, y[i]]), 6).flat().map((v) => Math.round(v * 10));
const steps = dm.map((v, i) => (i < 3 ? v : v - dm[i - 3]));
const rows = Array.from({ length: Math.ceil(steps.length / 42) }, (_, i) => `  ${steps.slice(i * 42, i * 42 + 42).join(", ")},`);
writeFileSync(
  OUT,
  `// Made by tools/bay-climb.mjs (\`make bay-climb\`), do not edit: the climb from the port to the summit, a place about every 6 m, as x, z, height in
// decimetres, each the difference to the one before.
export const SQUARE_AT = Object.freeze([${line[square].map((v) => Math.round(v)).join(", ")}]);
export const CLIMB_LINE = [\n${rows.join("\n")}\n];
`,
);
