// The page's end of the workers that make areas.
const inPage = () => new Worker(new URL('./areaWorker.js', import.meta.url), { type: 'module' });

export class AreaLoader {
  #makeWorker; #workers = []; #waiting = new Map(); #ahead = new Map(); #level; #helpers = 1;
  /** @param {{makeWorker?: () => Worker, detail?: number, veg?: number}} options detail and veg: the level's (core/quality.js) */
  constructor({ makeWorker = inPage, detail = 1, veg = 1 } = {}) { this.#makeWorker = makeWorker; this.#level = { detail, veg }; }

  /** How many workers there may be: two behind a loading screen, one on the way, where the picture needs the processor. */
  set helpers(n) { this.#helpers = n; this.#trim(); }

  /** @returns {Promise<object>} what makeArea (areaMaker.js) makes; the same promise for as long as the area is being made */
  load(id) {
    const early = this.#ahead.get(id); if (early) { this.#ahead.delete(id); return early; }
    const there = this.#waiting.get(id); if (there) return there.promise;
    const entry = {}; entry.promise = new Promise((resolve, reject) => Object.assign(entry, { resolve, reject })); this.#waiting.set(id, entry);
    try { entry.worker = this.#open(); entry.worker.postMessage({ id, ...this.#level }); } catch (error) { this.#fail(error.message); }
    return entry.promise;
  }
  /** Has an area made that will be asked for soon. It is kept until then: up to 150 MB. */
  ahead(id) { const made = this.load(id); this.#ahead.set(id, made); made.catch(() => { if (this.#ahead.get(id) === made) this.#ahead.delete(id); }); }

  /** The loading screen is over: one worker, and nothing is kept that nobody asked for. */
  calm() { this.#ahead.clear(); this.helpers = 1; }

  #jobs(worker) { let n = 0; for (const entry of this.#waiting.values()) if (entry.worker === worker) n++; return n; }
  #open() {
    const least = this.#workers.reduce((a, b) => (a && this.#jobs(a) <= this.#jobs(b) ? a : b), null);
    if (least && (this.#workers.length >= this.#helpers || !this.#jobs(least))) return least;
    const worker = this.#makeWorker(); this.#workers.push(worker);
    worker.onmessage = ({ data }) => { const entry = this.#waiting.get(data.id); this.#waiting.delete(data.id); if (data.error) entry?.reject(new Error(data.error)); else entry?.resolve(data); this.#trim(); };
    worker.onerror = (event) => { event.preventDefault(); this.#fail(event.message || 'the worker did not start'); };
    return worker;
  }
  #trim() { for (const worker of this.#workers.slice(this.#helpers)) if (!this.#jobs(worker)) { worker.terminate(); this.#workers.splice(this.#workers.indexOf(worker), 1); } }

  #fail(message) { const waiting = [...this.#waiting.values()]; this.dispose(); for (const { reject } of waiting) reject(new Error(message)); }

  /** Ends the workers. What was still being made is never answered. */
  dispose() { this.#waiting.clear(); this.#ahead.clear(); for (const worker of this.#workers) worker.terminate(); this.#workers = []; }
}
