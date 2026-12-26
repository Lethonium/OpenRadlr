// People of the bay: what they wear and what their hands hold. Loaded by character.js.
import * as THREE from '../../lib/three.module.min.js';
import { clamp } from '../core/noise.js';
import { summerGeometry, INDEX } from './character-summer-body.js';
import { summerMaterial } from './character-summer-material.js';
import { teach, VIEWS, looks, MODES } from './character-summer-acts.js';
import { createTrowel, createNeedle, createNotebook, createNet, Rope } from './character-summer-props.js';
import { V, Q, B, sideBone, BONES } from './character-rig.js'; import { tailBones, Sway } from './character-hair.js';
export { MODES as SUMMER_MODES };
// Colours as in the winter looks: jacket = shirt, trousers = shorts, boots = shoes.
export const SUMMER_LOOKS = [
  { jacket: '#c0cbd1', hat: '#d0ac68', band: '#2a3950', trousers: '#8f7d5e', pack: '#84704c', towel: '#2f6680', boots: '#34465a', sole: '#d6cfbf', skin: '#d0a286', hair: '#38241a', build: 'm', shirt: 'linen' },
  { jacket: '#ab5f49', hat: '#dcc692', band: '#7c2f2a', trousers: '#4b5a66', pack: '#6b6a4e', towel: '#a8483a', boots: '#b9b09c', sole: '#d9d3c6', skin: '#d8ad93', hair: '#6b3b1d', build: 'f', shirt: 'tee' },
  { jacket: '#e0d8c6', hat: '#b98f4e', band: '#4c5a3c', trousers: '#55604a', pack: '#8a5f3c', towel: '#c08a34', boots: '#6d5a42', sole: '#cfc6b2', skin: '#9c6b4e', hair: '#17100c', build: 'm', shirt: 'linen' },
  { jacket: '#b8955f', hat: '#cdb27a', band: '#38302c', trousers: '#6a5a4c', pack: '#4f5f66', towel: '#5c7f6a', boots: '#7c3f34', sole: '#d6cfbf', skin: '#c79a7e', hair: '#8d8883', build: 'old', shirt: 'linen' }];
