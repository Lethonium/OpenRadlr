// A touring bicycle for any world. Origin: on the ground between the wheels, -Z = forward. Parts that move are meshes of their own; far away it is one simple mesh.
import * as THREE from '../lib/three.module.min.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';
export const BIKE = { r: 0.345, zf: -0.61, zr: 0.5, bb: [0, 0.285, 0.06], crank: 0.165, pedal: 0.135, saddle: [0, 0.93, 0.27], grip: [0.275, 1.088, -0.285], h0: [0, 0.70, -0.44], h1: [0, 0.92, -0.36] };
// In first person the bars lie this far down (the tangent of 90 - 47 degrees): how far behind the eyes one has to look from for it.
const BARS_DOWN = 0.93;
export const eyeBack = (grip, ahead, up) => Math.max(0.03, ahead + grip[2] + (up - grip[1]) * BARS_DOWN);
/** The same on a slope (radians), where the bicycle and whoever sits on it are tilted. ahead, up: the eyes from the ground between the wheels, level. back: along the bicycle; level, down: the same step in the world. */
export function eyesFrom(slope, grip, ahead, up) { const c = Math.cos(slope), s = Math.sin(slope), back = eyeBack(grip, ahead * c + up * s, up * c - ahead * s); return { back, level: back * c, down: back * s }; }
export const AXIS = new THREE.Vector3().fromArray(BIKE.h1).sub(new THREE.Vector3().fromArray(BIKE.h0)).normalize();
const V = (a) => new THREE.Vector3(...a), UP = new THREE.Vector3(0, 1, 0), RUBBER = ['#17171a', 0.9, 0], STEEL = ['#bdb6aa', 0.36, 0.72], DARK = ['#2a2b2e', 0.55, 0.6], LEATHER = ['#7a4524', 0.55, 0], CANE = ['#a87a45', 0.8, 0];
// Painted parts carry no colour of their own (4th number: -1 = frame, -2 = trim): the material has it, so all bicycles of a kind share their shapes.
const PAINT = ['#ffffff', 0.3, 0.15, -1];
export class Kit {
  constructor(q) { this.q = q; this.L = []; }
  add(g, [color, rough, metal, glow = 0]) { const n = g.attributes.position.count, c = new THREE.Color(color), C = new Float32Array(n * 3), M = new Float32Array(n * 3); for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; M[i * 3] = rough; M[i * 3 + 1] = metal; M[i * 3 + 2] = glow; } g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aM', new THREE.BufferAttribute(M, 3)); g.deleteAttribute('uv'); if (!g.index) g.setIndex([...Array(n).keys()]); this.L.push(g); return g; }
  tube(pts, r, m, seg = 24, sides = 10, tight = false) { const q = this.q, c = pts.length === 2 ? new THREE.LineCurve3(V(pts[0]), V(pts[1])) : new THREE.CatmullRomCurve3(pts.map(V), false, tight ? 'chordal' : 'centripetal'); return this.add(new THREE.TubeGeometry(c, pts.length === 2 ? 1 : Math.max(3, Math.round(seg * q)), r, Math.max(4, Math.round(sides * q))), m); }
  cyl(a, b, r, m, r2 = r, sides = 16) { const A = V(a), B = V(b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), Math.max(5, Math.round(sides * this.q)), 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(...A.add(B).multiplyScalar(0.5)); return this.add(g, m); }
  ring(R, r, m, at = [0, 0, 0], sides = 10, seg = 56, sx = 1) { const g = new THREE.TorusGeometry(R, r, Math.max(4, Math.round(sides * this.q)), Math.max(14, Math.round(seg * this.q))); g.rotateY(Math.PI / 2); g.scale(sx, 1, 1); g.translate(...at); return this.add(g, m); }
  box(w, h, d, at, m, rot) { const g = new THREE.BoxGeometry(w, h, d); if (rot) g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot))); g.translate(...at); return this.add(g, m); }
  ball(r, at, m, sc = [1, 1, 1], half = false) { const g = new THREE.SphereGeometry(r, Math.round(18 * this.q) + 4, Math.round(10 * this.q) + 3, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI); g.scale(...sc); g.translate(...at); return this.add(g, m); }
  guard(R, at, a0, a1, m) { const p = [[-0.003, -0.027], [0.012, -0.019], [0.017, 0], [0.012, 0.019], [-0.003, 0.027]].map(([r, y]) => new THREE.Vector2(R + r, y)), g = new THREE.LatheGeometry(p, Math.max(6, Math.round(30 * this.q)), a0, a1 - a0); g.rotateZ(Math.PI / 2); g.translate(...at); return this.add(g, m); }
  done() { const g = mergeGeometries(this.L, false); this.L.forEach((x) => x.dispose()); g.computeBoundingSphere(); return g; }
}
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function frame(k) {
  const P = PAINT, { bb, h0, h1, zr, r } = BIKE, S = [0, 0.80, 0.225], ax = (x, y = r, z = zr) => [x, y, z];
  k.tube([[0, 0.745, -0.424], [0, 0.60, -0.29], [0, 0.505, -0.06], [0, 0.49, 0.125]], 0.0165, P, 26); k.tube([[0, 0.705, -0.436], [0, 0.50, -0.30], [0, 0.35, -0.10], [0, 0.295, 0.045]], 0.0185, P, 26); k.cyl(bb, S, 0.0155, P); k.cyl(lerp3(h0, h1, -0.06), lerp3(h0, h1, 1.02), 0.021, P); for (const t of [-0.03, 1.0]) k.cyl(lerp3(h0, h1, t - 0.02), lerp3(h0, h1, t + 0.05), 0.024, STEEL);
  for (const s of [1, -1]) { k.tube([[s * 0.022, bb[1], bb[2] + 0.02], [s * 0.05, 0.31, 0.24], [s * 0.062, r, zr]], 0.0095, P, 10, 8); k.tube([[s * 0.014, 0.765, 0.215], [s * 0.05, 0.62, 0.33], [s * 0.062, r, zr]], 0.0080, P, 10, 8); k.cyl([s * 0.052, r, zr], [s * 0.078, r, zr], 0.012, STEEL); }
  k.cyl([-0.036, bb[1], bb[2]], [0.036, bb[1], bb[2]], 0.023, P); k.cyl(S, [0, 0.885, 0.252], 0.0125, STEEL); k.cyl([0, 0.79, 0.222], [0, 0.812, 0.229], 0.021, STEEL);
  // saddle: wide at the back, sprung
  const sd = k.ball(0.1, [0, 0, 0], LEATHER, [1, 0.36, 1.35]), sp = sd.attributes.position; for (let i = 0; i < sp.count; i++) { const z = sp.getZ(i) / 0.135, w = z > 0 ? 1.02 : 1.02 - 0.72 * Math.min(1, -z * 1.35), y = sp.getY(i); sp.setXYZ(i, sp.getX(i) * w, (y < 0 ? y * 0.75 : y * 0.8) + 0.905 + 0.012 * z * z, sp.getZ(i) + 0.265); } sd.computeVertexNormals(); if (k.q > 0.6) for (const s of [1, -1]) for (let i = 0; i < 4; i++) k.ring(0.017, 0.0028, STEEL, [s * 0.052, 0.845 + i * 0.011, 0.355], 6, 12).rotateX(0);
  // mudguards with stays, chain guard, carrier
  k.guard(r + 0.018, [0, r, zr], -0.55, 2.35, P); for (const s of [1, -1]) k.tube([[s * 0.064, r, zr], [s * 0.030, 0.52, 0.82]], 0.0028, STEEL, 1, 5);
  k.box(0.012, 0.075, 0.40, [0.052, 0.335, 0.255], P, [0.12, 0, 0]); k.cyl([0.048, bb[1] + 0.02, bb[2]], [0.060, bb[1] + 0.02, bb[2]], 0.098, P, 0.098, 28);
  for (const s of [1, -1]) { k.tube([[s * 0.075, 0.735, 0.24], [s * 0.078, 0.735, 0.70], [0, 0.735, 0.735]], 0.0055, DARK, 12, 6, true); k.tube([[s * 0.066, r + 0.01, zr + 0.01], [s * 0.078, 0.73, 0.60]], 0.005, DARK, 1, 6); } if (k.q > 0.4) for (let i = 0; i < 5; i++) k.cyl([-0.076, 0.735, 0.30 + i * 0.09], [0.076, 0.735, 0.30 + i * 0.09], 0.004, DARK, 0.004, 6);
  k.box(0.05, 0.035, 0.02, [0, 0.47, 0.858], ['#a3201c', 0.3, 0, 0.5]);
}
function steer(k) { // everything that turns with the bars, in bicycle space
  const P = PAINT, { h0, h1, zf, r } = BIKE, crown = [0, 0.685, -0.446]; k.cyl(lerp3(h0, h1, -0.12), lerp3(h0, h1, 0.02), 0.022, STEEL);
  for (const s of [1, -1]) { k.tube([[s * 0.016, 0.69, -0.445], [s * 0.050, 0.655, -0.458], [s * 0.056, 0.46, -0.532], [s * 0.056, r, zf]], 0.0105, P, 16, 8); k.cyl([s * 0.046, r, zf], [s * 0.074, r, zf], 0.012, STEEL); k.tube([[s * 0.062, r, zf], [s * 0.028, 0.44, zf + 0.35]], 0.0028, STEEL, 1, 5); }
  k.guard(r + 0.018, [0, r, zf], -2.05, 0.72, P); void crown; const T = [0, 1.045, -0.314]; k.cyl(h1, T, 0.0125, STEEL); k.tube([[0, 1.02, -0.323], [0, 1.062, -0.33], [0, 1.072, -0.385]], 0.0135, STEEL, 8, 10); k.cyl([0, 1.015, -0.325], [0, 1.032, -0.319], 0.017, STEEL);
  k.tube([[-0.315, 1.082, -0.262], [-0.235, 1.095, -0.305], [-0.13, 1.092, -0.372], [0, 1.072, -0.392], [0.13, 1.092, -0.372], [0.235, 1.095, -0.305], [0.315, 1.082, -0.262]], 0.0112, STEEL, 40, 10);
  for (const s of [1, -1]) { k.tube([[s * 0.232, 1.0955, -0.307], [s * 0.275, 1.089, -0.2845], [s * 0.325, 1.0805, -0.257]], 0.0165, LEATHER, 6, 12); k.tube([[s * 0.222, 1.090, -0.325], [s * 0.255, 1.070, -0.345], [s * 0.322, 1.062, -0.312]], 0.0045, STEEL, 8, 6); k.tube([[s * 0.21, 1.088, -0.335], [s * 0.12, 1.12, -0.45], [s * 0.03, 0.98, -0.44], [s * 0.012, 0.80, -0.42]], 0.0028, DARK, 14, 5); }
  k.ball(0.027, [-0.175, 1.108, -0.352], STEEL, [1, 0.85, 1], true); k.cyl([-0.175, 1.092, -0.352], [-0.175, 1.108, -0.352], 0.02, STEEL);
  k.cyl([0, 0.80, -0.468], [0, 0.80, -0.535], 0.030, DARK, 0.042, 18); k.cyl([0, 0.80, -0.535], [0, 0.80, -0.541], 0.040, ['#fff1d0', 0.15, 0, 1], 0.038, 18); k.cyl([0, 0.80, -0.42], [0, 0.80, -0.47], 0.008, DARK);
  // cane basket
  const y0 = 0.855, y1 = 1.045, z0 = -0.575, loop = (y) => { const t = (y - y0) / (y1 - y0), w = 0.125 + 0.035 * t, d = 0.085 + 0.028 * t, n = 24, out = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 0.45; out.push([Math.sign(c) * Math.abs(c) ** e * w, y, z0 + Math.sign(s) * Math.abs(s) ** e * d]); } return out; };
  if (k.q > 0.6) { const n = 11; for (let i = 0; i <= n; i++) { const y = y0 + (y1 - y0) * i / n; k.tube(loop(y), i === n ? 0.0095 : 0.0062, CANE, 34, 5); } const a = loop(y0), b = loop(y1); for (let i = 0; i < 24; i++) k.tube([a[i], b[i]], 0.0042, CANE, 1, 4); for (let i = -4; i <= 4; i++) k.tube([[i * 0.026, y0, z0 - 0.082], [i * 0.026, y0, z0 + 0.082]], 0.0055, CANE, 1, 4); } else { k.box(0.29, 0.19, 0.19, [0, 0.95, z0], CANE); }
  k.tube([[0, 0.86, -0.50], [0, 0.80, -0.43]], 0.006, DARK, 1, 6);
}
function wheel(k) { const r = BIKE.r; k.ring(r - 0.0185, 0.0185, RUBBER, [0, 0, 0], 12, 64); k.ring(r - 0.0185, 0.0125, ['#d8c9a4', 0.7, 0], [0, 0, 0], 6, 64, 1.5); k.ring(r - 0.040, 0.0085, STEEL, [0, 0, 0], 6, 64, 1.3); k.cyl([-0.036, 0, 0], [0.036, 0, 0], 0.014, STEEL); for (const s of [1, -1]) k.cyl([s * 0.028, 0, 0], [s * 0.032, 0, 0], 0.026, STEEL); const n = k.q > 0.6 ? 32 : 10; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = a + (i % 4 < 2 ? 0.5 : -0.5), s = i % 2 ? 1 : -1; k.tube([[s * 0.029, Math.cos(b) * 0.022, Math.sin(b) * 0.022], [0, Math.cos(a) * (r - 0.044), Math.sin(a) * (r - 0.044)]], k.q > 0.6 ? 0.0011 : 0.0016, STEEL, 1, 3); } if (k.q > 0.6) k.cyl([0, 0, r - 0.075], [0, 0, r - 0.045], 0.0035, DARK, 0.003, 6); }
function cranks(k) { const { crank: c, pedal: p } = BIKE; k.ring(0.078, 0.0055, STEEL, [0.050, 0, 0], 5, 40); for (let i = 0; i < 5; i++) { const a = i * 1.2566; k.tube([[0.050, 0, 0], [0.050, Math.cos(a) * 0.075, Math.sin(a) * 0.075]], 0.005, STEEL, 1, 5); } for (const s of [1, -1]) k.tube([[s * 0.058, 0, 0], [s * 0.070, s * c * 0.5, 0], [s * 0.080, s * c, 0]], 0.0095, STEEL, 6, 7); k.cyl([-0.062, 0, 0], [0.062, 0, 0], 0.011, STEEL); for (const s of [1, -1]) k.cyl([s * 0.076, s * c, 0], [s * (p + 0.045), s * c, 0], 0.005, STEEL); }
function pedal(k) { for (const z of [-0.032, 0.032]) k.box(0.082, 0.016, 0.014, [0, 0, z], RUBBER); for (const x of [-0.041, 0.041]) k.box(0.006, 0.014, 0.075, [x, 0, 0], STEEL); }
function stand(k) { k.tube([[-0.035, 0, 0], [-0.075, -0.16, 0.010], [-0.108, -0.285, 0.02], [-0.150, -0.292, 0.02]], 0.0065, STEEL, 12, 6); }
export function bikeMaterial(ctx, { paint = '#ffffff', trim = '#ffffff' } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide }); m.shadowSide = THREE.FrontSide; m.lit = { value: 0 }; m.paint = { value: new THREE.Color(paint) }; m.trim = { value: new THREE.Color(trim) };
  m.onBeforeCompile = (s) => { s.uniforms.uNight = ctx.uniforms.uNight; s.uniforms.uLit = m.lit; s.uniforms.uPaint = m.paint; s.uniforms.uTrim = m.trim; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aM;varying vec3 vM;uniform vec3 uPaint,uTrim;').replace('#include <color_vertex>', '#include <color_vertex>\nif(aM.z<-1.5)vColor=uTrim;else if(aM.z<-.5)vColor=uPaint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=vec3(aM.xy,max(aM.z,0.));'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;uniform float uNight,uLit;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vColor*vM.z*(.03+.25*uNight+13.*uLit);'); }; m.customProgramCacheKey = () => 'bicycle'; return m;
}
const make = (q, f, ...a) => { const k = new Kit(q); f(k, ...a); return k.done(); };
const kits = new WeakMap(); // for each world its own: a phone gives shapes back once the graphics card has them (core/lean.js)
/** The shapes of one kind of bicycle in this world, made by `build` when they are first asked for. */
export function shapesOf(ctx, kind, build) { let own = kits.get(ctx); if (!own) kits.set(ctx, (own = new Map())); if (!own.has(kind)) own.set(kind, build()); return own.get(kind); }
const farShape = () => { const k = new Kit(0.34); frame(k); steer(k); for (const z of [BIKE.zf, BIKE.zr]) { k.ring(BIKE.r - 0.02, 0.019, RUBBER, [0, BIKE.r, z], 8, 48); k.ring(BIKE.r - 0.045, 0.007, STEEL, [0, BIKE.r, z], 8, 44); } return k.done(); };
export function createBike(ctx, paint = '#2f7f7a') {
  const mat = bikeMaterial(ctx, { paint }), object = new THREE.Group(), near = new THREE.Group(), D = Math.min(1, Math.max(0.62, ctx.quality.detail ?? 1)); object.name = 'bicycle'; object.add(near);
  const S = shapesOf(ctx, 'touring', () => ({ wheel: make(D, wheel), cranks: make(D, cranks), pedal: make(D, pedal), stand: make(D, stand), frame: make(D, frame), steer: make(D, steer), far: farShape() }));
  const mesh = (g, to, cast = true) => { const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; to.add(m); return m; };
  const front = new THREE.Group(), pivot = new THREE.Group(); front.position.fromArray(BIKE.h0); pivot.position.fromArray(BIKE.h0).negate(); front.add(pivot); near.add(front); mesh(S.frame, near); mesh(S.steer, pivot); const wf = mesh(S.wheel, pivot), wr = mesh(S.wheel, near); wf.position.set(0, BIKE.r, BIKE.zf); wr.position.set(0, BIKE.r, BIKE.zr);
  const lens = new THREE.Object3D(); lens.position.set(0, 0.80, -0.545); pivot.add(lens);
  const cr = mesh(S.cranks, near, false), ped = [1, -1].map(() => mesh(S.pedal, near, false)), st = mesh(S.stand, near); cr.position.fromArray(BIKE.bb); st.position.set(0, 0.29, 0.14);
  const far = mesh(S.far, object); far.visible = false; for (const m of [far, ...near.children.filter((o) => o.isMesh), ...pivot.children]) m.layers.enable(3);
  return { kind: 'touring', object, near, far, mat, lens, lit: mat.lit, front, wf, wr, cr, ped, st, seat: V(BIKE.saddle),
    // steer, cranks and wheels in radians; k = kickstand down
    set(a, c, w, k) { front.quaternion.setFromAxisAngle(AXIS, a); cr.rotation.x = -c; wf.rotation.x = wr.rotation.x = -w; st.rotation.x = -1.45 * (1 - k); for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, q = c + (i ? Math.PI : 0); ped[i].position.set(s * BIKE.pedal, BIKE.bb[1] + Math.cos(q) * BIKE.crank, BIKE.bb[2] - Math.sin(q) * BIKE.crank); ped[i].rotation.x = 0.16 * Math.sin(q); } },
    lod(d) { const f = d > 15; near.visible = !f; far.visible = f && d < 170; },
    dispose() { mat.dispose(); } };
}
