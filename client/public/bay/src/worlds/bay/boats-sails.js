// Mainsail and jib of the catamaran. A few hundred points are bent on the CPU every frame: belly, twist, gusts and flapping are then right in the
// picture, in the shadow map and in the mirror alike. The cloth lets the sun through.
import * as THREE from '../../../lib/three.module.min.js';
import { clamp, lerp, smoothstep, GLSL_NOISE } from '../../core/noise.js';
export const RIG = { mastZ: -0.75, foot: 2.98, head: 12.25, boomL: 3.3, tack: [0, 1.22, -3.99], jhead: [0, 10.1, -0.98] };
const MU = 13, MV = 26, JU = 10, JV = 18, TT = 9, TS = 5, SH = 2, A = Math.sin, luffZ = 0.075;
const chordM = (v) => lerp(3.15, 1.25, v ** 1.05) + 0.34 * A(v * Math.PI) * (1 - v * 0.2); // foot, square head, roach
const camber = (u) => A(Math.PI * u ** 0.72);
export function createSails(ctx) {
  const nM = (MU + 1) * (MV + 1), nJ = (JU + 1) * (JV + 1), nT = TT * (TS + 1) * 2, nS = SH * 2 * 3, nF = 7 * 6, N = nM + nJ + nT + nS + nF, P = new Float32Array(N * 3), Q = new Float32Array(N * 3), T = new Float32Array(N * 4), I = [];
  const quad = (b, w, i, j) => I.push(b + i * w + j, b + (i + 1) * w + j, b + i * w + j + 1, b + (i + 1) * w + j, b + (i + 1) * w + j + 1, b + i * w + j + 1);
  for (let i = 0; i < MV; i++) for (let j = 0; j < MU; j++) quad(0, MU + 1, i, j); for (let i = 0; i < JV; i++) for (let j = 0; j < JU; j++) quad(nM, JU + 1, i, j);
  const oT = nM + nJ, oS = oT + nT, oF = oS + nS; for (let k = 0; k < TT; k++) for (let i = 0; i < TS; i++) quad(oT + k * (TS + 1) * 2, 2, i, 0); for (let k = 0; k < SH; k++) for (let j = 0; j < 3; j++) { const b = oS + k * 6, a = j, c = (j + 1) % 3; I.push(b + a, b + c, b + 3 + a, b + c, b + 3 + c, b + 3 + a); } for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) quad(oF, 6, i, j);
  for (let i = 0; i <= MV; i++) for (let j = 0; j <= MU; j++) { const v = i / MV; T.set([j / MU * chordM(v), v * (RIG.head - RIG.foot), 0, chordM(v)], (i * (MU + 1) + j) * 4); }
  for (let k = 0; k < TT; k++) for (let i = 0; i <= TS; i++) for (let j = 0; j < 2; j++) T.set([i / TS, j, 2, k], (oT + (k * (TS + 1) + i) * 2 + j) * 4); for (let k = 0; k < nS; k++) T.set([0, 0, 3, 0], (oS + k) * 4); for (let k = 0; k < nF; k++) T.set([0, (k / 6 | 0) / 6 * 9, 1, 2.6], (oF + k) * 4);
  const g = new THREE.BufferGeometry(), aP = new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage), aN = new THREE.BufferAttribute(Q, 3).setUsage(THREE.DynamicDrawUsage), aT = new THREE.BufferAttribute(T, 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', aP); g.setAttribute('normal', aN); g.setAttribute('aS', aT); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6.5, 0), 8);
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.62 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;varying vec4 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=aS;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vS;${GLSL_NOISE}\nfloat thr=.42;`)
      .replace('#include <color_fragment>', `vec3 c=vec3(.80,.79,.75),red=vec3(.60,.028,.022),blk=vec3(.018,.019,.022);float u=vS.x,y=vS.y,k=vS.z,L=vS.w,px=length(fwidth(vS.xy)),aa=px*.6+1e-4,sm=0.;
if(k<.5){ // mainsail: panels, seven battens, red head over a black band, a half-set sun
 float t=y+.18*u,p=abs(fract(t/1.16+.5)-.5)*1.16;sm=smoothstep(.022+aa,.012,p)*.5;float bz=y-.09*u,b=abs(fract(bz/1.26+.12)-.5)*1.26,bt=smoothstep(.034+aa,.026,b);
 float e=y-6.35-.62*u;c=mix(c,red,smoothstep(-aa,aa,e));c=mix(c,blk,smoothstep(.10+aa,.10,abs(e+.02)));c=mix(c,blk,smoothstep(.03+aa,.03,abs(e+.30)));
 vec2 q=vec2(u-1.55,y-3.15);float d=length(q),w=q.y+.05*sin(u*6.);float cut=q.y>.05?1.:smoothstep(.045-aa,.045+aa,abs(fract(w/.24+.4)-.5)*.24+.006);c=mix(c,mix(c,red,cut),smoothstep(.74+aa,.74,d));c=mix(c,blk,smoothstep(.018+aa,.018,abs(d-.80)));
 c*=1.-.22*sm;c=mix(c,c*.60,bt);thr*=1.-.45*bt-.3*sm;float ed=min(u,L-u);c=mix(c,vec3(.70,.69,.66),smoothstep(.055+aa,.055,ed)*.7);thr*=mix(.45,1.,smoothstep(.05,.07,ed));}
else if(k<1.5){ // jib: radial panels, red leech stripe, clear window near the foot
 float t=(y*.92+.45*u)/1.05,p=abs(fract(t)-.5)*1.05;sm=smoothstep(.020+aa,.011,p)*.5;c*=1.-.22*sm;float e=L-u;c=mix(c,red,smoothstep(.20+aa,.20,abs(e-.36)));c=mix(c,blk,smoothstep(.025+aa,.025,abs(e-.64)));vec2 q=abs(vec2(u-1.15,y-1.05))-vec2(.42,.17);float w=length(max(q,0.))-.06;c=mix(c,vec3(.34,.40,.42),smoothstep(aa,-aa,w));c=mix(c,blk,smoothstep(.012+aa,.012,abs(w)));thr*=1.-.3*sm;thr=mix(thr,.85,smoothstep(aa,-aa,w));float ed=min(u,e);thr*=mix(.45,1.,smoothstep(.04,.06,ed));}
else if(k<2.5){c=mod(L,2.)<.5?vec3(.62,.03,.03):vec3(.03,.30,.10);thr=.3;}else{c=vec3(.55,.53,.48);thr=0.;}
float cl=vnoise(vS.xy*vec2(1.7,2.9))*.6+vnoise(vS.xy*vec2(7.,5.))*.4;c*=.92+.13*cl;diffuseColor.rgb=c;`)
      .replace('#include <normal_fragment_maps>', '{float h=(cl*.010+sm*.0012)*smoothstep(.05,.008,px);vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1)*faceDirection;vec3 gg=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);normal=normalize(abs(det)*normal-gg+1e-12);}')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void RE_Direct_Sail(const in IncidentLight dl,const in vec3 gp,const in vec3 gn,const in vec3 gv,const in vec3 cn,const in PhysicalMaterial mt,inout ReflectedLight rl){RE_Direct_Physical(dl,gp,gn,gv,cn,mt,rl);float b=max(0.,-dot(gn,dl.direction));rl.directDiffuse+=dl.color*b*thr*mt.diffuseColor*sqrt(max(mt.diffuseColor,vec3(0.)))*RECIPROCAL_PI*1.25;}
#undef RE_Direct
#define RE_Direct RE_Direct_Sail`); };
  m.customProgramCacheKey = () => 'bay-sail'; const mesh = new THREE.Mesh(g, m); mesh.name = 'sails'; mesh.castShadow = mesh.receiveShadow = true;
  const e1 = [0, 0, 0], put = (o, x, y, z) => { P[o * 3] = x; P[o * 3 + 1] = y; P[o * 3 + 2] = z; };
  const normals = (b, nv, nu) => { const w = nu + 1; for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) { const o = (b + i * w + j) * 3, a = (b + i * w + Math.min(j + 1, nu)) * 3, c = (b + i * w + Math.max(j - 1, 0)) * 3, d = (b + Math.min(i + 1, nv) * w + j) * 3, e = (b + Math.max(i - 1, 0) * w + j) * 3; const ax = P[d] - P[e], ay = P[d + 1] - P[e + 1], az = P[d + 2] - P[e + 2], bx = P[a] - P[c], by = P[a + 1] - P[c + 1], bz = P[a + 2] - P[c + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z); if (l < 1e-7) { x = 1; y = z = 0; l = 1; } Q[o] = x / l; Q[o + 1] = y / l; Q[o + 2] = z / l; } };
  // side: +1 wind from port, the sails stand to starboard. boom = its angle (positive to starboard).
  function shape(S, t, gust) {
    const { hoist, side, luff, fill, trim, boom } = S, H = RIG.head - RIG.foot, top = H * hoist, bel = fill * (0.105 + 0.045 * (1 - trim)) * (0.92 + 0.08 * gust), tw = (0.10 + 0.30 * (1 - trim)) * side * (0.35 + 0.65 * fill), fl = luff * hoist;
    for (let i = 0; i <= MV; i++) { const v = i / MV, y = top - (1 - v) * H, down = clamp(-y / 0.5), yy = RIG.foot + Math.max(0, y) + (y < 0 ? 0.05 * A(i * 2.4) : 0), c = chordM(v), a = boom + tw * v ** 1.3 + fl * 0.10 * A(t * 5.1 - v * 4), sa = A(a), ca = Math.cos(a), k = c * lerp(1, 0.97, bel * 3);
      for (let j = 0; j <= MU; j++) { const u = j / MU, w = side * bel * c * camber(u) * (0.6 + 0.4 * A(Math.PI * Math.min(1, v * 0.8 + 0.18))) * smoothstep(-0.02, 0.06, v) + fl * c * (0.035 + 0.10 * u) * u * (A(t * 13.5 - u * 7.5 + v * 5) + 0.45 * A(t * 21 - u * 12 - v * 9)) * smoothstep(0, 0.15, v + 0.02) + fill * 0.010 * c * u * u * A(t * 9 - v * 14) * (0.3 + gust), W = w * (1 - down) + down * 0.10 * A(i * 1.9 + j); const d = luffZ + u * k; put(i * (MU + 1) + j, sa * d + ca * W, yy + u * 0.09 * (1 - down) * (1 - v), RIG.mastZ + ca * d - sa * W); } }
    normals(0, MV, MU);
    // jib: unrolls from the forestay, its loose edge ends in the clew
    const un = clamp(hoist * 1.15 - 0.15), K0 = RIG.tack, K1 = RIG.jhead, ja = side * lerp(0.62, 0.20, trim) + fl * 0.12 * A(t * 6.3), foot = 2.72, cx = K0[0] + A(ja) * foot * un, cy = K0[1] + 0.62 * un, cz = K0[2] + Math.cos(ja) * foot * un;
    for (let i = 0; i <= JV; i++) { const v = i / JV * 0.985, lx = lerp(K0[0], K1[0], v), ly = lerp(K0[1], K1[1], v), lz = lerp(K0[2], K1[2], v), hx = K0[0] + (K1[0] - K0[0]) * un, tx = lerp(cx, lerp(K0[0], hx, 1), v), ty = lerp(cy, K1[1], v), tz = lerp(cz, K1[2] + 0.06, v); const dx = tx - lx, dy = ty - ly, dz = tz - lz, c = Math.hypot(dx, dy, dz) || 1e-3, nx = side * dz / c, nz = -side * dx / c, full = Math.max(0.05, foot * (1 - v)), twist = side * tw * side * 0.42 * v * (1 - v) * 4 * foot * un, hol = 0.05 * A(v * Math.PI);
      for (let j = 0; j <= JU; j++) { const u = j / JU, w = bel * 1.12 * c * camber(u) + Math.abs(twist) * u * u * 0.5 + fl * c * (0.04 + 0.11 * u) * u * (A(t * 15 - u * 7 + v * 6) + 0.4 * A(t * 24 - u * 11 - v * 8)), q = u * (1 - hol), o = nM + i * (JU + 1) + j; put(o, lx + dx * q + nx * w, ly + dy * q, lz + dz * q + nz * w); T[o * 4] = u * un * full + full * (1 - un); T[o * 4 + 1] = v * 8.8; T[o * 4 + 2] = 1; T[o * 4 + 3] = full; } }
    normals(nM, JV, JU);
    // the roll on the forestay
    const r0 = 0.020 + 0.040 * Math.sqrt(1 - un); for (let i = 0; i <= 6; i++) for (let j = 0; j < 6; j++) { const v = i / 6, a = j / 5 * Math.PI * 2, r = r0 * (1 - 0.6 * v), o = (oF + i * 6 + j); put(o, lerp(K0[0], K1[0], v) + Math.cos(a) * r, lerp(K0[1], K1[1], v), lerp(K0[2], K1[2], v) + A(a) * r); Q[o * 3] = Math.cos(a); Q[o * 3 + 1] = 0; Q[o * 3 + 2] = A(a); }
    // telltales: 6 on the jib, 3 on the leech of the mainsail
    for (let k = 0; k < TT; k++) { const jib = k < 6, lev = jib ? [0.22, 0.45, 0.68][k >> 1] : [0.35, 0.6, 0.85][k - 6], sd = jib ? (k % 2 ? 1 : -1) : 0, w = jib ? JU + 1 : MU + 1, b = jib ? nM : 0, row = Math.round(lev * (jib ? JV : MV)), col = jib ? 2 : MU, o = (b + row * w + col) * 3, o2 = (b + row * w + (jib ? 4 : MU - 2)) * 3; e1[0] = (P[o2] - P[o]) * (jib ? 1 : -1); e1[1] = (P[o2 + 1] - P[o + 1]) * (jib ? 1 : -1); e1[2] = (P[o2 + 2] - P[o + 2]) * (jib ? 1 : -1); const l = Math.hypot(...e1) || 1, on = (jib ? un > 0.9 : hoist > 0.97) ? 0.24 : 0, stream = clamp(fill * 1.2 - luff * 0.5), dirt = (sd && sd !== Math.sign(side)) || !sd ? 1 : 0.8;
      for (let i = 0; i <= TS; i++) { const q = i / TS * on, f = (0.012 + 0.05 * (1 - stream * dirt)) * i / TS * A(t * 17 - i * 1.6 + k * 2), dr = -(1 - stream) * q * 0.75; for (let j = 0; j < 2; j++) { const O = oT + (k * (TS + 1) + i) * 2 + j, nx = Q[o], ny = Q[o + 1], nz = Q[o + 2], off = sd * 0.018 + f; put(O, P[o] + e1[0] / l * q + nx * off, P[o + 1] + e1[1] / l * q + ny * off + dr + (j - 0.5) * (on ? 0.022 : 0), P[o + 2] + e1[2] / l * q + nz * off); Q[O * 3] = nx; Q[O * 3 + 1] = ny; Q[O * 3 + 2] = nz; } } }
    // jib sheets, from the clew to a block on either side
    const c0 = (nM + JU) * 3; for (let k = 0; k < SH; k++) { const e = k ? 1 : -1, X = e * 0.95, Y = 0.95, Zz = -0.72, r = 0.006; for (let j = 0; j < 3; j++) { const a = j / 3 * 6.283, x = Math.cos(a) * r, y = A(a) * r; put(oS + k * 6 + j, P[c0] + x, P[c0 + 1] + y, P[c0 + 2]); put(oS + k * 6 + 3 + j, X + x, Y + y, Zz); for (const z of [0, 3]) { const o = (oS + k * 6 + z + j) * 3; Q[o] = Math.cos(a); Q[o + 1] = A(a); Q[o + 2] = 0; } } }
    aP.needsUpdate = aN.needsUpdate = aT.needsUpdate = true;
  }
  return { mesh, shape, dispose() { g.dispose(); m.dispose(); } };
}
