/**
 * The line riders follow on Forest Round: once round Forest Island from the landing, along the north coast, through the
 * gorge to the pebble cove, and home over the western neck. `routes/drafts/forest-round.json` is made from it
 * (tools/bay-routes.mjs). x east, z south, metres.
 */
import { FOREST_ROUND } from "../../bay/src/island/roads.js";
import { measuredLap } from "./lap.js";

/** The whole way, unpaved everywhere. Its last place is its first again. */
export const ROUND = Object.freeze(FOREST_ROUND.points.slice(0, -1).map(({ x, z, y }) => ({ x, z, y, kind: "path" })));
const LAP = measuredLap(ROUND);

/** The place of the way that is nearest to the sea at the pebble cove, where the gorge ends. */
export const COVE = ROUND.reduce((best, p) => (p.z > best.z ? p : best));
/** `cove`: metres from the landing to it. */
export const FOREST_LOOP = Object.freeze({ length: LAP.length, cove: LAP.metresTo((p) => p === COVE) });
export const forestPlaceAt = LAP.placeAt;
export const forestHeightAt = LAP.heightAt;
