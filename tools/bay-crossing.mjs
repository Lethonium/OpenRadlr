/**
 * Finds the crossing of the bay's islands, from the climb below the village over the high bridge and the ridge to the bay's coast path, and writes its
 * line to client/public/bay/src/island/crossingLine.js. Road and bridge are drawn from a few places; the lane over the ridge is looked for on the
 * real ground, as a mule track is: gently, along the slopes, with little digging. Run it with `make bay-crossing` after changing the land there
 * or the numbers here, then `make bay-ground` and `make bay-routes`. With DRY=file it also writes the line every 2 m as JSON.
 * The land has been given its natural coast around the finished lane since (KEPT in shape.js), so a new run finds another lane, up to 14 m away from
 * the one that is there: walls, benches, signposts and plants beside it would have to follow. OUT=file writes it somewhere else to look at it.
 */
import { writeFileSync } from "node:fs";

import { CLIMB } from "../client/public/bay/src/island/roads.js";
import { wildShape } from "../client/public/bay/src/island/shape.js";
import { isClear } from "../client/public/bay/src/worlds/bay/layout.js";
import { heightAt, placeAt } from "../client/public/js/bay/pathLoop.js";
import { CELL, cheapest, evened, graded, gridOf, written } from "./bay-lines.mjs";

const OUT = process.env.OUT ?? new URL("../client/public/bay/src/island/crossingLine.js", import.meta.url);

/** Where the road leaves the climb (metres from the port), and the bridge: straight between its two ends, x, z, height. */
const FORK = 440;
const BRIDGE = [[-1290, 503.4, 26.5], [-752, 448, 45]];
/** Where the lane may meet the coast path, in metres along the bay's lap, and the headings it may arrive with: square to the path. */
const MEET = { from: 60, to: 150, headings: [14, 15] };
/** The steepest it may be (rise per metre), and how far it may lie above or below the ground (m); more at the bridge head, where a cliff is cut. */
const MOST = 0.08, DIG = 6, DIG_AT_BRIDGE = 9;
const goals = Array.from({ length: MEET.to - MEET.from }, (_, i) => ({ ...placeAt(MEET.from + i), y: heightAt(MEET.from + i) }));

/** The cheapest lane from the bridge head: [x, z] on the grid, ending on the coast path. */
function lane(start) {
  const nearPath = (x, z) => goals.some((g) => Math.hypot(g.x - x, g.z - z) < 40);
  const way = cheapest(gridOf({ x0: -840, z0: -240, w: 84, h: 108 }, wildShape), {
    start, most: MOST, dig: DIG, digAtStart: DIG_AT_BRIDGE,
    clear: (x, z) => Math.abs(x) >= 640 || nearPath(x, z) || isClear(x, z, 4, 7),
    goal: (x, z, y, heading) => {
      const at = MEET.headings.includes(heading) && goals.find((g) => Math.hypot(g.x - x, g.z - z) < CELL && Math.abs(g.y - y) < 1.5);
      return at ? [at.x, at.z] : null;
    },
  });
  return { way, goal: goals.find((g) => g.x === way.at(-1)[0] && g.z === way.at(-1)[1]) };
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
}));
const { way, goal } = lane({ x: east[0], z: east[1], y: east[2] });
// The grid's corners are rounded off. The first metres go on straight from the bridge.
let track = evened([[east[0], east[1]], [east[0] + dx * 14, east[1] + dz * 14], ...way.slice(3)]);
for (let n = 0; n < 90; n++) track = track.map((p, i) => (i > 3 && i < track.length - 1 ? p.map((v, j) => (track[i - 1][j] + 2 * v + track[i + 1][j]) / 4) : p));
track = evened(track);

const parts = [graded(road, { shape: wildShape, first: at.y, last: west[2], level: 6 }), evened(BRIDGE), graded(track, { shape: wildShape, first: east[2], last: goal.y })];
const line = [...parts[0], ...parts[1].slice(1), ...parts[2].slice(1)];

const s = [0];
for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
const [bridgeFrom, bridgeTo] = [s[parts[0].length - 1], s[parts[0].length + parts[1].length - 2]];
const grade = (i) => Math.abs(line[i][2] - line[i - 1][2]) / (s[i] - s[i - 1]);
const digs = line.map(([x, z, y], i) => (s[i] > bridgeFrom && s[i] < bridgeTo ? 0 : y - wildShape(x, z)));
console.log(`${s.at(-1).toFixed(0)} m, bridge ${bridgeFrom.toFixed(0)} to ${bridgeTo.toFixed(0)}, top ${Math.max(...line.map((p) => p[2])).toFixed(0)} m, steepest ${(100 * Math.max(...line.slice(1).map((_, i) => grade(i + 1)))).toFixed(1)} %, cut ${Math.min(...digs).toFixed(1)}, fill ${Math.max(...digs).toFixed(1)}, ends at ${line.at(-1).map((v) => v.toFixed(0))}`);
if (process.env.DRY) writeFileSync(process.env.DRY, JSON.stringify(line));

writeFileSync(
  OUT,
  `// Made by tools/bay-crossing.mjs (\`make bay-crossing\`), do not edit: the crossing from the climb to the bay's coast path, a place about every 2 m, as x, z,
// height in centimetres, each the difference to the one before.
/** Between which places of the line the bridge stands. */
export const BRIDGE_AT = Object.freeze([${parts[0].length - 1}, ${parts[0].length + parts[1].length - 2}]);
${written("CROSSING_LINE", line)}`,
);
