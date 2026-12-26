// Sun shadows. Two maps on one sun: the near one follows the player, the far one covers the whole world.
// Both are plain 16 bit depth pictures without a colour part, read through the comparison filter of the graphics card: four lookups give
// exactly the filter that three.js builds from sixteen.
// Near map, every frame: cached depth of everything that stands still + whatever moves right now, drawn on top. The cached part is renewed all
// the time in slices (`every` frames for a full round), so swaying trees, the sun and the walking player are followed without one expensive frame.
import * as THREE from '../../lib/three.module.min.js';
import { FullScreenQuad } from '../../lib/addons/postprocessing/Pass.js';
{
  const K = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[K]; if (!src.includes('DEPTH_COMPARE')) THREE.ShaderChunk[K] = src.replace(/uniform sampler2D directionalShadowMap/, 'uniform highp sampler2DShadow directionalShadowMap').replace(/float getShadow\( sampler2D shadowMap/, (m) => `// DEPTH_COMPARE
	float getShadow( highp sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		vec3 c = shadowCoord.xyz / shadowCoord.w; c.z += shadowBias; if ( !( c.x >= 0. && c.x <= 1. && c.y >= 0. && c.y <= 1. && c.z <= 1. ) ) return 1.; // asked this way round, a coordinate that is no number (a vertex without a normal) counts as outside
		if ( shadowRadius < 1. ) return mix( 1., textureLod( shadowMap, c, 0. ), shadowIntensity );
		vec2 p = c.xy * shadowMapSize, f = fract( p + .5 ), b = p - f, a = 2. - f, d = 1. + f, lo = ( b - 1. + 1. / a ) / shadowMapSize, hi = ( b + 1. + f / d ) / shadowMapSize;
		float s = a.x * a.y * textureLod( shadowMap, vec3( lo, c.z ), 0. ) + d.x * a.y * textureLod( shadowMap, vec3( hi.x, lo.y, c.z ), 0. ) + a.x * d.y * textureLod( shadowMap, vec3( lo.x, hi.y, c.z ), 0. ) + d.x * d.y * textureLod( shadowMap, vec3( hi, c.z ), 0. );
		return mix( 1., s / 9., shadowIntensity ); }
	${m}`);
}
// A render target that has only depth. compare: read as sampler2DShadow, otherwise as plain values.
export function depthMap(r, size, compare) {
  const D = new THREE.DepthTexture(size, size, THREE.UnsignedShortType); if (compare) { D.compareFunction = THREE.LessEqualCompare; D.minFilter = D.magFilter = THREE.LinearFilter; }
  const t = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture: D, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), gl = r.getContext(), keep = r.getRenderTarget(), color = t.texture; r.initRenderTarget(t);
  r.setRenderTarget(t); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); gl.deleteTexture(r.properties.get(color).__webglTexture); // the colour part is never needed
  r.clear(false, true, false); r.setRenderTarget(keep); Object.defineProperty(t, 'texture', { value: D }); return t;
}
const NONE = [], _s = new THREE.Vector3(), nop = () => {};
const tris = (o) => { const g = o.geometry, L = o.levels?.lists[1]; if (L) { let n = 0; for (let i = 0; i < L.n; i++) n += L.counts[i]; return n || 3000; } const n = g.index ? g.index.count : g.attributes.position?.count || 0; return Math.min(n, g.drawRange.count) * (o.isInstancedMesh ? o.count : 1); };
export class Shadows {
  constructor(sky, quality) {
    const r = sky.renderer; Object.assign(this, { sky, r, every: quality.shadowEvery || 4, views: new Map(), off: false, farAt: -1, root: { visible: true, layers: new THREE.Layers(), children: NONE }, stat: { near: 0, moving: 0 } }); this.root.layers.enableAll();
    this.copyQ = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform highp sampler2D t;void main(){gl_FragColor=vec4(1.);gl_FragDepth=texelFetch(t,ivec2(gl_FragCoord.xy),0).x;}', uniforms: { t: { value: null } }, colorWrite: false, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, toneMapped: false }));
    const S = sky.sun, clone = (l) => { const c = l.clone(); c.shadow.autoUpdate = false; c.shadow.map = null; c.target = new THREE.Object3D(); return c; }; this.pen = clone(S); this.farB = clone(sky.far); this.slices = 12; this.slice = -1; this.wantFar = false; S.shadow.autoUpdate = false; this.make();
    const sm = r.shadowMap, draw = sm.render; this.draw = (light, list, camera, clear) => { // casters of one list into the map of one light
      this.root.children = list; const kids = this.kids, n = list.length; for (let i = 0; i < n; i++) { kids[i] = list[i].children; list[i].children = NONE; } const c = r.clear; if (!clear) r.clear = nop; light.shadow.needsUpdate = true; const a = sm.autoUpdate; sm.autoUpdate = true; this.one[0] = light;
      try { draw.call(sm, this.one, this.root, camera); } finally { r.clear = c; sm.autoUpdate = a; for (let i = 0; i < n; i++) { list[i].children = kids[i]; kids[i] = null; } this.root.children = NONE; } }; this.one = [null]; this.kids = [];
    sm.render = (lights, scene, camera) => { if (this.job) { const j = this.job; this.job = null; this.frame(...j); } else if (scene === sky.scene) { if (sm.autoUpdate && S.castShadow) this.frame(scene, camera); } else draw.call(sm, lights, scene, camera); };
  }
  make() { const { sky, r } = this, n = sky.sun.shadow.mapSize.x, f = sky.far.shadow.mapSize.x; sky.sun.shadow.map = depthMap(r, n, true); sky.far.shadow.map = depthMap(r, f, true); this.farB.shadow.map = depthMap(r, f, true); this.pen.shadow.mapSize.copy(sky.sun.shadow.mapSize); this.farB.shadow.mapSize.copy(sky.far.shadow.mapSize); }
  drop() { const s = this.sky; for (const l of [s.sun, s.far, this.farB]) { l.shadow.map?.dispose(); l.shadow.map = null; } for (const V of this.views.values()) { V.front?.dispose(); V.back?.dispose(); } this.views.clear(); this.slice = -1; }
  resize() { this.drop(); this.make(); const a = this.sky.sun.shadow.camera, b = this.pen.shadow.camera; for (const k of ['left', 'right', 'top', 'bottom', 'near', 'far']) b[k] = a[k]; b.updateProjectionMatrix(); this.wantAll = true; }
  // Everything that throws a shadow now. Parents that are hidden hide their children.
  casters(scene, out = []) { out.length = 0; scene.traverseVisible((o) => { if (o.isMesh && o.castShadow) out.push(o); }); return out; }
  frame(scene, camera) {
    const all = this.casters(scene, (this.list ??= [])); this.near(all, camera); this.far(all, camera);
  }
  // Draws the maps on their own, ahead of the picture (lean.js). three.js can only do that inside a render call, so an empty one is made around it.
  ahead(scene, camera) { const r = this.r, k = r.getRenderTarget(); this.none ??= Object.assign(new THREE.Scene(), { matrixWorldAutoUpdate: false }); this.dot ??= new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }); this.job = [scene, camera]; r.setRenderTarget(this.dot); r.render(this.none, camera); r.setRenderTarget(k); }
  // A body counts as moving while it is posed by bones, belongs to the animals, or goes faster than about 0.2 m/s. Slower ones (a boat that
  // bobs at its mooring) are part of the cached picture. state: 0 cached, 1 moving, 2 in the new round already, drawn as moving until that is shown.
  sort(V, all) {
    const M = V.moving, round = V.slice < 0; M.length = 0; V.tick++; for (const o of all) {
      const e = o.matrixWorld.elements; let q = V.info.get(o); if (!q) { const g = o.geometry; if (!g.boundingSphere && !o.isBatchedMesh) g.computeBoundingSphere(); V.info.set(o, (q = { m: Float32Array.from(e), n: 0, seen: 0, calm: 0, state: V.fresh ? 0 : 1, always: o.isSkinnedMesh || !!o.userData.moving || /^life-/.test(o.name), R: o.isBatchedMesh ? 60 : g.boundingSphere.radius })); }
      q.seen = V.tick; if (q.always) { M.push(o); continue; } let d = 0; for (let i = 0; i < 12; i++) if ((i & 3) < 3) d = Math.max(d, Math.abs(e[i] - q.m[i])); d = d * q.R + Math.abs(e[12] - q.m[12]) + Math.abs(e[13] - q.m[13]) + Math.abs(e[14] - q.m[14]);
      if (q.state === 0) { if (d > 0.03) { q.state = 1; q.calm = 0; q.m.set(e); } else if (round) q.m.set(e); } else { q.calm = d > 0.004 ? 0 : q.calm + 1; q.m.set(e); }
      if (q.state) M.push(o);
    }
    if (round) for (const [o, q] of V.info) if (q.seen !== V.tick && !this.within(o)) V.info.delete(o); // left the world, an area that was given back: its shapes must not wait here. What is only hidden stays known
  }
  // Puts a light where the window w is.
  aim(l, w) { l.position.copy(w.pos); l.target.position.copy(w.aim); l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
  near(all, camera) {
    const { sky, pen } = this, S = sky.sun, W = sky.window, key = this.key; let V = this.views.get(key); const n = this.every; if (this.off) return;
    if (!V) { const w = () => ({ pos: new THREE.Vector3(), aim: new THREE.Vector3() }); this.views.set(key, (V = { front: null, back: null, f: w(), b: w(), slice: -1, groups: [], moving: [], info: new Map(), tick: 0, fresh: true, ready: false })); }
    this.sort(V, all); V.fresh = false; const M = V.moving, still = (V.still ??= []);
    if (n <= 1) { V.ready = false; this.aim(S, W); this.draw(S, all, camera, true); return; } // all of it, every frame
    if (!V.front) { V.front = depthMap(this.r, S.shadow.mapSize.x, false); V.back = depthMap(this.r, S.shadow.mapSize.x, false); }
    const jump = !V.ready || V.f.aim.distanceTo(W.aim) > sky.extent * 0.4 || _s.subVectors(V.f.pos, V.f.aim).sub(W.pos).add(W.aim).lengthSq() > 49;
    if (jump) { still.length = 0; for (const o of all) if (!V.info.get(o).state) still.push(o); V.f.pos.copy(W.pos); V.f.aim.copy(W.aim); this.aim(pen, V.f); pen.shadow.map = V.front; this.draw(pen, still, camera, true); V.slice = -1; V.ready = true; for (const q of V.info.values()) if (q.state === 2) q.state = 1; }
    else {
      if (V.slice < 0) { // a new round: where the player is now, casters shared out, heaviest first
        V.slice = 0; V.b.pos.copy(W.pos); V.b.aim.copy(W.aim); still.length = 0; for (const o of all) { const q = V.info.get(o); if (q.state === 1 && !q.always && q.calm > 90) q.state = 2; if (q.state !== 1 && !q.always) { q.n = tris(o); still.push(o); } } still.sort((a, b) => V.info.get(b).n - V.info.get(a).n);
        const sum = (V.sum ??= []); sum.length = V.groups.length = 0; for (let i = 0; i < n; i++) { sum.push(0); V.groups.push([]); } for (const o of still) { let k = 0; for (let i = 1; i < n; i++) if (sum[i] < sum[k]) k = i; sum[k] += V.info.get(o).n + 3000; V.groups[k].push(o); } V.n = n; }
      const g = V.groups[V.slice]; let k = 0; for (const o of g) if (this.shown(o)) g[k++] = o; g.length = k; this.aim(pen, V.b); pen.shadow.map = V.back; if (k || !V.slice) this.draw(pen, g, camera, V.slice === 0);
      if (++V.slice >= V.n) { const t = V.front, w = V.f; V.front = V.back; V.back = t; V.f = V.b; V.b = w; V.slice = -1; for (const q of V.info.values()) if (q.state === 2) q.state = 0; }
    }
    // the picture that is used: cached depth, then what moves
    this.aim(S, V.f); const r = this.r, rt = r.getRenderTarget(), ac = r.autoClear; r.setRenderTarget(S.shadow.map); r.clear(false, true, false); r.autoClear = false; this.copyQ.material.uniforms.t.value = V.front.depthTexture; this.copyQ.render(r); r.autoClear = ac; this.draw(S, M, camera, false); r.setRenderTarget(rt); this.stat.moving = M.length;
  }
  within(o) { while (o.parent) o = o.parent; return o === this.sky.scene; }
  shown(o) { if (!o.castShadow) return false; for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === this.sky.scene) return true; } return false; }
  // The world-wide map. Whole when asked for, otherwise in slices whenever the sun has moved a little, and swapped in when complete.
  far(all, camera) {
    const { sky } = this, F = sky.far, B = this.farB; const still = (L) => L.filter((o) => !o.isSkinnedMesh);
    if (this.wantAll) { this.wantAll = false; this.wantFar = false; this.slice = -1; this.groups = []; sky._shDir.copy(sky.lightDir); sky.aim(F); this.draw(F, still(all), camera, true); return; }
    if (this.farAt === sky.tick) return; this.farAt = sky.tick; // two views share it
    if (this.slice < 0) { if (!this.wantFar) return; this.wantFar = false; sky._shDir.copy(sky.lightDir); sky.aim(B); this.slice = 0; const L = still(all).map((o) => [tris(o), o]).sort((p, q) => q[0] - p[0]), sum = new Float64Array(this.slices); this.groups = Array.from(sum, () => []); for (const [n, o] of L) { let k = 0; for (let i = 1; i < sum.length; i++) if (sum[i] < sum[k]) k = i; sum[k] += n + 3000; this.groups[k].push(o); } }
    const g = this.groups[this.slice].filter((o) => this.shown(o)); if (g.length || !this.slice) this.draw(B, g, camera, this.slice === 0);
    if (++this.slice >= this.slices) { const f = F.shadow, m = f.map; f.map = B.shadow.map; B.shadow.map = m; f.matrix.copy(B.shadow.matrix); this.slice = -1; this.groups = []; }
  }
  dispose() { this.dot?.dispose(); this.drop(); this.copyQ.material.dispose(); this.copyQ.dispose(); }
}
