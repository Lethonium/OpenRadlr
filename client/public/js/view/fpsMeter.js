// The frame rate readout (View > Frame rate): frames per second over half a
// second and the longest frame in it (a hiccup), with the graphics level and the share of the resolution the 3D
// world is drawn at, so a slow device shows what it is doing. Pure: times in.

/** Frames are counted over this long (ms). */
const WINDOW_MS = 500;
/** A frame later than this (ms) is a gap (a hidden tab), not a slow frame. */
const GAP_MS = 1000;

export class FpsMeter {
  #start = null;
  #last = null;
  #frames = 0;
  #worst = 0;

  /**
   * One frame at `timeMs`.
   * @param {number} timeMs
   * @returns {{fps: number, worstMs: number} | null} the frames per second and the longest frame when a window ends
   */
  frame(timeMs) {
    if (this.#last === null || timeMs - this.#last > GAP_MS) {
      this.#start = timeMs;
      this.#last = timeMs;
      this.#frames = 0;
      this.#worst = 0;
      return null;
    }
    this.#worst = Math.max(this.#worst, timeMs - this.#last);
    this.#last = timeMs;
    this.#frames += 1;
    const elapsed = timeMs - this.#start;
    if (elapsed < WINDOW_MS) return null;
    const reading = { fps: (this.#frames * 1000) / elapsed, worstMs: this.#worst };
    this.#start = timeMs;
    this.#frames = 0;
    this.#worst = 0;
    return reading;
  }
}

const LEVEL_NAMES = { low: "Low", medium: "Medium", high: "High", ultra: "Ultra" }; // i18n-ok (technical readout)

/**
 * The readout's text.
 * @param {{fps: number, worstMs: number, level: string | null, scale: number | null}} reading `level` null for the 2D view
 */
export function fpsLine({ fps, worstMs, level, scale }) {
  const rate = `${Math.round(fps)} fps · max ${Math.round(worstMs)} ms`;
  if (!level) return `${rate} · 2D`;
  return `${rate} · ${LEVEL_NAMES[level] ?? level} · ${Math.round((scale ?? 1) * 100)}%`;
}
