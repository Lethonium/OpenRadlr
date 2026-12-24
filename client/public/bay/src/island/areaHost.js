// Which areas are there in full: loads what comes near, has it built, and gives back what is left behind.
import { wantedAreas } from './grid.js';

/**
 * @typedef {{field: object, colliders?: object[], dispose: () => void}} Part a built area
 * @typedef {{part: Part | null, gone: boolean, done: Promise<void>}} Entry
 */
export class AreaHost {
  #o; #areas = new Map(); #left = false;
  /**
   * @param {object} options
   * @param {{load: (id: string) => Promise<object>, dispose: () => void}} options.loader
   * @param {(id: string, data: object) => Iterator} options.build makes the area in small steps and returns its Part
   * @param {import('./slices.js').Slices} options.slices
   * @param {(id: string, on: boolean, part: Part) => (Promise<void> | void)} options.show settles when the change is done
   * @param {string[]} options.keep areas that are there from the start and stay
   */
  constructor(options) { this.#o = options; }

  get held() { return [...this.#o.keep, ...[...this.#areas].filter(([, entry]) => entry.part).map(([id]) => id)]; }
  get busy() { return this.#o.slices.busy || [...this.#areas.values()].some((entry) => !entry.part && !entry.failed); }

  /** Whether all that is wanted around a place is there or cannot be had, also if nobody has asked for it yet. */
  complete(x, z) { const { keep } = this.#o; return !this.busy && wantedAreas(x, z, 0, new Set([...keep, ...this.#areas.keys()])).every((id) => keep.includes(id) || this.#areas.has(id)); }

  /** Where the person is and where they are heading (compass, radians). */
  update(x, z, heading) {
    if (this.#left) return; const { keep } = this.#o, wanted = wantedAreas(x, z, heading, new Set([...keep, ...this.#areas.keys()]));
    for (const [id, entry] of this.#areas) if (!wanted.includes(id)) this.#drop(id, entry);
    for (const id of wanted) if (!this.#areas.has(id) && !keep.includes(id)) this.#fetch(id);
  }
  /** Once per frame: goes on building. */
  run() { this.#o.slices.run(); }
  /** Settles when the area is there, or cannot be had. */
  async settled(id) { await this.#areas.get(id)?.done; }

  /** Takes an area away and makes it anew. Settles when it is there again. */
  reload(id) { const entry = this.#areas.get(id); if (entry) this.#drop(id, entry); this.#fetch(id); return this.settled(id); }

  #fetch(id) {
    const { loader, build, slices, ground, colliders, show } = this.#o, entry = { part: null, gone: false, failed: false }; this.#areas.set(id, entry);
    entry.done = (async () => {
      const data = await loader.load(id); if (entry.gone) return;
      const part = await slices.add(build(id, data)); if (entry.gone) { part.dispose(); return; }
      entry.part = part; ground.add(id, part.field); colliders.addAll(id, part.colliders ?? []); await show(id, true, part);
    })().catch((error) => { entry.failed = true; console.warn(`area ${id}: ${error.message}`); }); // stays noted, so it is asked for again only when wanted anew
  }

  async #drop(id, entry) {
    this.#areas.delete(id); entry.gone = true; const { part } = entry; if (!part) return;
    const { ground, colliders, show } = this.#o; const hidden = show(id, false, part); ground.remove(id); colliders.removeAll(id); await hidden; if (!this.#left) part.dispose();
  }

  dispose() { this.#left = true; for (const entry of this.#areas.values()) { entry.gone = true; entry.part?.dispose(); } this.#areas.clear(); this.#o.loader.dispose(); }
}
