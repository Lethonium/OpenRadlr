/**
 * Holds a render loop at a frame rate of its own, whatever the display's refresh rate: N frames a second on any screen
 * at least that fast. The loop still runs on the browser's refresh callback (requestAnimationFrame), since a canvas
 * reaches the screen only at a refresh; each refresh draws once the next frame's time on a fixed schedule (every
 * 1000/N ms) has come. Where the refresh rate is no multiple of N (60 on 144 Hz, 120 on 180 Hz), the gaps between
 * frames alternate a little and the count per second stays N. Where it is one, or nearly (30 on a 59.94 Hz screen),
 * the schedule follows the drawn frames instead, so it never drifts against the refreshes and every gap stays even.
 */

/** The rider's choices for "Max frame rate": the display's own rate, or a limit. */
export const MAX_FPS_CHOICES = ["screen", "120", "60", "30"];
const LIMITS = { 120: 120, 60: 60, 30: 30 };

/**
 * The frame rate a loop is held at for the rider's choice; null leaves it at the display's own rate. Live Cinematic
 * holds at most 30.
 * @param {string | null} choice one of MAX_FPS_CHOICES (anything else counts as "screen")
 * @param {boolean} [cinematic]
 */
export function frameLimit(choice, cinematic = false) {
  const fps = LIMITS[choice] ?? null;
  return cinematic ? Math.min(fps ?? 30, 30) : fps;
}

/** How near a whole number of refreshes a frame's interval must be for the schedule to follow the refreshes. */
const MULTIPLE_TOLERANCE = 0.01;
/** How many of the last gaps between refreshes the refresh interval is measured from. */
const REFRESH_SAMPLES = 60;

export class FrameCap {
  /** When the last frame was due on the schedule (not when it was drawn), so late refreshes don't shift the pace. */
  #base = null;
  /** The time of the last refresh the loop asked about, the last gaps between them and their median (ms). */
  #lastCall = null;
  #gaps = [];
  #refresh = null;

  /** @param {number | null} fps null: every frame is drawn */
  constructor(fps) {
    this.limitTo(fps);
  }

  /** @param {number | null} fps the new limit, from the next frame on */
  limitTo(fps) {
    this.interval = fps ? 1000 / fps : 0;
    // A refresh that comes a little before the frame's time still draws it (refresh timestamps jitter), but never so
    // early that it would count as the frame before: at most a quarter of the interval (and half a refresh, below).
    this.slack = Math.min(4, this.interval / 4);
  }

  /** Whether the frame at `timeMs` should be drawn (and, if so, counts it as drawn). Asked at every refresh. */
  due(timeMs) {
    this.#measure(timeMs);
    const slack = this.#refresh === null ? this.slack : Math.min(this.slack, this.#refresh / 2);
    if (this.#base !== null && timeMs < this.#base + this.interval - slack) return false;
    const next = this.#base === null ? timeMs : this.#base + this.interval;
    // More than a frame behind (a hidden tab, a long frame): start again from now rather than catch up in a burst.
    this.#base = timeMs - next >= this.interval || this.#onMultiple() ? timeMs : next;
    return true;
  }

  /** The refresh interval: the average of the last gaps near their median, so a skipped refresh or a long frame doesn't move it. */
  #measure(timeMs) {
    const gap = this.#lastCall === null ? null : timeMs - this.#lastCall;
    this.#lastCall = timeMs;
    if (!(gap > 0) || gap > 100) return;
    this.#gaps.push(gap);
    if (this.#gaps.length > REFRESH_SAMPLES) this.#gaps.shift();
    const sorted = [...this.#gaps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    // Some browsers round the times to whole milliseconds (Safari): the average of the gaps near the median evens that
    // out, while the median keeps a skipped refresh or a long frame out of it.
    const near = sorted.filter((gap) => Math.abs(gap - median) < 1.5);
    this.#refresh = near.reduce((sum, gap) => sum + gap, 0) / near.length;
  }

  /** Whether a frame's interval is (within 1 %) a whole number of refreshes. */
  #onMultiple() {
    if (this.#refresh === null || this.interval === 0) return false;
    const refreshes = this.interval / this.#refresh;
    const whole = Math.round(refreshes);
    return whole >= 1 && Math.abs(refreshes - whole) <= refreshes * MULTIPLE_TOLERANCE;
  }
}
