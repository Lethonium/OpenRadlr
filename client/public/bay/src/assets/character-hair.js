// Long hair: a tail or a plait on two bones of its own that lags behind the head and lies on the back. Used by the women of both worlds.
import * as THREE from '../../lib/three.module.min.js';
import { makeNoise, clamp, lerp, smoothstep as S } from '../core/noise.js';
import { B } from './character-rig.js';
import { sm, ell, cap } from './character-body.js';
const { n2 } = makeNoise(733), H = Math.hypot, V = (x, y, z) => new THREE.Vector3(x, y, z);
// base = index of the first of the two bones in the finished skeleton
export const tailBones = (base) => [{ name: 'tail', parent: B.head, p: V(0, 1.640, 0.122) }, { name: 'tailTip', parent: base, p: V(0, 1.520, 0.160) }];
export const tailWeights = (base) => (x, y, z) => { const t = Math.max(S(0.120, 0.142, z), S(1.600, 1.575, y)), k = S(1.575, 1.465, y), W = {}; if (t < 1) W[B.head] = 1 - t; if (t > 0) { W[base] = t * (1 - k); if (k > 0) W[base + 1] = t * k; } return W; };
// centre line and radius from the tie downwards; back = how far it has to stand off the clothes
const LINE = [[1.655, 0.112, 0.017], [1.640, 0.130, 0.0175], [1.610, 0.148, 0.027], [1.555, 0.160, 0.0315], [1.480, 0.160, 0.0285], [1.410, 0.156, 0.0190], [1.362, 0.156, 0.0050]];
const at = (y, k) => { let i = 0; while (i < LINE.length - 2 && LINE[i + 1][0] > y) i++; const a = LINE[i], b = LINE[i + 1]; return lerp(a[k], b[k], S(0, 1, clamp((a[0] - y) / (a[0] - b[0]))) * 0.5 + 0.5 * clamp((a[0] - y) / (a[0] - b[0]))); };
export const tail = (back = 0) => (x, y, z) => {
  const yc = clamp(y, 1.362, 1.655), l = 1.655 - yc, wx = 0.006 * Math.sin(l * 24) * S(0.02, 0.14, l), r = at(yc, 2), cz = at(yc, 1) + back * S(0, 0.10, l), a = Math.atan2(x - wx, z - cz), lock = 0.0034 * n2(a * 1.6 + 5, y * 7) + 0.0018 * n2(a * 4.2, y * 9 + 3);
  const q = H((x - wx) / 1.14, (z - cz) / 0.80), d = H(Math.max(q - r - lock * S(0.02, 0.05, l), 0), y - yc) + Math.min(q - r - lock * S(0.02, 0.05, l), 0); return sm(d * 0.86, H((x) / 1, (z - 0.130) * 0.8, y - 1.641) - 0.0215, 0.004);
};
export const plait = (back = 0) => (x, y, z) => {
  const yc = clamp(y, 1.340, 1.650), l = 1.650 - yc, P = 0.036, k = S(0, 0.03, l) * (1 - 0.42 * S(0.10, 0.30, l)), cz = lerp(0.112, 0.150, S(0, 0.055, l)) + back * S(0, 0.09, l); let d = 9;
  if (l < 0.272) for (const s of [1, -1]) { const u = l / P + (s > 0 ? 0 : 0.5), c = clamp(Math.round(u), 0.5, 7.4), dl = (u - c) * P, ex = x - s * 0.0125 * k; d = sm(d, ell(ex * 0.88 + s * dl * 0.38, dl - s * ex * 0.75, z - cz, 0.0185 * (0.35 + 0.65 * k), 0.0225, 0.0190 * (0.4 + 0.6 * k)), 0.0035); }
  return sm(sm(d, H(x, y - 1.386, (z - cz) * 0.9) - 0.0118, 0.003), cap(x, y, z, 0, 1.386, 0.150 + back, 0.003, 1.345, 0.150 + back, 0.0125, 0.0030), 0.005);
};
const _p = V(), _v = V(), _a = V(), _q = new THREE.Quaternion(), _h = new THREE.Quaternion(), _c = new THREE.Quaternion(), _e = new THREE.Euler(), _i = new THREE.Quaternion();
// Two damped swings driven by what the back of the head does in the world.
export class Sway {
  constructor(base) { this.b = base; this.last = null; this.v = V(); this.x = 0; this.z = 0; this.dx = 0; this.dz = 0; this.tx = 0; this.tz = 0; }
  after(dt, bones, object) {
    const L = bones, n = this.b; _c.copy(L[B.hips].quaternion).multiply(L[B.spine].quaternion).multiply(L[B.chest].quaternion); _h.copy(_c).multiply(L[B.neck].quaternion).multiply(L[B.head].quaternion);
    if (dt > 1e-4) {
      _p.set(0, 0.06, 0.11).applyQuaternion(_h).add(L[B.hips].position).applyMatrix4(object.matrixWorld); if (!this.last || this.last.distanceToSquared(_p) > 4) { this.last = _p.clone(); this.v.set(0, 0, 0); }
      _v.copy(_p).sub(this.last).divideScalar(dt); this.last.copy(_p); _a.copy(_v).sub(this.v).divideScalar(dt); const k = 1 - Math.exp(-dt * 14); this.v.lerp(_v, k); _a.multiplyScalar(k); object.getWorldQuaternion(_q).invert(); _a.applyQuaternion(_q); const ax = clamp(_a.z, -9, 9), az = clamp(_a.x, -9, 9), lift = clamp(_a.y, -9, 9);
      for (let t = Math.min(dt, 0.1); t > 0; t -= 1 / 90) { const h = Math.min(t, 1 / 90); this.dx += (-46 * this.x - 5.5 * this.dx + 4.6 * ax + 1.6 * lift) * h; this.dz += (-46 * this.z - 5.0 * this.dz - 5.2 * az) * h; this.x += this.dx * h; this.z += this.dz * h; if (this.x > 0.03) { this.x = 0.03; this.dx *= -0.2; } this.x = Math.max(this.x, -0.75); this.z = clamp(this.z, -0.5, 0.5); }
      const f = 1 - Math.exp(-dt * 9); this.tx += (this.x - this.tx) * f; this.tz += (this.z - this.tz) * f;
    }
    // near the tie it follows the head, further down the back
    _q.copy(_c).slerp(_h, 0.45).multiply(_i.setFromEuler(_e.set(this.x * 0.7, 0, this.z * 0.8))); L[n].quaternion.copy(_h).invert().multiply(_q); _p.set(0, 0, 0); _h.copy(_c).slerp(_h, 0.12).multiply(_i.setFromEuler(_e.set(this.x * 0.5 + this.tx * 0.6, 0, this.z * 0.6 + this.tz * 0.7))); L[n + 1].quaternion.copy(_q).invert().multiply(_h);
  }
}
