/**
 * Holds a render loop at a frame rate of its own, whatever the display's refresh rate: N frames a second on any screen
 * at least that fast. The loop still runs on the browser's refresh callback (requestAnimationFrame), since a canvas
 * reaches the screen only at a refresh; each refresh draws once the next frame's time on a fixed schedule (every
 * 1000/N ms) has come. Where the refresh rate is no multiple of N (60 on 144 Hz, 120 on 180 Hz), the gaps between
 * frames alternate a little and the count per second stays N.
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

export class FrameCap {
  /** When the last frame was due on the schedule (not when it was drawn), so late refreshes don't shift the pace. */
  #base = null;

  /** @param {number | null} fps null: every frame is drawn */
  constructor(fps) {
    this.limitTo(fps);
  }

  /** @param {number | null} fps the new limit, from the next frame on */
  limitTo(fps) {
    this.interval = fps ? 1000 / fps : 0;
    // A refresh that comes a little before the frame's time still draws it (refresh timestamps jitter), but never so
    // early that it would count as the frame before: at most a quarter of the interval.
    this.slack = Math.min(4, this.interval / 4);
  }

  /** Whether the frame at `timeMs` should be drawn (and, if so, counts it as drawn). */
  due(timeMs) {
    if (this.#base !== null && timeMs < this.#base + this.interval - this.slack) return false;
    const next = this.#base === null ? timeMs : this.#base + this.interval;
    // More than a frame behind (a hidden tab, a long frame): start again from now rather than catch up in a burst.
    this.#base = timeMs - next >= this.interval ? timeMs : next;
    return true;
  }
}
