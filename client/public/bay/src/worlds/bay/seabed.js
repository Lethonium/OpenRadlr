// What the sea bed is like at a place, in the bay and around all other islands: the seagrass and what is fixed to the bed ask here.
import { smoothstep } from '../../core/noise.js';
import { shoreDist } from '../../island/coast.js';
import { areaAt, HALF } from '../../island/grid.js';
import { LAYOUTS } from '../../island/layouts.js';
import { plainGrass } from '../../island/seaMap.js';
export const GRASS_M = 2; // the seagrass is drawn in squares of this size
const inBay = (x, z) => Math.abs(x) <= HALF && Math.abs(z) <= HALF;

export class Seabed {
  /** @param {import('../../island/ground.js').IslandGround} ground @param {object} bay the bay's layout */
  constructor(ground, bay) { this.ground = ground; this.bay = bay; }
  /** Whether the ground there is as fine as what stands on it needs it to be. */
  held(x, z) { const area = areaAt(x, z); return !!area && this.ground.has(area.id); }
  heightAt(x, z) { return this.ground.heightAt(x, z); }
  normalAt(x, z, out, e) { return this.ground.normalAt(x, z, out, e); }
  /** Whether the bay's own life, which was sown once for all, is there. */
  own(x, z) { return (x > -250 && x < 460 && z > -335 && z < 405) || (x > 393 && x < 529 && z > -229 && z < -3) || (x > 503 && x < 617 && z > 35 && z < 151); }
  /** Metres from the shore, above 0 in the water. */
  off(x, z) { return -shoreDist(x, z); }
  /** 0...1 how much the bed is sand or pebbles. */
  sandy(x, z, y) { return inBay(x, z) ? Math.max(this.bay.sandy(x, z), this.bay.pebbly(x, z)) : (LAYOUTS[areaAt(x, z)?.id]?.sandy(x, z, y) ?? 0); }
  /** 0...1 how close the seagrass stands. */
  grass(x, z) {
    const y = this.ground.heightAt(x, z); if (y > -1.7 || y < -15.5) return 0; const deep = smoothstep(-1.7, -2.6, y) * smoothstep(-15.5, -13, y);
    if (!inBay(x, z)) return smoothstep(0.12, 0.5, plainGrass(x, z, y)) * (LAYOUTS[areaAt(x, z)?.id]?.green?.(x, z, y) ?? 1) * deep;
    const { WRECK: w, CAVE: c } = this.bay, g = this.bay.seagrass(x, z); if (g < 0.05 || (x > 396 && this.ground.slopeAt(x, z, 1.2) > 0.65)) return 0;
    return g * deep * smoothstep(2.4, 4.5, Math.hypot(x - w.x, (z - w.z))) * smoothstep(c.r, c.r + 4, Math.hypot(x - c.x, z - c.z));
  }
}

/** Remembers the squares around a place that moves: n x n of them, each in the way of the one n squares further on. */
export class SquareRing {
  #n; #ask; #i; #j; #density; #y;
  /** @param {(i: number, j: number) => ({density: number, y: number} | null)} ask null: not known yet */
  constructor(n, ask) { this.#n = n; this.#ask = ask; this.#i = new Int32Array(n * n).fill(1e9); this.#j = new Int32Array(n * n); this.#density = new Float32Array(n * n); this.#y = new Float32Array(n * n); this.density = this.y = 0; }
  /** Puts a square's numbers into `density` and `y`. @returns {boolean} whether they are known */
  at(i, j) {
    const n = this.#n, k = (((j % n) + n) % n) * n + (((i % n) + n) % n);
    if (this.#i[k] !== i || this.#j[k] !== j) { const found = this.#ask(i, j); if (!found) return false; this.#i[k] = i; this.#j[k] = j; this.#density[k] = found.density; this.#y[k] = found.y; }
    this.density = this.#density[k]; this.y = this.#y[k]; return true;
  }
}
