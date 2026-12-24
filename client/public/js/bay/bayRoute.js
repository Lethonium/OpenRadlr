/**
 * The Bay: a small world with its own engine (public/bay/), ridden on its footpaths and explored on foot. Its files are
 * large, so they load only with the first ride or walk there.
 */

/** The route file's id (routes/bay.json). */
export const BAY_ROUTE_ID = "bay";

export const isBayRoute = (routeId) => routeId === BAY_ROUTE_ID;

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
