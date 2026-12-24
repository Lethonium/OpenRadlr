// Plants around the camera: maquis cushions, palms, samphire, grass, small herbs, needle litter, cones and twigs. All on layer 1.
// The method is that of the crater's ground cover: all instances sit in one float texture, the land is cut into cells, each cell owns fixed
// rows of it, and what is drawn is a short list of blocks of eight. Walking costs one small upload per new cell and allocates nothing.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, lerp, clamp } from '../../core/noise.js';
import { GROUND_ATLAS, CUT, groundAtlas } from './vegetation-textures.js';
import { TRANSMIT, EDGE } from './vegetation-pines.js';

// radius = how far it is shown, from = share of the radius where it starts to thin out, shadow = casts one close to the camera.
export const KINDS = [
  { id: 'shrub', radius: 24, from: 0.88, shadow: true }, { id: 'palm', radius: 48, from: 0.94, shadow: true }, { id: 'samphire', radius: 34, from: 0.7, shadow: true }, { id: 'tuft', radius: 36, from: 0.55, shadow: true }, { id: 'patch', radius: 26, from: 0.6 },
  { id: 'turf', radius: 12.5, from: 0.2, look: 'BLADE' }, { id: 'sprig', radius: 19, from: 0.4 }, { id: 'debris', radius: 11, from: 0.4, look: 'SOLID' }, { id: 'distant', radius: 49, from: 0.94, after: 24 }]; // distant: the same shrubs with a third of the leaves
const REACH = 49, DISTANT = KINDS.length - 1, CELLS = Object.keys(GROUND_ATLAS.cells);
export const K = Object.fromEntries(KINDS.map((k, i) => [k.id, i])), CI = Object.fromEntries(CELLS.map((k, i) => [k, i])), CELL = 8, FINE = 4;
const BLOCK = 8, ROW = 256, ROWS = 2, STRIDE = 12, SHADOW = 13; // instances per block and texture row, rows per cell, floats per instance, shadow distance in metres

