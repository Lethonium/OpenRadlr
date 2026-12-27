// Work cut into small steps and done between frames, so that building an area does not hold up the picture.

/** Does such work in one go, for the loading screen. @param {number} ms after so long the page gets a moment */
export async function atOnce(steps, ms = 30) {
  for (let last = performance.now(); ;) { const { done, value } = steps.next(); if (done) return value; if (performance.now() - last > ms) { await new Promise((r) => setTimeout(r)); last = performance.now(); } }
}
/** ms a frame behind a loading screen, where no picture has to be smooth. */
export const HURRY_MS = 40;
export class Slices {
  #queue = []; #now;
  /** @param {{now?: () => number, budgetMs?: number}} options budgetMs: a frame's share; the step that passes it is the last */
  constructor({ now = () => performance.now(), budgetMs = 4 } = {}) { this.#now = now; this.budgetMs = budgetMs; }
  get busy() { return this.#queue.length > 0; }
  /** @param {Iterator} steps @returns {Promise<any>} what the work returns in the end */
  add(steps) { return new Promise((resolve, reject) => this.#queue.push({ steps, resolve, reject })); }
  /** Once per frame. */
  run() {
    if (!this.#queue.length) return; const end = this.#now() + this.budgetMs;
    while (this.#queue.length) {
      const { steps, resolve, reject } = this.#queue[0]; let step;
      try { step = steps.next(); } catch (error) { this.#queue.shift(); reject(error); continue; }
      if (step.done) { this.#queue.shift(); resolve(step.value); continue; }
      if (this.#now() >= end) return;
    }
  }
}
