// Things in the hands: how any object is gripped, plus the small tools that belong to the work itself (brush, mug, stove logs).
import * as THREE from '../../lib/three.module.min.js';
import { GLSL_NOISE, clamp } from '../core/noise.js';
import { LIMB, basis } from './character-rig.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), F = LIMB[1].f, N = LIMB[1].n, A = V(0, 0, -1); // fingers, out of the palm, towards the thumb (right hand, bind pose)
// Finger bend that lays the fingertips on a round thing of radius r resting in the palm.
export function curlFor(r) { let best = 0.4, bd = 9; for (let c = 0.15; c < 1.35; c += 0.02) { const x = 0.088 + 0.036 * Math.cos(c), y = 0.036 * Math.sin(c), ex = x + 0.034 * Math.cos(2.25 * c), ey = y + 0.034 * Math.sin(2.25 * c), d = Math.abs(Math.hypot(ex - 0.082, ey - 0.012 - r) - r - 0.009); if (d < bd) { bd = d; best = c; } } return best; }
// Styles: stick (fist around the long axis), cup (upright, from the side), hang (by a handle at the top), palm (small things, palm up).
// The goods of forage.makeItem, by kind: r = radius the hand closes on, wide = radius of the whole thing, h = height, out = what sticks out points forward.
const KNOWN = { wood: { style: 'stick' }, log: { style: 'stick' }, lining: { style: 'stick' }, lakeweed: { style: 'hang' }, lantern: { style: 'hang' }, basket: { style: 'hang' }, berries: { style: 'cup', r: 0.009, h: 0.06 }, soup: { style: 'cup', r: 0.077, h: 0.065, out: true, drink: true }, tea: { style: 'cup', r: 0.054, wide: 0.041, h: 0.082, curl: 1.0, drink: true }, sealant: { style: 'cup', r: 0.046, h: 0.082, out: true }, mug: { style: 'cup', drink: true } };
export function gripOf(obj, want) {
  const u = obj.userData ?? {}, kind = String(u.kind ?? u.item ?? obj.name ?? '').toLowerCase().replace(/^item-/, ''), K = KNOWN[kind] ?? {}, p = obj.position.clone(), q = obj.quaternion.clone(), par = obj.parent; obj.removeFromParent(); obj.position.set(0, 0, 0); obj.quaternion.identity(); obj.updateMatrixWorld(true);
  const bb = new THREE.Box3(), b1 = new THREE.Box3(); obj.traverse((m) => { if (m.isMesh && m.name !== 'steam') { m.geometry.computeBoundingBox(); bb.union(b1.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)); } }); obj.position.copy(p); obj.quaternion.copy(q); par?.add(obj); if (bb.isEmpty()) bb.set(V(-0.03, -0.03, -0.03), V(0.03, 0.03, 0.03));
  const s = bb.getSize(V()), c = bb.getCenter(V()), L = [s.x, s.y, s.z], ax = L.indexOf(Math.max(...L)), mid = L.slice().sort((a, b) => a - b)[1], pt = u.grip?.isVector3 ? u.grip : null; let r = 0.03, curl = 0.4, wide, h = s.y;
  const style = want ?? (typeof u.grip === 'string' ? u.grip : null) ?? K.style ?? (/soup|tea|bowl|cup/.test(kind) ? 'cup' : /lantern|basket|bucket/.test(kind) ? 'hang' : L[ax] > 0.24 && L[ax] > mid * 1.7 ? 'stick' : 'palm'), off = V(), Q = new THREE.Quaternion(), at = V();
  if (style === 'cup') {
    r = K.r ?? Math.min(s.x, s.z) / 2; wide = K.wide ?? r; h = K.h ?? s.y; if (K.h) c.set(0, kind === 'berries' ? pt?.y ?? 0.03 : K.h / 2, 0); if (K.out) Q.copy(basis(F.clone(), A.clone(), N.clone().negate())); else Q.copy(basis(N.clone().negate(), A.clone(), F.clone().negate()));
    at.copy(F).multiplyScalar(0.082).addScaledVector(N, 0.012 + r); off.copy(c).negate(); curl = K.curl ?? curlFor(Math.min(r, 0.06));
  } else if (style === 'stick') { // the top of the thing lies in the palm
    c.setComponent(ax, c.getComponent(ax) - (u.gripShift ?? 0)); const o = L.filter((_, i) => i !== ax), up = N.clone().negate(); r = clamp((o[0] + o[1]) / 4, 0.008, 0.075); if (ax === 0) Q.copy(basis(A.clone(), up, V().crossVectors(A, up))); else if (ax === 1) Q.copy(basis(V().crossVectors(A, F), A.clone(), F.clone())); else Q.copy(basis(V().crossVectors(up, A), up, A.clone()));
    at.copy(F).multiplyScalar(0.082).addScaledVector(N, 0.012 + 0.9 * (ax === 1 ? r : Math.min(s.y / 2, 0.08))); off.copy(c).negate(); curl = curlFor(Math.min(r, 0.055));
  } else if (style === 'hang') { at.copy(F).multiplyScalar(0.090).addScaledVector(N, 0.020); off.set(pt ? -pt.x : -c.x, -(pt?.y ?? bb.max.y), pt ? -pt.z : -c.z); curl = 1.22; r = Math.max(s.x, s.z) / 2; }
  else { Q.copy(basis(V().crossVectors(N, F.clone().negate()), N, F.clone().negate())); at.copy(F).multiplyScalar(0.066).addScaledVector(N, 0.016); off.set(-c.x, -bb.min.y, -c.z); r = Math.max(s.x, s.z) / 2; curl = r > 0.06 ? 0.22 : 0.42; }
  return { style, at, q: Q, off, r, wide: wide ?? r, h, curl, drink: !!K.drink || (style === 'cup' && !K.style) };
}
let mat;
// id in aKind: 0 bark, 1 cut wood, 2 bristles, 3 enamel, 4 drink, 5 dark rim, 6 painted handle
function propMaterial() {
  if (mat) return mat; mat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind;varying float vK;varying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aKind;vO=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK;varying vec3 vO;${GLSL_NOISE}`).replace('#include <color_fragment>', `int kd=int(vK+.5);vec3 c=vec3(.2);float rg=.9;float an=atan(vO.z,vO.y);
      if(kd==0){float b=vnoise(vec2(an*4.,vO.x*26.)),k=vnoise(vec2(an*11.,vO.x*70.));c=mix(vec3(.055,.038,.027),vec3(.20,.145,.10),b*.6+k*.4);c=mix(c,vec3(.24,.25,.18),smoothstep(.66,.8,fbm3(vO*22.))*.5);}
      else if(kd==1){float r=length(vO.yz);float g=sin(r*1500.+fbm3(vO*40.)*7.)*.5+.5;c=mix(vec3(.42,.28,.15),vec3(.30,.18,.09),g*.55+.2*vnoise(vO.yz*300.));c=mix(c,vec3(.17,.09,.05),smoothstep(.024,.0,r)*.4);}
      else if(kd==2){c=mix(vec3(.16,.12,.075),vec3(.34,.27,.17),vnoise(vec2(an*20.,vO.x*30.)));c=mix(c,vec3(.23,.10,.025),smoothstep(.150,.175,vO.x));rg=mix(.85,.3,smoothstep(.150,.175,vO.x));}
      else if(kd==3){c=vec3(.33,.40,.40)*(.9+.2*fbm3(vO*30.));float sp=smoothstep(.80,.86,vnoise(vO.xy*760.+vO.z*510.));c=mix(c,vec3(.05,.07,.08),sp*.7);rg=.28;}
      else if(kd==4){c=vec3(.10,.03,.012);rg=.06;}
      else if(kd==5){c=vec3(.03,.035,.045);rg=.35;}
      else{c=vec3(.25,.075,.035)*(.75+.5*fbm3(vO*40.));c=mix(c,vec3(.30,.20,.11),smoothstep(.55,.7,vnoise(vec2(an*3.,vO.x*60.))));rg=.55;}
      diffuseColor.rgb=c;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;'); };
  mat.customProgramCacheKey = () => 'larch-hand-props'; return mat;
}
// Lathe around X. profile: [x, radius, kind]
function lathe(P, seg, wob = 0) {
  const p = [], k = [], I = []; for (let i = 0; i < P.length; i++) for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, w = 1 + wob * (Math.sin(a * 3 + P[i][0] * 9) + 0.6 * Math.sin(a * 7 + P[i][0] * 31 + 1)); p.push(P[i][0], Math.cos(a) * P[i][1] * w, Math.sin(a) * P[i][1] * w); k.push(P[i][2]); }
  for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(k, 1)); g.setIndex(I); g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < P.length; i++) { const a = i * (seg + 1), b = a + seg, v = V().fromBufferAttribute(n, a).add(V().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } return g;
}
const G = {}, mesh = (n, make) => { const m = new THREE.Mesh((G[n] ??= make()), propMaterial()); m.castShadow = m.receiveShadow = true; m.name = n; return m; };
export const createLog = () => mesh('log', () => lathe([[-0.165, 0.0001, 1], [-0.165, 0.040, 1], [-0.165, 0.041, 0], [-0.10, 0.046, 0], [-0.02, 0.0445, 0], [0.07, 0.047, 0], [0.165, 0.044, 0], [0.165, 0.043, 1], [0.165, 0.0001, 1]], 18, 0.035));
export const createBrush = () => { const m = mesh('brush', () => lathe([[-0.065, 0.0001, 6], [-0.063, 0.007, 6], [-0.03, 0.0115, 6], [0.02, 0.0095, 6], [0.075, 0.0125, 6], [0.095, 0.0135, 6], [0.0955, 0.0150, 5], [0.122, 0.0155, 5], [0.1225, 0.0150, 2], [0.150, 0.0175, 2], [0.176, 0.0125, 2], [0.180, 0.0001, 2]], 14)); m.userData.gripShift = 0.04; return m; };
// The mug stands along +Y like every other cup.
export const createMug = () => mesh('mug', () => lathe([[-0.0475, 0.0001, 3], [-0.0475, 0.034, 3], [-0.044, 0.0385, 3], [-0.02, 0.0405, 3], [0.044, 0.0415, 3], [0.0445, 0.0418, 5], [0.0475, 0.0405, 5], [0.0460, 0.0385, 5], [0.040, 0.0380, 3], [0.030, 0.0378, 3], [0.030, 0.0376, 4], [0.030, 0.0001, 4]], 28).rotateZ(Math.PI / 2));
