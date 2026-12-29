// Small helpers shared by the canoe and the paddle: parametric surfaces and a procedural wood material.
import * as THREE from '../../lib/three.module.min.js';
import { GLSL_NOISE } from '../core/noise.js';
// f(u,v) -> [x,y,z]; tag(u,v) -> [grain metres, across metres, seed, kind]. closed = v wraps round.
export function surf(nu, nv, f, tag, { closed = false, flip = false } = {}) {
  const P = [], N = [], T = [], I = [], e = 1e-3; const w = (v) => (closed ? v - Math.floor(v) : v);
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv, p = f(u, w(v)); P.push(...p); T.push(...tag(u, v));
    const a = f(Math.max(u - e, 0), w(v)), b = f(Math.min(u + e, 1), w(v)), c = f(u, closed ? w(v - e) : Math.max(v - e, 0)), d = f(u, closed ? w(v + e) : Math.min(v + e, 1));
    const x = [0, 1, 2].map((k) => b[k] - a[k]), y = [0, 1, 2].map((k) => d[k] - c[k]); let n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; const l = Math.hypot(...n) || 1; N.push(...n.map((q) => (flip ? -q : q) / l));
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; flip ? I.push(a, a + 1, b, b, a + 1, b + 1) : I.push(a, b, a + 1, b, b + 1, a + 1); }
  return { P, N, T, I };
}
export function merge(list) {
  const P = [], N = [], T = [], I = []; for (const g of list) { const b = P.length / 3; for (const v of g.P) P.push(v); for (const v of g.N) N.push(v); for (const v of g.T) T.push(v); for (const i of g.I) I.push(i + b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aTag', new THREE.Float32BufferAttribute(T, 4)); g.setIndex(I); return g;
}
// Rounded bar swept along a path c(u) with half sizes a (side axis) and b (up axis).
export function bar(nu, c, a, b, seed, kind = 0, side = () => [1, 0, 0], up = () => [0, 1, 0], pw = 0.45, len = 1, nv = 12) {
  const f = (u, v) => { const p = c(u), s = side(u), t = up(u), k = v * Math.PI * 2, x = Math.cos(k), y = Math.sin(k), A = typeof a === 'function' ? a(u) : a, Bb = typeof b === 'function' ? b(u) : b, X = Math.sign(x) * Math.abs(x) ** pw * A, Y = Math.sign(y) * Math.abs(y) ** pw * Bb; return [0, 1, 2].map((i) => p[i] + s[i] * X + t[i] * Y); };
  const g = surf(nu, nv, f, (u, v) => [u * len, v * 0.1, seed, kind], { closed: true }); // orient outwards
  const m = Math.floor(nu / 2) * (nv + 1), c0 = c(Math.floor(nu / 2) / nu), d = [0, 1, 2].reduce((q, k) => q + (g.P[m * 3 + k] - c0[k]) * g.N[m * 3 + k], 0); if (d < 0) { for (let i = 0; i < g.N.length; i++) g.N[i] *= -1; for (let i = 0; i < g.I.length; i += 3) [g.I[i + 1], g.I[i + 2]] = [g.I[i + 2], g.I[i + 1]]; }
  for (const end of [0, 1]) { const b0 = g.P.length / 3, p = c(end), q = c(end ? 1 - 1e-3 : 1e-3), n = [0, 1, 2].map((k) => p[k] - q[k]), l = Math.hypot(...n) || 1, row = end * nu * (nv + 1); g.P.push(...p); g.N.push(...n.map((v) => v / l)); g.T.push(end * len, 0, seed, kind);
    for (let j = 0; j <= nv; j++) { g.P.push(...g.P.slice((row + j) * 3, (row + j) * 3 + 3)); g.N.push(...n.map((v) => v / l)); g.T.push(end * len, 0.03, seed, kind); }
    for (let j = 0; j < nv; j++) { const A = b0 + 1 + j, C = A + 1, P = g.P, o = [0, 1, 2].map((k) => P[A * 3 + k] - p[k]), r = [0, 1, 2].map((k) => P[C * 3 + k] - p[k]), dd = (o[1] * r[2] - o[2] * r[1]) * n[0] + (o[2] * r[0] - o[0] * r[2]) * n[1] + (o[0] * r[1] - o[1] * r[0]) * n[2]; dd > 0 ? g.I.push(b0, A, C) : g.I.push(b0, C, A); } }
  return g;
}
export const BUMP = /* glsl */`
vec3 bumpN(vec3 sp,vec3 n,vec2 dh,float fd){vec3 sx=normalize(dFdx(sp))*length(dFdx(sp)),sy=dFdy(sp),r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1)*fd;vec3 g=sign(det)*(dh.x*r1+dh.y*r2);return normalize(abs(det)*n-g+1e-12);}`;
export const TAG_VS = (m) => { m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTag;varying vec4 vTag;varying vec3 vObj;varying vec3 vObN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTag=aTag;vObj=position;vObN=normal;'); };
// Varnished ash / cedar. vTag: x along the grain, y across, z seed, w tone (0 ash, 1 cedar, 2 dark stained, 3 cane)
export const WOOD_GLSL = /* glsl */`
float woodH(vec2 g,float sd){float w=fbm2(vec2(g.x*1.6,g.y*22.)+sd*7.3);float ring=sin((g.y*150.+w*13.+sd*5.));float fine=vnoise(vec2(g.x*34.,g.y*1700.)+sd*31.);return ring*.5+.5+fine*.35;}
vec3 woodC(vec2 g,float sd,float tone){float h=woodH(g,sd),k=fbm2(vec2(g.x*2.3,g.y*9.)+sd*3.1);vec3 a=mix(vec3(.50,.315,.155),vec3(.66,.46,.255),h*.75);vec3 b=mix(vec3(.30,.135,.058),vec3(.46,.235,.105),h*.75);vec3 d=mix(vec3(.13,.058,.028),vec3(.22,.105,.05),h*.75);
 vec3 c=tone<.5?a:tone<1.5?b:d;return c*(.72+.5*k)*(.9+.2*hash12(vec2(sd,3.7)));}`;
export function woodMaterial(rough = 0.42) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: rough, clearcoat: 0.35, clearcoatRoughness: 0.28 });
  m.onBeforeCompile = (s) => { TAG_VS(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vTag;varying vec3 vObj;varying vec3 vObN;${GLSL_NOISE}${WOOD_GLSL}${BUMP}`)
    .replace('#include <color_fragment>', `vec2 gr=vTag.xy;diffuseColor.rgb=woodC(gr,vTag.z,vTag.w);float wear=smoothstep(.56,.78,fbm3(vObj*7.));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.58,.55),wear*.7);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness+.22*wear+.1*vnoise(vObj.xz*60.);')
    .replace('#include <normal_fragment_maps>', `{float h=woodH(gr,vTag.z);float fw=max(length(dFdx(gr)),length(dFdy(gr)));float a=.00016*smoothstep(.012,.001,fw);float hx=woodH(gr+dFdx(gr),vTag.z),hy=woodH(gr+dFdy(gr),vTag.z);normal=bumpN(-vViewPosition,normal,vec2(hx-h,hy-h)*a,faceDirection);}`); };
  m.customProgramCacheKey = () => 'larch-wood'; return m;
}
