/**
 * The graphics level a device starts on, and the steps down when its rides
 * run slowly. Pure: the browser signals and frame times come in as arguments.
 * Ultra is never picked automatically.
 */

/** A frame time (ms) above which the first ride steps down one level. */
const SLOW_MS = 40;
/** A frame time (ms) at the lowest level above which the device is sent to 2D. */
const UNUSABLE_MS = 70;
/**
 * Under a frame rate limit, a gap this many times the limit's interval is still the limit's own: where it doesn't
 * divide the refresh rate (30 on 48 or 74.97 Hz), the gaps alternate up to a refresh longer than the interval
 * (41.7 ms at most). Below 1.5: at 30 fps that would be 50 ms, the gap of a device that reaches only 20 fps.
 */
const LIMIT_SLACK = 1.4;
const LEVELS = Object.freeze(["low", "medium", "high", "ultra"]);

/**
 * @typedef {{webgl2: boolean, deviceMemory?: number, saveData?: boolean, coarsePointer?: boolean}} DeviceSignals
 */

/**
 * The level for a device by what the browser tells about it.
 * @param {DeviceSignals} signals `deviceMemory` is `navigator.deviceMemory` (missing starts at Medium)
 * @returns {"2d"|"low"|"medium"|"high"}
 */
export function chooseQuality({ webgl2, deviceMemory, saveData, coarsePointer }) {
  if (!webgl2) return "2d";
  if (saveData || coarsePointer || deviceMemory <= 4) return "low";
  return deviceMemory >= 8 ? "high" : "medium";
}

/**
 * Whether the start menu draws the 3D island behind it: on every device that rides in 3D above Low. A stored Low
 * (chosen, or stepped down to by the automatic level) shows the flat map: the island stutters there and its world
 * would share the memory the ride's needs. It also stays off without WebGL 2, when saving data, when the rider rides
 * in the 2D view, and on a first visit from a device that would start at Low (a phone).
 * @param {string|null} level the stored graphics level, null on a first visit
 * @param {DeviceSignals} signals
 * @param {string|null} [view] the stored view, "2d" or "3d"
 */
export function menuUses3d(level, signals, view = null) {
  if (!signals.webgl2 || signals.saveData || isView2d(view)) return false;
  if (level === "low") return false;
  return level !== null || chooseQuality(signals) !== "low";
}

/**
 * Whether the ride takes over the menu's island instead of building its own world: only at the ride's own level and
 * where two worlds' worth of memory is no risk (more than 4 GB, or a browser that hides it on a device at High or
 * Ultra). Everywhere else the island is dropped before the ride's world is built.
 * @param {{viewLevel: string|null|undefined, rideLevel: string|null, deviceMemory?: number}} options
 */
export function canTakeOverMenuWorld({ viewLevel, rideLevel, deviceMemory }) {
  if (!viewLevel || viewLevel !== rideLevel) return false;
  if (deviceMemory === undefined || deviceMemory === null) return rideLevel === "high" || rideLevel === "ultra";
  return deviceMemory > 4;
}

/**
 * The level after the app stopped during a ride or a load (most likely out of memory): one level down on the
 * automatic level, "2d" (the map) after a crash at Low, picked or not, and null to keep it (no crash, a level the
 * rider picked, or a crash while riding in 2D, which the 3D level did not cause).
 * @param {{marker: boolean, level: string, auto: boolean, view?: string|null}} options the stored view as `view`
 * @returns {string|null}
 */
export function crashStepDown({ marker, level, auto, view = null }) {
  if (!marker || isView2d(view)) return null;
  const index = LEVELS.indexOf(level);
  // Nothing is lower than Low: the next ride goes to the 2D map, or it would crash again on every join.
  if (index <= 0) return "2d";
  return auto ? LEVELS[index - 1] : null;
}

/**
 * Whether a stored view draws no 3D world: the 2D views (the map, the side view; "2d" before the side view existed)
 * and the Video view (#174).
 */
export function isView2d(view) {
  return view === "2d" || view === "map" || view === "side" || view === "video";
}

/** The lowest share of its pixels a slow ride draws before it goes to the map. */
export const PIXEL_SHARE_FLOOR = 0.5;
const PIXEL_SHARE_STEP = 0.15;

/**
 * The next, lower share of pixels for a ride whose frames are slow, or null at the floor.
 * @param {number} share
 * @param {number} [floor]
 */
export function nextPixelShare(share, floor = PIXEL_SHARE_FLOOR) {
  if (share <= floor + 1e-9) return null;
  return Math.max(floor, Math.round((share - PIXEL_SHARE_STEP) * 100) / 100);
}

