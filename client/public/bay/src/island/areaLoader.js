// The page's end of the worker that makes areas.
const inPage = () => new Worker(new URL('./areaWorker.js', import.meta.url), { type: 'module' });

export class AreaLoader {
  #makeWorker; #worker = null; #waiting = new Map(); #level;
  /** @param {{makeWorker?: () => Worker, detail?: number, veg?: number}} options detail and veg: the level's (core/quality.js) */
  constructor({ makeWorker = inPage, detail = 1, veg = 1 } = {}) { this.#makeWorker = makeWorker; this.#level = { detail, veg }; }

  /** @returns {Promise<object>} what makeArea (areaMaker.js) makes; the same promise for as long as the area is being made */
  load(id) {
    const there = this.#waiting.get(id); if (there) return there.promise;
    const entry = {}; entry.promise = new Promise((resolve, reject) => Object.assign(entry, { resolve, reject })); this.#waiting.set(id, entry);
    try { this.#open().postMessage({ id, ...this.#level }); } catch (error) { this.#fail(error.message); }
    return entry.promise;
  }

  #open() {
    if (this.#worker) return this.#worker;
    const worker = (this.#worker = this.#makeWorker());
    worker.onmessage = ({ data }) => { const entry = this.#waiting.get(data.id); this.#waiting.delete(data.id); if (data.error) entry?.reject(new Error(data.error)); else entry?.resolve(data); };
    worker.onerror = (event) => { event.preventDefault(); this.#fail(event.message || 'the worker did not start'); };
    return worker;
  }

  #fail(message) { const waiting = [...this.#waiting.values()]; this.dispose(); for (const { reject } of waiting) reject(new Error(message)); }

  /** Ends the worker. What was still being made is never answered. */
  dispose() { this.#waiting.clear(); this.#worker?.terminate(); this.#worker = null; }
}