function geometry(kind) {
  const p = [], n = [], u = [], a = [], w = [], c = [], ix = [], X = [], Y = [], r = rng(kind.length * 31 + 5);
  const v = (x, y, z, nx, ny, nz, s, t, ao, flex, part = 0, col = [1, 1, 1], side = [0, 0, 0]) => { const l = Math.hypot(nx, ny, nz) || 1; p.push(x, y, z); n.push(nx / l, ny / l, nz / l); u.push(s, t); a.push(255, clamp(ao) * 255, flex * 255, part * 255); w.push(...side); c.push(...col.map((q) => clamp(Math.sqrt(q)) * 255), 255); return p.length / 3 - 1; };
  // the two sides of a card, corners as they were made: with them the shader shrinks it to the opaque part of its picture
  const span = (I) => { const e = (i, j) => [0, 1, 2].map((k) => p[i * 3 + k] - p[j * 3 + k]), x = e(I[1], I[0]), y = e(I[0], I[2]); for (const i of I) { X[i] = x; Y[i] = y; } };
  // upright card rooted at (x, y, z), leaning by `lean` towards yaw
  const card = (yaw, wd, h, off, lean, base = 0, ao0 = 0.35, part = 0) => { const co = Math.cos(yaw), s = Math.sin(yaw), I = []; for (const j of [0, 1]) for (const i of [-1, 1]) { const o = off + Math.sin(lean) * h * j, x = i * wd / 2; I.push(v(x * co + o * s, base + Math.cos(lean) * h * j - 0.02, -x * s + o * co, s * (0.55 + 0.3 * lean) + x * co, 0.9, co * (0.55 + 0.3 * lean) - x * s, i * 0.5 + 0.5, 1 - j, lerp(ao0, 1, j), j * 0.8, part)); } ix.push(I[0], I[1], I[2], I[1], I[3], I[2]); span(I); };
  if (kind === 'shrub' || kind === 'distant') { // leafy cards all over a dome, a dark core behind them
    const fine = kind === 'shrub', m = fine ? 40 : 12, S = fine ? 0.36 : 0.54; for (let i = 0; i < m; i++) { const u = (i + 0.5) / m, y = lerp(0.97, 0.02, u), q = Math.sqrt(1 - y * y), yaw = i * 2.39996 + r.range(-0.25, 0.25), lean = Math.min(0.95, Math.acos(y) * r.range(0.4, 0.68)), h = S * r.range(0.85, 1.2), sx = Math.sin(yaw), sz = Math.cos(yaw), out = 0.43 * q * r.range(0.86, 1.06), high = lerp(0.46, 0.2, Math.pow(1 - y, 1.3)) * r.range(0.9, 1.08), dx = sx * Math.sin(lean), dy = Math.cos(lean), dz = sz * Math.sin(lean), roll = r.range(-0.75, 0.75), cx = Math.cos(yaw + roll), cz = -Math.sin(yaw + roll), bx = sx * out - dx * h * 0.62, by = Math.max(-0.05, high - dy * h * 0.72), bz = sz * out - dz * h * 0.62, I = [];
      for (const j of [0, 1]) for (const k of [-1, 1]) { const X = k * S * 0.66; I.push(v(bx + dx * h * j + cx * X, by + dy * h * j, bz + dz * h * j + cz * X, sx * q * 0.9 + cx * k * 0.25, y * 0.9 + 0.4, sz * q * 0.9 + cz * k * 0.25, k * 0.5 + 0.5, 1 - j, lerp(0.42 + 0.34 * y, 0.66 + 0.34 * y, j), j * 0.4)); } ix.push(I[0], I[1], I[2], I[1], I[3], I[2]); span(I); }
    const A = fine ? 9 : 6, ring = [0.31, 0.24].map((q, j) => Array.from({ length: A }, (_, i) => { const t = (i + j * 0.5) / A * 6.283; return v(Math.cos(t) * q, j * 0.17 - 0.04, Math.sin(t) * q, Math.cos(t), 0.5, Math.sin(t), 0.5, 0.5, 0.12 + 0.12 * j, 0, 1); })), top = v(0, 0.24, 0, 0, 1, 0, 0.5, 0.5, 0.3, 0, 1); for (let i = 0; i < A; i++) { const k = (i + 1) % A; ix.push(ring[0][i], ring[1][i], ring[0][k], ring[0][k], ring[1][i], ring[1][k], ring[1][i], top, ring[1][k]); }
  } else if (kind === 'palm') for (let i = 0; i < 15; i++) { // each leaf: a stalk and a fan that tips over
    const yaw = i * 2.39996, e = lerp(1.5, 0.55, i / 15) + r.range(-0.12, 0.12), L = r.range(0.42, 0.58), W = r.range(0.34, 0.42), s = Math.sin(yaw), co = Math.cos(yaw), row = []; let R = 0, h = 0.02; for (let j = 0; j <= 3; j++) { const el = e - j * j * 0.13, q = [0, 0.42, 0.78, 1.12][j], pq = j ? [0, 0.42, 0.78, 1.12][j - 1] : 0; R += Math.cos(el) * L * (q - pq); h += Math.sin(el) * L * (q - pq); row.push([-1, 1].map((k) => v(R * s + k * W * co, h - (j > 1 ? 0.02 : 0), R * co - k * W * s, s * 0.5 - Math.sin(el) * s * 0.6 + k * co * 0.3, 0.9, co * 0.5 - Math.sin(el) * co * 0.6 - k * s * 0.3, k * 0.5 + 0.5, 1 - j / 3, lerp(0.3, 1, j / 3), j / 3 * 0.6))); if (j) { const [P, Q] = [row[j - 1], row[j]]; ix.push(P[0], P[1], Q[0], P[1], Q[1], Q[0]); } } }
  else if (kind === 'samphire') { for (let i = 0; i < 11; i++) card(i * 2.39996, 0.6, 0.46 * r.range(0.85, 1.1), 0.012 * i - 0.02, r.range(0.05, 0.3) + i * 0.07, -0.05, 0.4); // flower heads (part = 1 takes the other picture): shallow domes on top
    for (let i = 0; i < 9; i++) { const yaw = i * 2.39996 + 0.7, d = 0.09 + 0.036 * i, x = Math.sin(yaw) * d, z = Math.cos(yaw) * d, y = 0.5 - d * 0.42 + r.range(-0.03, 0.04), R = r.range(0.075, 0.11), tx = Math.sin(yaw) * d * 1.5, tz = Math.cos(yaw) * d * 1.5, o = v(x, y + 0.02, z, tx, 1, tz, 0.5, 0.5, 1, 0.8, 1), ring = Array.from({ length: 6 }, (_, k) => { const t = k / 6 * 6.283 + i, X = Math.cos(t), Z = Math.sin(t); return v(x + X * R, y - (X * tx + Z * tz) * R - 0.012, z + Z * R, tx + X * 0.5, 0.9, tz + Z * 0.5, 0.5 + X * 0.49, 0.5 + Z * 0.49, 0.9, 0.8, 1); }); for (let k = 0; k < 6; k++) ix.push(o, ring[(k + 1) % 6], ring[k]); const s = Math.cos(yaw) * 0.006, t = -Math.sin(yaw) * 0.006, A = v(x * 0.4 - s, 0.12, z * 0.4 - t, 0, 1, 0, 0.5, 0.52, 0.6, 0.3, 1), B = v(x * 0.4 + s, 0.12, z * 0.4 + t, 0, 1, 0, 0.51, 0.5, 0.6, 0.3, 1); ix.push(A, B, o); } }
  else if (kind === 'tuft') for (let i = 0; i < 5; i++) card(i * 1.2566 + r.range(-0.3, 0.3), 0.46, 0.46 * r.range(0.8, 1.1), 0.02, r.range(0, 0.34));
  else if (kind === 'sprig') for (let i = 0; i < 5; i++) card(i * 1.2566 + r.range(-0.2, 0.2), 0.95, 1 * r.range(0.86, 1.05), r.range(0, 0.08), i < 2 ? 0.05 : r.range(0.35, 0.75), 0, 0.3);
  else if (kind === 'patch') { const I = []; for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) I.push(v((i / 2 - 0.5) * 0.9, 0.014, (j / 2 - 0.5) * 0.9, 0, 1, 0, i / 2, j / 2, 0.95, 0)); for (const k of [0, 1, 3, 4]) ix.push(I[k], I[k + 3], I[k + 1], I[k + 1], I[k + 3], I[k + 4]); }
  else if (kind === 'turf') for (let i = 0; i < 11; i++) { const y = r() * 6.283, d = 0.2 * Math.sqrt(r()), bx = Math.cos(y) * d, bz = Math.sin(y) * d, f = y + r.range(-1.3, 1.3), L = r.range(0.08, 0.24) * lerp(1.1, 0.75, d / 0.2), out = r.range(0.3, 1.1), dx = Math.cos(f), dz = Math.sin(f), W = r.range(0.002, 0.0034), tw = r.range(-0.5, 0.5), sx = -Math.sin(f + tw), sz = Math.cos(f + tw), part = r(), col = r() < 0.7 ? [1, 1, 1] : [0.75, 0.82, 0.6], P = (t, side, k) => { const o = out * L * t * t * 0.8, h = L * t * (1 - 0.32 * out * t); return v(bx + dx * o, h - 0.012, bz + dz * o, dx * -0.5 + sx * side * 0.35, 0.95, dz * -0.5 + sz * side * 0.35, side, t, lerp(0.34, 1, Math.pow(t, 0.7)), t, part, col, [sx * W * k * side, 0, sz * W * k * side]); }, A = P(0, -1, 0.8), B = P(0, 1, 0.8), C = P(0.5, -1, 1), D = P(0.5, 1, 1), T = P(1, 0, 0); ix.push(A, B, C, B, D, C, C, D, T); }
  else { // debris: two twigs and two cones, one of them open
    const tube = (x, z, yaw, L, R, part, col) => { const co = Math.cos(yaw), s = Math.sin(yaw), rings = []; for (let j = 0; j < 3; j++) { const t = j / 2 - 0.5, off = (j === 1 ? 1 : -0.4) * L * r.range(0.03, 0.1), k = R * [1.15, 0.9, 0.55][j]; rings.push([0, 1, 2].map((i) => { const b = i * 2.0944 + 0.5, cy = Math.cos(b), sy = Math.sin(b), lx = off + cy * k; return v(x + co * t * L - s * lx, R * 0.9 + sy * k, z + s * t * L + co * lx, -s * cy, sy, co * cy, j * 3 + L * 40, i / 3, 0.62 + 0.38 * Math.max(0, sy), 0, part, col); })); } for (const j of [0, 1]) for (let i = 0; i < 3; i++) { const k = (i + 1) % 3; ix.push(rings[j][i], rings[j][k], rings[j + 1][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]); } };
    tube(-0.06, 0.09, 0.5, 0.4, 0.0045, 0.05, [0.24, 0.2, 0.17]); tube(0.14, -0.1, 2.3, 0.22, 0.003, 0.5, [0.3, 0.26, 0.22]);
    const cone = (cx, cz, yaw, L, R, open, part) => { const co = Math.cos(yaw), s = Math.sin(yaw), A = 7, rows = 6, G = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: A }, (_, i) => { const t = j / rows, b = (i + (j & 1) * 0.5) / A * 6.283, rad = R * Math.sqrt(Math.max(0.02, Math.sin(Math.PI * Math.pow(0.05 + 0.95 * t, 0.65)))) * (j & 1 ? 1.12 + open * 0.25 : 0.94 - open * 0.3), lx = (t - 0.5) * L, ly = Math.sin(b) * rad, lz = Math.cos(b) * rad; return v(cx + lx * co - lz * s, R * 0.85 + ly, cz + lx * s + lz * co, (t - 0.4) * co - Math.cos(b) * s, Math.sin(b) + 0.1, (t - 0.4) * s + Math.cos(b) * co, i, j, (j & 1 ? 1 : 0.45) * (0.65 + 0.35 * Math.sin(b)), 0, part, j & 1 ? [0.36, 0.24, 0.15] : [0.13, 0.08, 0.05]); })); for (let j = 0; j < rows; j++) for (let i = 0; i < A; i++) { const k = (i + 1) % A, o = j & 1, P = G[j], Q = G[j + 1]; if (o) ix.push(P[i], Q[k], Q[i], P[i], P[k], Q[k]); else ix.push(P[i], P[k], Q[i], P[k], Q[k], Q[i]); } };
    cone(0.06, 0.13, 0.7, 0.085, 0.021, 0.2, 0.3); cone(-0.13, -0.12, 2.6, 0.075, 0.026, 1, 0.7); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('aV', new THREE.BufferAttribute(new Uint8Array(a), 4, true)); g.setIndex(ix); if (X.length) for (const [k, q] of [['aX', X], ['aY', Y]]) g.setAttribute(k, new THREE.Float32BufferAttribute(Array.from({ length: p.length / 3 }, (_, i) => q[i] || [0, 0, 0]).flat(), 3)); if (kind === 'turf') g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 3)); if (kind === 'turf' || kind === 'debris') g.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(c), 4, true)); return g;
}
const VS = /* glsl */`attribute float aB;attribute vec4 aV;varying vec4 vV;varying vec3 vP,vTi;varying float vF,vI;
#ifdef COVER_BLADE
attribute vec3 aW;
#endif
#if defined(COVER_BLADE)||defined(COVER_SOLID)
attribute vec4 aC;
#endif
#ifdef COVER_TRIM
attribute vec3 aX,aY;vec2 uvT;
#endif
uniform highp sampler2D tI;uniform vec4 uCell[${CELLS.length}],uTrim[${CELLS.length}];uniform vec3 uR;uniform float uTime,uGust;uniform vec3 uWind,uEye;`;
// The instance: place and size, then tilt, turn and stretch, then colour with the picture's number and a random number in the fraction.
const FETCH = /* glsl */`int ik=int(aB+.5)+gl_InstanceID%${BLOCK};ivec2 ip=ivec2((ik%${ROW})*3,ik/${ROW});vec4 I0=texelFetch(tI,ip,0),I1=texelFetch(tI,ip+ivec2(1,0),0),I2=texelFetch(tI,ip+ivec2(2,0),0);
 vec3 cN=vec3(I1.x,sqrt(max(1.-dot(I1.xy,I1.xy),.01)),I1.y),cX=vec3(1.-cN.x*cN.x/(1.+cN.y),-cN.x,-cN.x*cN.z/(1.+cN.y)),cZ=vec3(-cN.x*cN.z/(1.+cN.y),-cN.z,1.-cN.z*cN.z/(1.+cN.y));
 {float c=cos(I1.z),s=sin(I1.z);vec3 x=c*cX-s*cZ;cZ=s*cX+c*cZ;cX=x;}mat3 cR=mat3(cX,cN,cZ);vec3 cS=I0.w*vec3(1.,I1.w,1.);
 float iRnd=fract(I2.w)*1.0101,iD=distance(I0.xz,uEye.xz),iT=uR.x*mix(uR.y,1.,iRnd);vF=I0.w>0.?1.-smoothstep(iT-uR.z,iT,iD):0.;
#ifdef AFTER
 vF*=smoothstep(AFTER*.8,AFTER*.9,iD+(1.-iRnd)*AFTER*.1);
#endif
vI=iRnd;vV=aV;vTi=I2.rgb;
#if defined(COVER_BLADE)||defined(COVER_SOLID)
 vTi*=aC.rgb*aC.rgb;
#endif
#ifdef USE_MAP
 {int ic=int(I2.w);
 #ifdef COVER_FLOWER
 if(aV.w>.5){ic=UMBEL;vTi=mix(vTi,vec3(1.),.6);}
 #endif
 vec4 k=uCell[ic];
 #ifdef COVER_TRIM
 vec4 tr=uTrim[ic];uvT=dot(aX,aX)>0.?mix(tr.xy,tr.zw,uv):uv;vMapUv=k.xy+uvT*k.zw;
 #else
 vMapUv=k.xy+uv*k.zw;
 #endif
 }
#endif
`;
const PLACE = /* glsl */`
#ifdef COVER_BLADE
#define TALL .5
#else
#define TALL min(1.,I0.w*1.4)
#endif
 vec3 q=position;
#ifdef COVER_TRIM
 q+=aX*(uvT.x-uv.x)+aY*(uvT.y-uv.y);
#endif
#ifdef COVER_SOLID
 q*=step(fract(iRnd*7.31+aV.w),.6);
#endif
#ifdef COVER_BLADE
 float gr=clamp(vF*1.5-aV.w*.5,0.,1.);q*=vec3(1.,mix(.3,1.,gr),1.);q+=aW*gr*(1.+iD*.17)/max(I0.w,.3);
#endif
#ifdef COVER_CORE
 if(aV.w>.5&&int(I2.w)==DEAD)q*=0.; // dead shrubs are see-through
#endif
 vec3 transformed=cR*(q*cS);
#if defined(COVER_SOLID)||defined(COVER_DEPTH)
 transformed*=vF;
#endif
 {float g=length(uWind.xz)*(.25+uGust*(.7+.5*sin(uTime*1.3-dot(I0.xz,uWind.xz)*.35))),f=aV.z;
  transformed+=vec3(uWind.x,0.,uWind.z)*g*f*f*TALL*(.026+.018*sin(uTime*2.9+I0.x*2.3+I0.z*1.7))+f*g*.004*vec3(sin(uTime*6.+position.x*20.+I0.x),0.,sin(uTime*5.3+position.z*20.+I0.z));}
 transformed+=I0.xyz;vP=transformed;if(vF<=0.)transformed=vec3(0.,-900.,0.);`;
