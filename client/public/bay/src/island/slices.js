// Work cut into small steps and done between frames, so that building an area does not hold up the picture.
export class Slices {
  #queue = []; #now; #budget;
  /** @param {{now?: () => number, budgetMs?: number}} options budgetMs: a frame's share; the step that passes it is the last */
  constructor({ now = () => performance.now(), budgetMs = 4 } = {}) { this.#now = now; this.#budget = budgetMs; }
  get busy() { return this.#queue.length > 0; }
  /** @param {Iterator} steps @returns {Promise<any>} what the work returns in the end */
  add(steps) { return new Promise((resolve, reject) => this.#queue.push({ steps, resolve, reject })); }
  /** Once per frame. */
  run() {
    if (!this.#queue.length) return; const end = this.#now() + this.#budget;
    while (this.#queue.length) {
      const { steps, resolve, reject } = this.#queue[0]; let step;
      try { step = steps.next(); } catch (error) { this.#queue.shift(); reject(error); continue; }
      if (step.done) { this.#queue.shift(); resolve(step.value); continue; }
      if (this.#now() >= end) return;
    }
  }
}
