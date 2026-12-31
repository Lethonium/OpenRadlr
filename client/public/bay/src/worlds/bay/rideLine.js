/**
 * The line riders follow through the bay: its old footpaths as one closed loop. From the jetty along the beach and
 * through the pine wood, over the stone bridge to the island harbour, once round that island below its cliffs, home the
 * same way and on past the captain's house to the boardwalk around the outer point. Nobody has to turn on the spot.
 * `routes/bay.json` is made from this line (`make bay-routes`), so a server distance fits it.
 *
 * Positions are the bay's: x east, z south, metres.
 */
import { clamp, lerp, makeNoise, smoothstep } from "../../core/noise.js";
import { trodden } from "../../island/roads.js";
import { DECKS, deckOf, nearDeck } from "./decks.js";
import { openShape } from "./ground.js";
import { BRIDGE, pathDist } from "./layout.js";

const deck = (id) => ["deck", deckOf(id).points.map(({ x, z }) => [x, z])];
/** Corners of the paths, from the outer point to the island. "trodden": where the path really is, not where it was drawn (meander). */
const OUT = [
  ["path", [[355, 286.4], [330, 288], [276, 280], [240, 272], [180, 262], [118, 246], [60, 238], [0, 232], [-50, 226], [-96, 218], [-98, 208], [-113, 191], [-131, 186.5]]],
  deck("yard"),
  ["path", [[-157, 173.9], [-160, 172.3]]],
  deck("slip"),
  ["path", [[-184.5, 155.3], [-199, 143], [-227, 124], [-244, 84], [-252, 34], [-250, -20], [-232, -74], [-196, -124], [-140, -164], [-86, -190], [-40, -206], [20, -216], [76, -222], [150, -226], [220, -236], [254, -242.6]]],
  deck("bridge"),
  ["bridge", [[BRIDGE.a.x, BRIDGE.a.z], [BRIDGE.b.x, BRIDGE.b.z]]],
];
/** Once round the island: past its harbour to the pebble cove, and along the foot of the cliffs back to the bridge. */
const ROUND_ISLE = [
  ["path", [[441, -184], [437, -168], [431, -156], [432, -140], [434.4, -131]]],
  deck("quay"),
  ["trodden", [[432.3, -95.5], [431.5, -92.5], [431.8, -88], [433.1, -84], [435, -80.5], [438.4, -76.8], [442, -75]]],
  deck("cliffs"),
];
const JETTY = [-116, 191];
/** Half of what can be ridden on (metres). */
const HALF_WIDTH = Object.freeze({ path: 1.7, bridge: 1.35, deck: 1.4 });

/** The bridge and the boardwalks: the line there is exactly theirs. */
const isBuilt = ([, , kind]) => kind === "bridge" || kind === "deck";

function corners() {
  const back = [...OUT].reverse().map(([kind, points]) => [kind, [...points].reverse()]);
  return [...OUT, ...ROUND_ISLE, ...back, deck("point")].flatMap(([kind, points]) => points.map(([x, z]) => [x, z, kind]));
}

/** A point about every metre from corner to corner. */
function resample(line) {
  return line.flatMap((a, i) => {
    const b = line[(i + 1) % line.length];
    const steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const kind = (k) => (k === 0 || a[2] === b[2] ? a[2] : "trodden");
    return Array.from({ length: steps }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps, kind(k)]);
  });
}

/** Rounds the corners, but not what is built. */
function round(line, times) {
  let points = line;
  for (let n = 0; n < times; n++) {
    points = points.map((p, i) => {
      if (isBuilt(p)) return p;
      const a = points[(i + points.length - 1) % points.length];
      const b = points[(i + 1) % points.length];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, p[2]];
    });
  }
  return points;
}

/** The ends of the bridge and of the loop's boardwalks: the one down to the ferry is none of them. */
const ENDS = [[BRIDGE.a.x, BRIDGE.a.z], [BRIDGE.b.x, BRIDGE.b.z], ...DECKS.filter(({ id }) => id !== "ferry").flatMap(({ points }) => [points[0], points.at(-1)].map(({ x, z }) => [x, z]))];
const toEnd = (x, z) => Math.min(...ENDS.map(([ex, ez]) => Math.hypot(x - ex, z - ez)));

