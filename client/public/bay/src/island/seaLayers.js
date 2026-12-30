// The sea's pictures (seaMap.js) in two layers: the whole island, coarse, and fine the area the person is in. The shaders and the page mix them
// alike, so boats float where the picture shows the water.
import * as THREE from '../../lib/three.module.min.js';
import { clamp } from '../core/noise.js';
import { areaAt, areaOf, GRID, HALF, outside } from './grid.js';
import { FAR } from './ground.js';

const BLEND_M = 40, STAY_M = 25; // from fine to coarse before the square's edge; how far beyond it the fine layer still stays
export const FADE_S = 0.5;

const BOTH = `uniform highp vec4 uFine,uFineIn;
float fineK(vec2 p){ vec4 e=vec4(p-uFineIn.xy,uFineIn.zw-p); return uFine.w*clamp(min(min(e.x,e.y),min(e.z,e.w))/${BLEND_M}.,0.,1.); }
vec4 twoLayers(highp sampler2DArray t,vec2 p){ float k=fineK(p); vec2 f=(p-uFine.xy)/(2.*uFine.z)+.5; if(k>=1.) return textureLod(t,vec3(f,1.),0.);
 vec4 c=textureLod(t,vec3((p-vec2(${FAR.x}.,${FAR.z}.))/${2 * FAR.half}.+.5,0.),0.); return k<=0.?c:mix(c,textureLod(t,vec3(f,1.),0.),k); }`;
/** bedAt(p): height of the ground at a place (m). */
export const BED_GLSL = /* glsl */`uniform highp sampler2DArray tHF;
${BOTH}
float bedAt(vec2 p){ return twoLayers(tHF,p).x; }`;
/** With it seaAt(p): r swell, g metres to the shore, b seagrass, a chop. */
export const SEA_GLSL = /* glsl */`${BED_GLSL}
uniform highp sampler2DArray tM;
vec4 seaAt(vec2 p){ return twoLayers(tM,p); }`;

const layers = (first, size, format) => {
  const data = new Uint16Array(first.length * 2), t = new THREE.DataArrayTexture(data, size, size, 2); data.set(first);
  t.format = format; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  t.userData.keep = true; return t; // read by boats and swimmers and written again in the next area, so core/lean.js must not give it back
};

export class SeaLayers {
  #next = null; #out = { amp: 0, d: 0, chop: 0 };
  /**
   * @param {{far: {bed: Uint16Array, sea: Uint16Array}, fine: {id: string, bed: Uint16Array, sea: Uint16Array}}} options fine: the area to start in
   */
  constructor({ far, fine }) {
    this.n = Math.sqrt(far.sea.length / 4); this.id = null;
    this.uniforms = { tHF: { value: layers(far.bed, Math.sqrt(far.bed.length), THREE.RedFormat) }, tM: { value: layers(far.sea, this.n, THREE.RGBAFormat) }, uFine: { value: new THREE.Vector4(0, 0, HALF, 1) }, uFineIn: { value: new THREE.Vector4() } };
    this.#take(fine);
  }

  #take({ id, bed, sea }) {
    const { tHF, tM, uFine, uFineIn } = this.uniforms, { x, z } = areaOf(id), first = this.id === null, open = 1e6; this.id = id;
    for (const [{ value: t }, from] of [[tHF, bed], [tM, sea]]) { t.image.data.set(from, from.length); if (!first) t.addLayerUpdate(1); t.needsUpdate = true; }
    // Nothing to blend with where the island's grid ends: there the edge goes on.
    uFine.value.set(x, z, HALF, uFine.value.w); uFineIn.value.set(x - HALF <= GRID.x0 ? -open : x - HALF, z - HALF <= GRID.z0 ? -open : z - HALF, x + HALF >= GRID.x1 ? open : x + HALF, z + HALF >= GRID.z1 ? open : z + HALF);
  }

  /**
   * Takes the fine layer along: fades it out, changes it, fades it in.
   * @param {(id: string) => ({bed: Uint16Array, sea: Uint16Array} | null)} waterOf an area's pictures, null while it is not there or has no sea
   */
  update(dt, x, z, waterOf) {
    const here = areaAt(x, z), k = this.uniforms.uFine.value;
    if (!here || here.id === this.id) this.#next = null; else if (this.#next?.id !== here.id && outside(areaOf(this.id), x, z) > STAY_M) { const water = waterOf(here.id); this.#next = water ? { ...water, id: here.id } : null; }
    if (this.#next) { k.w = Math.max(0, k.w - dt / FADE_S); if (k.w === 0) { this.#take(this.#next); this.#next = null; } } else if (k.w < 1) k.w = Math.min(1, k.w + dt / FADE_S);
  }

  /** Swell (m), metres to the shore and chop at a place. One object for all calls. */
  at(x, z) {
    const { uFine: { value: f }, uFineIn: { value: b } } = this.uniforms, out = this.#out, k = f.w * clamp(Math.min(x - b.x, b.z - x, z - b.y, b.w - z) / BLEND_M); out.amp = out.d = out.chop = 0;
    if (k > 0) this.#add(1, (x - f.x) / (2 * f.z) + 0.5, (z - f.y) / (2 * f.z) + 0.5, k); if (k < 1) this.#add(0, (x - FAR.x) / (2 * FAR.half) + 0.5, (z - FAR.z) / (2 * FAR.half) + 0.5, 1 - k); return out;
  }
  #add(layer, s, t, share) {
    const n = this.n, u = clamp(s * n - 0.5, 0, n - 1.001), v = clamp(t * n - 0.5, 0, n - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, data = this.uniforms.tM.value.image.data, k = (layer * n * n + j * n + i) * 4, H = THREE.DataUtils.fromHalfFloat, out = this.#out;
    const mix = (c) => share * ((H(data[k + c]) * (1 - a) + H(data[k + 4 + c]) * a) * (1 - b) + (H(data[k + n * 4 + c]) * (1 - a) + H(data[k + n * 4 + 4 + c]) * a) * b); out.amp += mix(0); out.d += mix(1); out.chop += mix(3);
  }

  dispose() { this.uniforms.tHF.value.dispose(); this.uniforms.tM.value.dispose(); }
}
