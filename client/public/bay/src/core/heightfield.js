// The single source of truth for ground height. Baked once; bilinear lookups after that.
import * as THREE from '../../lib/three.module.min.js';
import { clamp } from './noise.js';
export class Heightfield {
  // shape(x, z) = height in metres; the square from -half to half is sampled res x res times
  constructor({ shape, half: HALF, res: RES }) {
    this.half = HALF; this.res = RES; this.cell = (2 * HALF) / (RES - 1);
    const d = (this.data = new Float32Array(RES * RES));
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) d[j * RES + i] = shape(-HALF + i * this.cell, -HALF + j * this.cell);
    const half = new Uint16Array(RES * RES); for (let i = 0; i < d.length; i++) half[i] = THREE.DataUtils.toHalfFloat(d[i]);
    // R channel = ground height in metres. uv = (worldXZ + half) / (2*half)
    this.texture = new THREE.DataTexture(half, RES, RES, THREE.RedFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter; this.texture.needsUpdate = true;
  }
  heightAt(x, z) {
    const HALF = this.half, RES = this.res, u = clamp((x + HALF) / this.cell, 0, RES - 1.001), v = clamp((z + HALF) / this.cell, 0, RES - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, d = this.data, k = j * RES + i;
    return (d[k] * (1 - f) + d[k + 1] * f) * (1 - g) + (d[k + RES] * (1 - f) + d[k + RES + 1] * f) * g;
  }
  normalAt(x, z, out = new THREE.Vector3(), e = 0.6) { return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize(); }
  slopeAt(x, z, e = 0.6) { return Math.acos(clamp(this.normalAt(x, z, _n, e).y)); } // radians, 0 = flat
}
const _n = new THREE.Vector3();
