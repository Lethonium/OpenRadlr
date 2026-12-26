/**
 * The Bay's island: a small world with its own engine (public/bay/), ridden on and explored on foot. Its files are
 * large, so they load only with the first ride or walk there.
 */

/** The Bay (routes/bay.json); a walk begins there too. */
export const BAY_ROUTE_ID = "bay";

/** All routes on the island; each has its way in ways.js. */
const ISLAND_ROUTES = new Set([BAY_ROUTE_ID, "the-climb", "over-the-bridge", "forest-round", "the-headlands", "beach-round", "island-hopping"]);

export const isBayRoute = (routeId) => ISLAND_ROUTES.has(routeId);

/** The bay's level for one of ours; a touch device gets the drawing made for phones and tablets ("mobile"). */
export function bayQuality(level, touch) {
  if (touch) return "mobile";
  if (level === "cinematic") return "ultra";
  return ["mobile", "low", "medium", "high", "ultra"].includes(level) ? level : "high";
}

/** The hour of the bay's sky for a time-of-day setting; "live" follows the clock. */
export function bayHour(timeMode, now = new Date()) {
  const hours = { day: 10.5, golden: 17.4, dusk: 18.4, night: 22 };
  return hours[timeMode] ?? now.getHours() + now.getMinutes() / 60;
}

export const loadBayRide = () => import("./bayView.js");
export const loadBayWalk = () => import("./walk.js");
