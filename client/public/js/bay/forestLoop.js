/**
 * The line riders follow on Forest Round: once round the whole of Forest Island from the landing, along the north coast,
 * over the eastern headland and round the southern tip to the pebble cove, and home over the western neck.
 * `routes/drafts/forest-round.json` is made from it (tools/bay-routes.mjs). x east, z south, metres.
 */
import { FOREST_EAST, FOREST_ROUND } from "../../bay/src/island/roads.js";
import { measuredLap } from "./lap.js";

const { points, leaves, joins } = FOREST_EAST;
const unpaved = ({ x, z, y }) => ({ x, z, y, kind: "path" });
/** The way round the west of the island and through the gorge, unpaved everywhere. Its last place is its first again. */
export const RING = Object.freeze(FOREST_ROUND.points.slice(0, -1).map(unpaved));
/** The way through the east. */
export const EAST = Object.freeze(points.map(unpaved));
/** The numbers of the ring's places where the two part, at the gorge's north mouth, and meet again, at the pebble cove. */
export const [PARTS, MEETS] = [leaves, joins].map((s) => FOREST_ROUND.points.findIndex((p) => p.s === s));
export const MOUTH = RING[PARTS], COVE = RING[MEETS];

const LAP = measuredLap([...RING.slice(0, PARTS), ...EAST, ...RING.slice(MEETS + 1)]);
/** `mouth`, `cove`: metres from the landing to them. */
export const FOREST_LOOP = Object.freeze({ length: LAP.length, mouth: LAP.metresTo((p) => p === EAST[0]), cove: LAP.metresTo((p) => p === EAST.at(-1)) });
export const forestPlaceAt = LAP.placeAt;
export const forestHeightAt = LAP.heightAt;