/** Pushes the line aside as the trodden ground is (`pathDist` in the bay's layout.js), less and less towards what is built. */
function meander(line) {
  const noise = makeNoise(77);
  return line.map(([x, z, kind]) => {
    const push = kind === "path" ? 1.3 * clamp((toEnd(x, z) - 2) / 8) : 0;
    return [x - push * noise.n2(x * 0.06, z * 0.06), z - push * noise.n2(x * 0.06 + 40, z * 0.06), kind];
  });
}

/** Metres a rider may keep off the middle of the footpath to cut its small wiggles. */
const CORRIDOR = 0.9;
/** Posts and pieces of wall close beside the paths where a straight line would brush them: x, z, radius. */
const POSTS = [
  [-180.3, 157.3, 0.1], [-151.7, -154.4, 0.3], [-88, -187.6, 0.3], [-86.5, -188.4, 0.3], [-84.7, -188.9, 0.3], [-74, -193, 0.3],
  [436.3, -80.8, 0.3], [434.9, -84.1, 0.35], [434.2, -86.4, 0.3], [433.5, -142.2, 0.3], [433.4, -149.8, 0.3], [433.3, -152, 0.3],
  [433.1, -154.2, 0.3], [433.4, -156.3, 0.3], [434.2, -157.2, 0.3], [-222.6, -90, 0.3], [-111.8, 195, 0.4], [-95.2, 214, 0.1],
  [-75.5, 222.3, 0.3], [-73.2, 222.7, 0.3], [-70.8, 223, 0.3], [-68.4, 223.6, 0.3], [-66.2, 224.5, 0.3], [-14.8, 229, 0.3],
  [-16.6, 229.1, 0.3], [-18.3, 228.6, 0.3], [95.6, -223.8, 0.3],
];
/** Metres a rider needs between the line and a post. Riders keep right of the line (rail.js), so more on that side. */
const BESIDE = Object.freeze({ left: 0.4, right: 1.5 });
/** Metres around a place where riders keep to the footpath's middle, and where they are free of it again. */
const HOLD = Object.freeze({ bend: [6, 16], built: [4, 16] });
/** Between the bridge and the harbour the path turns with walls on both sides. */
const WALLED_BEND = [432, -153];

/** How free a rider is at a point (0..1): not on the bridge and the boardwalks, at their ends or between walls. */
function freedom(point) {
  if (isBuilt(point)) return 0;
  const [x, z] = point;
  const from = (places, [held, free]) => smoothstep(held, free, Math.min(...places.map(([px, pz]) => Math.hypot(x - px, z - pz))));
  return Math.min(from([WALLED_BEND], HOLD.bend), from(ENDS, HOLD.built));
}

/**
 * The line a rider takes along a winding footpath. A walker follows every wiggle; a bicycle would lean from side to
 * side a hundred times per kilometre. So the line is pulled taut like a string, inside a corridor around the middle.
 */
function straighten(line) {
  const n = line.length;
  const free = line.map(freedom);
  // Where the line already cuts a corner there is less room left beside it.
  const room = line.map((p) => Math.max(0.25, CORRIDOR - pathDist(p[0], p[1])));
  const posts = line.map((p) => POSTS.filter((post) => Math.hypot(post[0] - p[0], post[1] - p[1]) < 4));
  let x = Float64Array.from(line, (p) => p[0]);
  let z = Float64Array.from(line, (p) => p[1]);
  const soften = (values, times) => {
    let from = values;
    let to = new Float64Array(n);
    for (let k = 0; k < times; k++) {
      for (let i = 0; i < n; i++) to[i] = (from[(i + n - 1) % n] + 2 * from[i] + from[(i + 1) % n]) / 4;
      [from, to] = [to, from];
    }
    return from;
  };
  /** Back into the corridor: the farther out, the harder it pulls. */
  const keepIn = (i) => {
    let nearest = Infinity;
    let middle = line[i];
    for (let k = -6; k <= 6; k++) {
      const p = line[(i + k + n) % n];
      const d = Math.hypot(x[i] - p[0], z[i] - p[1]);
      if (d < nearest) [nearest, middle] = [d, p];
    }
    if (nearest < 1e-6) return;
    const pull = (room[i] * Math.tanh(nearest / room[i])) / nearest;
    x[i] = middle[0] + (x[i] - middle[0]) * pull;
    z[i] = middle[1] + (z[i] - middle[1]) * pull;
  };
  /** Round the posts beside it. */
  const keepOff = (i) => {
    const [a, b] = [line[(i + n - 1) % n], line[(i + 1) % n]];
    for (const [px, pz, radius] of posts[i]) {
      const [dx, dz] = [px - x[i], pz - z[i]];
      const d = Math.hypot(dx, dz) || 1e-6;
      const right = dz * (b[0] - a[0]) - dx * (b[1] - a[1]) > 0;
      const missing = radius + (right ? BESIDE.right : BESIDE.left) - d;
      if (missing <= 0) continue;
      x[i] -= (dx / d) * missing;
      z[i] -= (dz / d) * missing;
    }
  };
  for (let cycle = 0; cycle < 10; cycle++) {
    [x, z] = [soften(x, 60), soften(z, 60)];
    for (let i = 0; i < n; i++) {
      keepIn(i);
      keepOff(i);
    }
  }
  [x, z] = [soften(x, 20), soften(z, 20)];
  return line.map((p, i) => [lerp(p[0], x[i], free[i]), lerp(p[1], z[i], free[i]), p[2]]);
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

const LINE = fromJetty(straighten(round(meander(round(resample(corners()), 7)), 10)));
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
 * @returns {{x: number, z: number, dx: number, dz: number, kind: "path" | "bridge" | "deck", half: number}}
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
  const kind = a[2] === "trodden" ? "path" : a[2];
  return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length, kind, half: HALF_WIDTH[kind] };
}

