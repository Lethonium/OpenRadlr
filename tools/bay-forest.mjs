/**
 * Finds the ways of Forest Island and writes them to client/public/bay/src/island/forestLines.js: the lane from The Bay's south path over the ridge to
 * the timber bridge and across it; the round: along the north coast, through the gorge to the pebble cove, along the south coast and over the western
 * neck home; and the eastern way from the gorge's north mouth out to the headlands, twice over the ridge and to the cove. Bridge and gorge are given, the rest is looked for on the real ground (tools/bay-lines.mjs). Run it with `make bay-forest` after changing
 * the land there or the numbers here, then `make bay-ground` and `make bay-routes`. With DRY=file it writes the lines as JSON and leaves the module alone.
 */
import { writeFileSync } from "node:fs";

import { clamp, lerp, makeNoise } from "../client/public/bay/src/core/noise.js";
import { GORGE } from "../client/public/bay/src/island/gorge.js";
import { wildShape } from "../client/public/bay/src/island/shape.js";
import { isClear } from "../client/public/bay/src/worlds/bay/layout.js";
import { heightAt, placeAt } from "../client/public/js/bay/pathLoop.js";
import { CELL, cheapest, evened, graded, gridOf, headingOf, report, rounded, settled, smooth, STEP, through, wander, widened, written } from "./bay-lines.mjs";

const OUT = new URL("../client/public/bay/src/island/forestLines.js", import.meta.url);

/** The bridge: straight between its two ends, x, z, height, and how much its middle is raised (m), as carpenters build it. It lands north of the round. */
const BRIDGE = [[-236, 1046, 17.5], [-228, 1402, 16.5]], CAMBER = 1.6;
/** Where the lane may leave The Bay's south path, in metres along its lap. */
const LEAVE = { from: 2570, to: 2760 };
/** Where lane and round meet. */
const LANDING = [-222, 1440];
/** A place on the south coast that the round has to pass, x, z and how near (m); the middle of the island, over which it takes no short cut; and between which metres of the gorge it runs on its floor. */
const VIA = [-60, 2100, 16], MIDDLE = { x0: -330, z0: 1560, x1: 200, z1: 1900 };
/** From the gorge it runs on over the beach and round the headland beside it, on the rocks at the water. */
const BEACH = [[102, 2210], [98, 2230], [92, 2250], [84, 2267], [80, 2283], [76, 2299], [67, 2313], [51, 2321], [33, 2315], [18, 2304], [3, 2297], [-9, 2284], [-14, 2265], [-14, 2246], [-18, 2228], [-25, 2210], [-31, 2194], [-37, 2177], [-43, 2160]];
/** At the pebble cove the ways stay as low as they may, over the beach and round the foot of the rocks beside it. */
const COVE = { x0: 58, x1: 134, z0: 2222, y: 0 };
/** Between which places the round runs along the water. */
const SHORE_FROM = [90, 2254], SHORE_TO = [-216, 1990];
const FLOOR = { from: 30, to: 860 };

/** The eastern way: where it leaves the round and where it is back on it; its first and last places, drawn by hand; and the places that it passes between them, x, z, how near (m) and which way (sixteenths, 0 = east, 4 = south; 3 more or less). */
const EAST = { from: [55, 1554], to: [74, 2281], first: [[73, 1565], [87, 1563], [101, 1558], [116, 1554]],
  via: [[370, 1500, 14], [570, 1580, 30], [400, 1600, 20], [190, 1650, 18, 8], [200, 1692, 14, 3], [410, 1790, 16, 8], [340, 1842, 18, 8], [280, 1842, 18, 8], [180, 1850, 16, 3], [250, 1990, 20, 5], [297, 2185, 14, 4], [403, 2215, 16, 13], [395, 2090, 25, 12], [610, 1840, 24, 5], [570, 1935, 40], [528, 2064, 25, 5], [460, 2150, 25, 5], [480, 2250, 25, 3], [596, 2300, 24, 3], [600, 2390, 24, 5], [545, 2436, 20, 8], [430, 2412, 20, 9], [320, 2336, 12, 10], [266, 2300, 10, 9]],
  last: [[252, 2281], [239, 2265], [216, 2264], [198, 2272], [182, 2279], [166, 2285], [152, 2288], [139, 2293], [130, 2290], [122, 2284], [115, 2276], [107.5, 2269], [99, 2265], [90, 2264.5], [82.5, 2268.5]] };
