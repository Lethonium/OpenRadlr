// The sea bed: seagrass around the camera, and everything that is fixed to stones and sand.
// Seagrass is grown by the vertex shader: the list holds only the 2 m squares the camera sees; tufts, leaves, height of the ground and swell are worked out on the GPU.
// The fixed life of the whole bay lies in one table that is uploaded once; each frame a short list picks what is near and in view.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, clamp, lerp, smoothstep, makeNoise } from '../../core/noise.js';
import { BED_GLSL } from '../../island/seaLayers.js';
import { Herd, herdMaterial, seen, BED as KIND } from './life-herd.js';
import { CORAL } from './life-coral.js';
import { BED, DEN } from './life-geo2.js';
import { ID, SHAPES, Sower } from './life-sow.js';
import { GRASS_M, Seabed, SquareRing } from './seabed.js';
const N = makeNoise(733), HALF = 640;
export const LODS = [{ block: 110, leaves: 7, seg: 3, to: 7.5, wide: 1.1, max: 60 }, { block: 46, leaves: 6, seg: 2, to: 14, wide: 1.9, max: 160 }, { block: 40, leaves: 5, seg: 1, to: 40, wide: 4.2, max: 900 }], RANKS = 110;
function tuft({ leaves, seg }) { const p = [], ix = []; let n = 0; for (let k = 0; k < leaves; k++) { for (let j = 0; j < seg; j++) { p.push(-1, j / seg, k, 1, j / seg, k); if (j) ix.push(n - 2, n - 1, n, n - 1, n + 1, n); n += 2; } p.push(0, 1, k); ix.push(n - 2, n - 1, n); n++; } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; }
const VS = /* glsl */`attribute vec3 aCell;uniform vec3 uEye;uniform vec4 uDiv[2];uniform float uTime,uPx;uniform vec2 uSwell;varying vec4 vL;varying vec2 vS;
${BED_GLSL}
vec4 h4(vec2 p){vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099));q+=dot(q,q.wzxy+33.33);return fract((q.xxyz+q.yzzw)*q.zywx);}`;
const GROW = /* glsl */`int id=gl_InstanceID%BLOCK;float rank=(float(id)+.5)/RANKS;vec2 hs=fract(h4(aCell.xy*3.7+511.).xy+float(id)*vec2(.7548777,.5698403)),gp=aCell.xy+hs*2.;vec4 rr=h4(gp*91.7+3000.);
 float by=bedAt(gp);vec3 root=vec3(gp.x,by-.03,gp.y);float di=distance(root,uEye);
 float keep=di<7.5?mix(1.,.418,smoothstep(4.5,7.2,di)):mix(.418,.364,smoothstep(11.,14.,di));float grow=clamp((aCell.z-rr.x*.62)*7.,0.,1.)*clamp((keep-rank)*22.+1.,0.,1.)*(1.-smoothstep(33.,40.,di));
 float leaf=position.z;vec4 lr=h4(gp*37.+leaf*13.7);root.xz+=(h4(gp*53.+leaf*7.1).xy-.5)*.46;float t=position.y,a=leaf*2.39996+rr.z*6.28318,LL=mix(.45,.9,rr.y)*(.5+.5*aCell.z)*(.45+.55*lr.x)*grow;LL=min(LL,max(-by*.62,0.));
 vec2 dir=vec2(cos(a),sin(a));float dp=exp(by*.055),ph=uTime*1.18-dot(gp,vec2(-.30,.10));vec2 sd=normalize(uSwell);float A=length(uSwell)*dp;
 vec2 ln=dir*(.03+.34*lr.y*lr.y)*t*(.4+.8*t)+sd*(A*sin(ph)+.10)*(.35+.65*t)+vec2(sin(uTime*.9+lr.z*6.3+t*2.),cos(uTime*.8+lr.w*6.3+t*2.))*.07*t;
 for(int i=0;i<2;i++){vec3 q=root+vec3(0.,LL*t*.7,0.)-uDiv[i].xyz;float d=length(q);ln+=normalize(q.xz+1e-3)*uDiv[i].w*smoothstep(1.35,.25,d)*t*.95;}
 float l2=dot(ln,ln);ln/=max(1.,sqrt(l2)/1.05);l2=min(l2,1.1);vec3 P=root+vec3(ln.x*t,t*(1.-.36*l2),ln.y*t)*LL;
 vec3 tc=normalize(uEye-P);vec2 cr=normalize(vec2(tc.z,-tc.x)+1e-4),pr=vec2(-dir.y,dir.x);pr*=dot(pr,cr)<0.?-1.:1.;vec2 sw=normalize(mix(pr,cr,.45)+1e-4);float wd=max(.0062*WIDE*(.8+.4*lr.z),di*uPx*.62)*(t<.5?mix(.85,1.,t*2.):1.)*step(1e-3,grow);
 P.xz+=sw*position.x*wd;if(grow<=0.)P=vec3(0.,-900.,0.);vec3 NN=normalize(vec3(dir.x*.35+tc.x*.4,.72,dir.y*.35+tc.z*.4)+vec3(sw.x,0.,sw.y)*position.x*.3);vL=vec4(t,lr.w,di,rr.w);vS=vec2(position.x,leaf+t*LL*60.);`;
