/**
 * What the tools share that look for old ways on the land of the bay's islands (bay-crossing.mjs, bay-forest.mjs): the cheapest way over a grid of the
 * real ground, as a mule track runs: gently, along the slopes, with little digging; its rounding, and its heights.
 */
import { clamp, lerp, smoothstep } from "../client/public/bay/src/core/noise.js";

export const STEP = 2;
export const CELL = 8;
// Sixteen headings, each one step on the grid.
const STEPS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];

/** The ground (a height at x, z) on a grid of w x h cells from x0, z0, a little smoothed. */
export function gridOf({ x0, z0, w, h }, shape) {
  const ground = Float64Array.from({ length: w * h }, (_, k) => shape(x0 + (k % w) * CELL, z0 + Math.floor(k / w) * CELL)).map((v, k, from) =>
    k % w && k % w < w - 1 && k >= w && k < w * (h - 1)
      ? (4 * v + 2 * (from[k - 1] + from[k + 1] + from[k - w] + from[k + w]) + from[k - w - 1] + from[k - w + 1] + from[k + w - 1] + from[k + w + 1]) / 16
      : v,
  );
  return { x0, z0, w, h, ground };
}

/**
 * The cheapest way from a place to a goal.
 * @param {object} options
 * @param {{x: number, z: number, y: number}} options.start
 * @param {number} [options.heading] the one it begins with (0 = east, 4 = south)
 * @param {(x: number, z: number, y: number, heading: number) => number[] | null} options.goal the last place of the way once it is there: [x, z]
 * @param {(x: number, z: number) => boolean} [options.clear] whether it may pass there
 * @param {(x: number, z: number, h: number) => number} [options.extra] what a metre costs there besides
 * @param {number} options.most the steepest it may be (rise per metre)
 * @param {number} options.dig how far it may lie above or below the ground (m), and digAtStart within 50 m of its start
 * @param {number} [options.low] the lowest ground it may cross (m)
 * @param {number} [options.bend] what a bend costs: more makes wider ones
 * @returns {number[][]} places [x, z] on the grid
 */
export function cheapest({ x0, z0, w, h, ground }, { start, heading: first = 0, goal, clear = () => true, extra = () => 0, most, dig, digAtStart = dig, low = 1.5, bend = 9 }) {
  const size = w * h * 16;
  const best = new Float64Array(size).fill(Infinity);
  const from = new Int32Array(size).fill(-1);
  const high = new Float64Array(size);
  const placeOf = (state) => [x0 + ((state >> 4) % w) * CELL, z0 + Math.floor((state >> 4) / w) * CELL];
  // Costs are sorted into buckets one metre wide: near enough to the cheapest.
  const buckets = [];
  const push = (cost, state) => (buckets[Math.floor(cost)] ??= []).push([cost, state]);
  const begin = (Math.round((start.z - z0) / CELL) * w + Math.round((start.x - x0) / CELL)) * 16 + first;
  best[begin] = 0;
  high[begin] = start.y;
  push(0, begin);
  function* neighbours(state, y) {
    const k = state >> 4;
    for (let turn = -2; turn <= 2; turn++) {
      const heading = (state + turn + 16) & 15;
      const [i, j] = STEPS[heading];
      const u = (k % w) + i;
      const v = Math.floor(k / w) + j;
      if (u < 1 || v < 1 || u > w - 2 || v > h - 2) continue;
      const to = v * w + u;
      const [x, z] = [x0 + u * CELL, z0 + v * CELL];
      const metres = Math.hypot(i, j) * CELL;
      const next = y + clamp(ground[to] - y, -most * metres, most * metres);
      const off = Math.abs(next - ground[to]);
      if (ground[to] < low || off > (Math.hypot(x - start.x, z - start.z) < 50 ? digAtStart : dig) || !clear(x, z)) continue;
      const slope = Math.hypot(ground[to + 1] - ground[to - 1], ground[to + w] - ground[to - w]) / (2 * CELL);
      const grade = Math.abs(next - y) / metres;
      yield { state: to * 16 + heading, y: next, cost: metres * (1 + 0.12 * off * off + 1.2 * Math.max(0, slope - 0.4) + 50 * Math.max(0, grade - 0.065) + extra(x, z, ground[to])) + (bend * turn * turn * CELL) / metres };
    }
  }
  for (let b = 0; b < buckets.length; b++) {
    for (const [cost, state] of buckets[b] ?? []) {
      if (cost > best[state]) continue;
      const last = goal(...placeOf(state), high[state], state & 15);
      if (last) {
        const way = [last];
        for (let s = from[state]; s >= 0; s = from[s]) way.push(placeOf(s));
        return way.reverse();
      }
      for (const n of neighbours(state, high[state])) {
        if (cost + n.cost >= best[n.state]) continue;
        best[n.state] = cost + n.cost;
        from[n.state] = state;
        high[n.state] = n.y;
        push(cost + n.cost, n.state);
      }
    }
  }
  throw new Error(`no way from ${start.x}, ${start.z}`);
}