/** The lowest that the ways of the island run beside the sea (m). */
const SHORE = 2.8;
/** The ground as the eastern way takes it: along the foot of the cliffs it runs on the rocks at the water. */
const footing = (x, z) => (x > COVE.x0 && x < COVE.x1 && z > COVE.z0 ? COVE.y : Math.max(SHORE, wildShape(x, z)));

/** The headings that the round comes home with. */
const HOME = [14, 15, 0, 1];
function lane() {
  const [south] = BRIDGE;
  const ground = gridOf({ x0: -480, z0: 180, w: 80, h: 120 }, wildShape);
  const goals = Array.from({ length: LEAVE.to - LEAVE.from }, (_, i) => ({ ...placeAt(LEAVE.from + i), y: heightAt(LEAVE.from + i) }));
  const nearPath = (x, z) => goals.some((g) => Math.hypot(g.x - x, g.z - z) < 40);
  const way = cheapest(ground, {
    start: { x: south[0], z: south[1], y: south[2] }, heading: 12, most: 0.08, dig: 5, digAtStart: 7,
    clear: (x, z) => z > 640 || nearPath(x, z) || isClear(x, z, 4),
    goal: (x, z, y, heading) => {
      const at = [11, 12, 13].includes(heading) && goals.find((g) => Math.hypot(g.x - x, g.z - z) < CELL && Math.abs(g.y - y) < 1.5);
      return at ? [at.x, at.z] : null;
    },
  });
  // The first metres go on straight from the bridge.
  const track = evened(smooth(evened([[south[0], south[1]], [south[0], south[1] - 14], ...way.slice(3)]), 90, (i, n) => i < 4 || i === n - 1));
  const goal = goals.find((g) => Math.hypot(g.x - track.at(-1)[0], g.z - track.at(-1)[1]) < 0.01);
  return graded(track, { shape: wildShape, first: south[2], last: goal.y }).reverse();
}

function round() {
  const ground = gridOf({ x0: -720, z0: 1300, w: 125, h: 130 }, wildShape);
  const rand = makeNoise(37);
  // On the gorge's floor it keeps to one side and then to the other.
  const floor = GORGE.filter(({ s }) => s > FLOOR.from && s < FLOOR.to).map((p, i, all) => {
    const [a, b] = [all[Math.max(0, i - 1)], all[Math.min(all.length - 1, i + 1)]];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const off = clamp(2.2 * rand.n2(p.s * 0.011, 4), -1, 1) * Math.max(0, p.wide - 3);
    return [p.x - ((b.z - a.z) / l) * off, p.z + ((b.x - a.x) / l) * off];
  });
  floor.push(...through(BEACH));
  const leg = (from, heading, [toX, toZ, near = 0], headings = null) => cheapest(ground, {
    start: { x: from[0], z: from[1], y: wildShape(...from) }, heading, most: 0.08, dig: 4, digAtStart: 6, low: 3, clear: (x, z) => headings !== HOME || x < MIDDLE.x0 || x > MIDDLE.x1 || z < MIDDLE.z0 || z > MIDDLE.z1,
    goal: (x, z, _y, own) => (Math.hypot(x - toX, z - toZ) < Math.max(CELL, near) && (!headings || headings.includes(own)) ? (near ? [x, z] : [toX, toZ]) : null),
  }).slice(1);
  const ring = [LANDING, ...leg(LANDING, 0, floor[0], [2, 3, 4, 5]), ...floor.slice(1)];
  for (const [to, headings] of [[VIA, null], [LANDING, HOME]]) ring.push(...leg(ring.at(-1), headingOf(ring.at(-3), ring.at(-1)), to, headings));
  // Rounded as a ring: its end is its beginning.
  let line = evened(ring);
  for (let n = 0; n < 70; n++) line = line.map((p, i) => p.map((v, j) => (line[i ? i - 1 : line.length - 2][j] + 2 * v + line[i < line.length - 1 ? i + 1 : 1][j]) / 4));
  // Along the south coast it moves up from the water to where the rocks carry it.
  line = evened(line);
  const at = ([x, z]) => line.reduce((best, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(line[best][0] - x, line[best][1] - z) ? i : best), 0), heights = { shape: footing, closed: true };
  for (let n = 0; n < 5; n++) line = settled(line, [at(SHORE_FROM), line.length - at(SHORE_TO)], { land: wildShape, ...heights });
  return graded(line, heights);
}