const LOOK = /* glsl */`float t=vL.x;vec3 c=mix(vec3(.018,.026,.008),vec3(.070,.105,.024),smoothstep(0.,.5,t));c=mix(c,vec3(.185,.185,.062),smoothstep(.5,1.,t)*(.55+.45*vL.w));if(vL.y>.84)c=mix(c,vec3(.105,.060,.022)*(.4+.9*t),.85);
 c*=.8+.45*vL.w;if(vL.z<9.){float nr=1.-smoothstep(3.5,8.,vL.z),x=vS.x*3.5+4.,y=vS.y*1.1;vec2 g=vec2(floor(x*1.6),floor(y*2.2)),f=vec2(fract(x*1.6),fract(y*2.2))-.5;float e=fract(sin(dot(g,vec2(12.9898,78.233))+vL.y*37.)*43758.5),sp=smoothstep(.42,.18,length(f))*step(.60,e)*smoothstep(.3,.95,t+.25*vL.y);c=mix(c,vec3(.33,.31,.24),sp*.6*nr);c*=1.+nr*(.10*cos(vS.x*14.)+.16*(1.-abs(vS.x))-.12+.07*sin(y*.8+vL.y*9.));}
 c=mix(c,vec3(.020,.036,.020)+c*.35,smoothstep(10.,34.,vL.z));diffuseColor.rgb=c;`;
