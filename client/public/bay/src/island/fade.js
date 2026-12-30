// Which share of an area is shown near and which from afar. The two forms change over while they lie in the same place.
export class Fade {
  #areas = new Map(); #seconds; #onChange;
  /** @param {{seconds?: number, onChange?: (id: string, near: number) => void}} options near: 0 only from afar ... 1 only near */
  constructor({ seconds = 0.8, onChange = () => {} } = {}) { this.#seconds = seconds; this.#onChange = onChange; }
  near(id) { return this.#areas.get(id)?.near ?? 0; }
  /** Settles when the change is through. Turned round on the way it goes back from where it is. */
  show(id, on) { const was = this.#areas.get(id); was?.done(); return new Promise((done) => this.#areas.set(id, { near: was?.near ?? 0, to: on ? 1 : 0, done, still: false })); }
  step(dt) {
    for (const [id, area] of this.#areas) {
      if (area.still) continue; const d = dt / this.#seconds; area.near = area.to ? Math.min(1, area.near + d) : Math.max(0, area.near - d); this.#onChange(id, area.near);
      if (area.near !== area.to) continue; area.still = true; if (!area.to) this.#areas.delete(id); area.done();
    }
  }
}
