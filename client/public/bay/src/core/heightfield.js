// Ground heights on a square grid, with bilinear lookups. Either sampled here once from a function or handed over ready.
import * as THREE from '../../lib/three.module.min.js';
import { clamp } from './noise.js';
export class Heightfield {
  // shape(x, z) = height in metres; the square of half size `half` around x, z is sampled res x res times
  constructor({ shape, half: HALF, res: RES, x = 0, z = 0, data = null }) {
    this.half = HALF; this.res = RES; this.x = x; this.z = z; this.cell = (2 * HALF) / (RES - 1); this.data = data; if (data) return;
    const d = (this.data = new Float32Array(RES * RES)); for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) d[j * RES + i] = shape(x - HALF + i * this.cell, z - HALF + j * this.cell);
  }
  static from(ready) { return new Heightfield(ready); }
  // R channel = ground height in metres. uv = (worldXZ - middle + half) / (2*half). Made when the first shader asks for it.
  get texture() {
    if (this.map) return this.map; const d = this.data, half = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) half[i] = THREE.DataUtils.toHalfFloat(d[i]);
    const t = (this.map = new THREE.DataTexture(half, this.res, this.res, THREE.RedFormat, THREE.HalfFloatType)); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }
  heightAt(x, z) {
    const HALF = this.half, RES = this.res, u = clamp((x - this.x + HALF) / this.cell, 0, RES - 1), v = clamp((z - this.z + HALF) / this.cell, 0, RES - 1), i = Math.min(u | 0, RES - 2), j = Math.min(v | 0, RES - 2), f = u - i, g = v - j, d = this.data, k = j * RES + i;
    return (d[k] * (1 - f) + d[k + 1] * f) * (1 - g) + (d[k + RES] * (1 - f) + d[k + RES + 1] * f) * g;
  }
  normalAt(x, z, out = new THREE.Vector3(), e = 0.6) { return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize(); }
  slopeAt(x, z, e = 0.6) { return Math.acos(clamp(this.normalAt(x, z, _n, e).y)); } // radians, 0 = flat
}
const _n = new THREE.Vector3();