export class Meadow {
  constructor(ctx) {
    this.ctx = ctx; const seabed = new Seabed(ctx.ground, ctx.layout), q = clamp(ctx.quality.veg, 0.4, 1.3); this.reach = lerp(0.72, 1, clamp((q - 0.35) / 0.65));
    this.squares = new SquareRing(64, (i, j) => { const x = (i + 0.5) * GRASS_M, z = (j + 0.5) * GRASS_M; return seabed.held(x, z) ? { density: Math.floor(seabed.grass(x, z) * 255) / 255, y: seabed.heightAt(x, z) } : null; });
    const U = ctx.uniforms, share = (this.u = { ...ctx.sea.uniforms, uEye: { value: new THREE.Vector3() }, uDiv: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uTime: U.uTime, uPx: { value: 0.001 }, uSwell: { value: new THREE.Vector2(-0.34, 0.11) }, uHor: U.uHor, uZen: U.uZen, uSunDir: U.uSunDir, uSunCol: U.uSunCol }); this.object = new THREE.Group(); this.object.name = 'seagrass';
    this.meshes = LODS.map((l, k) => { const g = tuft(l), b = Math.max(6, Math.round(l.block * Math.min(1, q))), a = new THREE.InstancedBufferAttribute(new Float32Array(l.max * 3), 3, false, b); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCell', a); g.instanceCount = 0; const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.name = 'seagrass' + k; m.defines = { BLOCK: b, WIDE: l.wide.toFixed(1), RANKS: (RANKS * Math.min(1, q)).toFixed(1) };
      m.onBeforeCompile = (s) => { Object.assign(s.uniforms, share); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VS).replace('#include <beginnormal_vertex>', GROW + 'vec3 objectNormal=NN;').replace('#include <begin_vertex>', 'vec3 transformed=P;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vL;varying vec2 vS;uniform vec3 uHor,uZen,uSunDir,uSunCol;').replace('#include <map_fragment>', LOOK).replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;').replace('#include <lights_fragment_maps>', 'irradiance+=PI*((uHor*.45+uZen*.55)*(.35+.65*t)+uSunCol*max(uSunDir.y,0.)*.07*t);').replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse*=(.22+.98*t);'); }; m.customProgramCacheKey = () => 'bay-seagrass';
      const o = new THREE.Mesh(g, m); o.name = 'seagrass-' + k; o.frustumCulled = false; o.receiveShadow = true; o.layers.set(1); o.visible = false; o.userData = { a, b, n: 0, tri: g.index.count / 3 }; this.object.add(o); return o; }); this.tris = 0; }
  update(cam, divers, nd, dry) {
    const e = this.u.uEye.value.copy(cam.position), P = this.ctx.pipeline, M = this.meshes, R = dry ? 24 : LODS[2].to * this.reach; for (const m of M) m.userData.n = 0; this.tris = 0; const near = dry ? e.y < 9 : true;
    this.u.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / (P?.iH || P?.H || 700); for (let i = 0; i < 2; i++) { const v = this.u.uDiv.value[i]; i < nd ? v.set(divers[i * 3], divers[i * 3 + 1], divers[i * 3 + 2], 1) : v.set(0, 99, 0, 0); }
    if (near) { const ci = Math.floor(e.x / GRASS_M), cj = Math.floor(e.z / GRASS_M), h = Math.ceil(R / GRASS_M) + 1, S = this.squares; for (let j = cj - h; j <= cj + h; j++) for (let i = ci - h; i <= ci + h; i++) { if (!S.at(i, j) || !S.density) continue; const x = (i + 0.5) * GRASS_M, z = (j + 0.5) * GRASS_M, y = S.y + 0.35, dx = x - e.x, dy = y - e.y, dz = z - e.z, q = Math.sqrt(dx * dx + dy * dy + dz * dz); if (q > R + 1.4 || !seen(x, y, z, 1.75)) continue; const l = dry ? (q < 14 ? 1 : 2) : q < LODS[0].to - 0.6 ? 0 : q < LODS[1].to ? 1 : 2, m = M[l].userData; if (m.n >= LODS[l].max) continue; const o = m.n++ * 3, a = m.a.array; a[o] = x - 1; a[o + 1] = z - 1; a[o + 2] = S.density; } }
    for (const m of M) { const u = m.userData; m.visible = u.n > 0; m.geometry.instanceCount = u.n * u.b; if (u.n) { u.a.clearUpdateRanges(); u.a.addUpdateRange(0, u.n * 3); u.a.needsUpdate = true; this.tris += u.n * u.b * u.tri; } }
  }
  dispose() { for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); } }
}

