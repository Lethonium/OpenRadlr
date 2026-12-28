// The performance log (View > Frame rate > Save log): what the device is and
// how the ride ran, as plain text lines to download and hand on. A sample every
// half second (rate, longest frame, level, resolution, pixel share, draw calls),
// every hitch with its cause, and events such as a level change. Pure: times come in.

/** Lines kept; a longer ride drops the oldest (about two and a half hours of samples). */
const MAX_LINES = 20_000;

const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

export class PerfLog {
  #startMs;
  #header;
  #maxLines;
  #lines = [];
  #dropped = 0;

  /**
   * @param {{startMs: number, header: Record<string, string | number | string[] | null | undefined>, maxLines?: number}} options
   *   `startMs` when the ride began (lines are timed from it), `header` what the device and setup are
   */
  constructor({ startMs, header, maxLines = MAX_LINES }) {
    this.#startMs = startMs;
    this.#header = header;
    this.#maxLines = maxLines;
  }

  /**
   * A half second's reading.
   * @param {number} timeMs
   * @param {{fps: number, worstMs: number, level: string | null, scale: number | null, share?: number | null, calls: number | null, triangles: number | null, heapMb?: number | null, glMb?: number | null, canvasMb?: number | null}} reading
   *   `level` null for the 2D view; `share` the share of its level's pixels the view draws (the menu's island, the
   *   quality probe's step down), left out at all of them: `scale` (the resolution governor's) doesn't show it;
   *   `heapMb` the page's JavaScript heap where the browser tells it; `glMb` the GPU's estimate (util/glMemory.js);
   *   `canvasMb` the 2D views' canvases
   */
  sample(timeMs, { fps, worstMs, level, scale, share = null, calls, triangles, heapMb = null, glMb = null, canvasMb = null }) {
    const parts = [`${Math.round(fps)} fps`, `max ${Math.round(worstMs)} ms`];
    if (level) {
      parts.push(level, `${Math.round((scale ?? 1) * 100)}%`);
      if (share !== null && share < 1) parts.push(`share ${Math.round(share * 100)}%`);
      if (calls !== null && calls !== undefined) parts.push(`${calls} calls`);
      if (triangles !== null && triangles !== undefined) parts.push(`${Math.round(triangles / 1000)}k tris`);
    } else parts.push("2D");
    if (heapMb !== null && heapMb !== undefined) parts.push(`heap ${Math.round(heapMb)} MB`);
    if (glMb) parts.push(`gpu ${Math.round(glMb)} MB`);
    if (canvasMb) parts.push(`2d ${Math.round(canvasMb)} MB`);
    this.#add(timeMs, parts.join("  "));
  }

  /** A hitch and what the frame before it did (`HitchLog.frame`). */
  hitch(timeMs, { ms, tags }) {
    this.#add(timeMs, `HITCH ${Math.round(ms)} ms: ${tags.join("+")}`);
  }

  /** Something that happened (a level, view or season change). */
  event(timeMs, text) {
    this.#add(timeMs, text);
  }

  /** The whole log as text: the header, then the lines. */
  text() {
    const head = ["OpenRadlr performance log"]; // i18n-ok (a technical file for developers)
    for (const [key, value] of Object.entries(this.#header)) {
      if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) continue;
      head.push(`${key}: ${Array.isArray(value) ? value.join(",") : value}`);
    }
    if (this.#dropped) head.push(`(${this.#dropped} older lines dropped)`); // i18n-ok (a technical file for developers)
    return [...head, "", ...this.#lines].join("\n");
  }

  #add(timeMs, text) {
    this.#lines.push(`${seconds(timeMs - this.#startMs)}  ${text}`);
    if (this.#lines.length > this.#maxLines) {
      this.#lines.shift();
      this.#dropped += 1;
    }
  }
}
