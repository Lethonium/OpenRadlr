// Which areas are there in full: loads what comes near, has it built, and gives back what is left behind.
import { wantedAreas } from './grid.js';

/**
 * @typedef {{field: object, colliders?: object[], dispose: () => void}} Part a built area
 * @typedef {{part: Part | null, gone: boolean, done: Promise<void>}} Entry
 */
/** An area that could not be had is tried again after so many seconds, then after twice as many, and so on. */
export const RETRY_S = 5;

export class AreaHost {
  #o; #tries = new Map(); #areas = new Map(); #left = false;
  /**
   * @param {object} options
   * @param {{load: (id: string) => Promise<object>, dispose: () => void}} options.loader
   * @param {(id: string, data: object) => Iterator} options.build makes the area in small steps and returns its Part
   * @param {import('./slices.js').Slices} options.slices
   * @param {(things: object[]) => Iterator} options.sort gets what one bumps into ready for `colliders`, in small steps
   * @param {(id: string, on: boolean, part: Part) => (Promise<void> | void)} options.show settles when the change is done
   * @param {() => number} [options.now] seconds
   * @param {string[]} options.keep areas that are there from the start and stay
   */
  constructor(options) { this.#o = { now: () => performance.now() / 1000, ...options }; }

  get held() { return [...this.#o.keep, ...[...this.#areas].filter(([, entry]) => entry.part).map(([id]) => id)]; }
  get busy() { return this.#o.slices.busy || [...this.#areas.values()].some((entry) => !entry.part && !entry.failed); }

  /** Whether all that is wanted around a place is there or cannot be had, also if nobody has asked for it yet. */
  complete(x, z) { const { keep } = this.#o; return !this.busy && wantedAreas(x, z, 0, new Set([...keep, ...this.#areas.keys()])).every((id) => keep.includes(id) || this.#areas.has(id)); }

  /** How much of what is wanted around a place is there, 0 ... 1: for a loading screen. */
  share(x, z) {
    const wanted = wantedAreas(x, z, 0, new Set()).filter((id) => !this.#o.keep.includes(id)), done = (entry) => (!entry ? 0 : entry.part || entry.failed ? 1 : entry.made ? 0.7 : 0);
    return wanted.length ? wanted.reduce((sum, id) => sum + done(this.#areas.get(id)), 0) / wanted.length : 1;
  }

  /** Where the person is and where they are heading (compass, radians). */
  update(x, z, heading) {
    if (this.#left) return; const { keep } = this.#o, wanted = wantedAreas(x, z, heading, new Set([...keep, ...this.#areas.keys()]));
    for (const [id, entry] of this.#areas) if (!wanted.includes(id) || (entry.failed && entry.failed <= this.#o.now())) this.#drop(id, entry);
    for (const id of wanted) if (!this.#areas.has(id) && !keep.includes(id)) this.#fetch(id);
  }
  /** Once per frame: goes on building. */
  run() { this.#o.slices.run(); }
  /** Settles when the area is there, or cannot be had. */
  async settled(id) { await this.#areas.get(id)?.done; }

  /** Takes an area away and makes it anew. Settles when it is there again. */
  reload(id) { const entry = this.#areas.get(id); if (entry) this.#drop(id, entry); this.#fetch(id); return this.settled(id); }

  #fetch(id) {
    const { loader, build, sort, slices, ground, colliders, show } = this.#o, entry = { part: null, made: false, gone: false, failed: 0 }; this.#areas.set(id, entry);
    entry.done = (async () => {
      const data = await loader.load(id); if (entry.gone) return; entry.made = true;
      const [part, things] = await slices.add((function* () { const built = yield* build(id, data); return [built, yield* sort(built.colliders ?? [])]; })()); if (entry.gone) { part.dispose(); return; }
      entry.part = part; this.#tries.delete(id); ground.add(id, part.field); colliders.addAll(id, things); await show(id, true, part);
    })().catch((error) => { const n = this.#tries.get(id) ?? 0; this.#tries.set(id, n + 1); entry.failed = this.#o.now() + RETRY_S * 2 ** Math.min(n, 5); console.warn(`area ${id}: ${error.message}`); }); // stays noted until the time to try again
  }

  async #drop(id, entry) {
    this.#areas.delete(id); entry.gone = true; const { part } = entry; if (!part) return;
    const { ground, colliders, show } = this.#o; const hidden = show(id, false, part); ground.remove(id); colliders.removeAll(id); await hidden; if (!this.#left) part.dispose();
  }

  dispose() { this.#left = true; for (const entry of this.#areas.values()) { entry.gone = true; entry.part?.dispose(); } this.#areas.clear(); this.#o.loader.dispose(); }
}
