// Shared by all boats of the bay: a small mesh builder with detail levels and one material that knows gelcoat, varnish, teak, metal, rope,
// canvas, encrusted wood ... by a number stored in the vertices, so that a whole fleet is one draw call.
import * as THREE from '../../../lib/three.module.min.js';
import { GLSL_NOISE, clamp, lerp } from '../../core/noise.js';
import { passOf, MAIN, NEAR, FAR } from '../../assets/lod.js';
export const K = { GEL: 0, VARN: 1, TEAK: 2, METAL: 3, ROPE: 4, CANVAS: 5, RUBBER: 6, WRECK: 7, LAMP: 8, GLASS: 9, PAINT: 10, BUOY: 11, CAT: 12, KAYAK: 13, FLAG: 14, WEED: 15 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), nor = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mixp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const v3 = { sub, cross, dot, len, nor, mix: mixp };
const _c = new THREE.Color(), _v = new THREE.Vector3();
export class Geo {
  // q = level 0 (close) .. 3 (far away)
  constructor(q = 0, detail = 1) { this.q = q; this.f = [1, 0.5, 0.27, 0.14][q] * (q ? 1 : clamp(detail, 0.55, 1.2)); this.P = []; this.N = []; this.C = []; this.T = []; this.I = []; this.M = null; this.pen('#ffffff', 0); }
  n(k, min = 1) { return Math.max(min, Math.round(k * this.f)); }
  // colour, kind, seed (grain offset) and aux (bottom paint of a hull, or the moving part of the catamaran)
  pen(hex, kind = 0, seed = 0, aux = 0) { _c.set(hex); this.c = [Math.sqrt(_c.r) * 255, Math.sqrt(_c.g) * 255, Math.sqrt(_c.b) * 255, kind]; this.seed = seed; this.aux = aux; return this; }
  at(x, y, z, rx, ry, rz, fn) { const old = this.M, m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z); this.M = old ? old.clone().multiply(m) : m; fn(this); this.M = old; return this; }
  v(p, n, gx, gy, sd = this.seed) { if (this.M) { _v.set(p[0], p[1], p[2]).applyMatrix4(this.M); this.P.push(_v.x, _v.y, _v.z); _v.set(n[0], n[1], n[2]).transformDirection(this.M); this.N.push(_v.x, _v.y, _v.z); } else { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); } this.C.push(...this.c); this.T.push(gx, gy, sd, this.aux); return this.P.length / 3 - 1; }
  // Grid surface p = f(u, v). out: direction or function(p) the front should look to; without it: away from the middle. Repeated rows give hard edges.
  surf(nu, nv, f, { closed = false, out = null, tag = null, us = null, vs = null, sd } = {}) {
    if (us) nu = us.length - 1; if (vs) nv = vs.length - 1; const W = nv + 1, G = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) G.push(f(us ? us[i] : i / nu, vs ? vs[j] : j / nv));
    const at = (i, j) => G[i * W + j], N = [], c = [0, 0, 0]; for (const p of G) for (let k = 0; k < 3; k++) c[k] += p[k] / G.length;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const a = sub(at(Math.min(i + 1, nu), j), at(Math.max(i - 1, 0), j)), b = closed ? sub(at(i, j === nv ? 1 : j + 1), at(i, j === 0 ? nv - 1 : j - 1)) : sub(at(i, Math.min(j + 1, nv)), at(i, Math.max(j - 1, 0))); const n = cross(a, b), l = len(n); N.push(l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : null); }
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) if (!N[i * W + j]) N[i * W + j] = (i < nu && N[(i + 1) * W + j]) || (i > 0 && N[(i - 1) * W + j]) || (j < nv && N[i * W + j + 1]) || (j > 0 && N[i * W + j - 1]) || [0, 1, 0];
    let s = 0; for (let k = 0; k < G.length; k++) { const d = !out ? sub(G[k], c) : typeof out === 'function' ? out(G[k]) : out; s += dot(N[k], d); } const g = s < 0 ? -1 : 1, mi = nu >> 1, mj = nv >> 1, U = [0], V = [0]; if (!tag) { for (let i = 1; i <= nu; i++) U.push(U[i - 1] + len(sub(at(i, mj), at(i - 1, mj)))); for (let j = 1; j <= nv; j++) V.push(V[j - 1] + len(sub(at(mi, j), at(mi, j - 1)))); }
    const b0 = this.P.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const n = N[i * W + j], t = tag ? tag(us ? us[i] : i / nu, vs ? vs[j] : j / nv, at(i, j)) : [U[i], V[j]]; this.v(at(i, j), [n[0] * g, n[1] * g, n[2] * g], t[0], t[1], sd); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = b0 + i * W + j, b = a + W; const same = (p, q) => len(sub(G[p - b0], G[q - b0])) < 1e-6; for (const [x, y, z] of [[a, b, a + 1], [b, b + 1, a + 1]]) if (!same(x, y) && !same(y, z) && !same(x, z)) g > 0 ? this.I.push(x, y, z) : this.I.push(x, z, y); }
    return this;
  }
  // Round bar along points. r = number or function(u). Rails, wires and ropes get wider with distance in the shader.
  tube(pts, r, { sides = 8, caps = true, closed = false } = {}) {
    if (this.q > 1 && !closed && pts.length > 5) pts = pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1); const n = pts.length, S = this.q > 1 ? 3 : Math.max(3, this.n(sides, sides > 5 ? 5 : 3)), R = typeof r === 'function' ? r : () => r, B = []; let nn = null, d = 0, u = [0]; for (let i = 1; i < n; i++) u.push((d += len(sub(pts[i], pts[i - 1]))));
    for (let i = 0; i < n; i++) { const t = nor(sub(pts[closed ? (i + 1) % (n - 1) : Math.min(i + 1, n - 1)], pts[closed ? (i + n - 2) % (n - 1) : Math.max(i - 1, 0)])); if (!nn) nn = nor(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])); nn = nor(sub(nn, t.map((x) => x * dot(nn, t)))); B.push([nn, cross(t, nn), t]); }
    const b0 = this.P.length / 3; for (let i = 0; i < n; i++) for (let j = 0; j <= S; j++) { const a = j / S * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), [x, y] = B[i], k = [0, 1, 2].map((q) => x[q] * c + y[q] * s), rr = R(u[i] / (d || 1)); this.v(pts[i].map((p, q) => p + k[q] * rr), k, u[i], this.c[3] === K.ROPE ? j / S : 0.004 + 0.107 * j / S, rr); }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < S; j++) { const a = b0 + i * (S + 1) + j, b = a + S + 1; this.I.push(a, a + 1, b, a + 1, b + 1, b); }
    if (caps && !closed && this.q < 2) for (const e of [0, n - 1]) { const t = B[e][2].map((x) => (e ? x : -x)), c = this.v(pts[e], t, u[e], 0, 0), o = b0 + e * (S + 1), m = c + 1; for (let j = 0; j <= S; j++) { const k = (o + j) * 3, w = this.M; this.M = null; const p = this.P.slice(k, k + 3), q = this.N.slice(c * 3, c * 3 + 3); this.v(p, q, u[e], j / S, 0); this.M = w; } for (let j = 0; j < S; j++) e ? this.I.push(c, m + j, m + j + 1) : this.I.push(c, m + j + 1, m + j); }
    return this;
  }
  // Rectangular bar along points: w across, h along `up`.
  bar(pts, w, h, up = [0, 1, 0], caps = true) {
    const n = pts.length, q = [[-1, -1], [1, -1], [1, -1], [1, 1], [1, 1], [-1, 1], [-1, 1], [-1, -1]], F = pts.map((p, i) => { const t = nor(sub(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)])), U = typeof up === 'function' ? up(p, i) : up, s = nor(cross(U, t)); return [s, nor(cross(t, s)), t]; }), W = typeof w === 'function' ? w : () => w, at = (i, k) => pts[i].map((x, a) => x + F[i][0][a] * k[0] * W(i / (n - 1)) / 2 + F[i][1][a] * k[1] * h / 2); let d = 0; const u = [0]; for (let i = 1; i < n; i++) u.push((d += len(sub(pts[i], pts[i - 1]))));
    for (let k = 0; k < 8; k += 2) { const a = q[k], b = q[k + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b0 = this.P.length / 3; for (let i = 0; i < n; i++) { const o = [0, 1, 2].map((e) => F[i][0][e] * m[0] + F[i][1][e] * m[1]), g = k % 4 ? h : W(0); this.v(at(i, a), o, u[i], 0.0575 - g / 2); this.v(at(i, b), o, u[i], 0.0575 + g / 2); } for (let i = 0; i < n - 1; i++) { const x = b0 + i * 2; this.I.push(x, x + 1, x + 2, x + 1, x + 3, x + 2); } }
    if (caps) for (const e of [0, n - 1]) { const o = F[e][2].map((x) => (e ? x : -x)), b = this.P.length / 3; for (const k of [0, 2, 4, 6]) this.v(at(e, q[k]), o, q[k][0] * W(0) * 0.02, q[k][1] * h / 2); e ? this.I.push(b, b + 1, b + 2, b, b + 2, b + 3) : this.I.push(b, b + 2, b + 1, b, b + 3, b + 2); }
    return this;
  }
  // Box with softened edges, centre and full sizes
  box(x, y, z, sx, sy, sz, bevel = 0.008) {
    const H = [sx / 2, sy / 2, sz / 2], b = this.q > 0 ? 0 : Math.min(bevel, sx * 0.45, sy * 0.45, sz * 0.45), id = {}; const o = [x, y, z];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const e = (a + 1) % 3, f = (a + 2) % 3, L = H[e] >= H[f] ? e : f, n = [0, 0, 0]; n[a] = s; const Q = []; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const k = [0, 0, 0]; k[a] = s * H[a]; k[e] = p * (H[e] - b); k[f] = q * (H[f] - b); const m = L === e ? f : e, i = this.v(k.map((w, r) => w + o[r]), n, k[L], k[m] + 0.0575); const sg = [0, 0, 0]; sg[a] = s; sg[e] = p; sg[f] = q; (id[sg.join()] ??= [])[a] = i; Q.push(i); } s > 0 ? this.I.push(Q[0], Q[1], Q[2], Q[0], Q[2], Q[3]) : this.I.push(Q[0], Q[2], Q[1], Q[0], Q[3], Q[2]); }
    if (b) { for (let a = 0; a < 3; a++) { const e = (a + 1) % 3, f = (a + 2) % 3; for (const p of [-1, 1]) for (const q of [-1, 1]) { const g = (s) => { const k = [0, 0, 0]; k[a] = s; k[e] = p; k[f] = q; return id[k.join()]; }, A = g(-1), B = g(1); p * q < 0 ? this.I.push(A[e], B[e], B[f], A[e], B[f], A[f]) : this.I.push(A[e], B[f], B[e], A[e], A[f], B[f]); } }
      for (const k in id) { const [a, c, d] = id[k], s = k.split(',').reduce((p, q) => p * q, 1); s > 0 ? this.I.push(a, c, d) : this.I.push(a, d, c); } }
    return this;
  }
  lathe(prof, sides = 20, x = 0, y = 0, z = 0) { const n = this.n(sides, 5), m = prof.length - 1; return this.surf(m, n, (u, v) => { const [r, h] = prof[Math.round(u * m)], a = v * Math.PI * 2; return [x + r * Math.cos(a), y + h, z + r * Math.sin(a)]; }, { closed: true, out: (p) => [p[0] - x, (p[1] - y) * 0.02, p[2] - z] }); }
  ball(x, y, z, r, sides = 14, sy = 1) { const n = this.n(sides, 5), m = Math.max(3, n >> 1); return this.surf(m, n, (u, v) => { const t = u * Math.PI, a = v * Math.PI * 2; return [x + r * Math.sin(t) * Math.cos(a), y - r * sy * Math.cos(t), z + r * Math.sin(t) * Math.sin(a)]; }, { closed: true }); }
  poly(pts, dir) { const a = this.P.length / 3, d = nor(dir); let L = Math.abs(d[2]) > 0.8 ? 0 : 2, S = Math.abs(d[2]) > 0.8 ? 1 : Math.abs(d[1]) > 0.7 ? 0 : 1; for (const p of pts) this.v(p, d, p[L], p[S]); const w = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; const c = cross(sub(p, pts[0]), sub(q, pts[0])); return s + dot(c, d); }, 0); for (let i = 1; i < pts.length - 1; i++) w > 0 ? this.I.push(a, a + i, a + i + 1) : this.I.push(a, a + i + 1, a + i); return this; }
  ring(x, y, z, R, r, axis = 'y', seg = 20) { const n = this.n(seg, 6), p = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a) * R, s = Math.sin(a) * R; p.push(axis === 'y' ? [x + c, y, z + s] : axis === 'x' ? [x, y + c, z + s] : [x + c, y + s, z]); } return this.tube(p, r, { closed: true, sides: 7 }); }
  coil(x, y, z, R, r, turns, axis = 'y') { const n = this.n(18, 6) * turns, p = []; for (let i = 0; i <= n; i++) { const k = i / n * turns, a = k * Math.PI * 2, rr = R - (k % 3) * r * 1.9 + r * 0.4 * Math.sin(a * 3 + k), h = r * (1 + Math.floor(k / 3) * 1.7) + r * 0.4 * Math.sin(a * 2 + k * 2); p.push(axis === 'y' ? [x + rr * Math.cos(a), y + h, z + rr * Math.sin(a)] : axis === 'x' ? [x + h, y + rr * Math.cos(a) * 1.15, z + rr * Math.sin(a)] : [x + rr * Math.cos(a), y + rr * Math.sin(a) * 1.15, z + h]); } return this.tube(p, r, { sides: 6 }); }
  build() { const g = new THREE.BufferGeometry(), n = this.P.length / 3; for (let i = 0; i < n * 3; i += 3) if (!(Math.hypot(this.N[i], this.N[i + 1], this.N[i + 2]) > 0.1)) { this.N[i] = this.N[i + 2] = 0; this.N[i + 1] = 1; } // a zero normal would turn into NaN and spread over the whole picture
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('aC', new THREE.BufferAttribute(Uint8Array.from(this.C, (x) => Math.round(x)), 4, true)); g.setAttribute('aTag', new THREE.Float32BufferAttribute(this.T, 4)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1)); g.computeBoundingSphere(); return g; }
}
// Polyline with rounded corners
export function bend(pts, r = 0.1, n = 4) { const o = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], a = sub(pts[i - 1], p), b = sub(pts[i + 1], p), la = Math.min(r, len(a) * 0.5), lb = Math.min(r, len(b) * 0.5), A = nor(a).map((x, k) => p[k] + x * la), B = nor(b).map((x, k) => p[k] + x * lb); for (let j = 0; j <= n; j++) { const t = j / n; o.push([0, 1, 2].map((k) => (1 - t) ** 2 * A[k] + 2 * t * (1 - t) * p[k] + t * t * B[k])); } } o.push(pts[pts.length - 1]); return o; }
export function sag(a, b, d, n = 8) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, p = mixp(a, b, t); p[1] -= d * 4 * t * (1 - t); o.push(p); } return o; }
export const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
// Hull as a function: s 0 bow .. 1 stern, t 0 keel .. 1 sheer.
export class Hull {
  constructor(o) { Object.assign(this, { bow: () => 0, stern: () => 0, full: () => [0.75, 1.7] }, o); }
  pt(s, t, side = 1) { const k = this.keel(s), h = this.sheer(s), [a, b] = this.full(s), y = k + (h - k) * (1 - Math.cos(t * Math.PI / 2) ** b), x = this.beam(s) * Math.sin(t * Math.PI / 2) ** a * (this.flare ? 1 + this.flare(s) * (t - 1) : 1); return [side * x, y, lerp(this.z0 + this.bow(y), this.z1 - this.stern(y), s)]; }
  // t at which the side reaches height y
  tAt(s, y) { let a = 0, b = 1; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; this.pt(s, m)[1] < y ? (a = m) : (b = m); } return (a + b) / 2; }
  sAt(z, t = 1) { let a = 0, b = 1; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; this.pt(m, t)[2] < z ? (a = m) : (b = m); } return (a + b) / 2; }
  wide(z, y) { let s = (z - this.z0) / (this.z1 - this.z0); for (let i = 0; i < 6; i++) { const p = this.pt(clamp(s), this.tAt(clamp(s), y)); s += (z - p[2]) / (this.z1 - this.z0); } s = clamp(s); return Math.abs(this.pt(s, this.tAt(s, y))[0]); }
  normal(s, t, side) { const e = 0.004, a = sub(this.pt(clamp(s + e), t, side), this.pt(clamp(s - e), t, side)), b = sub(this.pt(s, clamp(t + e), side), this.pt(s, clamp(t - e), side)), n = nor(cross(a, b)); return n[0] * side < 0 ? n.map((x) => -x) : n; }
  // Point moved along the outward normal by d
  off(s, t, side, d) { const p = this.pt(s, t, side), n = this.normal(clamp(s, 0.004, 0.996), clamp(t, 0.01, 0.99), side), q = p.map((x, k) => x + n[k] * d); if (q[0] * side < 0) q[0] = 0; return q; }
  skin(G, nu, nv, { rows = 12, plank = 0.115, d = 0, s0 = 0, s1 = 1, t0 = 0, t1 = 1, inside = false } = {}) { for (const e of [1, -1]) G.surf(nu, nv, (u, v) => { const s = lerp(s0, s1, u < 0.5 ? 2 * u * u * 0.5 + u * 0.5 : 1 - ((1 - u) * (1 - u) + (1 - u) * 0.5)), t = lerp(t0, t1, v); return d ? this.off(s, t, e, d) : this.pt(s, t, e); }, { out: (p) => [inside ? -p[0] : p[0], inside ? 0.3 : -0.3, 0], tag: (u, v, p) => [p[2] + 20, lerp(t0, t1, v) * rows * plank + (e > 0 ? 0 : 40 * plank)] }); return this; }
  // Flat back end
  transom(G, n = 8, d = 0, out = 1) { const A = curve(n, (v) => this.pt(1, v, 1));  G.surf(n, 6, (u, v) => { const p = A[Math.round(u * n)]; return [p[0] * (2 * v - 1), p[1], p[2] + d]; }, { out: [0, 0, out] }); return this; }
  line(n, y, d, side, s0 = 0, s1 = 1) { return curve(n, (u) => { const s = lerp(s0, s1, u), yy = typeof y === 'function' ? y(s) : y, t = this.tAt(s, yy); return this.off(s, t, side, d); }); }
}
// ---------- the material ----------
const VS_HEAD = /* glsl */`attribute vec4 aC;attribute vec4 aTag;varying vec4 vC;varying vec4 vTag;varying vec3 vObj;uniform float uPx;uniform float uTime;
#ifdef CATPARTS
uniform vec4 uPart;uniform vec3 uBoomB;
vec2 rt(vec2 p,vec2 c,float a){p-=c;float s=sin(a),k=cos(a);return vec2(p.x*k+p.y*s,-p.x*s+p.y*k)+c;}
// 1 boom, 2 rudder, 3 the lowered sail on the boom, 4 sheet between deck and boom, 5 tiller bar
void part(inout vec3 p,inout vec3 n,vec4 tg){float w=tg.w;if(w<.5)return;if(w<1.5||w>2.5&&w<3.5){if(w>2.)p.y=2.86+(p.y-2.86)*uPart.z;p.xz=rt(p.xz,vec2(0.,-.75),uPart.x);n.xz=rt(n.xz,vec2(0.),uPart.x);}
 else if(w<2.5){p.xz=rt(p.xz,vec2(sign(p.x)*1.92,4.10),uPart.y);n.xz=rt(n.xz,vec2(0.),uPart.y);}else if(w<4.5){vec3 b=uBoomB;b.xz=rt(b.xz,vec2(0.,-.75),uPart.x);p+=(b-uBoomB)*tg.x;}else{p.x-=.9*sin(uPart.y);p.z+=.9*(1.-cos(uPart.y));}}
#endif
`;
const VS_BODY = /* glsl */`vC=aC;vTag=aTag;vObj=position;float kd=floor(aC.a*255.+.5);
#ifdef CATPARTS
if(aTag.w>3.5&&aTag.w<4.5)vTag.x*=3.;
#endif
if((kd==4.||kd==3.)&&aTag.z>0.){vec4 q=vec4(transformed,1.);
#ifdef USE_BATCHING
q=batchingMatrix*q;
#endif
float dz=-(modelViewMatrix*q).z;transformed+=objectNormal*clamp(uPx*dz-aTag.z,0.,.035);}
if(kd==14.){float w=aTag.x;transformed.y+=w*.10*sin(uTime*5.+position.z*2.3+position.x*3.);transformed.x+=w*.16*sin(uTime*6.3+position.z*3.1);}
if(kd==15.){float w=aTag.x*aTag.x;transformed.x+=w*.35*sin(uTime*.9+position.z*1.7+position.x);transformed.z+=w*.22*sin(uTime*.7+position.x*2.);}`;
const FS_HEAD = /* glsl */`varying vec4 vC;varying vec4 vTag;varying vec3 vObj;uniform float uNight;${GLSL_NOISE}
vec3 bumpB(vec3 sp,vec3 n,vec2 dh,float fd){vec3 sx=dFdx(sp),sy=dFdy(sp),r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1)*fd;vec3 g=sign(det)*(dh.x*r1+dh.y*r2);return normalize(abs(det)*n-g+1e-12);}
float grain(vec2 g,float sd,float nr){float w=vnoise(vec2(g.x*.9,g.y*8.)+sd*17.3),r=sin(g.y*230.+w*15.+sd*40.)*.5+.5;return mix(.5,r*.55+.45*vnoise(vec2(g.x*22.,g.y*820.)+sd*9.),nr);}
// x: distance to the seam between two planks, y: random number of the plank, z: distance to a butt joint
vec3 plank(vec2 g,float pw,float lg){float r=floor(g.y/pw),q=hash12(vec2(r,3.1)),x=g.x/lg+q*7.,i=floor(x);return vec3((.5-abs(g.y/pw-r-.5))*pw,hash12(vec2(r,i)),(.5-abs(x-i-.5))*lg);}
float band(float a,float b,float x,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}`;
const FS_BODY = /* glsl */`
float kd=floor(vC.a*255.+.5),rg=.5,mt=0.,h=0.,em=0.;vec3 c=vC.rgb*vC.rgb,vN0=vObj;vec2 g=vTag.xy;float px=length(fwidth(vObj)),nr=smoothstep(.007,.0012,px),md=smoothstep(.05,.01,px),aa=px*.6+1e-4,y=vObj.y;
if(kd==0.||kd==12.||kd==13.||kd==9.){ // smooth shells
 float n=vnoise3(vObj*vec3(3.1,5.,2.3));rg=.20+.12*n;c*=.93+.10*n;
 if(kd==13.){c*=diffuse;float cr=1.-smoothstep(.028-aa,.028+aa,y);c=mix(c,vec3(.70,.66,.57)*(.9+.15*n),cr);c=mix(c,vec3(.78),band(.036,.050,y,aa)*.9);float sc=vnoise(vec2(vObj.z*2.3+y*9.,y*190.+vObj.x*70.));c=mix(c,vec3(.55),smoothstep(.88,.97,sc)*nr*.30);rg=.28+.15*n+.2*smoothstep(.85,.95,sc)*nr;h=n*.0012;}
 if(kd==9.){c=vec3(.012,.017,.02);rg=.05;}
#ifdef CATPARTS
 if(kd==12.){float z=vObj.z;vec3 red=vec3(.56,.020,.016),blk=vec3(.012,.013,.015);
  float a=.60+.13*sin((z+2.1)*.82),t=.17*smoothstep(-2.5,-.6,z)*(1.-.75*smoothstep(-.2,4.,z)),e=abs(y-a);c=mix(c,blk,1.-smoothstep(t-aa,t+aa,e));float b=a-t-.07;c=mix(c,red,(1.-smoothstep(.028-aa,.028+aa,abs(y-b)))*smoothstep(-2.0,-1.7,z));b=a+t+.05;c=mix(c,red,(1.-smoothstep(.014-aa,.014+aa,abs(y-b)))*smoothstep(-1.6,-1.2,z));
  vec2 s=vec2(z+2.92,y-.585);float d=length(s),wv=s.y+.030*sin(z*11.),cut=step(s.y,.02)*smoothstep(.022-aa,.022+aa,abs(fract(wv/.105+.4)-.5)*.105+.004);cut=max(cut,step(.02,s.y));c=mix(c,mix(c,red,cut),1.-smoothstep(.325-aa,.325+aa,d));c=mix(c,blk,1.-smoothstep(.008-aa,.008+aa,abs(d-.355)));
  c=mix(c,red,band(.135,.165,y,aa));c=mix(c,blk,1.-smoothstep(.11-aa,.11+aa,y));rg=mix(rg,.55,1.-step(.11,y));}
#endif
 float st=smoothstep(.30,.02,y)*smoothstep(-.02,.03,y)*max(step(11.5,kd),step(.5,vTag.w)*step(kd,.5));c=mix(c,c*vec3(.80,.76,.60),st*smoothstep(.35,.7,vnoise(vec2(vObj.z*9.+vObj.x*9.,y*1.6)))*.7);
}else if(kd==1.||kd==2.||kd==10.){ // planks: varnished, teak deck, painted
 float pw=kd==2.?.052:.115;vec3 p=plank(g,pw,kd==2.?1.9:3.4);float sd=vTag.z+p.y*9.,w=grain(g,sd,nr),seam=smoothstep(.0045+aa,.0015,min(p.x,p.z));
 if(kd==2.){float wr=vnoise(vObj.xz*1.7+vTag.z);vec3 k=mix(c,vec3(.36,.33,.29),.35+.4*wr);c=k*(.72+.34*w)*(.82+.36*p.y);c=mix(c,vec3(.018),seam*.93);h=w*.0004-seam*.0008;rg=.72;}
 else if(kd==1.){float wr=fbm3(vObj*1.3);c*=vec3(.96,1.13,1.10)*(.55+.72*w)*(.70+.60*p.y);c=mix(c,c*vec3(1.35,1.22,1.12)+.012,smoothstep(.5,.75,wr)*.5);c*=1.-.72*seam*md;h=w*.00025-seam*.0016;rg=.27+.25*smoothstep(.45,.8,wr)+.08*w;}
 else{float wr=fbm3(vObj*vec3(2.,3.,1.6)+vTag.z),chip=smoothstep(.84,.88,vnoise(vec2(g.x*7.,g.y*60.)+sd)*.55+wr*.75);c*=.90+.16*wr;c=mix(c,vec3(.23,.16,.10)*(.6+.7*w),chip*.9*md);c*=1.-.35*seam*md;h=-seam*.001-chip*.0004+w*.00012;rg=.42+.35*chip+.15*wr;}
 if(vTag.w>.5){float wl=.13+.018*sin(vObj.z*.4),f=1.-smoothstep(wl-aa,wl+aa,y);vec3 b=vTag.w<1.5?vec3(.33,.035,.022):vTag.w<2.5?vec3(.03,.07,.17):vec3(.02,.025,.028);float n=fbm3(vObj*vec3(5.,9.,5.));b*=.7+.6*n;b=mix(b,vec3(.050,.075,.022),smoothstep(.10,-.12,y+.12*n)*smoothstep(.35,.65,n)*.75);c=mix(c,b,f);c=mix(c,vec3(.66,.63,.56),band(wl,wl+.035,y,aa)*.85);rg=mix(rg,.8,f);c*=1.-.35*smoothstep(.40,.14,y)*(1.-f)*vnoise(vec2(vObj.z*11.,y*1.5));}
}else if(kd==3.){float n=vnoise3(vObj*vec3(19.));mt=1.;rg=.24+.22*n;c*=.88+.14*n;
}else if(kd==4.){float r=max(vTag.z,.003),q=abs(sin(3.14159*3.*(g.y+g.x/(r*8.)))),f=smoothstep(r*.9,r*.25,px);c*=mix(.74,.42+.66*q,f)*(.85+.3*vnoise(vec2(g.x*40.,g.y*9.)));h=q*r*.35*f;rg=.92;
}else if(kd==5.||kd==14.){float n=fbm3(vObj*vec3(6.)),w=sin(g.x*2600.)*sin(g.y*2600.);c*=.86+.26*n+.07*w*nr*smoothstep(.0012,.0004,px);h=n*.004;rg=.88;
}else if(kd==6.){float n=vnoise3(vObj*31.);c*=.8+.4*n;rg=.55+.25*n;
}else if(kd==7.){ // years under water
 float n=fbm3(vObj*vec3(3.3)+vTag.z),w=grain(g,vTag.z,1.),b=vnoise3(vObj*38.),m=fbm3(vObj*9.+5.);c=mix(vec3(.105,.080,.050),vec3(.20,.17,.12),w)*(.55+.9*n);c=mix(c,vec3(.085,.105,.045),smoothstep(.42,.66,n)*.65);
 float up=.5+.6*n;float en=smoothstep(.52,.70,m);c=mix(c,mix(vec3(.29,.26,.20),vec3(.33,.16,.17),smoothstep(.55,.75,vnoise3(vObj*2.6+3.)))*(.45+.75*b),en*.72*up);h=w*.0015+en*(.010+.010*b)+n*.008;rg=.95;
}else if(kd==8.){em=uNight;c*=.9;rg=.2;
}else if(kd==11.){ // buoys with growth at the waterline
 float n=fbm3(vObj*vec3(4.)),s=vnoise3(vObj*vec3(5.,2.2,5.)+vTag.z);c*=.84+.26*n;c=mix(c,vec3(.80,.79,.74),smoothstep(.62,.80,s)*smoothstep(.0,.25,y)*.30);rg=.42+.2*n;
 float gr=smoothstep(.10,-.03,y-.09*n+.03),b=vnoise3(vObj*46.);c=mix(c,mix(vec3(.030,.050,.014),vec3(.17,.15,.085),smoothstep(.55,.8,b)*smoothstep(-.02,-.14,y))*(.6+.8*n),gr*.95);h=gr*(b*.012+n*.01);rg=mix(rg,.85,gr);
}else{float n=vnoise(vec2(g.x*13.,g.y*50.));c*=.55+.6*n+.5*g.x;rg=.8;}
diffuseColor.rgb=c;`;
export function boatMaterial(ctx, { cat = null, color = '#ffffff', side = THREE.FrontSide } = {}) {
  const S = shared(ctx), m = new THREE.MeshStandardMaterial({ color, side }); if (cat) m.defines = { ...m.defines, CATPARTS: 1 };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uPx: S.uPx, uTime: ctx.uniforms.uTime, uNight: ctx.uniforms.uNight }, cat || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VS_HEAD).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 pP=position;\n#ifdef CATPARTS\npart(pP,objectNormal,aTag);\n#endif').replace('#include <begin_vertex>', `vec3 transformed=pP;\n${VS_BODY}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FS_HEAD).replace('#include <color_fragment>', FS_BODY).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(rg,.04,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mt;')
      .replace('#include <normal_fragment_maps>', 'normal=bumpB(-vViewPosition,normal,vec2(dFdx(h),dFdy(h))*smoothstep(.03,.004,px),faceDirection);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=c*em*9.;'); };
  m.customProgramCacheKey = () => 'bay-boat' + (cat ? '-cat' : ''); return m;
}
export function boatDepth(cat) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); if (!cat) return m; m.defines = { ...m.defines, CATPARTS: 1 }; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uPx: { value: 0 }, uTime: { value: 0 } }, cat); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VS_HEAD).replace('#include <begin_vertex>', 'vec3 transformed=position,nD=vec3(0.,1.,0.);part(transformed,nD,aTag);'); }; m.customProgramCacheKey = () => 'bay-boat-depth-cat'; return m; }
// Uniforms of the view: uPx = metres one drawn pixel covers at 1 m, halved; frame number for moving dither.
const S = new WeakMap(); export function shared(ctx) { let s = S.get(ctx); if (!s) S.set(ctx, (s = { uPx: { value: 0.0006 }, uFr: { value: 0 } })); return s; }
export function viewUniforms(ctx) { const s = shared(ctx), P = ctx.pipeline, H = P?.iH || P?.H || 700; s.uPx.value = 1.15 * Math.tan(ctx.camera.fov * Math.PI / 360) / H; s.uFr.value = P?.taa ? P.frameN % 32 : 0; }
// Square-meshed netting. gx, gy in metres; cell and thread in the uniforms. Far away the holes turn into a dither that the temporal filter smooths.
export function netMaterial(ctx, { cell = 0.045, thread = 0.0055, color = '#a39a83' } = {}) {
  const S = shared(ctx), m = new THREE.MeshStandardMaterial({ color, roughness: 0.93, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uFr: S.uFr, uNet: { value: new THREE.Vector2(cell, thread) } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTag;varying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=aTag.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vG;uniform float uFr;uniform vec2 uNet;${GLSL_NOISE}`).replace('#include <color_fragment>', `vec2 q=mat2(.7071,.7071,-.7071,.7071)*vG/uNet.x,wob=(vec2(vnoise(q*.7),vnoise(q*.7+9.))-.5)*.35;q+=wob;vec2 fw=fwidth(q),e=abs(fract(q)-.5);e=.5-e;float w=uNet.y/uNet.x*.5,kn=1.7*w-length(e);vec2 a=smoothstep(w+fw*.6,max(w-fw*.6,0.),e)*min(vec2(1.),2.*w/fw+.25);float cov=max(max(a.x,a.y),smoothstep(-.02,.02,kn)),far=smoothstep(.16,.40,max(fw.x,fw.y));
 float ig=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFr*5.588238,vec2(.06711056,.00583715))));cov=mix(cov,.36,smoothstep(.35,.9,max(fw.x,fw.y)));if(cov<mix(.42,clamp(ig,.02,.98),far))discard;diffuseColor.rgb*=.62+.55*max(1.-e.x/w*.6,1.-e.y/w*.6)*(1.-far)+.35*far;diffuseColor.rgb*=.8+.4*vnoise(vG*3.);`); };
  m.customProgramCacheKey = () => 'bay-net'; return m;
}
export function netDepth() { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('void main() {', 'void main() {if(mod(floor(gl_FragCoord.x)+2.*floor(gl_FragCoord.y),3.)>.5)discard;'); }; m.customProgramCacheKey = () => 'bay-net-depth'; return m; }
// ---------- levels of moving bodies ----------
// One mesh that holds all its detail levels; the pass and the distance choose the part of the index that is drawn.
export function levelMesh(ctx, geos, material, dist, { far = true } = {}) {
  const nv = geos.reduce((a, g) => a + g.attributes.position.count, 0), ni = geos.reduce((a, g) => a + g.index.count, 0), g = new THREE.BufferGeometry(), I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni), R = []; let v = 0, o = 0; for (const k in geos[0].attributes) { const a = geos[0].attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(new a.array.constructor(nv * a.itemSize), a.itemSize, a.normalized)); }
  for (const q of geos) { for (const k in g.attributes) g.attributes[k].array.set(q.attributes[k].array, v * g.attributes[k].itemSize); const x = q.index.array; for (let i = 0; i < x.length; i++) I[o + i] = x[i] + v; R.push([o, x.length, q.userData.main ?? x.length]); o += x.length; v += q.attributes.position.count; } g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = geos[0].boundingSphere.clone(); g.userData.ranges = R; return hooks(ctx, new THREE.Mesh(g, material), dist, far);
}
export function hooks(ctx, mesh, dist, far = true) {
  const R = mesh.geometry.userData.ranges, max = R.length - 1, pick = (cam) => { const pass = passOf(ctx, cam); _v.setFromMatrixPosition(mesh.matrixWorld); const d = _v.distanceTo(ctx.camera.position) * (pass === MAIN ? 1 : pass === NEAR ? 2 : 3); let l = 0; while (l < dist.length && d > dist[l]) l++; if (pass === FAR) l = max; else if (pass !== MAIN) l = Math.max(1, l); const r = R[Math.min(l, max)]; mesh.geometry.setDrawRange(r[0], pass === FAR && !far ? 0 : r[mesh.userData.bare ? 2 : 1]); };
  mesh.castShadow = mesh.receiveShadow = true; mesh.onBeforeRender = (r, s, cam) => pick(cam); mesh.onBeforeShadow = (r, o, c, cam) => pick(cam); mesh.geometry.setDrawRange(R[0][0], R[0][1]); return mesh;
}
export const box = (x, y, z, hx, hy, hz, yaw = 0) => ({ kind: 'obb', x, y, z, hx, hy, hz, yaw });
// Local boxes into the world; only position and heading of the matrix are used.
export function toWorld(boxes, m, into) { const e = m.elements, yaw = Math.atan2(e[8], e[10]), c = Math.cos(yaw), s = Math.sin(yaw); return boxes.map((b, i) => Object.assign(into?.[i] || {}, b, { x: e[12] + b.x * c + b.z * s, y: e[13] + b.y, z: e[14] - b.x * s + b.z * c, yaw: (b.yaw || 0) + yaw })); }