/**
 * The level after a first ride: the median frame time above 40 ms steps down
 * one level; at low, above 70 ms it is 2D. Under a frame rate limit, gaps the
 * limit makes itself never count as slow.
 * @param {string} level
 * @param {readonly number[]} frameMs
 * @param {number | null} [limit] the frame rate the loop is held at, null for none
 * @returns {string}
 */
export function adjustQuality(level, frameMs, limit = null) {
  if (frameMs.length === 0) return level;
  const sorted = [...frameMs].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const limitMs = limit ? (1000 / limit) * LIMIT_SLACK : 0;
  if (level === "low") return median > Math.max(UNUSABLE_MS, limitMs) ? "2d" : level;
  if (median <= Math.max(SLOW_MS, limitMs)) return level;
  const index = LEVELS.indexOf(level);
  return index > 0 ? LEVELS[index - 1] : level;
}

/**
 * What the first run stores, or null when a quality is stored already (a stored
 * choice is never overwritten). A stored view is kept too.
 * @param {string|null} storedQuality
 * @param {DeviceSignals} signals
 * @param {string|null} storedView
 * @returns {{quality: string, auto: boolean, view: "map"|null, notice: boolean}|null}
 */
export function firstRunQuality(storedQuality, signals, storedView) {
  if (storedQuality) return null;
  const pick = chooseQuality(signals);
  if (pick === "2d") return { quality: "low", auto: false, view: storedView ? null : "map", notice: !storedView };
  return { quality: pick, auto: true, view: null, notice: false };
}

/**
 * Watches the frame times of an automatically picked level during rides and
 * asks for one level down whenever a window of `frames` frames runs slowly
 * (`adjustQuality`), as often as needed. Long stalls of a visible page count;
 * the time a page spends hidden does not (`pause` drops the frame baseline).
 * After a step the probe waits `cooldownS` seconds for the new level to settle
 * (its world is rebuilt) before it measures again.
 */
export class QualityProbe {
  #frames;
  #cooldownS;
  #last = null;
  #samples = [];
  #quietUntil = -Infinity;

  /** @param {{frames?: number, cooldownS?: number}} [options] */
  constructor({ frames = 90, cooldownS = 20 } = {}) {
    this.#frames = frames;
    this.#cooldownS = cooldownS;
  }

  /**
   * A frame shown at `time` (seconds) on `level`, with the loop held at `limit` fps (null for none).
   * @returns {string | null} the level to switch to ("2d" for the 2D view), or null to stay
   */
  frame(time, level, limit = null) {
    const last = this.#last;
    this.#last = time;
    if (last === null || last < this.#quietUntil) return null;
    this.#samples.push((time - last) * 1000);
    if (this.#samples.length < this.#frames) return null;
    const next = adjustQuality(level, this.#samples, limit);
    this.#samples = [];
    if (next === level) return null;
    this.#quietUntil = time + this.#cooldownS;
    return next;
  }

  /**
   * The 3D view has just appeared (its world compiles its shaders and settles for a few seconds): frames until
   * `seconds` from `time` are not judged, or a fast device would be stepped down by its first frames.
   */
  settle(time, seconds) {
    this.#quietUntil = Math.max(this.#quietUntil, time + seconds);
    this.#samples = [];
  }

  /** The page was hidden or shown again: the next frame starts a new gap. */
  pause() {
    this.#last = null;
  }

  /** A new ride, the 2D view or leaving the ride: drops the partial window too. */
  reset() {
    this.#last = null;
    this.#samples = [];
  }
}

/**
 * The graphics level the next ride's 3D world starts at (the start menu builds it ahead): the stored level, or on a
 * first visit the one the ride will pick for the device; null when the ride is in 2D.
 * @param {string|null} storedQuality
 * @param {string|null} storedView
 * @param {DeviceSignals} signals
 * @returns {string|null}
 */
export function rideStartLevel(storedQuality, storedView, signals) {
  if (isView2d(storedView)) return null;
  if (storedQuality) return LEVELS.includes(storedQuality) ? storedQuality : "high";
  const pick = firstRunQuality(null, signals, null);
  return pick && !pick.view ? pick.quality : null;
}

/**
 * What a ride does when the probe finds its frames slow: draw fewer pixels while above the floor (no rebuild, so no
 * stall and no second world), else go to the map for the rest of the ride and start the next one a level lower
 * ("2d" from Low: the map from then on).
 * @param {{level: string, share: number}} options
 * @returns {{share: number} | {map: true, nextLevel: string}}
 */
export function slowFrameAction({ level, share }) {
  const next = nextPixelShare(share);
  if (next !== null) return { share: next };
  const index = LEVELS.indexOf(level);
  return { map: true, nextLevel: index > 0 ? LEVELS[index - 1] : "2d" };
}
