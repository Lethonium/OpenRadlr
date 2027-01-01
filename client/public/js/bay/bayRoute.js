/**
 * The Bay's island: a small world with its own engine (public/bay/), ridden on and explored on foot. Its files are
 * large, so they load only with the first ride or walk there.
 */

import { RECIPES } from "./recipes.js";

/** The Bay (routes/bay.json); a walk begins there too. */
export const BAY_ROUTE_ID = "bay";
/** The islands' map (routes/maps/bay-island.json). */
export const BAY_MAP_ID = "bay-island";

/** The routes on the map "bay-island"; each has its way in ways.js. A list, because much is decided before a route's file is there. */
const ISLAND_ROUTES = new Set([BAY_ROUTE_ID, "the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping", ...RECIPES.map(({ id }) => id)]);

export const isBayRoute = (routeId) => ISLAND_ROUTES.has(routeId);

/**
 * The bay's level for one of ours; a touch device gets the drawing made for phones and tablets ("mobile"). There is no
 * Low: these islands show more than the main one, so Medium is the least they are drawn with.
 */
export function bayQuality(level, touch) {
  if (touch) return "mobile";
  if (level === "cinematic") return "ultra";
  if (level === "low") return "medium";
  return ["mobile", "medium", "high", "ultra"].includes(level) ? level : "high";
}

/** Whether to say that this world has no Low: the rider is on it (picked, or a phone's automatic choice). */
export const withoutLow = (world, level) => world === "bay" && level === "low";

/**
 * The level for the next ride after a slow one on the islands, or null where none would help: at Medium, and on a
 * touch screen, whose drawing is the same at every level. There is no map to go to, and the engine lowers its own sharpness.
 */
export function slowBayAction(level, touch) {
  if (touch) return null;
  return { ultra: "high", high: "medium" }[level] ?? null;
}

/**
 * The level a ride or walk there is drawn at. A level taken down there (slow frames, a crash) counts there only: the main
 * island draws less and may well hold the higher one. It ends with the next graphics the rider picks.
 * @param {{level: string, auto: boolean, lowered: string | null}} options level: the stored one, for all worlds
 */
export function bayLevel({ level, auto, lowered }) {
  const steps = ["low", "medium", "high", "ultra"];
  const to = steps.indexOf(lowered);
  return auto && to >= 0 && to < steps.indexOf(level) ? lowered : level;
}

/** Whether two levels look the same there, so changing from one to the other needs no new world. */
export const sameBayDrawing = (a, b, touch) => bayQuality(a, touch) === bayQuality(b, touch);

/**
 * What a crash during a ride there (most likely out of memory) leads to: a lower level where one is picked
 * automatically and helps, else only a word about it. Never the map: that would change the main island's rides.
 * @returns {{level: string | null} | null} null: no crash
 */
export function bayCrashAction({ crashed, level, auto, touch }) {
  if (!crashed) return null;
  return { level: auto ? slowBayAction(level, touch) : null };
}

/** The hour of the bay's sky for a time-of-day setting; "live" follows the clock. */
export function bayHour(timeMode, now = new Date()) {
  const hours = { day: 10.5, golden: 17.4, dusk: 18.4, night: 22 };
  return hours[timeMode] ?? now.getHours() + now.getMinutes() / 60;
}

export const loadBayRide = () => import("./bayView.js");
export const loadBayWalk = () => import("./walk.js");
