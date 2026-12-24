// One height everywhere: the areas held in full answer for themselves, the far grid for the rest, and beyond the island the sea is deep.
import { Heightfield } from '../core/heightfield.js';
import { areaAt, AREA_M, GRID } from './grid.js';
import { FAR_RES } from './heightFile.js';
import { SEA_BED } from './shape.js';
/** Where the far grid lies: a height field over the whole island. */
export const FAR = Object.freeze({ x: (GRID.x0 + GRID.x1) / 2, z: 0, half: 1.5 * AREA_M, res: FAR_RES });

export class IslandGround {
  #areas = new Map();
  /** @param {{far: Heightfield}} options */
  constructor({ far }) { this.far = far; }
  add(id, field) { this.#areas.set(id, field); }
  remove(id) { this.#areas.delete(id); }
  has(id) { return this.#areas.has(id); }
  heightAt(x, z) { const area = areaAt(x, z); return area ? (this.#areas.get(area.id) ?? this.far).heightAt(x, z) : SEA_BED; }
}
// Read across borders, so through heightAt here and not through one area's field.
for (const name of ['normalAt', 'slopeAt']) IslandGround.prototype[name] = Heightfield.prototype[name];