const DITHER = `if(vF<1.){
#ifdef ALPHA_TO_COVERAGE
 diffuseColor.a*=vF;
#else
 if(vF<=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFr*5.588238,vec2(.06711056,.00583715)))))discard;
#endif
}`;
const FHEAD = /* glsl */`varying vec4 vV;varying vec3 vP,vTi;varying float vF,vI;uniform float uFr;
float cn2(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.547);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
`;
const LOOK = {
  CARD: 'vec4 lf=texture2D(map,vMapUv);float vTrans=.62;diffuseColor=vec4(lf.rgb*vTi,lf.a);\n#ifdef COVER_CORE\ndiffuseColor.rgb*=1.4;if(vV.w>.5){diffuseColor=vec4(vec3(.018,.026,.011)*vTi,1.);vTrans=0.;}\n#endif\n',
  BLADE: 'float vTrans=.6*vV.y;diffuseColor=vec4(mix(vTi*vec3(.55,.60,.45),mix(vTi,vec3(.46,.37,.20),.5*vV.z*vV.z)*1.45,smoothstep(.0,.8,vV.z)),1.);',
  SOLID: 'float vTrans=0.;{float wq=length(dFdx(vP))+length(dFdy(vP)),a=cn2(vP.xz*330.+vP.y*210.);diffuseColor=vec4(vTi*(.72+.56*mix(a,.5,smoothstep(.0015,.005,wq))),1.);}' };
