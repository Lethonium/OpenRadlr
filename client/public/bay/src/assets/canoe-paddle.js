// Straight 1.4 m beavertail paddle, one lofted solid. Origin = top of the T-grip, shaft along -Y, blade face normal = Z, blade width = X.
import * as THREE from '../../lib/three.module.min.js';
import { surf, merge, woodMaterial } from './canoe-geo.js';
const K = [ // y, half width, half thickness, superellipse power
  [0, 0.004, 0.003, 1], [0.004, 0.034, 0.012, 0.8], [0.016, 0.043, 0.0165, 0.8], [0.032, 0.038, 0.0165, 0.9], [0.055, 0.020, 0.0155, 1], [0.09, 0.0150, 0.0145, 1], [0.60, 0.0145, 0.0145, 1], [0.80, 0.0145, 0.0135, 1], [0.86, 0.0165, 0.0120, 1], [0.92, 0.034, 0.0090, 1.1], [1.00, 0.066, 0.0065, 1.25], [1.12, 0.086, 0.0052, 1.3], [1.24, 0.092, 0.0045, 1.3], [1.32, 0.084, 0.0040, 1.2], [1.365, 0.064, 0.0036, 1.1], [1.390, 0.036, 0.0030, 1], [1.400, 0.003, 0.0015, 1]];
const at = (y) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] < y) i++; const a = K[Math.max(i - 1, 0)], b = K[i], c = K[i + 1], d = K[Math.min(i + 2, K.length - 1)], h = c[0] - b[0], t = (y - b[0]) / h; return [1, 2, 3].map((k) => { const s1 = (b[k] - a[k]) / (b[0] - a[0] || 1), s2 = (c[k] - b[k]) / h, s3 = (d[k] - c[k]) / (d[0] - c[0] || 1), m1 = s1 * s2 <= 0 ? 0 : 2 * s1 * s2 / (s1 + s2), m2 = s3 * s2 <= 0 ? 0 : 2 * s3 * s2 / (s3 + s2), q = t * t, r = q * t; return (2 * r - 3 * q + 1) * b[k] + (r - 2 * q + t) * m1 * h + (3 * q - 2 * r) * c[k] + (r - q) * m2 * h; }); };
let geo;
export function paddleGeometry() {
  if (geo) return geo; const ys = []; for (let i = 0; i < K.length - 1; i++) { const n = K[i][0] < 0.09 || K[i][0] > 0.85 ? 3 : 4; for (let j = 0; j < n; j++) ys.push(K[i][0] + (K[i + 1][0] - K[i][0]) * j / n); } ys.push(1.4); const n = ys.length - 1;
  const Y = (u) => { const x = u * n, i = Math.min(Math.floor(x), n - 1); return ys[i] + (ys[i + 1] - ys[i]) * (x - i); };
  const f = (u, v) => { const y = Y(u), [w, t, p] = at(y), a = v * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [c * w, -y, Math.sign(s) * Math.abs(s) ** p * t]; };
  const g = surf(n, 20, f, (u, v) => { const y = Y(u), w = at(y)[0]; return [y, Math.cos(v * 6.2832) * w + (Math.abs(Math.cos(v * 6.2832) * w) > 0.03 ? 0.2 : 0), 3.3, 0]; }, { closed: true, flip: true });
  // orientation check on the shaft
  const k = (Math.floor(n / 2) * 21) * 3; if (g.N[k] * g.P[k] < 0) { g.N = g.N.map((v) => -v); for (let i = 0; i < g.I.length; i += 3) [g.I[i + 1], g.I[i + 2]] = [g.I[i + 2], g.I[i + 1]]; } return (geo = merge([g]));
}
export function createPaddle() { const m = new THREE.Mesh(paddleGeometry(), woodMaterial(0.36)); m.castShadow = m.receiveShadow = true; m.name = 'paddle'; return m; }
