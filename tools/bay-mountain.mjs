/**
 * Grows the mountain of the bay's islands and writes it to client/public/bay/src/island/massifGrid.js. The land rises for a long time while
 * streams cut into it and steep slopes slide, so ridges, side ridges and valleys lie where water would have left them. Run it with
 * `make bay-mountain` after changing the numbers here or that island's coast, then `make bay-climb`, `make bay-ground` and `make bay-routes`.
 */
import { writeFileSync } from "node:fs";

import { lerp, makeNoise, smoothstep } from "../client/public/bay/src/core/noise.js";
import { broadShoreDist, islandAt, shoreDist } from "../client/public/bay/src/island/coast.js";

const OUT = process.env.OUT ?? new URL("../client/public/bay/src/island/massifGrid.js", import.meta.url);
const CELL = 16;
const [X0, Z0, W, H] = [-3200, -2080, 172, 212];
const TOP_M = 300;
const N = makeNoise(+(process.env.SEED ?? 23));

const size = W * H;
const place = (k) => [X0 + (k % W) * CELL, Z0 + Math.floor(k / W) * CELL];
/** The mountain's spine: highest in the north-west, falling to the village and the port: [x, z, how fast it rises]. */
const SPINE = [[-1700, -1330, 0.5], [-2010, -960, 1], [-1960, -560, 0.72], [-1800, -160, 0.46], [-1600, 220, 0.26], [-1540, 560, 0.16]];
function lifted(x, z) {
  let sum = 0;
  let all = 0;
  let best = Infinity;
  for (let i = 1; i < SPINE.length; i++) {
    const [ax, az, ar] = SPINE[i - 1];
    const [bx, bz, br] = SPINE[i];
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    const d = Math.hypot(x - lerp(ax, bx, t), z - lerp(az, bz, t));
    const w = 1 / (d * d + 8000) ** 2;
    sum += w * lerp(ar, br, t);
    all += w;
    best = Math.min(best, d);
  }
  return (sum / all) * lerp(0.22, 1, Math.exp(-((best / 420) ** 2)));
}

const land = new Uint8Array(size);
const rise = new Float64Array(size);
const soft = new Float64Array(size);
const steepest = new Float64Array(size); // slopes slide beyond this; towards the sea the land runs out gently
let h = new Float64Array(size);
for (let k = 0; k < size; k++) {
  const [x, z] = place(k);
  const d = Math.min(broadShoreDist(x, z), shoreDist(x, z));
  land[k] = d > 4 && islandAt(x, z) === "mountain" && k % W > 0 && k % W < W - 1 && k >= W && k < size - W ? 1 : 0;
  rise[k] = lifted(x, z) * (1 + 0.35 * N.fbm(x * 0.003, z * 0.003, 3));
  // Harder rock towards the open sea in the west and north, where it stands steeper.
  const lee = smoothstep(-300, 500, (x + 2050) * 0.8 + (z + 900) * 0.45);
  steepest[k] = lerp(0.3, 0.95, smoothstep(20, 200, d));
  soft[k] = lerp(0.75, 1.25, lee) * (1 + 0.5 * N.fbm(x * 0.006 + 30, z * 0.006, 3));
  h[k] = land[k] ? 1 + 0.02 * d + 2 * N.n2(x * 0.05, z * 0.05) : 0;
}
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [i + j * W, Math.hypot(i, j) * CELL]);

/** Fills hollows, so that every place drains to the sea; the order it finds the places in is from the outlets upwards. */
function drain() {
  const done = new Uint8Array(size);
  const heap = [];
  const push = (k, v) => {
    let i = heap.push([v, k]) - 1;
    while (i && heap[(i - 1) >> 1][0] > heap[i][0]) {
      [heap[i], heap[(i - 1) >> 1]] = [heap[(i - 1) >> 1], heap[i]];
      i = (i - 1) >> 1;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[i][0] <= heap[c][0]) break;
        [heap[i], heap[c]] = [heap[c], heap[i]];
        i = c;
      }
    }
    return top;
  };
  const order = [];
  for (let k = 0; k < size; k++) if (!land[k]) { done[k] = 1; if (AROUND.some(([o]) => land[k + o])) push(k, 0); }
  while (heap.length) {
    const [v, k] = pop();
    if (land[k]) order.push(k);
    for (const [o] of AROUND) {
      const n = k + o;
      if (n < 0 || n >= size || done[n]) continue;
      done[n] = 1;
      h[n] = Math.max(h[n], v + 0.01);
      push(n, h[n]);
    }
  }
  return order;
}

const STEPS = 420;
const M = 0.42;
const CUT = +(process.env.CUT ?? 0.0022); // how hard streams cut
const CREEP = +(process.env.CREEP ?? 0.10); // how fast hilltops round off
for (let step = 0; step < STEPS; step++) {
  const order = drain();
  const to = new Int32Array(size).fill(-1);
  const far = new Float64Array(size);
  const water = new Float64Array(size).fill(CELL * CELL);
  for (const k of order) {
    let best = 0;
    for (const [o, d] of AROUND) {
      const s = (h[k] - h[k + o]) / d;
      if (s > best) { best = s; to[k] = k + o; far[k] = d; }
    }
  }
  for (let i = order.length - 1; i >= 0; i--) if (to[order[i]] >= 0) water[to[order[i]]] += water[order[i]];
  for (const k of order) {
    if (to[k] < 0) continue;
    const f = (CUT * soft[k] * water[k] ** M) / far[k] * 10;
    h[k] = (h[k] + rise[k] + f * h[to[k]]) / (1 + f);
    h[k] = Math.min(h[k], h[to[k]] + steepest[k] * far[k]);
  }
  const old = h.slice();
  for (const k of order) h[k] += CREEP * (old[k - 1] + old[k + 1] + old[k - W] + old[k + W] - 4 * old[k]);
}
const top = h.reduce((a, b) => Math.max(a, b));
const at = place(h.indexOf(top));
h = h.map((v) => (v * TOP_M) / top);
console.log(`grown to ${top.toFixed(0)}, summit at ${at}`);

// Every other place of a row would do for the eye, but not for the streams: half metres, each the difference to the one before.
const half = Array.from(h, (v) => Math.round(v * 2));
const rows = Array.from({ length: H }, (_, j) => {
  const row = half.slice(j * W, (j + 1) * W).map((v, i, r) => (i ? v - r[i - 1] : v));
  const out = [];
  for (let i = 0; i < W; ) {
    let n = 0;
    while (i + n < W && row[i + n] === 0) n++;
    if (n > 2) { out.push(`"${n}"`); i += n; } else out.push(row[i++]);
  }
  return `  [${out.join(",")}],`;
});
writeFileSync(
  OUT,
  `// Made by tools/bay-mountain.mjs (\`make bay-mountain\`), do not edit: the bare mountain on a grid, in half metres, each place as the difference to
// the one west of it; "n" stands for n times no difference.
export const MASSIF = { x: ${X0}, z: ${Z0}, cell: ${CELL}, columns: ${W}, rows: ${H} };
export const SUMMIT_AT = [${at}];
export const MASSIF_ROWS = [\n${rows.join("\n")}\n];
`,
);