// ---------- fixed life ----------
const SHAPE = { ...BED, ...CORAL }, REACH = SHAPES.map(([n]) => ({ stone: 60, den: 60, perch: 150, bush: 62, padina: 60, pen: 60, sponge: 75, anemone: 70, fan: 70, cups: 75 }[n] || 150)), DRY = SHAPES.map(([n]) => n === 'perch');
export const bedShapes = () => SHAPES.map(([n, v]) => [0, 1, 2].map((l) => SHAPE[n](l, v || 0)));
/** Puts one thing of the bed on the list if it is near enough and in view. e: the eye; dry: above the water; all: also what only divers see; k: its place in the table. */
export function offer(H, t, x, y, z, s, e, dry, all, k) {
  if (dry && !DRY[t] && !all && e.y > 7) return; const dx = x - e.x, dy = y - e.y, dz = z - e.z, q = Math.sqrt(dx * dx + dy * dy + dz * dz), most = DRY[t] ? 160 : Math.min(dry && !all ? 15 : 42, Math.max(7, s * REACH[t]));
  if (q <= most && seen(x, y + s * 0.4, z, s * 1.3)) H.push(t, q < s * 9 + 0.6 && !(dry && !DRY[t] && !all) ? 0 : q < s * 26 + 1 ? 1 : 2, k);
}
const _n = new THREE.Vector3(), CELL = 14, CN = 92;
export class Bed extends Sower {
  /** room: places in the table for the life around the other islands (life-reef.js), after the bay's own */
  constructor(ctx, { bare = false, room = 0 } = {}) {
    super(ctx.heightfield); this.ctx = ctx; this.stars = []; this.octo = []; this.shags = []; this.room = room; if (!bare) this.sow(); else this.items = bare; this.finish();
  }
  sow() {
    const { heightfield: hf, layout: L, quality } = this.ctx, isles = (x, z) => x > 396 && z > -228 && z < 160, r = rng(4411), q = lerp(0.45, 1, clamp(quality.veg)), flat = (...at) => this.flat(r, ...at);
    for (let z = -330; z < 400; z += 5) for (let x = -245; x < 455; x += 5) { const X = x + r() * 5, Z = z + r() * 5, u = r(), h = hf.heightAt(X, Z); if (h > -0.9 || h < -16 || isles(X, Z)) continue; const c = -L.coastRaw(X, Z); if (c > 150) continue; const sand = Math.max(L.sandy(X, Z), L.pebbly(X, Z)); if (Math.hypot(X - L.WRECK.x, Z - L.WRECK.z) < 7 || L.segDist(X, Z, L.JETTY.x, L.JETTY.z, L.onJetty(46).x, L.onJetty(46).z) < 7 || L.segDist(X, Z, L.PONTOON.x, L.PONTOON.z, L.PONTOON.x, L.PONTOON.z - 24) < 5) continue;
      const rock = (1 - sand) * (0.85 * (1 - smoothstep(6, 30, c)) + 0.5 * smoothstep(0.1, 0.5, N.fbm(X * 0.02, Z * 0.02, 2)) * (1 - smoothstep(60, 140, c))), g = L.seagrass(X, Z);
      if (u < rock * 0.62 * q) { const s = r.range(0.28, 0.85); if (h + s * 0.85 < -0.35) this.reef(r, X, Z, s, 0.45); if (r() < 0.45) this.reef(r, X + r.range(-1.3, 1.3), Z + r.range(-1.3, 1.3), r.range(0.16, 0.36), 0.3); for (let i = 0; i < 3; i++) { const a = X + r.range(-2.4, 2.4), b = Z + r.range(-2.4, 2.4); if (hf.heightAt(a, b) < -0.7) flat(r() < 0.45 ? 'padina' : r() < 0.6 ? 'bush0' : 'urchin0', a, b, r.range(0.2, 0.34) * 1, 0.6); } }
      else if (u < rock * 0.62 + 0.10 && g > 0.15 && g < 0.9 && h < -3.5) flat('pen', X, Z, r.range(0.32, 0.58), 0.1); else if (u > 0.93 && h < -1.4) { flat(r() < 0.35 ? 'star0' : r() < 0.5 ? 'shell1' : 'shell0', X, Z, r() < 0.5 ? 0.04 : 0.055, 1); } }
    for (const it of this.items) if ((it[0] === ID.urchin0) && it[4] > 0.1) it[4] *= 0.22; // urchins on the open bed keep their size
    for (const it of this.items) if ((it[0] === ID.star0) && it[4] < 0.06) it[4] *= 1.7;
    // starfish on the sand in front of the beach
    for (let k = 0, i = 0; k < 400 && i < 12; k++) { const x = r.range(-216, -188), z = r.range(-20, 96), h = hf.heightAt(x, z); if (h > -2.0 || h < -5) continue; flat(i & 1 ? 'star1' : 'star0', x, z, r.range(0.085, 0.125), 1, 0.004); i++; } for (const it of this.items) if (it[0] === ID.star0 || it[0] === ID.star1) this.stars.push(it);
    for (let k = 0; k < 60; k++) { const x = r.range(-218, -186), z = r.range(-30, 110); if (hf.heightAt(x, z) < -0.5) flat(r() < 0.6 ? 'shell0' : 'shell1', x, z, r.range(0.028, 0.05)); }
    // octopus stones: the nearest place at the right depth, first the promised one in the north-west
    for (const [cx, cz] of [[-70, -125], [-180, 122], [250, 352]]) { let best = null, bd = 1e9; for (let dz = -44; dz <= 44; dz += 2) for (let dx = -44; dx <= 44; dx += 2) { const x = cx + dx, z = cz + dz, h = hf.heightAt(x, z), d = Math.hypot(dx, dz); if (h < -3.7 || h > -2.7 || d > bd) continue; let ok = true; for (let a = 0; a < 6; a++) { const k = hf.heightAt(x + Math.cos(a) * 2, z + Math.sin(a) * 2); if (k > -1.9) ok = false; } if (ok) { bd = d; best = [x, z, h]; } } if (!best) continue; const [x, z, h] = best, size = 0.78, sz = size * 0.95; this.add('den', x, h + 0.40, z, sz, 0.4, 0, 1, 0, 0); for (let i = 0; i < 16; i++) { const a = r() * 6.28, R = r.range(0.78, 1.0), u = r(), nx = 2 * DEN * R * Math.cos(a), nz = 2 * DEN * R * Math.sin(a), l = Math.hypot(nx, 1, nz); this.add(u < 0.4 ? 'bush0' : u < 0.6 ? 'padina' : u < 0.75 ? 'sponge0' : u < 0.9 ? 'urchin0' : 'bush1', x + Math.cos(a) * R * sz * 0.93, h + 0.40 - DEN * R * R * sz * 0.95 - 0.03, z + Math.sin(a) * R * sz * 0.93, u < 0.6 || u >= 0.9 ? r.range(0.2, 0.36) : u < 0.75 ? 0.14 : 0.055, r() * 6.28, nx / l, 1 / l, nz / l, 0.7, r.range(0.8, 1.2)); }
      this.octo.push({ x, y: h + 0.40 + 0.004, z, s: size, yaw: r() * 6.28 }); this.rocks.push([x, h + 0.5, z, 0.7]); for (let i = 0; i < 4; i++) { const a = r() * 6.28; this.reef(r, x + Math.cos(a) * 1.7, z + Math.sin(a) * 1.7, r.range(0.25, 0.5), 0.6); } }
    // the rock of the shags: at the southern shore of the headland, as close to the coast path as the water allows
    { let best = null, bd = 1e9; for (let z = -214; z <= -168; z += 1) for (let x = 140; x <= 250; x += 1) { const h = hf.heightAt(x, z); if (h > 0.5 || h < -0.9) continue; let open = 0; for (let k = 1; k < 6; k++) if (hf.heightAt(x, z + k * 1.6) < -0.6) open++; const d = Math.hypot(x - 196, (z + 196) * 1.5) + (5 - open) * 9; if (d < bd) { bd = d; best = [x, z, h]; } } if (best) { const [x, z, h] = best, s = 1.25, y = Math.max(0.05, h + 0.1); this.add('perch', x, y, z, s, 0.6, 0, 1, 0, 0); this.shags.push({ x: x - 0.42, y: y + 0.74 * s, z: z + 0.1, yaw: 2.5 }, { x: x + 0.45, y: y + 0.73 * s, z: z - 0.12, yaw: 3.4 }); } }
    // sponges and anemones on the walls of the sea cave, below the water
    { const K = L.CAVE; for (let i = 0; i < 150 * q; i++) { const a = r() * 6.28, y = -r.range(0.25, 3.0); let R = K.r - 7; for (; R < K.r + 3 && hf.heightAt(K.x + Math.sin(a) * R, K.z + Math.cos(a) * R) < y; R += 0.12); if (R >= K.r + 3) continue; const x = K.x + Math.sin(a) * R, z = K.z + Math.cos(a) * R; hf.normalAt(x, z, _n, 0.5); const u = r(), nx = _n.x, ny = _n.y, nz = _n.z; this.add(u < 0.5 ? 'sponge0' : u < 0.8 ? 'sponge1' : u < 0.9 ? 'anemone' : 'urchin0', x, y, z, u < 0.8 ? r.range(0.12, 0.3) : u < 0.9 ? 0.2 : 0.06, r() * 6.28, nx, ny, nz, 1, r.range(0.85, 1.25)); } for (let i = 0; i < 16; i++) { const a = r() * 6.28, R = r() * (K.r - 5); this.reef(r, K.x + Math.sin(a) * R, K.z + Math.cos(a) * R, r.range(0.25, 0.6), 0.95); } }
    // growth around the wreck
    { const W = L.WRECK; for (let i = 0; i < 16; i++) { const a = r() * 6.28, R = r.range(3.2, 6.5); this.reef(r, W.x + Math.cos(a) * R, W.z + Math.sin(a) * R, r.range(0.2, 0.5), 0.7); } }
    this.sowIsles(rng(8811), q); this.sowCorals(rng(9907), q);
  }
  // The islands: reefs along their shores, and walls to dive along in the south of the big one and all round the small one.
  sowIsles(r, q) {
    const { heightfield: hf, layout: L } = this.ctx, I = L.ISLE, K = L.ROCK, Q = I.harbour, at = (x, z) => hf.heightAt(x, z);
    for (const [x0, x1, z0, z1] of [[398, 524, -224, -8], [508, 612, 40, 146]]) for (let z = z0; z < z1; z += 4.4) for (let x = x0; x < x1; x += 4.4) { const X = x + r() * 4.4, Z = z + r() * 4.4, u = r(), h = at(X, Z); if (h > -0.9 || h < -17 || (x0 > 500 && X < 526 && Math.abs(Z - 88) < 5) || Math.hypot(X - Q.x - 5, Z - Q.z) < 11) continue; const c = -L.coast(X, Z), peb = L.pebbly(X, Z), rock = (1 - peb) * (0.95 * (1 - smoothstep(9, 34, c))) * (Math.hypot(X - Q.x, Z - Q.z) < 26 ? 0.35 : 1);
      if (u < rock * 0.7 * q) { const s = r.range(0.3, 1); if (h + s * 0.85 < -0.35) this.reef(r, X, Z, s, 0.5); if (r() < 0.5) this.reef(r, X + r.range(-1.4, 1.4), Z + r.range(-1.4, 1.4), r.range(0.18, 0.4), 0.4); for (let i = 0; i < 3; i++) { const a = X + r.range(-2.2, 2.2), b = Z + r.range(-2.2, 2.2); if (at(a, b) < -0.7) this.flat(r, r() < 0.4 ? 'padina' : r() < 0.65 ? 'bush0' : 'bush1', a, b, r.range(0.2, 0.36), 0.6); } } else if (u > 0.94 && h < -1.4) this.flat(r, r() < 0.5 ? 'star0' : 'shell0', X, Z, r() < 0.5 ? 0.09 : 0.05, 1); }
    const grow = (x, z, dx, dz) => { const y = -r.range(3.6, 14.5); let d = 0; for (; d < 40 && at(x + dx * d, z + dz * d) > y; d += 0.3); if (d < 1 || d >= 40) return; const X = x + dx * d, Z = z + dz * d; hf.normalAt(X, Z, _n, 0.7); if (_n.y > 0.72) return; const a = _n.x, b = _n.y, c = _n.z, u = r(), kind = u < 0.36 ? 'sponge0' : u < 0.6 ? 'sponge1' : u < 0.72 ? 'anemone' : u < 0.9 ? 'bush1' : 'star1'; this.add(kind, X, at(X, Z), Z, u < 0.6 ? r.range(0.26, 0.62) : u < 0.72 ? 0.3 : u < 0.9 ? r.range(0.3, 0.55) : 0.12, r() * 6.28, a, b, c, 1, r.range(0.85, 1.25)); };
    for (let i = 0; i < 640 * q; i++) grow(r.range(424, 504), -50, 0, 1); for (let i = 0; i < 520 * q; i++) { const a = r() * 6.283; grow(K.x + Math.cos(a) * (K.r + 2), K.z + Math.sin(a) * (K.r + 2), Math.cos(a), Math.sin(a)); }
  }
  // Sea fans and cup corals on the same walls. They came last: with a row of chances of their own they leave everything else at its place.
  sowCorals(r, q) {
    const { heightfield: hf, layout: L } = this.ctx, K = L.ROCK;
    const grow = (x, z, dx, dz) => { const y = -r.range(3, 16); let d = 0; for (; d < 40 && hf.heightAt(x + dx * d, z + dz * d) > y; d += 0.3); if (d < 1 || d >= 40) return; const X = x + dx * d, Z = z + dz * d; hf.normalAt(X, Z, _n, 0.7); if (_n.y > 0.72) return; const a = _n.x, b = _n.y, c = _n.z, u = r(), red = 0.15 + 0.6 * smoothstep(-6, -13, y); if (u < 0.55) this.add(u < 0.55 * red ? 'fan0' : 'fan1', X, hf.heightAt(X, Z), Z, r.range(0.45, 1.1), r() * 6.28, a, b, c, 0.8, r.range(0.85, 1.2)); else this.add('cups', X, hf.heightAt(X, Z), Z, r.range(0.22, 0.55), r() * 6.28, a, b, c, 1, r.range(0.85, 1.2)); };
    for (let i = 0; i < 420 * q; i++) grow(r.range(424, 504), -50, 0, 1); for (let i = 0; i < 380 * q; i++) { const a = r() * 6.283; grow(K.x + Math.cos(a) * (K.r + 2), K.z + Math.sin(a) * (K.r + 2), Math.cos(a), Math.sin(a)); }
  }
  finish() {
    const I = this.items, n = I.length, cell = (it) => clamp(Math.floor((it[3] + HALF) / CELL), 0, CN - 1) * CN + clamp(Math.floor((it[1] + HALF) / CELL), 0, CN - 1); I.sort((a, b) => cell(a) - cell(b)); this.at = new Int32Array(CN * CN + 1); for (const it of I) this.at[cell(it) + 1]++; for (let i = 0; i < CN * CN; i++) this.at[i + 1] += this.at[i];
    this.shape = new Uint8Array(n); this.pos = new Float32Array(n * 4); const H = (this.herd = new Herd(this.ctx, KIND, bedShapes(), Math.max(1, n) + this.room, herdMaterial(this.ctx, KIND), { name: 'bed', most: 1400 + (this.room >> 2) })), d = H.d; I.forEach((it, i) => { const [k, x, y, z, s, yaw, pitch, roll, tint] = it; this.shape[i] = k; this.pos.set([x, y, z, s], i * 4); d.set([x, y, z, s, yaw, pitch, roll, 0, 0, 0, 0, tint, 0, 0, 0, 0], i * 16); }); this.base = Math.max(1, n); this.items = null; // tens of thousands of small lists
  }
  update(cam, dry, all = false) {
    const e = cam.position, H = this.herd, P = this.pos, K = this.shape, R = dry ? 150 : 42, ci = Math.floor((e.x + HALF) / CELL), cj = Math.floor((e.z + HALF) / CELL), h = Math.ceil(R / CELL);
    for (let j = Math.max(0, cj - h); j <= Math.min(CN - 1, cj + h); j++) for (let i = Math.max(0, ci - h); i <= Math.min(CN - 1, ci + h); i++) { const c = j * CN + i, a = this.at[c], b = this.at[c + 1]; if (a === b) continue; for (let k = a; k < b; k++) { const o = k * 4, s = P[o + 3], t = K[k]; offer(H, t, P[o], P[o + 1], P[o + 2], s, e, dry, all, k); } }
  }
}
