/**
 * Finds the ways of Forest Island and writes them to client/public/bay/src/island/forestLines.js: the lane from The Bay's south path over the ridge to
 * the timber bridge and across it, and the round: along the north coast, through the gorge to the pebble cove, along the south coast and over the western
 * neck home. Bridge and gorge are given, the rest is looked for on the real ground (tools/bay-lines.mjs). Run it with `make bay-forest` after changing
 * the land there or the numbers here, then `make bay-ground` and `make bay-routes`. With DRY=file it writes the lines as JSON and leaves the module alone.
 */
import { writeFileSync } from "node:fs";

import { clamp, lerp, makeNoise } from "../client/public/bay/src/core/noise.js";
import { GORGE } from "../client/public/bay/src/island/gorge.js";
import { wildShape } from "../client/public/bay/src/island/shape.js";
import { isClear } from "../client/public/bay/src/worlds/bay/layout.js";
import { heightAt, placeAt } from "../client/public/js/bay/pathLoop.js";
import { CELL, cheapest, evened, graded, gridOf, lengthOf, radiusAt, STEP, written } from "./bay-lines.mjs";

const OUT = new URL("../client/public/bay/src/island/forestLines.js", import.meta.url);

/** The bridge: straight between its two ends, x, z, height, and how much its middle is raised (m), as carpenters build it. It lands north of the round. */
const BRIDGE = [[-236, 1046, 17.5], [-228, 1402, 16.5]], CAMBER = 1.6;
/** Where the lane may leave The Bay's south path, in metres along its lap. */
const LEAVE = { from: 2570, to: 2760 };
/** Where lane and round meet. */
const LANDING = [-222, 1440];
/** A place on the south coast that the round has to pass, x, z and how near (m); the middle of the island, over which it takes no short cut; and between which metres of the gorge it runs on its floor. */
const VIA = [-60, 2100, 16], MIDDLE = { x0: -330, z0: 1560, x1: 200, z1: 1900 };
const FLOOR = { from: 30, to: 720 };

/** The headings that the round comes home with. */
const HOME = [14, 15, 0, 1];
/** The heading (sixteenths, 0 = east, 4 = south) from one place to another. */
const headingOf = ([ax, az], [bx, bz]) => (Math.round((Math.atan2(bz - az, bx - ax) / Math.PI) * 8) + 16) & 15;
const smooth = (line, times, still) => {
  for (let n = 0; n < times; n++) line = line.map((p, i) => (still(i, line.length) ? p : p.map((v, j) => (line[i - 1][j] + 2 * v + line[i + 1][j]) / 4)));
  return line;
};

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
  const leg = (from, heading, [toX, toZ, near = 0], headings = null) => cheapest(ground, {
    start: { x: from[0], z: from[1], y: wildShape(...from) }, heading, most: 0.08, dig: 4, digAtStart: 6, low: 3, clear: (x, z) => headings !== HOME || x < MIDDLE.x0 || x > MIDDLE.x1 || z < MIDDLE.z0 || z > MIDDLE.z1,
    goal: (x, z, _y, own) => (Math.hypot(x - toX, z - toZ) < Math.max(CELL, near) && (!headings || headings.includes(own)) ? (near ? [x, z] : [toX, toZ]) : null),
  }).slice(1);
  const ring = [LANDING, ...leg(LANDING, 0, floor[0], [2, 3, 4, 5]), ...floor.slice(1)];
  for (const [to, headings] of [[VIA, null], [LANDING, HOME]]) ring.push(...leg(ring.at(-1), headingOf(ring.at(-3), ring.at(-1)), to, headings));
  // Rounded as a ring: its end is its beginning.
  let line = evened(ring);
  for (let n = 0; n < 70; n++) line = line.map((p, i) => p.map((v, j) => (line[i ? i - 1 : line.length - 2][j] + 2 * v + line[i < line.length - 1 ? i + 1 : 1][j]) / 4));
  return graded(evened(line), { shape: wildShape, closed: true });
}

const ring = round();
const down = lane();
/** From the bridge to the round: straight on, then square into it. */
const [north, south] = [BRIDGE[1], BRIDGE[0]];
const meet = ring[0];
const landing = evened(Array.from({ length: 21 }, (_, i) => { const t = i / 20; return [0, 1].map((j) => lerp(north[j], meet[j], t)); }));
const over = evened(BRIDGE).map(([x, z, y], i, { length }) => [x, z, y + CAMBER * (1 - ((2 * i) / (length - 1) - 1) ** 2)]);
const line = [...down, ...over.slice(1), ...graded(landing, { shape: wildShape, first: north[2], last: meet[2] }).slice(1)];

function report(name, points, skip = () => false) {
  const closed = Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 0.01;
  const grade = points.slice(1).map((p, i) => Math.abs(p[2] - points[i][2]) / Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const digs = points.map(([x, z, y], i) => (skip(i) ? 0 : y - wildShape(x, z)));
  const bends = points.map((_, i) => radiusAt(points, i, closed));
  let up = 0;
  for (let i = 1; i < points.length; i++) up += Math.max(0, points[i][2] - points[i - 1][2]);
  const worst = bends.indexOf(Math.min(...bends));
  console.log(`${name}: ${lengthOf(points).toFixed(0)} m, climbing ${up.toFixed(0)} m, ${Math.min(...points.map((p) => p[2])).toFixed(1)} to ${Math.max(...points.map((p) => p[2])).toFixed(1)} m high, steepest ${(100 * Math.max(...grade)).toFixed(1)} %, tightest ${bends[worst].toFixed(1)} m at ${points[worst].slice(0, 2).map(Math.round)}, cut ${Math.min(...digs).toFixed(1)}, fill ${Math.max(...digs).toFixed(1)}`);
}
const bridgeAt = [down.length - 1, down.length + over.length - 2];
report("lane", line, (i) => i > bridgeAt[0] && i < bridgeAt[1]);
report("round", ring);
if (process.env.DRY) writeFileSync(process.env.DRY, JSON.stringify({ line, bridgeAt, ring }));
else
  writeFileSync(
    OUT,
    `// Made by tools/bay-forest.mjs (\`make bay-forest\`), do not edit: the ways of Forest Island, a place about every ${STEP} m, as x, z, height in centimetres,
// each the difference to the one before.
/** Between which places of the lane the timber bridge stands. */
export const TIMBER_AT = Object.freeze([${bridgeAt.join(", ")}]);
/** From The Bay's south path over the bridge to the landing. */
${written("FOREST_LANE_LINE", line)}/** Once round, from the landing to the landing. */
${written("FOREST_ROUND_LINE", ring)}`,
  );
