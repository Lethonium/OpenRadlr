/**
 * Finds the ways of Beach Island and writes them to client/public/bay/src/island/beachLines.js: once round the island from the harbour, behind the long
 * beach through its dunes, round the lighthouse on the northern cape, over the ridge to the salt pans, out to the south-eastern cove, back over the ridge
 * and home along the south coast; and the lane from Forest Island's eastern way over Bridge Island to it. The quay and the bridges are given, the rest is
 * looked for on the real ground (tools/bay-lines.mjs). Run it with `make bay-beach` after changing the land there or the numbers here, then
 * `make bay-ground` and `make bay-routes`. With DRY=file it writes the lines as JSON and leaves the module alone.
 */
import { writeFileSync } from "node:fs";

import { wildShape } from "../client/public/bay/src/island/shape.js";
import { FOREST_EAST } from "../client/public/bay/src/island/roads.js";
import { cheapest, evened, graded, gridOf, report, rounded, settled, smooth, STEP, through, wander, widened, written } from "./bay-lines.mjs";

const OUT = new URL("../client/public/bay/src/island/beachLines.js", import.meta.url);

/** The round's first and last places, drawn by hand: along the harbour. */
const FIRST = [[1440, 1112], [1470, 1112], [1500, 1112], [1526, 1108], [1546, 1096], [1558, 1076], [1563, 1056]];
const LAST = [[1318, 1168], [1330, 1146], [1350, 1127], [1378, 1116], [1408, 1112], [1440, 1112]];
/** The places that it passes between them, x, z, how near (m) and which way (sixteenths, 0 = east, 4 = south; 3 more or less). */
const VIA = [
  [1590, 1010, 12], [1652, 925, 14], [1742, 850, 14], [1826, 742, 14], [1850, 660, 10], [1838, 560, 10], [1862, 500, 12], [1800, 380, 12], [1716, 330, 12], [1706, 250, 12], [1650, 110, 12], [1590, 0, 12],
  [1500, -110, 20], [1470, -210, 25], [1470, -330, 16], [1520, -372, 14, 0], [1552, -300, 20], [1600, -190, 25], [1760, -250, 25], [1850, -130, 25], [1960, -40, 30], [2040, 40, 25], [1985, 170, 30], [1975, 330, 25],
  [2050, 420, 25, 3], [2040, 530, 18], [2100, 430, 16], [2170, 360, 14], [2180, 480, 20], [2210, 640, 20], [2330, 690, 25], [2410, 760, 25], [2330, 800, 30], [2440, 900, 25], [2400, 1050, 20], [2310, 1010, 14], [2232, 930, 14], [2160, 1000, 16],
  [2110, 1040, 20], [2080, 920, 25], [2092, 850, 20], [2020, 805, 20, 8], [1950, 805, 16, 8], [1895, 855, 18, 6], [1872, 930, 18, 5], [1800, 1030, 25], [1870, 1150, 30], [1980, 1135, 30], [1900, 1230, 20], [1760, 1270, 20], [1620, 1390, 20], [1480, 1430, 20], [1360, 1400, 20], [1260, 1380, 16], [1260, 1280, 16], [1300, 1200, 10],
];
/** The lowest that it runs (m). */
const LOW = 1.7;
const footing = (x, z) => Math.max(LOW, wildShape(x, z));

function round() {
  const ground = gridOf({ x0: 1160, z0: -520, w: 170, h: 252 }, footing), heights = { land: wildShape, shape: footing, first: 1.5, last: 1.5 };
  const begun = evened(through(FIRST), 8), held = [Math.round(130 / STEP), Math.round(150 / STEP)], still = (i, n) => i < held[0] || i > n - 1 - held[1];
  let line = evened(rounded(smooth(evened([...through(FIRST), ...wander(ground, begun, VIA, { shape: footing, low: 1.6 }), ...through(LAST)]), 24, still), 220, (i, n) => i < 40 || i > n - 40));
  for (let n = 0; n < 4; n++) line = widened(settled(line, held, heights), 14, still);
  return graded(line, heights);
}

/**
 * The lane: where it may leave Forest Island's eastern way, in metres along that; both bridges, straight between their ends, x, z, height, and how
 * much their middles are raised (m); and its way from the second bridge towards the round.
 */
const LEAVE = { from: 290, to: 350 }, WEST = [[868, 1536, 6.8], [990, 1452, 7.6]], EASTERN = [[1124, 1414, 5.4], [1212, 1408, 3.2]], CAMBER = [1.4, 1.3];
/** So near (m) to the eastern way the lane is still on it. */
const SHARED = 3.4;
const SPIT = [[1212, 1408], [1226, 1407], [1240, 1402], [1252, 1391]];

/** A bridge's places, its middle raised. */
const over = ([a, b], camber) => evened([a, b]).map(([x, z, y], i, { length }) => [x, z, y + camber * (1 - ((2 * i) / (length - 1) - 1) ** 2)]);