/** Height of the way at `s`: the ground, a boardwalk's planks, or the arched deck of the bridge. */
export function heightAt(s) {
  const p = placeAt(s);
  if (p.kind === "deck") return nearDeck(p.x, p.z).under;
  if (p.kind === "path") return openShape(p.x, p.z);
  const { a, b } = BRIDGE;
  const u = clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2));
  return lerp(a.y, b.y, u) + 0.06 + 5.7 * (0.5 + 0.5 * Math.cos(Math.PI * Math.abs(2 * u - 1)));
}

/** The line's pieces by cells of the plane, for what stands or grows beside it. */
const CELL_M = 8;
const cellOf = (i, j) => i * 4096 + j;
const PIECES = new Map();
LINE.forEach((a, i) => {
  const key = cellOf(Math.floor(a[0] / CELL_M), Math.floor(a[1] / CELL_M));
  PIECES.set(key, [...(PIECES.get(key) ?? []), [a, LINE[(i + 1) % LINE.length]]]);
});

/** Farther than this nothing is asked about (metres). */
const REACH_M = 6;

const NOTHING = Object.freeze([]);
/** The nearest place of the riders' line within REACH_M, or null. */
function nearestOn(x, z) {
  let best = null;
  const [i, j] = [Math.floor(x / CELL_M), Math.floor(z / CELL_M)];
  for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const [a, b] of PIECES.get(cellOf(i + u, j + v)) ?? NOTHING) {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1));
    const [px, pz] = [a[0] + dx * t, a[1] + dz * t];
    const d = Math.hypot(x - px, z - pz);
    if (d < (best?.d ?? REACH_M)) best = { d, x: px, z: pz };
  }
  return best;
}

/** Metres to the riders' line, at most REACH_M. Riders keep right of it, up to 1.25 m with the ends of their bars. */
export const riddenDist = (x, z) => nearestOn(x, z)?.d ?? REACH_M;

/** Places on the ground every metre along the line: not on the bridge and the boardwalks. */
export const GROUND_LINE = Object.freeze(LINE.filter((point) => !isBuilt(point)).map(([x, z]) => Object.freeze({ x, z })));

/** 0...1 how bare feet and wheels have made the ground: along the old footpaths, and as wide as riders need it along their line. */
export const bareAt = (x, z) => Math.max(1 - smoothstep(0.35, 2, pathDist(x, z)), trodden(riddenDist(x, z)));

/**
 * A place for something beside the path, moved away from the riders' line until they have room.
 * @param {[number, number]} place
 * @param {number} room metres from the line
 * @param {[number, number]} side which way to go from a place on the line itself
 * @returns {[number, number]}
 */
export function makeRoom([x, z], room, [sx, sz]) {
  for (let n = 0; n < 6; n++) {
    const line = nearestOn(x, z);
    if (!line || line.d >= room - 1e-3) break;
    const away = line.d < 0.3 ? [sx, sz] : [(x - line.x) / line.d, (z - line.z) / line.d];
    [x, z] = [line.x + away[0] * room, line.z + away[1] * room];
  }
  return [x, z];
}
