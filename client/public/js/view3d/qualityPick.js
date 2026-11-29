/**
 * The graphics level a device starts on, and the steps down when its rides
 * run slowly. Pure: the browser signals and frame times come in as arguments.
 * Ultra is never picked automatically.
 */

/** A frame time (ms) above which the first ride steps down one level. */
const SLOW_MS = 40;
/** A frame time (ms) at the lowest level above which the device is sent to 2D. */
const UNUSABLE_MS = 70;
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
 * Whether the start menu draws the 3D island behind it: by default, on every device that rides in 3D. The island is
 * always drawn at Low, so a stored Low shows it too (chosen, or stepped down to by the automatic level). It stays off
 * without WebGL 2, when saving data, when the rider rides in the 2D view, and on a first visit from a device that
 * would start at Low (a phone), which has not shown yet that it draws 3D smoothly.
 * @param {string|null} level the stored graphics level, null on a first visit
 * @param {DeviceSignals} signals
 * @param {string|null} [view] the stored view, "2d" or "3d"
 */
export function menuUses3d(level, signals, view = null) {
  if (!signals.webgl2 || signals.saveData || view === "2d") return false;
  return level !== null || chooseQuality(signals) !== "low";
}

/**
 * The level after a first ride: the median frame time above 40 ms steps down
 * one level; at low, above 70 ms it is 2D.
 * @param {string} level
 * @param {readonly number[]} frameMs
 * @returns {string}
 */
export function adjustQuality(level, frameMs) {
  if (frameMs.length === 0) return level;
  const sorted = [...frameMs].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (level === "low") return median > UNUSABLE_MS ? "2d" : level;
  if (median <= SLOW_MS) return level;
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
   * A frame shown at `time` (seconds) on `level`.
   * @returns {string | null} the level to switch to ("2d" for the 2D view), or null to stay
   */
  frame(time, level) {
    const last = this.#last;
    this.#last = time;
    if (last === null || last < this.#quietUntil) return null;
    this.#samples.push((time - last) * 1000);
    if (this.#samples.length < this.#frames) return null;
    const next = adjustQuality(level, this.#samples);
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
  if (storedView === "2d") return null;
  if (storedQuality) return LEVELS.includes(storedQuality) ? storedQuality : "high";
  const pick = firstRunQuality(null, signals, null);
  return pick && !pick.view ? pick.quality : null;
}
