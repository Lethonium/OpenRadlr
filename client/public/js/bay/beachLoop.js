/**
 * The line riders follow on Beach Round: once round Beach Island, clockwise from the harbour. Behind the long beach through
 * its dunes, partly on boards, round the lighthouse cape, over the salt pans to the cove in the south-east, and home over
 * the ridge and along the south coast. `routes/drafts/beach-round.json` is made from it (tools/bay-routes.mjs).
 * x east, z south, metres.
 */
import { BEACH_LANE, BEACH_ROUND } from "../../bay/src/island/roads.js";
import { boardLift } from "../../bay/src/worlds/beach/plan.js";
import { measuredLap } from "./lap.js";

/** The way round the island; its last place is its first again. On boards the wheels stand a little higher. */
export const SHORE = Object.freeze(BEACH_ROUND.points.slice(0, -1).map(({ x, z, y, s }) => {
  const lift = boardLift(s);
  return lift ? { x, z, y: y + lift, kind: "deck" } : { x, z, y, kind: "path" };
}));
const LANE_END = BEACH_LANE.points.at(-1), away = (p) => Math.hypot(p.x - LANE_END.x, p.z - LANE_END.z);
/** The number of its place where the lane from Forest Island joins it. */
export const LANE_AT = SHORE.reduce((best, p, i) => (away(p) < away(SHORE[best]) ? i : best), 0);

const LAP = measuredLap(SHORE);
/** `lane`: metres from the harbour to where the lane from Forest Island comes in. */
export const BEACH_LOOP = Object.freeze({ length: LAP.length, lane: LAP.metresTo((p) => p === SHORE[LANE_AT]) });
export const beachPlaceAt = LAP.placeAt;
export const beachHeightAt = LAP.heightAt;