/** The eastern way between its first and its last places. Its easternmost loop is drawn in a little. */
const wandered = (first) => wander(gridOf({ x0: 0, z0: 1440, w: 85, h: 130 }, footing), first, EAST.via, { shape: footing, clear: (x, z) => x > 125 || z < 1580 || z > 2240 }).map(([x, z]) => [x > 600 ? lerp(600, x, 0.5) : x, z]);

function east(ring) {
  const near = ([x, z]) => ring.reduce((best, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(ring[best][0] - x, ring[best][1] - z) ? i : best), 0);
  const [a, b] = [near(EAST.from), near(EAST.to)], heights = { shape: footing, first: ring[a][2], last: ring[b][2] };
  // It goes on as the round runs there, and comes back to it the same way.
  const lead = (i, way) => { const [p, q] = [ring[i], ring[i - 4 * way]], l = Math.hypot(p[0] - q[0], p[1] - q[1]); return (m) => [p[0] + ((p[0] - q[0]) / l) * m, p[1] + ((p[1] - q[1]) / l) * m]; };
  const [out, home] = [lead(a, 1), lead(b, -1)], first = [out(0), out(4), out(8), ...EAST.first], last = [...EAST.last, home(8), home(4), home(0)];
  const held = [30, 34], fixed = (i, n) => i < held[0] || i > n - 1 - held[1];
  let line = evened(rounded(smooth(evened([...through(first), ...wandered(evened(through(first), 8)), ...through(last)]), 24, fixed), 220, (i, n) => i < 4 || i > n - 5));
  for (let n = 0; n < 4; n++) line = widened(settled(line, held, { land: wildShape, ...heights }), 12, fixed);
  return graded(line, heights);
}

const ring = round();
const far = east(ring);
const down = lane();
/** From the bridge to the round: straight on, then square into it. */
const [north, south] = [BRIDGE[1], BRIDGE[0]];
const meet = ring[0];
const landing = evened(Array.from({ length: 21 }, (_, i) => { const t = i / 20; return [0, 1].map((j) => lerp(north[j], meet[j], t)); }));
const over = evened(BRIDGE).map(([x, z, y], i, { length }) => [x, z, y + CAMBER * (1 - ((2 * i) / (length - 1) - 1) ** 2)]);
const line = [...down, ...over.slice(1), ...graded(landing, { shape: wildShape, first: north[2], last: meet[2] }).slice(1)];

const bridgeAt = [down.length - 1, down.length + over.length - 2];
report("lane", line, wildShape, (i) => i > bridgeAt[0] && i < bridgeAt[1]);
report("round", ring, wildShape);
report("east", far, wildShape);
if (process.env.DRY) writeFileSync(process.env.DRY, JSON.stringify({ line, bridgeAt, ring, far }));
else
  writeFileSync(
    OUT,
    `// Made by tools/bay-forest.mjs (\`make bay-forest\`), do not edit: the ways of Forest Island, a place about every ${STEP} m, as x, z, height in centimetres,
// each the difference to the one before.
/** Between which places of the lane the timber bridge stands. */
export const TIMBER_AT = Object.freeze([${bridgeAt.join(", ")}]);
/** From The Bay's south path over the bridge to the landing. */
${written("FOREST_LANE_LINE", line)}/** Once round, from the landing to the landing. */
${written("FOREST_ROUND_LINE", ring)}/** From the round at the gorge's north mouth through the east of the island and back to it at the cove. */
${written("FOREST_EAST_LINE", far)}`,
  );
