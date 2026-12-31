// Dressed hiker: SDF body skinned to a 27-bone rig, all motion procedural. See character-rig.js for the animation.
import * as THREE from '../../lib/three.module.min.js';
import { BONES, B, EYE, Motion, sideBone, ry } from './character-rig.js';
import './character-acts.js';
import { bodyGeometry } from './character-body.js';
import { clothMaterial, clothTexture } from './character-material.js';
import { ViewArms } from './character-view.js'; import { loadPerson, wear } from './character-person.js'; import { Captured } from './character-captured.js'; import { leanCloth } from './character-extras.js';
import { createPaddle } from './canoe-paddle.js';
import { indexLevels, rangeHooks } from './lod.js';
import { teachTorch, teachView } from './character-torch.js'; import { teachRide, RIDE_VIEW } from './character-ride.js';
import { gripOf, createLog, createBrush, createMug } from './character-props.js';
const col = (c) => new THREE.Color(c), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const NEXT = [5.5, 14, 36]; // metres at which the simpler bodies take over
// Ready-made outfits that stay apart at a distance and in dusk light: LOOKS[playerIndex % LOOKS.length].
export const LOOKS = [
  { jacket: '#7c2a22', hat: '#ded5c2', trousers: '#4a4438', pack: '#665d47', gloves: '#4c4a47', boots: '#4b3323', skin: '#c39a84', hair: '#2e1f15' },
  { jacket: '#1f4a5c', hat: '#c9862b', trousers: '#2f3034', pack: '#54483a', gloves: '#5a4632', boots: '#2f2925', skin: '#8a5a40', hair: '#120d0a' },
  { jacket: '#b07a22', hat: '#2c3f3a', trousers: '#3d3a42', pack: '#3a4a40', gloves: '#33383a', boots: '#5a4029', skin: '#d3ab95', hair: '#7a4a24' },
  { jacket: '#3f5636', hat: '#8c3140', trousers: '#5a4c3c', pack: '#6e5438', gloves: '#6a6257', boots: '#3b2a20', skin: '#a8785a', hair: '#201612' }];
