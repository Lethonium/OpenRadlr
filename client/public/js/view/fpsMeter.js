// The frame rate readout (View > Frame rate): frames per second over half a
// second and the longest frame in it (a hiccup), the last hitch and what the
// frame before it did (so a phone can tell why it stuttered), with the graphics level and the share of the resolution the 3D
// world is drawn at, so a slow device shows what it is doing. Pure: times in.

/** Frames are counted over this long (ms). */
const WINDOW_MS = 500;
/** A frame later than this (ms) is a gap (a hidden tab), not a slow frame; a freeze of a second or two still counts. */
const GAP_MS = 3000;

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

/** A frame longer than this (ms) is a hitch: the rate drops to single digits for it. */
const HITCH_MS = 100;
/** How long (ms) the last hitch stays in the readout. */
const HITCH_SHOWN_MS = 10_000;

/**
 * @typedef {{shaders: number, geometries: number, textures: number, resizes: number, rebuilding: boolean}} FrameWork
 *   running counts after a frame: shader programs, geometries and textures on the GPU, resolution changes; whether a
 *   staged rebuild of the world is under way
 */

/** Remembers the last hitch and the work of the frame that came before it. */
export class HitchLog {
  #hitchMs;
  #lastTime = null;
  #last = null;
  /** Tags of the work the previous frame did (it delays the next frame's start). */
  #previousWork = [];
  #hitch = null;

  /** @param {{hitchMs?: number}} [options] `hitchMs` a frame longer than this is a hitch (the readout's 100 ms by default) */
  constructor({ hitchMs = HITCH_MS } = {}) {
    this.#hitchMs = hitchMs;
  }

  /**
   * One frame: its start time and the work counters after drawing it.
   * @param {number} timeMs
   * @param {FrameWork} work
   * @returns {{ms: number, tags: string[]} | null} the hitch this frame ended (it started late), once
   */
  frame(timeMs, work) {
    const gap = this.#lastTime === null ? 0 : timeMs - this.#lastTime;
    let found = null;
    if (gap > this.#hitchMs && gap <= GAP_MS) {
      this.#hitch = { atMs: timeMs, ms: gap, tags: this.#previousWork.length ? this.#previousWork : ["?"] };
      found = { ms: Math.round(gap), tags: this.#hitch.tags };
    }
    this.#previousWork = this.#last ? workTags(this.#last, work) : [];
    this.#last = work;
    this.#lastTime = timeMs;
    return found;
  }

  /** The last hitch while it is recent: its length (ms) and causes ("?" for none known: a GC pause, the GPU). */
  latest(timeMs) {
    if (!this.#hitch || timeMs - this.#hitch.atMs > HITCH_SHOWN_MS) return null;
    return { ms: Math.round(this.#hitch.ms), tags: this.#hitch.tags };
  }
}

/** What changed between two frames' counters, as readout tags. */
function workTags(before, after) {
  const tags = [];
  if (after.resizes !== before.resizes) tags.push("resize");
  if (after.shaders > before.shaders) tags.push("shaders");
  if (after.geometries > before.geometries) tags.push("upload");
  if (after.textures > before.textures) tags.push("texture");
  if (after.rebuilding) tags.push("rebuild");
  return tags;
}

const LEVEL_NAMES = { low: "Low", medium: "Medium", high: "High", ultra: "Ultra" }; // i18n-ok (technical readout)

/**
 * The readout's text.
 * @param {{fps: number, worstMs: number, level: string | null, scale: number | null, hitch?: {ms: number, tags: string[]} | null, near?: number, memory?: {heapMb: number|null, glMb: number|null, canvasMb: number|null} | null}} reading
 *   `level` null for the 2D view, `hitch` the last one (`HitchLog.latest`), `near` the `?impostorNear=` factor (shown when not 1),
 *   `memory` the JS heap (Chrome only), the GPU's estimate (util/glMemory.js) and the 2D views' canvases, in MB
 */
export function fpsLine({ fps, worstMs, level, scale, hitch = null, near = 1, memory = null }) {
  const rate = `${Math.round(fps)} fps · max ${Math.round(worstMs)} ms`;
  const view = level ? `${LEVEL_NAMES[level] ?? level} · ${Math.round((scale ?? 1) * 100)}%${near !== 1 ? ` · near ×${near}` : ""}` : "2D";
  return `${rate} · ${view}${memoryText(memory)}${hitch ? ` · hitch ${hitch.ms} ms: ${hitch.tags.join("+")}` : ""}`;
}

/** " · mem JS 85 · GPU 120 · 2D 40 MB": the parts that are known and not zero, "" for none. */
function memoryText(memory) {
  if (!memory) return "";
  const parts = [["JS", memory.heapMb], ["GPU", memory.glMb], ["2D", memory.canvasMb]].filter(([, mb]) => mb > 0).map(([name, mb]) => `${name} ${Math.round(mb)}`);
  return parts.length ? ` · mem ${parts.join(" · ")} MB` : "";
}
