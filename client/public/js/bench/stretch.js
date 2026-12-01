// One measured stretch of the performance bench: the rider rides for `settleMs` unmeasured (the camera comes
// round, what is ahead uploads), then every frame for `measureMs` is kept. A hidden page starts it over. Pure:
// frame times in.

export class Stretch {
  #settleMs;
  #measureMs;
  /** The first frame of the current try (ms), null before one. */
  #start = null;
  #last = null;
  #phase = "settling";
  #frameMs = [];
  #cpuMs = [];
  #gpuMs = [];
  #restarts = 0;

  /** @param {{settleMs: number, measureMs: number}} options */
  constructor({ settleMs, measureMs }) {
    this.#settleMs = settleMs;
    this.#measureMs = measureMs;
  }

  /**
   * A frame shown at `timeMs` whose drawing took `cpuMs` on the main thread.
   * @returns {"settling"|"measuring"|"done"}
   */
  frame(timeMs, cpuMs) {
    if (this.#phase === "done") return "done";
    const last = this.#last;
    this.#last = timeMs;
    this.#start ??= timeMs;
    const since = timeMs - this.#start;
    if (last !== null && since > this.#settleMs) {
      this.#frameMs.push(timeMs - last);
      this.#cpuMs.push(cpuMs);
    }
    if (since >= this.#settleMs + this.#measureMs) this.#phase = "done";
    else this.#phase = since >= this.#settleMs ? "measuring" : "settling";
    return this.#phase;
  }

  /** GPU times (ms) read back since the last frame; kept while measuring. */
  gpu(times) {
    if (this.#phase === "measuring") this.#gpuMs.push(...times);
  }

  /** The page was hidden: the stretch starts over at the next frame. */
  pause() {
    this.#start = null;
    this.#last = null;
    this.#phase = "settling";
    this.#frameMs = [];
    this.#cpuMs = [];
    this.#gpuMs = [];
    this.#restarts += 1;
  }

  /** @returns {{frameMs: number[], cpuMs: number[], gpuMs: number[], restarts: number}} */
  result() {
    return { frameMs: [...this.#frameMs], cpuMs: [...this.#cpuMs], gpuMs: [...this.#gpuMs], restarts: this.#restarts };
  }
}