// Colours: anything THREE.Color takes. Left out = the first look.
// avatar 'm' or 'f' is a captured person (src/avatars). When its files cannot be loaded, the sculpted figure takes over.
export function createCharacter(ctx, o = {}) {
  const id = o.avatar === 'f' ? 'bay-f' : 'bay-m', dress = (extra) => import('./character-summer.js').then((m) => m.dress(ctx, { ...o, outfit: 'summer', ...extra })), look = (kit) => ({ ...kit.look, backpack: kit.look.backpack ?? true });
  return loadPerson(id, !!ctx.quality.lean).then(async (D) => { const kit = await dress({ person: id, fit: D.fit }); return make(ctx, look(kit), kit, D); }).catch((e) => { console.warn('person', id, e.message); return dress().then((kit) => make(ctx, look(kit), kit)); });
}
function make(ctx, look0 = {}, kit = null, D = null) { const { backpack = true, phase = 0, ...look } = look0;
  const { jacket, hat, trousers, pack, gloves, boots, skin, hair } = { ...LOOKS[0], ...Object.fromEntries(Object.entries(look).filter(([, v]) => v != null && typeof v !== 'boolean')) };
  const U = { tCloth: { value: D?.lean ? null : clothTexture() }, uJacket: { value: col(jacket) }, uHat: { value: col(hat) }, uPack: { value: col(pack) }, uTrouser: { value: col(trousers) }, uBoot: { value: col(boots) }, uGlove: { value: col(gloves) }, uSkin: { value: col(skin) }, uHair: { value: col(hair) }, uWet: { value: 0 }, uFP: { value: 0 }, ...kit?.uniforms }; const RIG = kit ? [...BONES, ...kit.bones] : BONES, NB = BONES.length, paintOf = D?.lean ? leanCloth : kit ? kit.material : clothMaterial, NEAR = D?.lean ? [0, 8, 20] : NEXT, shape = (k) => (kit ? kit.geometry(k) : bodyGeometry(k, detail, D?.fit));
  const object = new THREE.Group(); object.name = 'character'; const bones = RIG.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
  RIG.forEach((b, i) => { bones[i].position.copy(b.p); if (b.parent >= 0) { bones[b.parent].add(bones[i]); bones[i].position.sub(RIG[b.parent].p); } }); object.add(bones[0]);
  const skeleton = new THREE.Skeleton(bones, RIG.map((b) => new THREE.Matrix4().makeTranslation(-b.p.x, -b.p.y, -b.p.z))), mat = paintOf(U), headMat = paintOf(U), detail = ctx.quality.detail;
  const mk = (kind, m) => { const own = D && kind === 'pack', s = new THREE.SkinnedMesh(indexLevels(own ? (D.packs ??= {})[kit ? 'k' : 'o'] ??= wear(D, shape(kind)) : shape(kind), kit ? [0.016, 0.045, 0.1] : [0.022, 0.05, 0.1], kit ? { hard: 0.2, keep: ['aId'] } : undefined), m); if (own) s.bindMode = THREE.DetachedBindMode; s.bind(own ? cap.body.skeleton : skeleton, (kind === 'hat' || kind === 'beanie' || kind === 'wool') && cap ? cap.hatFit(kind) : new THREE.Matrix4()); s.castShadow = s.receiveShadow = true; s.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 2); s.name = kind; if (kind !== 'head') s.onBeforeRender = (r, sc, cam) => { U.uFP.value = self(cam) ? 1 : 0; m.uniformsNeedUpdate = true; }; if (kind !== 'head') rangeHooks(ctx, s, NEAR); object.add(s); return s; };
  const self = (cam) => fp && mine(cam), mine = (cam) => cam === ctx.camera && (!ctx.viewer || ctx.viewer === object); // is this the camera of the person who wears this body?
  const M = new Motion(phase); let fp = false; const cap = D ? new Captured(ctx, D, M, { U, object, mine, isFp: () => fp, phase }) : null; if (!D) mk('body', mat); const headMesh = D ? new THREE.Object3D() : mk('head', headMat); const extra = []; let hasPack = !!backpack, packMesh = hasPack ? mk('pack', mat) : null, hatMesh = null; kit?.teach(M); teachRide(M); teachTorch(M);
  // First person: the head stays in shadows and reflections and only vanishes for the player's own camera.
  headMesh.onBeforeRender = (r, sc, cam) => { const hide = self(cam); headMat.colorWrite = headMat.depthWrite = !hide; }; if (look0.spare) for (const m of extra) { m.castShadow = false; m.layers.set(1); } if (kit?.hat) { hatMesh = mk('hat', headMat); if (look0.spare) { hatMesh.castShadow = false; hatMesh.layers.set(1); } hatMesh.onBeforeRender = headMesh.onBeforeRender; rangeHooks(ctx, hatMesh, NEXT); } if (!D) rangeHooks(ctx, headMesh, NEXT);
  const head = new THREE.Object3D(); head.name = 'eyes'; head.position.copy(cap ? cap.bip.eye : EYE.clone().sub(BONES[B.head].p)); bones[B.head].add(head);
  const paddle = createPaddle(); paddle.visible = false; object.add(paddle); paddle.onBeforeRender = (r, sc, cam) => { paddle.material.colorWrite = paddle.material.depthWrite = !self(cam); };
  // First-person arms and paddle: main view only (layer 1), no shadow of their own. Built on first use.
  let va = null, vBones = null, vPaddle = null, vMesh = null; const armMat = () => { const m = paintOf({ ...U, uFP: { value: 0 } }); return m; };
  const vT = new THREE.Matrix4(), vA = new THREE.Vector3(), vC = new THREE.Vector3(), shift = (cam) => { vT.identity(); if (!mine(cam)) return; vC.setFromMatrixPosition(cam.matrixWorld); vA.copy(va.eye).applyMatrix4(object.matrixWorld); vC.sub(vA); if (vC.length() < 0.9) { vC.multiplyScalar(va.free); vT.makeTranslation(vC.x, vC.y, vC.z); } };
  const buildView = () => { va = new ViewArms(M); Object.assign(va, RIDE_VIEW, kit?.views); teachView(va); vBones = RIG.map(() => new THREE.Bone()); vBones.forEach((b) => object.add(b)); if (cap) vMesh = cap.body.buildView().mesh; else { vMesh = new THREE.SkinnedMesh(shape('arms'), armMat()); vMesh.bind(new THREE.Skeleton(vBones, skeleton.boneInverses), new THREE.Matrix4()); vMesh.frustumCulled = false; vMesh.receiveShadow = true; vMesh.layers.set(1); vMesh.name = 'viewArms'; object.add(vMesh); }
    // The player's camera eases after the head. Free-hanging hands follow the real camera at draw time, planted ones stay on the planks.
    vMesh.onBeforeRender = (r, sc, cam) => { shift(cam); vMesh.matrixWorld.multiplyMatrices(vT, object.matrixWorld); }; vPaddle = createPaddle();
    vPaddle.onBeforeRender = (r, sc, cam) => { shift(cam); vPaddle.matrixWorld.multiplyMatrices(vT, object.matrixWorld).multiply(vPaddle.matrix); };
    vPaddle.castShadow = false; vPaddle.layers.set(1); vPaddle.frustumCulled = false; object.add(vPaddle); for (const k in slots) viewCopy(slots[k]); };
  // Anything in the right hand exists twice: on the body (shadows, reflections, other cameras) and, for the player's own camera, in the view arm.
  const HR = sideBone(1, B.hand), slots = {}, hooks = (o, before) => o.traverse((m) => { if (!m.isMesh) return; const b0 = m.onBeforeRender, a0 = m.onAfterRender, keep = new THREE.Matrix4(); (m.userData = { ...m.userData }).unhook = () => { m.onBeforeRender = b0; m.onAfterRender = a0; delete m.userData.unhook; }; m.onBeforeRender = function (r, sc, cam, ...x) { b0.call(this, r, sc, cam, ...x); keep.copy(m.matrixWorld); before(m, cam); }; m.onAfterRender = function (...x) { m.matrixWorld.copy(keep); a0.apply(this, x); }; });
  const seat = (s) => { s.fp.position.copy(s.g.at); s.fp.quaternion.copy(s.g.q); vBones[sideBone(1, B.hand)].add(s.fp); };
  const viewCopy = (s) => { if (!vBones || s.fp) return; const o = s.obj.clone(true); s.fp = new THREE.Group(); s.fp.add(o); o.position.copy(s.g.off); o.quaternion.identity(); o.traverse((m) => { if (!m.isMesh) return; m.castShadow = false; m.frustumCulled = false; m.layers.set(1); delete m.onBeforeRender; delete m.onAfterRender; }); hooks(o, (m, cam) => { shift(cam); m.matrixWorld.premultiply(vT); }); seat(s); };
  const slot = (name, obj, style) => { const s = (slots[name] = { obj, g: gripOf(obj, style), tp: new THREE.Group(), fp: null }); obj.position.copy(s.g.off); obj.quaternion.identity(); s.tp.add(obj); s.tp.position.copy(s.g.at); s.tp.quaternion.copy(s.g.q); hooks(obj, (m, cam) => { if (self(cam)) m.matrixWorld.makeScale(0, 0, 0); }); bones[HR].add(s.tp); s.tp.visible = false; viewCopy(s); return s; };
  const drop = (name) => { const s = slots[name]; if (!s) return; delete slots[name]; s.obj.traverse((m) => m.userData?.unhook?.()); s.obj.removeFromParent(); s.tp.removeFromParent(); s.fp?.removeFromParent(); };
  const show = (name, k) => { const s = slots[name]; if (!s) return; for (const g of [s.tp, s.fp]) if (g) { g.visible = k > 0.02; g.scale.setScalar(Math.max(k, 0.02)); } if (s.fp && !fp) s.fp.visible = false; };
  const TOOLS = { mug: [createMug, 'cup'], brush: [createBrush, 'stick'], log: [createLog, 'stick'] }, tool = (n, k) => { if (k > 0.02 && !slots[n]) slot(n, TOOLS[n][0](), TOOLS[n][1]); show(n, k); }, stoveLogs = [];
  const aimV = new THREE.Vector3(), hv = new THREE.Vector3(), upright = (g, R) => { hv.set(0, 0, -1).applyQuaternion(R); g.quaternion.copy(R).invert().multiply(ry(Math.atan2(-hv.x, -hv.z))); }, drinkCup = () => !!slots.held?.g.drink;
  function handItems() {
    const w = M.w, h = slots.held, busy = Object.keys(w).reduce((a, m) => a + (M.shows(m) && !(m === 'drink' && !drinkCup()) ? 0 : w[m]), 0), t = M.a; let vis = h ? 1 - smooth(0.25, 0.6, busy) : 0; show('held', vis); M.fist = h && vis > 0.5 ? { c: h.g.style === 'palm' && h.g.r < 0.06 ? 0.42 + 0.45 * Math.max(w.gather, w.dredge) : h.g.curl } : null;
    tool('mug', drinkCup() ? 0 : smooth(0.1, 0.6, w.drink)); tool('brush', (t.work.t ?? 0) < 0.645 ? smooth(0.1, 0.5, w.work) : 0); const L = M.logs, st = smooth(0.05, 0.5, w.stoke); tool('log', st > 0.02 && L.includes(null) ? st : 0);
    for (let i = 0; i < 2; i++) { let m = stoveLogs[i]; if (st > 0.02 && !m) { m = stoveLogs[i] = createLog(); m.rotation.set(i * 1.3, 0.10 - 0.22 * i, 0); object.add(m); } if (m) { m.visible = st > 0.02 && !!L[i]; if (L[i]) m.position.copy(L[i]); m.scale.setScalar(Math.max(st, 0.02)); } }
    if (h) { const two = h.g.style === 'stick' && t.gather.kind === 'wood' ? 0.17 * w.gather : 0; for (const g of [h.tp, h.fp]) if (g) g.position.copy(h.g.at).setZ(h.g.at.z - two); } if (packMesh) packMesh.visible = hasPack && w.sleep < 0.5;
  }
  const gear = kit?.setup({ kit, M, U, BONES, bones, object, slots, drop, hooks, shift, mine, vT, tool, TOOLS, isFp: () => fp, hat: () => hatMesh, pack: () => (hasPack ? packMesh : null) });
  const last = new THREE.Matrix4(), inv = new THREE.Matrix4(), dp = new THREE.Vector3(), dq = new THREE.Quaternion(), one = new THREE.Vector3(), wq = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ'); let seen = false; const api = {
    object, head, paddle, motion: M, person: cap,
    // Parts that move by themselves, for the temporal upscaling (pipeline.setMovers), before the box of the whole body: head, upper body.
    parts: [{ object: bones[B.head], half: new THREE.Vector3(0.15, 0.19, 0.17), centre: new THREE.Vector3(0, 0.10, -0.01) }, { object: bones[B.chest], half: new THREE.Vector3(0.24, 0.20, 0.20), centre: new THREE.Vector3(0, 0.10, 0) }], onEvent: null,
    setState(s) { M.set(s); },
    // back: how far behind the eyes the camera is, along a bicycle
    setView({ pitch = 0, yaw = 0, back = 0 } = {}) { api._view = { pitch, yaw, back, own: pitch - api.viewPitch }; }, _view: { pitch: 0, yaw: 0, back: 0, own: 0 }, _aim: 0,
    // Hides the first-person arms while somebody else's view is drawn; call again with true afterwards.
    showArms(on) { if (!vMesh) return; const L = [vMesh, vPaddle, ...Object.values(slots).map((s) => s.fp)].filter(Boolean); if (!on) { L.forEach((o) => { o.userData.was = o.visible; o.visible = false; }); } else L.forEach((o) => { if (o.userData.was !== undefined) { o.visible = o.userData.was; o.userData.was = undefined; } }); },
    setFirstPerson(v) { if (fp === !!v) return; fp = M.fp = !!v; if (fp && !va) buildView(); if (va) { vMesh.visible = fp; va.last = null; if (!fp) vPaddle.visible = false; } mat.side = fp ? THREE.DoubleSide : THREE.FrontSide; mat.shadowSide = THREE.FrontSide; mat.needsUpdate = true; }, setBackpack(v) { hasPack = !!v; if (v && !packMesh) packMesh = mk('pack', mat); if (packMesh) packMesh.visible = hasPack; }, setColors(c) { const k = { jacket: 'uJacket', hat: 'uHat', pack: 'uPack', trousers: 'uTrouser', boots: 'uBoot', gloves: 'uGlove', skin: 'uSkin', hair: 'uHair', ...kit?.colors }; for (const n in c) if (k[n] && c[n] != null) U[k[n]].value.set(c[n]); },
    // Puts an object in the right hand (null = empty). The grip follows from its shape; grip = 'stick' | 'cup' | 'hang' | 'palm' (or the same in obj.userData.grip) overrides. The object itself is never disposed here.
    setHeld(obj, { grip } = {}) { if ((slots.held?.obj ?? null) === (obj ?? null)) return; drop('held'); if (obj) { const s = slot('held', obj, grip); M.carry = s.g.style; M.thick = s.g.r; M.cup = s.g.drink ? { r: s.g.wide, grip: s.g.r, h: s.g.h, curl: s.g.curl } : null; } else M.cup = null; }, get held() { return slots.held?.obj ?? null; },
    get wheel() { return M.wheel; }, // 'work': angle the hands have turned the wheel by (radians about the axis towards the player)
    // Suggested extra camera pitch (radians) while climbing, boarding or using the hands, so that the view follows them. Zero otherwise. Add it to the pitch passed to setView.
    get viewPitch() { const t = M.s.t ?? 0, m = M.key(M.s.mode), h = (a, b, c, d) => Math.max(0, Math.min(1, (t - a) / (b - a), (d - t) / (d - c))), e = (x) => x * x * (3 - 2 * x); return m === 'climb' ? 0.42 * e(h(-0.1, 0.03, 0.12, 0.26)) - 0.62 * e(h(0.16, 0.42, 0.56, 0.88)) : m === 'board' ? -0.55 * e(h(0.02, 0.3, 0.7, 0.98)) : api._aim; },
    // Where the eyes want to go in each hand mode: [pitch, weight].
    _look() { const w = M.w, a = M.a, S = smooth, on = (m) => S(0, 1, w[m]), E = aimV.set(0, 0.097, -0.085).applyQuaternion(M.out.R[B.head]).add(M.out.P[B.head]), at = (y, z, f = 0.07) => Math.atan2(y - E.y, Math.max(0.10, E.z - f - z)), g = a.gather, d = a.drink.t ?? 0, wt = a.work.t ?? 0, st = a.stoke.t ?? 0;
      return [[clamp(at(g.h ?? 0.4, -0.56) + 0.12, -1.22, 0.4), on('gather') * S(0.02, 0.24, g.t ?? 0) * (1 - S(0.66, 0.92, g.t ?? 0))], [clamp(at(a.dredge.h ?? -0.35, -0.64, 0.2) + 0.15, -1.1, 0.3), on('dredge') * S(0, 0.2, a.dredge.t ?? 0) * (1 - S(0.64, 0.9, a.dredge.t ?? 0))], [at(a.work.h ?? 1.2, -0.55) + 0.10, on('work') * S(0, 0.12, wt)], [-0.86 + 0.44 * S(0.78, 0.94, st), on('stoke') * S(0.02, 0.15, st)], [-0.12, on('warm') * 0.6], [0.02 + 0.12 * S(0.66, 0.74, d) * (1 - S(0.82, 0.9, d)), on('drink') * 0.8], [1.12, on('sleep')], ...(kit ? kit.looks(M) : [])]; },
    setWet(v) { U.uWet.value = v; },
    // Detail of a bystander by distance: 2 = all, 1 = without the close-up parts, 0 = without what is in the hand either.
    setDetail(n) { if (n === api._detail) return; api._detail = n; cap?.body.close(n > 1); for (const m of extra) m.visible = n > 1; for (const k in slots) slots[k].obj.visible = n > 0; },
    // Summer only. setPage: what `sketch` holds (see character-summer.js). pulled: metres of line hauled in by `lift`. tiller: where the steering hand is, object space.
    ...(kit && { setPage(o) { gear.setPage(o); }, look: kit.look, tiller: M.tiller }), get pulled() { return M.pulled ?? 0; },
    update(dt) {
      dt = Math.min(dt, 0.1); const mode = M.key(M.s.mode); object.updateWorldMatrix(true, false); gear?.before(); cap?.before(dt);
      // The origin means something else in every mode: when it jumps with a mode change, the old pose stays where it was in the world.
      const at = cap?.at ?? object.matrixWorld; if (seen && mode !== api._mode) { inv.copy(at).invert().multiply(last).decompose(dp, dq, one); const l = dp.length(), an = 2 * Math.acos(Math.min(1, Math.abs(dq.w))); if (l > 3.2) M.snap(); else if (l > 0.12 || an > 0.2) M.rebase(dp, dq); }
      last.copy(at); seen = true; api._mode = mode; const o = M.update(dt); if (cap) { o.fromLocal(); cap.after(dt, o); } handItems(); { const [p, k] = api._look().reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]), d = clamp(p - api._view.own, -1.15, 1.5) * k * smooth(1.3, 0.5, Math.abs(api._view.yaw)); api._aim += (d - api._aim) * (1 - Math.exp(-dt * 14)); }
      const w = M.w.swim + M.w.tread + M.w.dredge, wet = U.uWet; wet.value += ((w > 0.5 ? 0.9 : 0) - wet.value) * (1 - Math.exp(-dt * (w > 0.5 ? 3 : kit?.dry ?? 0.04)));
      if (cap) cap.carry(bones, o); else { bones[0].position.copy(o.hip); for (let i = 0; i < NB; i++) bones[i].quaternion.copy(o.L[i]); } gear?.after(dt);
      const p = M.pad; paddle.visible = p.w > 0.55; if (paddle.visible) { paddle.position.copy(p.grip); paddle.quaternion.copy(p.q); }
      if (fp) {
        if (cap) { cap.body.riding = mode === 'ride'; cap.body.near.value = cap.body.riding ? 4 : 0; }
        if (!cap) o.fromLocal(); object.getWorldQuaternion(wq); eu.setFromQuaternion(wq, 'YXZ'); va.pitch = api._view.pitch; va.yaw = api._view.yaw; va.back = api._view.back; va.update(dt, o, eu.y, wq, mode === 'swim' || mode === 'dredge' ? 0.2 : 0.07);
        for (const s of [1, -1]) for (let k = 1; k < 7; k++) { const i = sideBone(s, k); vBones[i].position.copy(va.out.P[i]); vBones[i].quaternion.copy(va.out.R[i]); } cap?.arms(va);
        gear?.view(va, vBones); vPaddle.visible = paddle.visible; if (vPaddle.visible) { const k = mode === 'board' ? va.boardK : 1; vPaddle.position.copy(p.grip).lerp(va.pad.grip, k); vPaddle.quaternion.copy(p.q).slerp(va.pad.q, k); }
      }
      if (slots.held?.g.style === 'hang') { if (!fp && !cap) o.fromLocal(); upright(slots.held.tp, o.R[HR]); if (fp && slots.held.fp) upright(slots.held.fp, va.out.R[HR]); } // a lantern hangs straight down
    },
    dispose() { gear?.dispose(); cap?.dispose(); for (const m of extra) { m.removeFromParent(); if (m.name === 'scarf') m.material.dispose(); } for (const n in slots) drop(n); mat.dispose(); headMat.dispose(); paddle.material.dispose(); skeleton.dispose(); if (va) { if (!cap) { vMesh.material.dispose(); vMesh.skeleton.dispose(); } vPaddle.material.dispose(); } },
  };
  M.emit = (n, d) => api.onEvent?.(n, d); M.update(0); bones[0].position.copy(M.out.hip); M.out.L.forEach((q, i) => bones[i].quaternion.copy(q)); return api;
}
