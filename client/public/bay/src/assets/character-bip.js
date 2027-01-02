// The skeleton of the captured people (52 body bones of the Rocketbox rig and two eyes), driven by the pose of our own figure (character-rig.js) and by clips.
// Rotations cross over relative to the rest pose, hands and feet are put where our figure has them, so grips, pedals and pages still meet.
import * as THREE from '../../lib/three.module.min.js';
import { BONES, B, sideBone, LIMB, EYE } from './character-rig.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Order as in tools/avatar-pack.js
export const T = { pelvis: 0, spine: 1, spine1: 2, spine2: 3, neck: 4, head: 5, clav: 0, upper: 1, fore: 2, hand: 3, thumb: 4, index: 7, middle: 10, ring: 13, little: 16, thigh: 19, calf: 20, foot: 21, toe: 22, eyeR: 52, eyeL: 53 };
export const side = (s, k) => 6 + (s > 0 ? 0 : 23) + k;
export const PARENT = (() => { const p = [-1, 0, 1, 2, 3, 4]; for (const s of [1, -1]) { const o = side(s, 0); p[o] = 4; p[o + 1] = o; p[o + 2] = o + 1; p[o + 3] = o + 2; for (let f = 0; f < 5; f++) { p[o + 4 + f * 3] = o + 3; p[o + 5 + f * 3] = o + 4 + f * 3; p[o + 6 + f * 3] = o + 5 + f * 3; } p[o + 19] = 1; p[o + 20] = o + 19; p[o + 21] = o + 20; p[o + 22] = o + 21; } p[52] = p[53] = 5; return p; })();
const N = 54, basis = (x, y, z) => Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), frame = (d, n) => { const x = d.clone().normalize(), z = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return basis(x, V().crossVectors(z, x), z); };
const _m = new THREE.Matrix4(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _g = V(), _q = Q(), _r = Q(), _s = Q(), GRIP = [0.080, 0.012], BEND = [0.80, 0.95, 0.60], THUMB = [0.42, 0.30, 0.35], OVER = [0.75, 0.5, 0.65], _o = Q();
// Which bone of ours carries which bone of theirs.
const TRUNK = [[B.hips, 0], [B.spine, 2], [B.chest, 3], [B.neck, 4], [B.head, 5]], ARM = [[1, B.upper], [2, B.fore], [3, B.hand]];
export class Bip {
  constructor(meta) {
    const R = meta.rest; this.rq = []; this.rp = []; for (let i = 0; i < N; i++) { this.rp.push(V(R[i * 7], R[i * 7 + 1], R[i * 7 + 2])); this.rq.push(new THREE.Quaternion(R[i * 7 + 3], R[i * 7 + 4], R[i * 7 + 5], R[i * 7 + 6]).normalize()); }
    this.rl = this.rq.map((q, i) => (PARENT[i] < 0 ? q.clone() : this.rq[PARENT[i]].clone().invert().multiply(q))); this.off = this.rp.map((p, i) => (PARENT[i] < 0 ? p.clone() : p.clone().sub(this.rp[PARENT[i]]).applyQuaternion(this.rq[PARENT[i]].clone().invert()))); this.ri = this.rq.map((q) => q.clone().invert());
    this.R = Array.from({ length: N }, Q); this.P = Array.from({ length: N }, () => V()); this.K = {}; this.map = []; // K: their rest rotation carried onto our rest pose; R_theirs = R_ours * K
    const set = (o, t, C) => { const K = C ? C.multiply(this.rq[t]) : this.rq[t].clone(); this.map.push({ o, t, K, Ki: K.clone().invert(), d: V().copy(BONES[o].p).sub(this.rp[t]) }); this.K[o] = K; };
    // a child: our poses are made for grown-ups and are carried over in its own size
    const hip = this.rp[0].y; this.k = hip < 0.82 ? hip / 0.905 : 1; this.kc = this.k < 1 ? hip / (meta.sex === 'f' ? 0.9233 : 0.8952) : 1; this.hd = BONES[0].p.clone().multiplyScalar(this.k).sub(this.rp[0]);
    for (const [o, t] of TRUNK) set(o, t); this.len = {}; this.foot = {}; this.palm = {}; this.curl = {};
    for (const s of [1, -1]) {
      const at = (k) => this.rp[side(s, k)], dir = (a, b) => at(b).clone().sub(at(a)), M = LIMB[s], ours = (k) => BONES[sideBone(s, k)].p, seg = (a, b) => ours(b).clone().sub(ours(a)), align = (d, n, d0, n0) => { const A = frame(d, n), B1 = frame(d0, n0); return A.multiply(B1.invert()); };
      const flex = V(0, 0, -1).applyQuaternion(this.rq[side(s, 1)]), knee = V(0, 0, 1).applyQuaternion(this.rq[side(s, 19)]); if (V().crossVectors(dir(1, 2), dir(2, 3)).dot(flex) < 0) flex.negate(); if (knee.x > 0) knee.negate(); (this.hinge ??= {})[side(s, 1)] = flex.clone().applyQuaternion(this.ri[side(s, 1)]); this.hinge[side(s, 19)] = knee.clone().applyQuaternion(this.ri[side(s, 19)]);
      const f0 = dir(3, 10).normalize(), th = at(7).clone().sub(at(16)).normalize(), n0 = s > 0 ? V().crossVectors(th, f0) : V().crossVectors(f0, th);
      set(sideBone(s, B.clav), side(s, 0)); set(sideBone(s, B.upper), side(s, 1), align(seg(1, 2), M.flex, dir(1, 2), flex)); set(sideBone(s, B.fore), side(s, 2), align(seg(2, 3), M.flex, dir(2, 3), flex)); set(sideBone(s, B.hand), side(s, 3), align(M.f, M.n, f0, n0));
      set(sideBone(s, B.thigh), side(s, 19), align(seg(7, 8), V(-1, 0, 0), dir(19, 20), knee)); set(sideBone(s, B.shin), side(s, 20), align(seg(8, 9), V(-1, 0, 0), dir(20, 21), knee)); const toe = dir(21, 22).setY(0).normalize(); set(sideBone(s, B.foot), side(s, 21), Q().setFromUnitVectors(toe, V(0, 0, -1)));
      this.len[s] = [dir(1, 2).length(), dir(2, 3).length(), dir(19, 20).length(), dir(20, 21).length()]; const C = Q().setFromUnitVectors(toe, V(0, 0, -1)); this.foot[s] = V(0, at(21).y - ours(B.foot).y * this.k, 0); void C;
      // palm: from the wrist to the middle of the closed hand, in the frame of our hand
      const pl = dir(3, 10).length(); this.palm[s] = M.f.clone().multiplyScalar(pl * 0.80 - GRIP[0]).addScaledVector(M.n, 0.024 - GRIP[1]);
      // axis that closes the fingers, in the frame of their hand, and the thumb's own
      const cv = V().crossVectors(f0, n0).normalize(); this.curl[s] = [7, 10, 13, 16].map((k) => [0, 1, 2].map((j) => cv.clone().applyQuaternion(this.rq[PARENT[side(s, k + j)]].clone().invert()).normalize())); this.thumbAxis ??= {}; this.thumbOver ??= {}; const td = dir(4, 5).normalize(), sd = td.clone().addScaledVector(f0, -td.dot(f0)).addScaledVector(n0, -td.dot(n0)).normalize(); this.thumbOver[s] = [V().crossVectors(sd, n0), V().crossVectors(td, n0.clone().multiplyScalar(0.5).sub(sd)), V().crossVectors(td, n0.clone().multiplyScalar(0.2).sub(sd))].map((v, j) => v.normalize().applyQuaternion(this.rq[PARENT[side(s, 4 + j)]].clone().invert())); this.thumbAxis[s] = [0, 1, 2].map((j) => V().crossVectors(td, n0).addScaledVector(f0, s * 0.0).normalize().applyQuaternion(this.rq[PARENT[side(s, 4 + j)]].clone().invert()));
    }
    this.by = {}; for (const m of this.map) this.by[m.o] = m; this.eye = this.rp[52].clone().add(this.rp[53]).multiplyScalar(0.5).sub(BONES[B.head].p).add(V(0, 0, -0.004)); this.eyeUp = this.rp[52].y - EYE.y;
    this.m = new Float32Array(N * 16); this.drop = 0; this.feet = { 1: { d: V(), lock: V(), yaw: 0, ry: 0, on: false, t: -1, from: V(), fy: 0, g: 0, n: V(0, 1, 0), pit: 0, rol: 0 }, [-1]: { d: V(), lock: V(), yaw: 0, ry: 0, on: false, t: -1, from: V(), fy: 0, g: 0, n: V(0, 1, 0), pit: 0, rol: 0 } };
  }
  place(i) { const p = PARENT[i]; this.P[i].copy(this.off[i]).applyQuaternion(this.R[p]).add(this.P[p]); }
  // A clip (Mix) as a pose of our figure: rotations of the 27 bones, the hip; what our figure has no bone for stays in `x`.
  read(mix, P, x) {
    const q = mix.q, R = this.cR ??= Array.from({ length: N }, Q); for (let i = 0; i < 52; i++) { const r = R[i], o = i * 4; r.set(q[o], q[o + 1], q[o + 2], q[o + 3]); const p = PARENT[i]; if (p >= 0 && (i < 6 || (i - 6) % 23 < 4 || (i - 6) % 23 > 18)) r.premultiply(R[p]); else if (p >= 0 && x) x.l[i].copy(r); }
    for (const m of this.map) P.R[m.o].copy(R[m.t]).multiply(m.Ki); const h = this.by[B.hips]; P.P[0].copy(this.hd).applyQuaternion(P.R[0]).addScaledVector(_a.fromArray(mix.p), this.kc).multiplyScalar(1 / this.k); void h; P.hip.copy(P.P[0]); if (x) { x.spine.copy(R[1]); x.hips.copy(R[0]); }
    for (let i = 1; i < 5; i++) P.place(i); for (const s of [1, -1]) { for (const k of [0, 1, 2, 3, 7, 8, 9]) P.place(sideBone(s, k)); const H = P.R[sideBone(s, 3)], c = 0.42; P.R[sideBone(s, 4)].copy(H).multiply(_q.setFromAxisAngle(LIMB[s].curl, c)); P.R[sideBone(s, 5)].copy(P.R[sideBone(s, 4)]).multiply(_q.setFromAxisAngle(LIMB[s].curl, c * 1.25)); P.R[sideBone(s, 6)].copy(H); const F = sideBone(s, 9), t = side(s, 22), m = this.by[F]; P.R[F + 1].copy(P.R[F]).multiply(m.K).multiply(_q.copy(R[t - 1]).invert().multiply(R[t])).multiply(_r.copy(this.rl[t]).invert()).multiply(m.Ki); for (const k of [4, 5, 6, 10]) P.place(sideBone(s, k)); }
  }
  // Two bones towards a point; the elbow or knee stays in the plane it was in.
  reach(root, target, l1, l2) {
    const S = this.P[root], e = this.P[root + 1], w = this.P[root + 2]; _a.copy(target).sub(S); const D = _a.length(); if (D < 1e-4) return; _a.multiplyScalar(1 / D); const mx = (l1 + l2) * 0.9985, so = mx * 0.975, L = D > so ? so + (mx - so) * (1 - Math.exp(-(D - so) / (mx - so))) : Math.max(D, Math.abs(l1 - l2) + 0.02); // a limb that is nearly straight stretches softly
    _d.copy(e).sub(S).normalize(); _f.copy(w).sub(e).normalize(); _b.copy(e).sub(S).addScaledVector(_a, -_a.dot(_b.copy(e).sub(S))); _g.copy(this.hinge[root]).applyQuaternion(this.R[root]); _c.crossVectors(_a, _g); _b.addScaledVector(_c, 0.05).addScaledVector(_a, -_a.dot(_b)).normalize(); // nearly straight: the hinge itself says where the joint points
    const a = (l1 * l1 + L * L - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)); e.copy(S).addScaledVector(_a, a).addScaledVector(_b, h); _e.copy(e).sub(S).normalize(); _q.setFromUnitVectors(_d, _e); this.R[root].premultiply(_q);
    w.copy(S).addScaledVector(_a, L); _e.copy(w).sub(e).normalize(); _r.setFromUnitVectors(_f.applyQuaternion(_q), _e).multiply(_q); this.R[root + 1].premultiply(_r);
  }
  // o: blended pose of our figure (absolute rotations and points). x: what the clip adds, with weight x.w. ik: how strongly the hands follow our figure, by side.
  pose(o, x, { hand = { 1: 1, [-1]: 1 }, foot = 1, idx = 0, fist = 0, bars = 0 } = {}) {
    const R = this.R, P = this.P, w = x?.w ?? 0; for (const m of this.map) R[m.t].copy(o.R[m.o]).multiply(m.K); const h = this.by[B.hips]; P[0].copy(o.P[0]).multiplyScalar(this.k).sub(_a.copy(this.hd).applyQuaternion(o.R[0])); void h;
    // the lowest link of the spine carries the legs: with the hips when we pose, as captured in a clip
    _q.copy(o.R[0]).multiply(this.rq[1]); if (w > 0) { _r.copy(o.R[0]).multiply(this.rq[0]).multiply(_s.copy(x.hips).invert()).multiply(x.spine); _q.slerp(_r, w); } R[1].copy(_q); for (let i = 1; i < 6; i++) this.place(i);
    for (const s of [1, -1]) {
      const c = side(s, 0); for (const k of [0, 1, 2, 3]) this.place(c + k); const k = hand[s]; if (k > 0.001) { const H = o.R[sideBone(s, B.hand)]; _e.copy(this.palm[s]).applyQuaternion(H); const t = (this.t1 ??= V()).copy(o.P[sideBone(s, B.hand)]).multiplyScalar(this.k).sub(_e).lerp(P[c + 3], 1 - k); this.reach(c + 1, t, this.len[s][0], this.len[s][1]); }
      this.fingers(s, o.R[sideBone(s, B.hand)], o.R[sideBone(s, B.finger)], w * (s > 0 ? 1 - fist : 1), x, idx, R, P, bars);
      const l = side(s, 19); for (const k of [0, 1, 2]) this.place(l + k); if (foot > 0.001) { const t = (this.t2 ??= V()).copy(this.foot[s]).applyQuaternion(o.R[sideBone(s, B.foot)]).addScaledVector(o.P[sideBone(s, B.foot)], this.k).lerp(P[l + 2], 1 - foot); this.reach(l, t, this.len[s][2], this.len[s][3]); }
      _q.copy(o.R[sideBone(s, B.foot)]).invert().multiply(o.R[sideBone(s, B.toe)]); _r.copy(o.R[sideBone(s, B.foot)]).multiply(_q); R[l + 3].copy(_r).multiply(_s.copy(o.R[sideBone(s, B.foot)]).invert()).multiply(R[l + 2]).multiply(this.rl[l + 3]); this.place(l + 3);
    }
    R[52].copy(R[5]).multiply(this.rl[52]); R[53].copy(R[5]).multiply(this.rl[53]); this.place(52); this.place(53);
  }
  // Hq, Fq: our hand and our fingers (absolute). wf: how much the clip's own fingers count. bars: how far the thumb closes around a handlebar under the palm.
  fingers(s, Hq, Fq, wf, x, idx = 0, R = this.R, P = this.P, bars = 0) {
    const c = side(s, 0), f1 = _q.copy(Hq).invert().multiply(Fq), cv = LIMB[s].curl; let cu = 2 * Math.atan2(f1.x * cv.x + f1.y * cv.y + f1.z * cv.z, f1.w); if (cu > Math.PI) cu -= 2 * Math.PI; else if (cu < -Math.PI) cu += 2 * Math.PI;
    const put = (i) => { R[i].copy(R[PARENT[i]]).multiply(_r); P[i].copy(this.off[i]).applyQuaternion(R[PARENT[i]]).add(P[PARENT[i]]); };
    for (let f = 0; f < 4; f++) { const ac = cu * (f === 0 && s > 0 ? 1 - idx * 0.95 : 1) - 0.12; for (let j = 0; j < 3; j++) { const i = c + 7 + f * 3 + j; _r.setFromAxisAngle(this.curl[s][f][j], ac * BEND[j] * (1 + 0.05 * f)).multiply(this.rl[i]); if (wf > 0) _r.slerp(x.l[i], wf); put(i); } }
    for (let j = 0; j < 3; j++) { const i = c + 4 + j; _r.setFromAxisAngle(this.thumbAxis[s][j], clamp(cu - 0.35, -0.2, 1) * THUMB[j] * (1 - 0.6 * bars)); if (bars > 0) _r.premultiply(_o.setFromAxisAngle(this.thumbOver[s][j], bars * OVER[j])); _r.multiply(this.rl[i]); if (wf > 0) _r.slerp(x.l[i], wf); put(i); }
  }
  // Every finger group on its own: index, the other three, thumb (radians as in our own hands).
  curlTo(s, index, rest, thumb, R, P, over = clamp((thumb - 0.7) / 0.45)) { // over: the thumb lies across the closed fingers
    const c = side(s, 0), put = (i) => { R[i].copy(R[PARENT[i]]).multiply(_r); P[i].copy(this.off[i]).applyQuaternion(R[PARENT[i]]).add(P[PARENT[i]]); }; for (let f = 0; f < 4; f++) for (let j = 0; j < 3; j++) { const i = c + 7 + f * 3 + j; _r.setFromAxisAngle(this.curl[s][f][j], ((f ? rest : index) - 0.12) * BEND[j] * (1 + 0.05 * f)).multiply(this.rl[i]); put(i); }
    for (let j = 0; j < 3; j++) { const i = c + 4 + j; _r.setFromAxisAngle(this.thumbAxis[s][j], clamp(thumb - 0.35, -0.2, 1) * THUMB[j] * (1 - 0.6 * over)); if (over > 0) _r.premultiply(_o.setFromAxisAngle(this.thumbOver[s][j], over * OVER[j])); _r.multiply(this.rl[i]); put(i); }
  }
  // The arms of the first-person view have a second forearm bone in the place of an eye: the skin near the wrist follows it (see armGeometry). F: rotation of the forearm there, E: the elbow.
  twist(s, F, E, R, P) { const i = s > 0 ? 52 : 53, f = side(s, 2); _q.copy(F).multiply(this.ri[f]); R[i].copy(_q).multiply(this.rq[i]); P[i].copy(this.rp[i]).sub(this.rp[f]).applyQuaternion(_q).add(E); }
  // First-person arms: from the hand back to the shoulder, which is out of sight.
  arms(o, V2, idx, bars = 0) {
    const { R, P } = V2; for (const s of [1, -1]) { const c = side(s, 0); for (const [k, b] of ARM) R[c + k].copy(o.R[sideBone(s, b)]).multiply(this.K[sideBone(s, b)]); const h = sideBone(s, B.hand); P[c + 3].copy(o.P[h]).sub(_e.copy(this.palm[s]).applyQuaternion(o.R[h])); P[c + 2].copy(P[c + 3]).sub(_e.copy(this.off[c + 3]).applyQuaternion(R[c + 2])); P[c + 1].copy(P[c + 2]).sub(_e.copy(this.off[c + 2]).applyQuaternion(R[c + 1])); this.fingers(s, o.R[h], o.R[sideBone(s, B.finger)], 0, null, s > 0 ? idx : 0, R, P, bars); this.twist(s, R[c + 2], P[c + 2], R, P); }
    this.write(V2.sk.boneMatrices, R, P); V2.sk.boneTexture.needsUpdate = true;
  }
  // Feet on the ground. A foot that stands stays where it is in the world while the body moves on, follows the slope, and when somebody stops or turns on
  // the spot it takes a small step to its new place. g = { w, still, stance(s), v, ground(x, z) or null, reset }. world: matrix of the figure.
  plant(dt, world, g) {
    const { R, P } = this, e = world.elements, yaw = Math.atan2(-e[8], e[0]) * -1, up = world.elements[13], sc = Math.hypot(e[0], e[2]), idle = g.still > 0.6 && g.lock; (this.inv ??= new THREE.Matrix4()).copy(world).invert(); let low = 0;
    for (const s of [1, -1]) {
      const F = this.feet[s], O = this.feet[-s], l = side(s, 19), tw = (F.tw ??= V()).copy(P[l + 3]).applyMatrix4(world), put = (F.put ??= V()), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); let lift = 0; tw.y = 0;
      if (g.reset || (F.on && F.lock.distanceToSquared(tw) > 0.6)) { F.on = false; F.t = -1; F.d.set(0, 0, 0); F.ry = 0; F.fresh = true; }
      if (F.t >= 0 && !idle && g.still < 0.4) { F.t = -1; F.on = false; }
      if (F.t >= 0) { F.t = Math.min(1, F.t + dt / 0.36); const k = smooth(0, 1, F.t); put.lerpVectors(F.from, tw, k); F.ry = F.fy * (1 - k); lift = Math.sin(Math.PI * F.t) * clamp(0.018 + 0.22 * F.from.distanceTo(tw), 0, 0.065); F.d.copy(put).sub(tw); if (F.t >= 1) { F.t = -1; F.on = true; F.lock.copy(tw); F.yaw = yaw; } }
      else {
        const u = g.lock ? g.stance(s) : -1; if (F.on && !g.lock) F.on = false; if (F.on) { F.d.copy(F.lock).sub(tw); F.ry = wrap(F.yaw - yaw); if (idle) { if ((F.d.length() > 0.075 || Math.abs(F.ry) > 0.42) && O.t < 0 && g.v < 0.35 && (!O.on || F.d.lengthSq() + F.ry * F.ry * 0.03 >= O.d.lengthSq() + O.ry * O.ry * 0.03)) { F.t = 0; F.from.copy(F.lock); F.fy = F.ry; F.on = false; } } else { const m = F.d.length(), far = 0.20 + 0.28 * clamp(g.still * 2); if (m > far) { F.lock.lerp(tw, 1 - far / m); F.d.multiplyScalar(far / m); } if (Math.abs(F.ry) > 0.7) F.yaw = yaw + Math.sign(F.ry) * 0.7; if (u < 0) F.on = false; } }
        else { const k = Math.exp(-dt * 11); F.d.multiplyScalar(k); F.ry *= k; if (g.lock && (F.fresh || (idle ? g.still > 0.9 && F.d.length() < 0.05 : u >= 0 && u < 0.5))) { F.on = true; F.lock.copy(tw).add(F.d); F.yaw = yaw + F.ry; F.fresh = false; } }
        put.copy(tw).add(F.d);
      }
      let h = 0, pit = 0; if (g.ground) { h = clamp(g.ground(put.x, put.z) - up, -0.42, 0.42); const c = Math.cos(yaw), n = Math.sin(yaw); pit = clamp(Math.atan2(clamp(g.ground(put.x - n * 0.16, put.z - c * 0.16) - up, -0.42, 0.42) - h, 0.16), -0.55, 0.55); if (Math.abs(pit) > 0.5) pit = 0; }
      F.g += (h - F.g) * (g.reset ? 1 : 1 - Math.exp(-dt * 30)); if (g.ground) F.g = Math.max(F.g, h - 0.012); /* late in going down perhaps, never in the ground */ F.pit += (pit * (F.on ? 1 : 0.6) - F.pit) * (g.reset ? 1 : 1 - Math.exp(-dt * 13)); F.lift = lift; low = Math.min(low, F.g);
    }
    const w = g.w; this.drop += (low - this.drop) * (g.reset ? 1 : 1 - Math.exp(-dt * 9)); const A = {}; let need = 0; for (const s of [1, -1]) {
      const F = this.feet[s], l = side(s, 19), t = (F.at ??= V()); _a.copy(P[l + 2]).sub(P[l + 3]); _q.setFromAxisAngle(_g.set(0, 1, 0), F.ry * w); _r.setFromAxisAngle(_g.set(1, 0, 0), F.pit * w); (F.q ??= new THREE.Quaternion()).copy(_r).multiply(_q); _a.applyQuaternion(F.q); const y = _a.y; t.copy(P[l + 3]).add(_a); _b.copy(F.d).applyMatrix4(_m.extractRotation(this.inv)).multiplyScalar(1 / sc); t.x += _b.x; t.z += _b.z; t.y = P[l + 3].y + y + (F.g + F.lift) / sc; _c.copy(P[l + 2]).lerp(t, w); t.copy(_c); A[s] = t;
      const hy = P[l].y + this.drop * w / sc, dx = t.x - P[l].x, dz = t.z - P[l].z, mx = (this.len[s][2] + this.len[s][3]) * 0.987, r = Math.sqrt(Math.max(0.05, mx * mx - dx * dx - dz * dz)); need = Math.max(need, hy - t.y - r);
    }
    this.sag = (this.sag ?? 0) + (clamp(need, 0, 0.14) - (this.sag ?? 0)) * (1 - Math.exp(-dt * 20)); if (g.reset) this.sag = clamp(need, 0, 0.14); const D = this.drop * w / sc - this.sag; if (Math.abs(D) > 1e-5) this.lower(D);
    for (const s of [1, -1]) { const F = this.feet[s], l = side(s, 19); this.reach(l, A[s], this.len[s][2], this.len[s][3]); R[l + 2].premultiply(F.q); R[l + 3].premultiply(F.q); this.place(l + 3); }
  }
  // Moves everything down by y (metres): the legs are solved again afterwards.
  lower(y) { for (let i = 0; i < N; i++) this.P[i].y += y; }
  // Bone matrices for the skin, in the space of the figure.
  write(out, R = this.R, P = this.P, from = 0, to = N) { for (let i = from; i < to; i++) { _q.copy(R[i]).multiply(this.ri[i]); const p = this.rp[i], o = i * 16, { x, y, z, w } = _q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2; const a = 1 - yy - zz, b = xy + wz, c = xz - wy, d = xy - wz, e = 1 - xx - zz, f = yz + wx, g = xz + wy, h = yz - wx, k = 1 - xx - yy; out[o] = a; out[o + 1] = b; out[o + 2] = c; out[o + 3] = 0; out[o + 4] = d; out[o + 5] = e; out[o + 6] = f; out[o + 7] = 0; out[o + 8] = g; out[o + 9] = h; out[o + 10] = k; out[o + 11] = 0; const q = P[i]; out[o + 12] = q.x - (a * p.x + d * p.y + g * p.z); out[o + 13] = q.y - (b * p.x + e * p.y + h * p.z); out[o + 14] = q.z - (c * p.x + f * p.y + k * p.z); out[o + 15] = 1; } }
  // Hands our 27 bones back, so that what hangs on them (pack, hat, tools, camera) sits on the real body.
  back(o) {
    for (const m of this.map) { const r = o.R[m.o]; r.copy(this.R[m.t]).multiply(m.Ki); o.P[m.o].copy(m.d).applyQuaternion(r).add(this.P[m.t]); }
    for (const s of [1, -1]) { const h = sideBone(s, B.hand); o.P[h].copy(this.palm[s]).applyQuaternion(o.R[h]).add(this.P[side(s, 3)]); o.place(h + 1); o.place(h + 2); o.place(h + 3); o.P[sideBone(s, B.upper)].copy(this.P[side(s, 1)]); o.P[sideBone(s, B.fore)].copy(this.P[side(s, 2)]); }
  }
}
export { V, Q, clamp, smooth };
