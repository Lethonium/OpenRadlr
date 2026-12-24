/**
 * Holds a render loop at a frame rate below the display's (60 fps on a 180 Hz monitor, live Cinematic's 30 fps on a
 * 60 Hz screen): an even pace instead of frames jumping between one and two vsyncs, and no frames nobody needs.
 */

/** The rider's choices for "Max frame rate": the display's own rate, or a limit. */
export const MAX_FPS_CHOICES = ["screen", "60", "30"];

/**
 * The frame rate a loop is held at for the rider's choice; null leaves it at the display's own rate. Live Cinematic
 * holds at most 30.
 * @param {string | null} choice one of MAX_FPS_CHOICES (anything else counts as "screen")
 * @param {boolean} [cinematic]
 */
export function frameLimit(choice, cinematic = false) {
  const fps = choice === "60" ? 60 : choice === "30" ? 30 : null;
  return cinematic ? Math.min(fps ?? 30, 30) : fps;
}

export class FrameCap {
  /** @param {number | null} fps null: every frame is drawn */
  constructor(fps) {
    this.last = null;
    this.limitTo(fps);
  }

  /** @param {number | null} fps the new limit, from the next frame on */
  limitTo(fps) {
    // 4 ms short of the interval: a vsync that comes a little early still counts, so 60 Hz draws every second one.
    this.interval = fps ? 1000 / fps - 4 : 0;
  }

  /** Whether the frame at `timeMs` should be drawn (and, if so, counts it as drawn). */
  due(timeMs) {
    if (this.last !== null && timeMs - this.last < this.interval) return false;
    this.last = timeMs;
    return true;
  }
}
