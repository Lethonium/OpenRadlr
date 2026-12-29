/**
 * The Bay's island: a small world with its own engine (public/bay/), ridden on and explored on foot. Its files are
 * large, so they load only with the first ride or walk there.
 */

/** The Bay (routes/bay.json); a walk begins there too. */
export const BAY_ROUTE_ID = "bay";

/** The routes on the map "bay-island"; each has its way in ways.js. A list, because much is decided before a route's file is there. */
const ISLAND_ROUTES = new Set([BAY_ROUTE_ID, "the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping"]);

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

/** The next lower level there, or null where none would help: at Medium, and on a touch screen, whose drawing is the same at every level. */
const lowerLevel = (level, touch) => (touch ? null : ({ ultra: "high", high: "medium" }[level] ?? null));

/** What a slow ride on the islands leads to: a lower level for the next one where that helps, else the map ("map"). */
export const slowBayAction = (level, touch) => lowerLevel(level, touch) ?? "map";

/**
 * The view a ride on the islands is in when `mode` is asked for: they have no side view and no recording.
 * @param {string} mode a view (viewMode.js)
 * @param {{tooHeavy: boolean}} options tooHeavy: their 3D world was too much for this device before
 */
export const bayViewMode = (mode, { tooHeavy }) => (mode === "3d" && !tooHeavy ? "3d" : "map");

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
 * What a crash during a ride there (most likely out of memory) leads to: a lower level where one is picked automatically
 * and helps, the map where none is left, else only a word about it.
 * @param {{crashed: boolean, level: string, auto: boolean, touch: boolean, flat: boolean}} ride flat: it was on the map
 * @returns {{level?: string, map?: true} | null} null: nothing to do
 */
export function bayCrashAction({ crashed, level, auto, touch, flat }) {
  if (!crashed || flat) return null;
  const lower = lowerLevel(level, touch);
  if (!lower) return { map: true };
  return auto ? { level: lower } : {};
}

/** The hour of the bay's sky for a time-of-day setting; "live" follows the clock. */
export function bayHour(timeMode, now = new Date()) {
  const hours = { day: 10.5, golden: 17.4, dusk: 18.4, night: 22 };
  return hours[timeMode] ?? now.getHours() + now.getMinutes() / 60;
}

export const loadBayRide = () => import("./bayView.js");
/** The islands as pictures, for the 2D map: none of the engine. */
export const loadBayMap = () => import("./aboveTiles.js");
export const loadBayWalk = () => import("./walk.js");
