// The GPU's time per frame for the performance bench, where the browser offers it
// (EXT_disjoint_timer_query_webgl2: many Android GPUs, rarely desktop browsers). A query wraps each frame;
// its result comes back a few frames later. The WebGL 2 context is passed in.

const EXTENSION = "EXT_disjoint_timer_query_webgl2";

export class GpuTimer {
  #gl;
  #ext;
  /** The query of the frame being timed, null between frames. */
  #active = null;
  /** Ended queries, oldest first, whose results are not read yet. */
  #pending = [];

  /** @param {WebGL2RenderingContext} gl */
  constructor(gl) {
    this.#gl = gl;
    this.#ext = gl?.getExtension?.(EXTENSION) ?? null;
  }

  /** Whether this browser and GPU can time frames. */
  get available() {
    return this.#ext !== null;
  }

  /** A frame starts drawing (ignored while one is being timed: queries do not nest). */
  begin() {
    if (!this.#ext || this.#active) return;
    this.#active = this.#gl.createQuery();
    this.#gl.beginQuery(this.#ext.TIME_ELAPSED_EXT, this.#active);
  }

  /** The frame has been drawn. */
  end() {
    if (!this.#active) return;
    this.#gl.endQuery(this.#ext.TIME_ELAPSED_EXT);
    this.#pending.push(this.#active);
    this.#active = null;
  }

  /**
   * The GPU times (ms) of the frames finished since the last poll, oldest first; a frame still on the GPU holds
   * back the ones after it. When the GPU was disjoint (its clock reset, the device throttled) the finished ones are
   * thrown away: their times mean nothing.
   * @returns {number[]}
   */
  poll() {
    const gl = this.#gl;
    const done = [];
    while (this.#pending.length && gl.getQueryParameter(this.#pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      done.push(this.#pending.shift());
    }
    if (done.length === 0) return [];
    const disjoint = Boolean(gl.getParameter(this.#ext.GPU_DISJOINT_EXT));
    const times = disjoint ? [] : done.map((query) => gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
    for (const query of done) gl.deleteQuery(query);
    return times;
  }

  /** Drops the frames not read yet (a new stretch begins). */
  reset() {
    for (const query of this.#pending) this.#gl.deleteQuery(query);
    this.#pending = [];
  }
}