export function coverMaterials(ctx) {
  const map = groundAtlas(ctx.quality.aniso), U = ctx.uniforms, uEye = { value: new THREE.Vector3() }, e = 3, A = GROUND_ATLAS, uCell = { value: CELLS.map((k) => { const c = A.cells[k]; return new THREE.Vector4((c[0] + e) / A.w, (c[1] + e) / A.h, (c[2] - 2 * e) / A.w, (c[3] - 2 * e) / A.h); }) }, uTrim = { value: A.trim.map((q) => new THREE.Vector4(...q)) }, out = { uEye, map, tI: { value: null }, uFr: { value: 0 }, mat: {}, depth: {}, geo: {} };
  const bind = (s, k, R) => Object.assign(s.uniforms, { uTime: U.uTime, uGust: U.uGust, uWind: U.uWind, uEye, uCell, uTrim, uFr: out.uFr, tI: out.tI, uR: { value: new THREE.Vector3(R, k.from, R * 0.1) } });
  const vert = (s) => s.replace('#include <common>', `#include <common>\n${VS}`).replace('#include <uv_vertex>', `#include <uv_vertex>\n${FETCH}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(cR*(normal/vec3(1.,I0.w>0.?I1.w:1.,1.)));').replace('#include <begin_vertex>', PLACE);
  for (const k of KINDS) {
    const look = k.look || 'CARD', card = look === 'CARD', geo = geometry(k.id), core = k.id === 'shrub' || k.id === 'distant', own = { ...(geo.attributes.aX ? { COVER_TRIM: 1 } : {}), ...(core ? { COVER_CORE: 1, DEAD: CI.dead } : {}), ...(k.id === 'samphire' ? { COVER_FLOWER: 1, UMBEL: CI.umbel } : {}) }, m = new THREE.MeshStandardMaterial({ map: card ? map : null, roughness: core ? 0.62 : 0.85, side: THREE.DoubleSide, ...(card ? { alphaTest: CUT, alphaToCoverage: ctx.quality.samples > 0 } : {}) });
    m.defines = { ...m.defines, ['COVER_' + look]: 1, ...own, ...(k.after ? { AFTER: k.after.toFixed(1) } : {}) }; m.name = 'bay-' + k.id; if (k.id === 'patch') { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
    m.onBeforeCompile = (s) => { bind(s, k, k.radius); s.vertexShader = vert(s.vertexShader);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FHEAD}`).replace('#include <map_fragment>', LOOK[look]).replace('#include <color_fragment>', '').replace('#include <alphatest_fragment>', card ? EDGE + DITHER : '').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);').replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${TRANSMIT}`)
        .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse*=mix(.2,1.1,vV.y);reflectedLight.indirectSpecular*=vV.y*${core ? '.6' : '.3'};reflectedLight.directDiffuse*=mix(.4,1.,vV.y);reflectedLight.directSpecular*=vV.y*.35;`); }; m.customProgramCacheKey = () => 'bay-cover'; out.mat[k.id] = m; out.geo[k.id] = geo;
    if (k.shadow) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5, side: THREE.DoubleSide }); d.defines = { COVER_DEPTH: 1, ...own }; d.onBeforeCompile = (s) => { bind(s, k, Math.min(k.radius, SHADOW)); s.vertexShader = vert(s.vertexShader); }; d.customProgramCacheKey = () => 'bay-cover-depth'; out.depth[k.id] = d; }
  }
  return out;
}

// ---- streaming ----
export function stream() { let a = 0; const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.range = (lo, hi) => lo + (hi - lo) * f(); f.seed = (s) => { a = s >>> 0; }; return f; }
export class Tray { constructor(cap) { this.cap = cap; this.d = new Float32Array(cap * STRIDE); this.k = new Uint8Array(cap); this.n = 0; } }
// tilt 1 = square to the ground, 0 = upright. rgb = tint.
export function push(T, kind, cell, x, y, z, nr, s, sy, tilt, yaw, cr, cg, cb) {
  if (T.n >= T.cap) return; const nx = nr.x * tilt, nz = nr.z * tilt, ny = nr.y * tilt + 1 - tilt, l = Math.hypot(nx, ny, nz), o = T.n * STRIDE, d = T.d; T.k[T.n++] = kind; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = s; d[o + 4] = nx / l; d[o + 5] = nz / l; d[o + 6] = yaw; d[o + 7] = sy; d[o + 8] = cr; d[o + 9] = cg; d[o + 10] = cb; d[o + 11] = cell;
}
const tray = new Tray(ROW * ROWS), _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _f = new THREE.Frustum();
// A square window of cells that wraps around: cell (i, j) always lives in slot (i mod M, j mod M).
class Grid {
  constructor(size, radius, row0, fine) { const M = (this.M = Math.ceil((2 * radius + 1.5 * size) / size) + 1), n = (this.n = M * M); Object.assign(this, { size, radius, row0, fine, pending: true, ei: 1e6, ej: 1e6 }); this.ci = new Int32Array(n).fill(1e6); this.cj = new Int32Array(n).fill(1e6); this.lo = new Float32Array(n); this.hi = new Float32Array(n); this.end = new Uint16Array(n * KINDS.length); this.start = new Uint16Array(n * KINDS.length); this.live = new Uint8Array(n); this.order = new Int32Array(n); this.seen = new Uint8Array(n); this.key = new Float32Array(n); }
  slot(i, j) { const M = this.M; return (((i % M) + M) % M) * M + (((j % M) + M) % M); }
  next(x, z) { const S = this.size, ci = Math.floor(x / S), cj = Math.floor(z / S), h = this.M >> 1, R = this.radius + S * 0.72; let bd = R * R, bi = 1e6, bj = 0; for (let i = ci - h; i <= ci + h; i++) for (let j = cj - h; j <= cj + h; j++) { const s = this.slot(i, j); if (this.ci[s] === i && this.cj[s] === j) continue; const a = (i + 0.5) * S - x, b = (j + 0.5) * S - z, d = a * a + b * b; if (d < bd) { bd = d; bi = i; bj = j; } } if (bi === 1e6) { this.pending = false; return false; } this.ti = bi; this.tj = bj; return true; }
}
// sow = { base(J, T, r, until), fine(J, T, r, until) }: fills the tray for cell (J.i, J.j) in slices, true when done
export class GroundCover {
  constructor(ctx, mats, sow) {
    this.ctx = ctx; this.mats = mats; this.sow = sow; this.object = new THREE.Group(); this.object.name = 'bay-cover'; this.meshes = []; this.base = new Grid(CELL, REACH, 0, false); this.fine = new Grid(FINE, 19, this.base.n * ROWS, true); this.grids = [this.fine, this.base]; const rows = (this.base.n + this.fine.n) * ROWS, q = Math.max(1, Math.min(1.4, ctx.quality.veg));
    this.data = new Float32Array(rows * ROW * STRIDE); const t = (this.tex = new THREE.DataTexture(this.data, ROW * 3, rows, THREE.RGBAFormat, THREE.FloatType)); t.needsUpdate = true; this.ranges = Array.from({ length: ROWS }, () => ({ start: 0, count: 0 }));
    KINDS.forEach((k) => { const g = mats.geo[k.id].clone(), list = new THREE.InstancedBufferAttribute(new Float32Array(Math.ceil(1800 * q)), 1, false, BLOCK); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); list.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aB', list); g.instanceCount = 0; const m = new THREE.Mesh(g, mats.mat[k.id]); m.name = 'bay-' + k.id; m.layers.set(1); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = !!k.shadow; if (k.shadow) m.customDepthMaterial = mats.depth[k.id]; m.visible = false; Object.assign(m.userData, { list, range: { start: 0, count: 0 }, near: 0, all: 0 });
      if (k.shadow) { m.onBeforeShadow = (r, o, c, sc) => { g.instanceCount = sc.right > 200 ? 0 : m.userData.near; }; m.onAfterShadow = () => { g.instanceCount = m.userData.all; }; } this.meshes.push(m); this.object.add(m); });
    this.tally = new Int32Array(KINDS.length); this.job = { on: false, grid: null, i: 0, j: 0, k: 0, held: -1 }; this.r = stream(); this.last = new THREE.Vector3(1e9, 0, 0); this.mark = new THREE.Vector3(1e9, 0, 0); this.eye = new THREE.Vector3(1e9, 0, 0); this.dirty = true;
  }
  // Moves the finished tray into its rows, sorted by kind and rounded up to whole blocks. Plants are ranked: the last go first with distance.
  store(G, slot, i, j, T) {
    const row = G.row0 + slot * ROWS, o0 = row * ROW * STRIDE, D = this.data, max = ROWS * ROW, w = KINDS.length; let at = 0, lo = 1e9, hi = -1e9; this.tally.fill(0); for (let p = 0; p < T.n; p++) this.tally[T.k[p]]++;
    for (let k = 0; k < w; k++) { const s0 = at; G.start[slot * w + k] = at / BLOCK; let c = 0; for (let p = 0; p < T.n && at < max; p++) if (T.k[p] === k) { const a = o0 + at * STRIDE, b = p * STRIDE; for (let q = 0; q < STRIDE; q++) D[a + q] = T.d[b + q]; D[a + 11] += 0.985 * (1 - (c++ + 0.5) / Math.max(1, this.tally[k])); const y = T.d[b + 1]; if (y < lo) lo = y; if (y > hi) hi = y; at++; } if (at > s0) while (at % BLOCK) { D[o0 + at * STRIDE + 3] = 0; at++; } G.end[slot * w + k] = at / BLOCK; }
    G.ci[slot] = i; G.cj[slot] = j; G.live[slot] = at > 0 ? 1 : 0; G.lo[slot] = lo; G.hi[slot] = hi; this.dirty = true; if (!at) return; for (let k = 0; k < ROWS; k++) { const n = Math.min(ROW, at - k * ROW); if (n <= 0) break; const q = this.ranges[k]; q.start = o0 + k * ROW * STRIDE; q.count = n * STRIDE; if (!this.whole) this.tex.updateRanges.push(q); } this.tex.needsUpdate = true;
  }
  step(until) {
    const J = this.job; for (;;) { if (!J.on) { const G = this.fine.pending && this.fine.next(this.eye.x, this.eye.z) ? this.fine : this.base.pending && this.base.next(this.eye.x, this.eye.z) ? this.base : null; if (!G) return; J.on = true; J.grid = G; J.i = G.ti; J.j = G.tj; J.k = 0; J.held = -1; tray.owner = this; tray.n = 0; }
      if (tray.owner !== this) { J.k = 0; J.held = -1; tray.owner = this; tray.n = 0; } // the other view of a split screen used the tray meanwhile: this cell starts again
      if (!this.sow[J.grid.fine ? 'fine' : 'base'](J, tray, this.r, until)) return; J.on = false; this.store(J.grid, J.grid.slot(J.i, J.j), J.i, J.j, tray); if (until !== Infinity) return; }
  }
  /** Sows the cells of a square anew: what grows there has changed. */
  forget({ x, z }, half) { this.job.on = false; for (const G of this.grids) for (let s = 0; s < G.n; s++) if (Math.abs((G.ci[s] + 0.5) * G.size - x) < half && Math.abs((G.cj[s] + 0.5) * G.size - z) < half) { G.ci[s] = 1e6; G.pending = true; } }
  setEye(p) { this.mats.uEye.value.copy(p); this.mats.tI.value = this.tex; }
  update(p) {
    const P = this.ctx.pipeline; this.mats.uFr.value = P?.taa ? P.frameN % 32 : 0; this.setEye(p); this.eye.copy(p); for (const G of this.grids) { const a = Math.floor(p.x / G.size), b = Math.floor(p.z / G.size); if (a !== G.ei || b !== G.ej) { G.ei = a; G.ej = b; G.pending = true; this.sort(G); } }
    if (this.last.distanceToSquared(p) > 24 * 24) { this.job.on = false; this.whole = true; this.step(Infinity); this.whole = false; this.tex.clearUpdateRanges(); this.tex.needsUpdate = true; } // first frame or a jump: everything at once
    else if (this.job.on || this.fine.pending || this.base.pending) this.step(performance.now() + 0.7); this.last.copy(p); this.cull(p);
  }
  // Slots by distance, nearest first. Insertion sort on an almost sorted list.
  sort(G) { const O = G.order, D = G.key, h = G.M >> 1; let n = 0; for (let i = G.ei - h; i < G.ei - h + G.M; i++) for (let j = G.ej - h; j < G.ej - h + G.M; j++) { const s = G.slot(i, j), a = i - G.ei, b = j - G.ej; D[s] = a * a + b * b; O[n++] = s; } for (let i = 1; i < n; i++) { const s = O[i], d = D[s]; let k = i - 1; while (k >= 0 && D[O[k]] > d) { O[k + 1] = O[k]; k--; } O[k + 1] = s; } this.dirty = true; }
  inView(x, y, z, h, v) { const P = _f.planes; for (let i = 0; i < 6; i++) { const n = P[i].normal; if (n.x * x + n.y * y + n.z * z + P[i].constant + (Math.abs(n.x) + Math.abs(n.z)) * h + Math.abs(n.y) * v < 0) return false; } return true; }
  cull(p) {
    const c = this.ctx.camera, w = KINDS.length; _m.multiplyMatrices(c.projectionMatrix, _w.copy(c.matrixWorld).invert()); _f.setFromProjectionMatrix(_m); let change = this.dirty || this.mark.distanceToSquared(p) > 0.7;
    for (const G of this.grids) { const V = G.seen, S = G.size, reach = G.radius + S * 0.7072, h = S / 2 + 1; for (let s = 0; s < G.n; s++) { let v = 0; if (G.live[s]) { const x = (G.ci[s] + 0.5) * S, z = (G.cj[s] + 0.5) * S, d = Math.hypot(x - p.x, z - p.z); if (d < reach) { v = d - S * 0.7072 < SHADOW ? 2 : 0; if (this.inView(x, (G.lo[s] + G.hi[s]) / 2 + 0.6, z, h, (G.hi[s] - G.lo[s]) / 2 + 1.2)) v |= 1; } } if (V[s] !== v) { V[s] = v; change = true; } } }
    if (!change) return; this.dirty = false; this.mark.copy(p);
    for (let k = 0; k < w; k++) { const m = this.meshes[k], u = m.userData, A = u.list.array, kind = KINDS[k], R = kind.radius, cast = !!kind.shadow, t = k === DISTANT ? K.shrub : k; let n = 0; u.near = 0;
      for (let pass = cast ? 0 : 1; pass < 2; pass++) { for (const G of this.grids) { const V = G.seen, O = G.order, S = G.size; for (let q = 0; q < G.n; q++) { const s = O[q], v = V[s]; if (!v || (cast ? pass === (v & 2 ? 1 : 0) : !(v & 1))) continue; const a = G.start[s * w + t], b = G.end[s * w + t]; if (a === b) continue; const d = Math.hypot((G.ci[s] + 0.5) * S - p.x, (G.cj[s] + 0.5) * S - p.z), near = Math.max(0, d - S * 0.7072); if (near > R || (k === DISTANT && d + S * 0.7072 < kind.after * 0.75)) continue; const o = (G.row0 + s * ROWS) * ROW, e1 = a + Math.ceil((b - a) * clamp((1 - near / R) / (1 - kind.from))); for (let e = a; e < e1 && n < A.length; e++) A[n++] = o + e * BLOCK; } } if (pass === 0) u.near = n * BLOCK; }
      u.all = m.geometry.instanceCount = n * BLOCK; m.visible = n > 0; if (n) { u.range.count = n; const l = u.list; l.clearUpdateRanges(); l.updateRanges.push(u.range); l.needsUpdate = true; } }
  }
  // Workbench: shows a tray as it is.
  fill(T) { let at = 0; const D = this.data; D.fill(0); this.meshes.forEach((m, k) => { const A = m.userData.list.array; let n = 0; for (let p = 0; p < T.n; p++) if (T.k[p] === (k === DISTANT ? K.shrub : k)) { if (at % BLOCK === 0 && n < A.length) A[n++] = at; D.set(T.d.subarray(p * STRIDE, (p + 1) * STRIDE), at * STRIDE); D[at * STRIDE + 11] += 0.98; at++; } at = Math.ceil(at / BLOCK) * BLOCK; m.userData.all = m.userData.near = m.geometry.instanceCount = n * BLOCK; m.visible = n > 0; m.userData.list.clearUpdateRanges(); m.userData.list.needsUpdate = true; }); this.tex.needsUpdate = true; this.mats.tI.value = this.tex; }
  dispose() { if (tray.owner === this) tray.owner = null; this.tex.dispose(); for (const m of this.meshes) m.geometry.dispose(); }
}