/** Its way over Bridge Island, straight on from one bridge and straight onto the other. */
function overIsle() {
  const ahead = ([from, to], m) => { const l = Math.hypot(to[0] - from[0], to[1] - from[1]); return [to[0] + ((to[0] - from[0]) / l) * m, to[1] + ((to[1] - from[1]) / l) * m]; };
  const start = [0, 4, 8].map((m) => ahead(WEST, m)), end = [8, 4, 0].map((m) => ahead([EASTERN[1], EASTERN[0]], m)), last = start[2], goal = end[0];
  const way = cheapest(gridOf({ x0: 940, z0: 1360, w: 32, h: 24 }, wildShape), { start: { x: Math.round((last[0] - 940) / 8) * 8 + 940, z: Math.round((last[1] - 1360) / 8) * 8 + 1360, y: WEST[1][2] + 1 }, heading: 14, most: 0.09, dig: 6, goal: (x, z) => (Math.hypot(x - goal[0], z - goal[1]) < 9 ? [x, z] : null) });
  const track = evened([...start, ...way.slice(2, -2), ...end]), still = (i, n) => i < 5 || i > n - 6; return evened(smooth(track, 45, still));
}

function lane(ring) {
  const ground = gridOf({ x0: 300, z0: 1420, w: 81, h: 50 }, wildShape), [[x, z, y]] = WEST;
  const goals = FOREST_EAST.points.filter((p) => p.s > LEAVE.from && p.s < LEAVE.to);
  const way = cheapest(ground, { start: { x, z, y }, heading: 7, most: 0.08, dig: 5, digAtStart: 7, goal: (u, v, high) => { const g = goals.find((p) => Math.hypot(p.x - u, p.z - v) < 8 && Math.abs(p.y - high) < 1.5); return g ? [g.x, g.z] : null; } });
  const l = Math.hypot(WEST[1][0] - x, WEST[1][1] - z), back = [x - ((WEST[1][0] - x) / l) * 10, z - ((WEST[1][1] - z) / l) * 10];
  const track = evened(smooth(evened([[x, z], back, ...way.slice(3)]), 60, (i, n) => i < 4 || i === n - 1)), goal = goals.reduce((best, p) => (Math.hypot(p.x - track.at(-1)[0], p.z - track.at(-1)[1]) < Math.hypot(best.x - track.at(-1)[0], best.z - track.at(-1)[1]) ? p : best));
  // Where the two ways still run into one another the lane is as high as the other one.
  const beside = ([u, v]) => FOREST_EAST.points.reduce((best, p) => { const d = Math.hypot(p.x - u, p.z - v); return d < best.d ? { d, y: p.y } : best; }, { d: Infinity });
  const one = track.findIndex((p) => beside(p).d < SHARED), shared = track.slice(one).map((p) => [...p, beside(p).y]);
  const down = [...graded(track.slice(0, one + 1), { shape: wildShape, first: y, last: shared[0][2] }), ...shared.slice(1)].reverse(), isle = graded(overIsle(), { shape: wildShape, first: WEST[1][2], last: EASTERN[0][2] });
  const meet = ring.reduce((best, p) => (Math.hypot(p[0] - SPIT.at(-1)[0], p[1] - SPIT.at(-1)[1]) < Math.hypot(best[0] - SPIT.at(-1)[0], best[1] - SPIT.at(-1)[1]) ? p : best));
  const spit = graded(evened(through([...SPIT, meet.slice(0, 2)])), { shape: footing, first: EASTERN[1][2], last: meet[2] }), line = [], ends = [];
  for (const part of [down, over(WEST, CAMBER[0]), isle, over(EASTERN, CAMBER[1]), spit]) { line.push(...part.slice(line.length ? 1 : 0)); ends.push(line.length - 1); }
  return { line, ends: ends.slice(0, 4) };
}

const ring = round();
const { line, ends } = lane(ring);
report("lane", line, wildShape, (i) => (i > ends[0] && i < ends[1]) || (i > ends[2] && i < ends[3]));
report("round", ring, wildShape);
if (process.env.DRY) writeFileSync(process.env.DRY, JSON.stringify({ line, bridgeAt: [ends[0], ends[1]], ring }));
else
  writeFileSync(
    OUT,
    `// Made by tools/bay-beach.mjs (\`make bay-beach\`), do not edit: the ways to and on Beach Island, a place about every ${STEP} m, as x, z, height in centimetres,
// each the difference to the one before.
/** Between which places of the lane its two bridges stand. */
export const STONE_AT = Object.freeze([[${ends[0]}, ${ends[1]}], [${ends[2]}, ${ends[3]}]]);
/** From Forest Island's eastern way over Bridge Island to the round. */
${written("BEACH_LANE_LINE", line)}/** Once round, from the harbour to the harbour. */
${written("BEACH_ROUND_LINE", ring)}`,
  );
