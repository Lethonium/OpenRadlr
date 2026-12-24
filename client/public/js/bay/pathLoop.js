/**
 * The line riders follow through the bay: its old footpaths as one closed loop. From the jetty along the beach and
 * through the pine wood, over the stone bridge to the island harbour, a turn there, the same way home and on past the
 * captain's house to the outer point. `routes/bay.json` was made from this line, so a server distance fits it.
 *
 * Positions are the bay's: x east, z south, metres.
 */
import { clamp, lerp, makeNoise } from "../../bay/src/core/noise.js";
import { openShape } from "../../bay/src/worlds/bay/ground.js";
import { BRIDGE } from "../../bay/src/worlds/bay/layout.js";

/** Corners of the paths, from the outer point to the island's harbour. */
const OUT = [
  ["path", [[368, 285.3], [330, 288], [276, 280], [240, 272], [180, 262], [118, 246], [60, 238], [0, 232], [-50, 226], [-96, 218], [-98, 208], [-113, 191], [-140, 184], [-172, 166], [-199, 143], [-227, 124], [-244, 84], [-252, 34], [-250, -20], [-232, -74], [-196, -124], [-140, -164], [-86, -190], [-40, -206], [20, -216], [76, -222], [150, -226], [220, -236], [290, -250], [316, -245], [336, -240], [354, -239], [369, -246], [377, -255], [381, -262]]],
  ["bridge", [[BRIDGE.a.x, BRIDGE.a.z], [BRIDGE.b.x, BRIDGE.b.z]]],
  ["path", [[441, -184], [437, -168], [431, -156], [432, -140], [434.5, -126], [437, -110], [430, -94], [434, -78], [441, -74.6]]],
];
/** The turning places: the pebble beach at the harbour and the flat ground at the outer point. */
const TURN_HARBOUR = [[449, -75], [454, -74], [456.5, -71.6], [454.5, -69.7], [449, -69.6], [444.5, -72]];
const TURN_POINT = [[376, 281.7], [383, 280.6], [389, 280.6], [391.5, 283], [389, 285.2], [383, 286], [376, 286]];
const JETTY = [-116, 191];
/** Half of what can be ridden on (metres). */
const HALF_WIDTH = Object.freeze({ path: 1.7, bridge: 1.35 });

const isBridge = (point) => point[2] === "bridge";

function corners() {
  const back = [...OUT].reverse().map(([kind, points]) => [kind, [...points].reverse()]);
  return [...OUT, ["path", TURN_HARBOUR], ...back, ["path", TURN_POINT]].flatMap(([kind, points]) => points.map(([x, z]) => [x, z, kind]));
}

/** A point about every metre from corner to corner. */
function resample(line) {
  return line.flatMap((a, i) => {
    const b = line[(i + 1) % line.length];
    const steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const kind = isBridge(a) && isBridge(b) ? "bridge" : "path";
    return Array.from({ length: steps }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps, kind]);
  });
}

/** Rounds the corners; the bridge stays straight. */
function round(line, times) {
  let points = line;
  for (let n = 0; n < times; n++) {
    points = points.map((p, i) => {
      if (isBridge(p)) return p;
      const a = points[(i + points.length - 1) % points.length];
      const b = points[(i + 1) % points.length];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, p[2]];
    });
  }
  return points;
}

/** Pushes the line aside as the trodden ground is (`pathDist` in the bay's layout.js), less and less towards the bridge. */
function meander(line) {
  const noise = makeNoise(77);
  return line.map(([x, z, kind]) => {
    const toBridge = Math.min(Math.hypot(x - BRIDGE.a.x, z - BRIDGE.a.z), Math.hypot(x - BRIDGE.b.x, z - BRIDGE.b.z));
    const push = kind === "bridge" ? 0 : 1.3 * clamp((toBridge - 2) / 8);
    return [x - push * noise.n2(x * 0.06, z * 0.06), z - push * noise.n2(x * 0.06 + 40, z * 0.06), kind];
  });
}

/** The lap begins at the jetty, on the way out. */
function fromJetty(line) {
  let start = 0;
  let nearest = Infinity;
  for (let i = 0; i < line.length / 2; i++) {
    const d = Math.hypot(line[i][0] - JETTY[0], line[i][1] - JETTY[1]);
    if (d < nearest) [nearest, start] = [d, i];
  }
  return [...line.slice(start), ...line.slice(0, start)];
}

const LINE = fromJetty(round(meander(round(resample(corners()), 7)), 10));
/** Metres along the loop at each point, and its length after the last. */
const ALONG = LINE.reduce((sum, a, i) => {
  const b = LINE[(i + 1) % LINE.length];
  sum.push(sum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  return sum;
}, [0]);

export const LOOP_LENGTH = ALONG[LINE.length];

export const wrapLoop = (s) => ((s % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH;

/** How far `a` is ahead of `b` the short way round (negative: behind). */
export function loopGap(a, b) {
  const d = wrapLoop(a - b);
  return d > LOOP_LENGTH / 2 ? d - LOOP_LENGTH : d;
}

/**
 * The place `s` metres along the loop, and the direction of the way there.
 * @returns {{x: number, z: number, dx: number, dz: number, kind: "path" | "bridge", half: number}}
 */
export function placeAt(s) {
  const at = wrapLoop(s);
  let low = 0;
  let high = LINE.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (ALONG[middle] <= at) low = middle;
    else high = middle - 1;
  }
  const a = LINE[low];
  const b = LINE[(low + 1) % LINE.length];
  const length = ALONG[low + 1] - ALONG[low] || 1;
  const t = (at - ALONG[low]) / length;
  return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length, kind: a[2], half: HALF_WIDTH[a[2]] };
}

/** Height of the way at `s`: the ground, or the arched deck of the bridge. */
export function heightAt(s) {
  const p = placeAt(s);
  if (p.kind !== "bridge") return openShape(p.x, p.z);
  const { a, b } = BRIDGE;
  const u = clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2));
  return lerp(a.y, b.y, u) + 0.06 + 5.7 * (0.5 + 0.5 * Math.cos(Math.PI * Math.abs(2 * u - 1)));
}