const col = (c) => new THREE.Color(c), pause = () => new Promise((r) => setTimeout(r));
// avatar 'm' | 'f' chooses the person; a look of that kind keeps its number.
const lookOf = ({ look = 0, avatar }) => { const n = look % SUMMER_LOOKS.length; return !avatar || (SUMMER_LOOKS[n].build === 'f') === (avatar === 'f') ? n : avatar === 'f' ? 1 : 0; };
export async function dress(ctx, o) {
  const { fit, ...rest } = o; o = rest; const base = SUMMER_LOOKS[lookOf(o)], L = { ...base, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) }; if (o.build && o.build !== base.build && !o.hair) L.hair = o.build === 'old' ? '#8d8883' : L.hair;
  const female = L.build === 'f', hatOn = L.hat != null && L.hat !== false, G = { build: L.build, shirt: L.shirt, wide: !!L.wide, hairdo: L.build === 'f' ? 'tail' : L.build === 'old' ? 'thin' : 'short', sleeve: L.sleeve, ...(fit && { fit }) }, d = ctx.quality.detail;
  // built one by one, so that a loading world keeps drawing
  for (const k of [...(o.person ? [] : ['body', 'head']), ...(hatOn ? ['hat'] : []), ...(L.backpack === false ? [] : ['pack']), ...(o.person ? [] : ['arms'])]) { summerGeometry(k, d, G); await pause(); }
  const c = { uJacket: L.jacket, uHat: hatOn ? L.hat : '#d0ac68', uBand: L.band, uPack: L.pack ?? '#84704c', uTrouser: L.trousers, uBoot: L.boots, uSole: L.sole, uSkin: L.skin, uHair: L.hair, uTowel: L.towel ?? '#2f6680', uScarf: L.scarf ?? '#8e2f2a' };
  return { look: L, hat: hatOn && !o.person, person: o.person, bones: L.build === 'f' ? [...INDEX, ...tailBones(BONES.length + INDEX.length)] : INDEX, dry: 0.022, scale: o.person ? 0.97 : L.scale ?? 1, geometry: (k) => summerGeometry(k, d, G), material: summerMaterial, teach, views: VIEWS, looks, colors: { hat: 'uHat', band: 'uBand', sole: 'uSole', towel: 'uTowel', scarf: 'uScarf' },
    uniforms: { ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, { value: col(v) }])), uLook: { value: new THREE.Vector4(0, 0, 1, female ? 1 : 0) }, uGear: { value: 1 }, uAge: { value: L.build === 'old' ? 1 : L.build === 'marta' ? 0.7 : 0 }, uStyle: { value: L.shirt === 'tee' ? 1 : 0 }, uFem: { value: L.build === 'f' ? 1 : 0 }, uRoll: { value: new THREE.Vector2(0.990, 0.188) } }, setup: (h) => new Gear(ctx, h) };
}
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), I = new THREE.Quaternion();
// Everything that follows the pose: index fingers, gaze and blinking, hat and rucksack in the water, tools, page, rope and net.
class Gear {
  constructor(ctx, h) { Object.assign(this, { ctx, h }); this.wink = 1.5; this.lid = 1; this.gx = 0; this.gy = 0; this.sac = 0; this.t = 0; this.rope = null; this.net = null; this.page = null; this.user = null; h.TOOLS.trowel = [createTrowel, 'stick']; h.TOOLS.needle = [createNeedle, 'stick']; if (h.kit.scale !== 1) h.object.scale.setScalar(h.kit.scale); if (h.kit.look.build === 'f' && !h.kit.person) this.sway = new Sway(BONES.length + INDEX.length); }
  before() { const { M, object } = this.h, t = M.s.lookAt; if (t) { this.at ??= V(); M.at = object.worldToLocal(this.at.set(t.x, t.y, t.z)); } else M.at = null; }
  // Page for `sketch`: any object in the xy plane that faces +z (text up = +y). null: the plain notebook.
  setPage(o) { this.user = o ?? null; this.clear(); }
  clear() { const p = this.page; if (!p) return; this.h.drop('page'); this.page = null; }
  mount() {
    const { h } = this, o = this.user ?? createNotebook(); o.removeFromParent(); o.position.set(0, 0, 0); o.quaternion.identity(); o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o), c = bb.getCenter(V()), s = bb.getSize(V()); h.M.pageSize.set(s.x / 2, s.y / 2, s.z / 2);
    const tp = new THREE.Group(), fp = new THREE.Group(), copy = o.clone(true); for (const [g, x] of [[tp, o], [fp, copy]]) { x.position.copy(c).negate(); g.add(x); h.object.add(g); g.visible = false; } copy.traverse((m) => { if (!m.isMesh) return; m.castShadow = false; m.frustumCulled = false; m.layers.set(1); delete m.onBeforeRender; delete m.onAfterRender; });
    h.hooks(o, (m, cam) => { if (h.isFp() && h.mine(cam)) m.matrixWorld.makeScale(0, 0, 0); }); h.hooks(copy, (m, cam) => { h.shift(cam); m.matrixWorld.premultiply(h.vT); }); this.page = h.slots.page = { obj: o, tp, fp, g: { style: 'page' } };
  }
  after(dt) {
    const { h } = this, { M, U, bones } = h, w = M.w, S = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }; this.t += dt; this.sway?.after(dt, bones, h.object);
    // index fingers: like the others, straight when pointing
    const L0 = 27; for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) bones[L0 + i * 2 + k].quaternion.copy(M.out.L[sideBone(i ? -1 : 1, k ? B.tip : B.finger)]).slerp(I, i ? 0 : M.idx * 0.97);
    // hat and rucksack stay dry
    const wet = w.swim + w.tread + w.dredge > 0.35 || (M.s.mode === 'climb' && (M.s.t ?? 0) < 0.9 && U.uGear.value < 0.5) || (M.s.mode === 'board' && M.s.wet && (M.s.t ?? 0) < 0.9), g = U.uGear; g.value = clamp(g.value + (wet ? -dt : dt) * 3.2); for (const m of [h.hat(), h.pack()]) if (m) { if (g.value < 0.02) m.visible = false; else if (m === h.hat()) m.visible = true; m.castShadow = g.value > 0.5; }
    // eyes
    this.wink -= dt; if (this.wink < 0) this.wink = this.t % 1 < 0.2 ? 0.35 : 1.8 + 3.4 * Math.abs(Math.sin(this.t * 12.9)); const cl = this.wink < 0.16 ? Math.sin(Math.PI * this.wink / 0.16) : 0, low = w.sleep > 0.5 ? 1 : 0.28 * (w.sitbench * (1 - M.lk) + w.sketch * M.rd + w.dig); this.lid = 1 - Math.max(cl, low); if ((this.sac -= dt) < 0) { this.sac = 0.7 + 1.9 * Math.abs(Math.sin(this.t * 7.7)); this.sx = 0.0022 * Math.sin(this.t * 31); this.sy = 0.0010 * Math.sin(this.t * 17); } const dn = -0.0026 * low; this.gx += ((this.sx ?? 0) - this.gx) * (1 - Math.exp(-dt * 30)); this.gy += ((this.sy ?? 0) + dn - this.gy) * (1 - Math.exp(-dt * 30)); U.uLook.value.set(this.gx, this.gy, this.lid, U.uLook.value.w);
    h.tool('trowel', S(0.15, 0.5, w.dig)); h.tool('needle', S(0.15, 0.5, w.sitbench));
    const pk = S(0.2, 0.6, w.sketch); if (pk > 0.02 && !this.page) this.mount(); if (this.page) { const { tp } = this.page; tp.visible = pk > 0.02; tp.scale.setScalar(Math.max(pk, 0.02)); tp.position.copy(M.page.p); tp.quaternion.copy(M.page.q); if (!tp.visible) this.page.fp.visible = false; }
    if (M.rope && w.helm + w.crew + w.lift > 0.5) { if (!this.rope) { this.rope = new Rope(); h.object.add(this.rope.mesh); } this.rope.set(M.rope); this.rope.mesh.visible = true; } else if (this.rope) this.rope.mesh.visible = false;
    const nk = w.sitbench; if (nk > 0.5 && !this.net) { this.net = createNet(); h.object.add(this.net); } if (this.net) { this.net.visible = nk > 0.5; if (M.netPull && this.net.visible) { const l = M.netPull.l; this.net.userData.pull.set((l.x + 0.105) * 0.8, l.y - 0.262, (l.z + 0.362) * 0.8); } }
  }
  // first person: second pair of hands
  view(va, vBones) {
    const { M } = this.h, o = va.out; for (const s of [1, -1]) { const h = sideBone(s, B.hand), b = 27 + (s > 0 ? 0 : 2); for (let k = 0; k < 2; k++) { const R = _q.copy(o.R[sideBone(s, B.hand)]).invert().multiply(o.R[sideBone(s, k ? B.tip : B.finger)]); const par = k ? b : h; const e = s > 0 ? M.idx * 0.97 : 0; if (k) { this.f1 ??= Q(); R.copy(this.f1.copy(o.R[sideBone(s, B.finger)]).invert()).multiply(o.R[sideBone(s, B.tip)]); } R.slerp(I, e); vBones[b + k].quaternion.copy(vBones[par].quaternion).multiply(R); vBones[b + k].position.copy(INDEX[(s > 0 ? 0 : 2) + k].p).sub(k ? INDEX[s > 0 ? 0 : 2].p : this.bind(h)).applyQuaternion(vBones[par].quaternion).add(vBones[par].position); } }
    if (this.page) { const { fp, tp } = this.page, k = tp.visible && va.pageAt; fp.visible = !!k; if (k) { fp.position.copy(va.pageAt.p); fp.quaternion.copy(va.pageAt.q); fp.scale.copy(tp.scale); } }
  }
  bind(i) { return _v.copy(this.h.BONES[i].p); }
  // With a headset the line runs from the block to its end in a plain sag, and through the real hand that holds it.
  vrRope(vr) { const r = this.h.M.rope; if (!r || !this.rope?.mesh.visible) return; const o = (this.vrr ??= { h: [] }); o.a = r.a; o.end = r.end; o.sag = r.sag; o.run = r.run; o.h.length = 0; for (let i = 0; i < r.h.length; i++) o.h.push(vr.line(i, (this.vrh ??= [])[i] ??= new THREE.Vector3())); this.rope.set(o); }
  dispose() { this.clear(); if (this.rope) { this.rope.mesh.removeFromParent(); this.rope.dispose(); } if (this.net) { this.net.removeFromParent(); this.net.userData.free(); } }
}
