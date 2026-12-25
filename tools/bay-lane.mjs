/**
 * Writes what the crossing of the bay's islands needs to know of the finished land around it to client/public/bay/src/island/laneLines.js: where the lane
 * over the ridge and the ways of Forest Island have walls, and how high the road lies just behind the fork. Rides read it there, because the land takes too long to ask at every start.
 * Run it with `make bay-lane` after changing that land or the crossing's line; client/test/bay/lane.test.js fails while the file is out of date.
 */
import { writeFileSync } from "node:fs";

import { CROSSING } from "../client/public/bay/src/island/roads.js";
import { islandShape } from "../client/public/bay/src/island/shape.js";
import { cutStretches, forestStretches } from "../client/public/bay/src/worlds/road/make.js";

const OUT = new URL("../client/public/bay/src/island/laneLines.js", import.meta.url);
/** So far behind the fork (m) the ground is still the climb's, whose slope the road takes over. */
const JOINED = 30;

const heights = CROSSING.points.filter(({ s }) => s < JOINED).map(({ x, z }) => +islandShape(x, z).toFixed(2));
writeFileSync(
  OUT,
  `// Made by tools/bay-lane.mjs (\`make bay-lane\`), do not edit: what the crossing needs to know of the land around it.
/** The lane's walls where the ground was cut or falls away: side, from and to in metres from the fork. */
export const LANE_WALLS = ${JSON.stringify(cutStretches())};
/** The same for the lane to Forest Island, in metres from The Bay's south path, and for the way round it, in metres from the landing. */
export const FOREST_WALLS = ${JSON.stringify(forestStretches())};
/** So far behind the fork (m) the road lies on the climb's own ground, and its height there at each place of the crossing's line. */
export const JOINED = ${JOINED};
export const JOIN_Y = ${JSON.stringify(heights)};
`,
);