export const lengthOf = (points) => points.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0), 0);

/** Places every `gap` metres. */
export function evened(points, gap = STEP) {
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

/** Radius of the bend at a place (m), from places 12 m before and after it. closed: the last place is the first. */
export function radiusAt(line, i, closed = false) {
  const n = line.length - 1;
  const at = (k) => (closed ? line[((k % n) + n) % n] : line[clamp(k, 0, n)]);
  const [a, b, c] = [at(i - 6), at(i), at(i + 6)];
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  return area < 1e-6 ? 1e6 : (Math.hypot(a[0] - b[0], a[1] - b[1]) * Math.hypot(b[0] - c[0], b[1] - c[1]) * Math.hypot(c[0] - a[0], c[1] - a[1])) / (4 * area);
}

/**
 * Heights along a line: near the ground, evened, never too steep.
 * @param {number[][]} line places [x, z] every STEP metres
 * @param {{shape: Function, first?: number, last?: number, level?: number, closed?: boolean, most?: number[]}} options first, last: given heights of its
 *   ends; level: so many first places keep the ground's height; closed: its end is its beginning; most: the steepest in a tight bend and elsewhere
 */
export function graded(line, { shape, first, last, level = 1, closed = false, most: [tight, open] = [0.055, 0.092] }) {
  const own = line.map(([x, z]) => shape(x, z));
  const y = own.slice();
  const end = y.length - 1;
  const hold = () => {
    for (let i = 1; i < level; i++) y[i] = own[i];
    if (closed) y[0] = y[end] = first ?? (y[0] + y[end]) / 2;
    else [y[0], y[end]] = [first ?? own[0], last ?? own[end]];
  };
  // Rounding the grid's corners has made the way shorter, so it may be a little steeper here; tight bends are flatter.
  const most = line.map((_, i) => lerp(tight, open, smoothstep(12, 35, Math.min(...[-5, -3, 0, 3, 5].map((k) => radiusAt(line, i + k, closed))))) * STEP);
  for (let n = 0; n < 12000; n++) {
    hold();
    const pull = n < 6000 ? 0.012 : 0;
    for (let i = 1; i < end; i++) y[i] += pull * (own[i] - y[i]) + (n < 7000 ? 0.25 * (y[i - 1] + y[i + 1] - 2 * y[i]) : 0);
    if (closed && first === undefined) y[0] = y[end] = y[0] + pull * (own[0] - y[0]) + (n < 7000 ? 0.25 * (y[end - 1] + y[1] - 2 * y[0]) : 0);
    for (let i = 1; i < y.length; i++) {
      const rise = y[i] - y[i - 1];
      const over = rise - clamp(rise, -most[i], most[i]);
      y[i - 1] += over / 2;
      y[i] -= over / 2;
    }
  }
  hold();
  return line.map(([x, z], i) => [x, z, y[i]]);
}

/** A line as differences in centimetres, for a file: `name = [...]`. */
export function written(name, line) {
  const cm = line.flat().map((v) => Math.round(v * 100));
  const steps = cm.map((v, i) => (i < 3 ? v : v - cm[i - 3]));
  const rows = Array.from({ length: Math.ceil(steps.length / 36) }, (_, i) => `  ${steps.slice(i * 36, i * 36 + 36).join(", ")},`);
  return `export const ${name} = [\n${rows.join("\n")}\n];\n`;
}

/** The heading (sixteenths, 0 = east, 4 = south) from one place to another. */
export const headingOf = ([ax, az], [bx, bz]) => (Math.round((Math.atan2(bz - az, bx - ax) / Math.PI) * 8) + 16) & 15;
export const smooth = (line, times, still) => {
  for (let n = 0; n < times; n++) line = line.map((p, i) => (still(i, line.length) ? p : p.map((v, j) => (line[i - 1][j] + 2 * v + line[i + 1][j]) / 4)));
  return line;
};

/** Smoothed without pulling hairpins together: a step in, and a little more out again. */
export const rounded = (line, times, still) => {
  const step = (l, much) => l.map((p, i) => (still(i, l.length) ? p : p.map((v, j) => v + much * ((l[i - 1][j] + l[i + 1][j]) / 2 - v))));
  for (let n = 0; n < times; n++) line = step(step(line, 0.5), -0.512);
  return line;
};

/** A smooth line through some places. */
export const through = (points) => points.slice(0, -1).flatMap((p, i) => {
  const at = (k) => points[clamp(k, 0, points.length - 1)], [a, , c, d] = [at(i - 1), p, at(i + 1), at(i + 2)];
  return Array.from({ length: 12 }, (_, k) => { const t = k / 12; return p.map((v, j) => 0.5 * (2 * v + (c[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t * t + (3 * v - a[j] - 3 * c[j] + d[j]) * t ** 3)); });
}).concat([points.at(-1)]);

/**
 * The cheapest way from the end of `begun` past all the places of `via`, never close beside itself.
 * @param {ReturnType<typeof gridOf>} ground
 * @param {number[][]} begun its first places, eight metres apart
 * @param {number[][]} via x, z, how near (m) and which way (sixteenths; 3 more or less)
 * @param {{shape: Function, clear?: (x: number, z: number) => boolean, apart?: number, low?: number}} options
 * @returns {number[][]} the places after `begun`
 */
export function wander(ground, begun, via, { shape, clear = () => true, apart = 25, low = 1.5 }) {
  const way = [...begun];
  let y = shape(...way.at(-1));
  for (const [toX, toZ, near, towards] of via) {
    const [x0, z0] = way.at(-1), old = way.slice(0, -6);
    way.push(...cheapest(ground, {
      start: { x: x0, z: z0, y }, heading: headingOf(way.at(-3), way.at(-1)), most: 0.08, dig: 4, digAtStart: 6, low,
      clear: (x, z) => clear(x, z) && !old.some(([a, b]) => Math.hypot(a - x, b - z) < apart),
      goal: (x, z, high, own) => (Math.hypot(x - toX, z - toZ) <= near && (towards === undefined || ((own - towards + 19) & 15) <= 6) ? ((y = high), [x, z]) : null),
    }).slice(1));
  }
  return way.slice(begun.length);
}

/** Tight bends pushed out from their middle until a rider gets round them, `least` metres wide. */
export function widened(line, least, still) {
  for (let n = 0; n < 25; n++) {
    const push = line.map(() => [0, 0]);
    line.forEach((p, i) => {
      if (still(i, line.length) || radiusAt(line, i) > least) return;
      const near = line.slice(Math.max(0, i - 12), i + 13), c = [0, 1].map((j) => near.reduce((sum, q) => sum + q[j], 0) / near.length);
      near.forEach((q, k) => { const at = Math.max(0, i - 12) + k, d = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1; if (!still(at, line.length) && d < least) push[at] = [0, 1].map((j) => ((q[j] - c[j]) / d) * Math.min(0.6, least - d)); });
    });
    for (let i = 0; i < line.length; i++)
      for (let k = i + 45; k < line.length; k++) {
        const [u, v] = [line[k][0] - line[i][0], line[k][1] - line[i][1]], d = Math.hypot(u, v);
        if (d > 20) { k += Math.floor((d - 20) / STEP); continue; }
        for (const [at, way] of [[i, -1], [k, 1]]) if (!still(at, line.length)) push[at] = [push[at][0] + ((way * u) / d) * 0.12, push[at][1] + ((way * v) / d) * 0.12];
      }
    line = evened(rounded(line.map((p, i) => p.map((v, j) => v + push[i][j])), 6, still));
  }
  return line;
}

/** The line moved sideways on the slope to where there is less to dig: whole stretches together, so that it keeps its bends, and hairpins stay as wide as they are. held: so many places at either end stay; land: the ground, heights: as for graded. */
export function settled(line, held, { land, ...heights }) {
  for (let n = 0; n < 5; n++) {
    const y = graded(line, heights), still = (i, m) => i < held[0] || i > m - 1 - held[1];
    const aside = line.map((p, i) => {
      if (still(i, line.length)) return [0, 0];
      const [a, b] = [line[i - 1], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = -(b[1] - a[1]) / l, v = (b[0] - a[0]) / l, side = (m) => land(p[0] + u * m, p[1] + v * m);
      const slope = (side(6) - side(-6)) / 12, step = clamp(((y[i][2] - side(0)) * slope) / (slope * slope + 0.05), -3, 3) * 0.3 * clamp((radiusAt(line, i) - 12) / 20, 0, 1);
      return [u * step, v * step];
    });
    const moves = smooth(aside, 60, still);
    line = evened(smooth(line.map((p, i) => p.map((v, j) => v + moves[i][j])), 8, still));
  }
  return line;
}

/** What there is to know about a line, printed. skip: whose digging does not count, as on a bridge. */
export function report(name, points, land, skip = () => false) {
  const closed = Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 0.01;
  const grade = points.slice(1).map((p, i) => Math.abs(p[2] - points[i][2]) / Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const digs = points.map(([x, z, y], i) => (skip(i) ? 0 : y - land(x, z)));
  const bends = points.map((_, i) => radiusAt(points, i, closed));
  let up = 0;
  for (let i = 1; i < points.length; i++) up += Math.max(0, points[i][2] - points[i - 1][2]);
  const worst = bends.indexOf(Math.min(...bends));
  console.log(`${name}: ${lengthOf(points).toFixed(0)} m, climbing ${up.toFixed(0)} m, ${Math.min(...points.map((p) => p[2])).toFixed(1)} to ${Math.max(...points.map((p) => p[2])).toFixed(1)} m high, steepest ${(100 * Math.max(...grade)).toFixed(1)} %, tightest ${bends[worst].toFixed(1)} m at ${points[worst].slice(0, 2).map(Math.round)}, cut ${Math.min(...digs).toFixed(1)}, fill ${Math.max(...digs).toFixed(1)}`);
}
