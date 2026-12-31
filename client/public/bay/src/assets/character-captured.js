// Puts a captured person (character-person.js) in the place of the sculpted figure: clips feed the poses of standing, walking and running, all other
// movements stay as they are and are carried over, feet stand still on uneven ground, eyes and mouth live. Used by character.js.
import * as THREE from '../../lib/three.module.min.js';
import { Person } from './character-person.js'; import { Gait } from './character-gait.js'; import { NB, Mix } from './character-gait.js';
import { BONES, sideBone, Pose, ry, rx, rz, mul } from './character-rig.js'; import { V, Q, clamp, smooth } from './character-bip.js';
const ARM = [0, 1, 2, 3, 4, 5, 6], _q = Q(), _r = Q(), _v = V(), _w = V(), OFF = BONES.map((b) => (b.parent < 0 ? b.p.clone() : b.p.clone().sub(BONES[b.parent].p))), ease = (w) => w * w * (3 - 2 * w), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const extra = () => ({ l: Array.from({ length: NB }, Q), spine: Q(), hips: Q(), w: 0 });
export class Captured {
  constructor(ctx, D, M, { U, object, mine, isFp, phase = 0, body = null }) {
    this.M = M; this.ctx = ctx; this.talks = D.id === 'marta' ? 'Marta' : D.meta.small ? D.id : null; this.wv = -1; this.object = object; this.isFp = isFp; this.body = body ?? new Person(ctx, D, { U, object, mine, isFp }); this.bip = this.body.bip; this.gait = M.gait = new Gait(D.clips, phase); this.clips = D.clips; this.X = { move: extra(), sit: extra() }; this.all = extra(); this.acc = 0; this.spin = 0; this.gaze = { y: 0, p: 0 }; this.last = null; this.old = new Pose(); this.reset = true; this.mix = new Mix(); this.k = 1;
    const was = M.move, me = this; M.move = function (P) { me.move(P, was); }; if (D.clips.sit) M.sit = function (P) { me.sit(P); };
  }
  // Standing, walking, running.
  move(P, was) {
    const M = this.M, G = this.gait, X = this.X.move; const Z = G.sample(); if (this.wv >= 0) this.greet(Z); this.bip.read(Z, P, X); const go = 1 - G.still, nod = this.tk > 0.02 ? this.tk * (0.05 * Math.sin(M.t * 2.7) + 0.035 * Math.sin(M.t * 4.3 + 1)) : 0, run = smooth(2.2, 3.4, G.v), R = P.R, cold = P.cold, br = Math.sin(M.t * 1.45) * 0.006 * G.still;
    // leaning: into the turn, forward when setting off, back when stopping
    const roll = clamp(this.spin * G.v * 0.055, -0.20, 0.20) * go, pit = clamp(-this.acc * 0.030, -0.16, 0.13), gy = this.gaze.y, gp = this.gaze.p, a = cold ? cold.a : 0, cx = cold ? cold.x : 0, cy = cold ? cold.y : 0;
    const base = mul(rz(roll), rx(pit * 0.5)), S = mul(rz(roll), ry(gy * 0.08), rx(pit * 0.8 - 0.05 * a)), C = mul(rz(roll * 0.9), ry(gy * 0.22 + cx), rx(pit - 0.21 * a + br + cy * 0.5 - 0.10 * M.land)), N = mul(rz(roll * 0.5), ry(gy * 0.52), rx(pit * 0.4 + gp * 0.4 - 0.24 * a)), H = mul(rz(roll * 0.2), ry(gy * 0.92 + cy * 0.6), rx(gp * 0.85 + nod - 0.07 * a + cx * 0.5));
    P.hip.x -= Math.sin(roll) * 0.55; P.hip.z += pit * 0.12; P.hip.y -= 0.09 * M.land; R[0].premultiply(base); R[1].premultiply(S); R[2].premultiply(C); R[3].premultiply(N); R[4].premultiply(H);
    // arms go with the chest; in the cold they are held close, and what is carried is held as our own figure holds it
    const hold = M.fistK, need = Math.max(hold, a * (1 - run)); let O = null; if (need > 0.001) { O = this.old; O.cold = P.cold; O.fist = P.fist; was.call(M, O); }
    for (const s of [1, -1]) { const e = s > 0 ? Math.max(hold * (M.carry === 'stick' ? 0.75 : 1), a * 0.8 * (1 - run)) : a * 0.8 * (1 - run); for (const k of ARM) { const i = sideBone(s, k); R[i].premultiply(C); if (k === 0 && a) R[i].multiply(_q.copy(rz((0.22 * a + cy * 0.8) * s))); if (O && e > 0.001) R[i].slerp(O.R[i], smooth(0, 1, e)); } }
    P.P[0].copy(P.hip); for (let i = 1; i < 27; i++) { const p = BONES[i].parent; P.P[i].copy(OFF[i]).applyQuaternion(R[p]).add(P.P[p]); }
  }
  // Lifts the free hand and waves, once.
  wave() { if (this.wv < 0 && this.clips.wave) this.wv = 0; }
  greet(Z) { const c = this.clips.wave, w = this.waveK = smooth(0, 0.25, this.wv) * smooth(c.dur, c.dur - 0.35, this.wv), x = Math.min(0.999, this.wv / c.dur) * (c.n - 1), i = Math.floor(x), f = x - i, O = Z.q; for (let b = 29; b < 48; b++) { const Q = c.Q[b], a = Q.length > 4 ? i * 4 : 0, e = Q.length > 4 ? (i + 1) * 4 : 0; _q.set(Q[a], Q[a + 1], Q[a + 2], Q[a + 3]).slerp(_r.set(Q[e], Q[e + 1], Q[e + 2], Q[e + 3]), f); _r.fromArray(O, b * 4).slerp(_q, w).toArray(O, b * 4); } }
  // On a chair, captured: somebody who shifts, looks about and moves the feet now and then. The origin is the seat, 0.45 m above the floor.
  sit(P) {
    const M = this.M, c = this.clips.sit, C = P.cold, a = C ? C.a : 0; this.bip.read(this.mix.clear().add(c, M.t * (1 - 0.5 * a) / c.dur, 1).done(), P, this.X.sit); P.hip.y -= 0.45 + (this.bip.seat ??= 0); const R = P.R; if (a) { const q = mul(ry(C.x), rx(-0.20 * a + C.y * 0.5)); for (const i of [2, 3, 4]) R[i].premultiply(q); for (const s of [1, -1]) for (const k of ARM) R[sideBone(s, k)].premultiply(q); }
    P.P[0].copy(P.hip); for (let i = 1; i < 27; i++) { const p = BONES[i].parent; P.P[i].copy(OFF[i]).applyQuaternion(R[p]).add(P.P[p]); }
  }
  // Before the poses are made: how the body really moves over the ground, or over the floor that carries it (`floor` of its state: a ship's deck).
  before(dt) {
    const F = this.M.s.floor; this.at = F ? (this.rel ??= new THREE.Matrix4()).copy(F.matrixWorld).invert().multiply(this.object.matrixWorld) : this.object.matrixWorld;
    const e = this.at.elements, x = e[12], z = e[14], yaw = Math.atan2(e[8], e[0]), L = this.last, M = this.M; let far = !L; if (L && dt > 0) { const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz), dy = wrap(yaw - L.yaw); far = d > Math.max(0.6, dt * 9) || Math.abs(dy) > 1.2 || Math.abs(e[13] - L.y) > 0.9; if (!far) { const v = d / dt, k = 1 - Math.exp(-dt * 7), a = clamp((v - L.v) / dt, -9, 9); L.v = v; this.acc += (a - this.acc) * k; this.spin += (clamp(dy / dt, -4, 4) - this.spin) * k; } } if (far) this.reset = true; if (!L || far) this.last = { x, y: e[13], z, yaw, v: L ? L.v : 0 }; else { L.x = x; L.y = e[13]; L.z = z; L.yaw = yaw; }
    if (this.wv >= 0 && (this.wv += dt) > this.clips.wave.dur) this.wv = -1; this.gait.size = Math.hypot(e[0], e[2]) * this.bip.kc;
    // where the head turns: towards what the player looks at, or lookAt; nobody turns the head right round
    const s = M.s, g = this.gaze; let ty = 0, tp = 0; if (s.lookAt) { _v.set(s.lookAt.x, s.lookAt.y, s.lookAt.z); this.object.worldToLocal(_v); ty = Math.atan2(-_v.x, -_v.z); tp = Math.atan2(_v.y - this.bip.rp[52].y, Math.hypot(_v.x, _v.z)); } else if (s.gaze) { ty = s.gaze.yaw; tp = s.gaze.pitch; } const back = smooth(2.5, 1.7, Math.abs(ty)), k = 1 - Math.exp(-dt * 5); g.y += (clamp(ty, -1.15, 1.15) * back - g.y) * k; g.p += (clamp(tp, -0.5, 0.45) * back - g.p) * k;
  }
  // o: the blended pose of our figure. Leaves the real body in it.
  after(dt, o) {
    const M = this.M, w = M.w, X = this.all, b = this.bip, keep = 1 - ease(M.gk || 0); let sum = 0, gnd = 0, near = true; for (const m in w) { const k = ease(w[m]); if (w[m] < 0.01) continue; sum += k; if (M.ground.includes(m) && M.fr[m].p.lengthSq() < 1e-6) gnd += k; else near = false; }
    X.w = 0; for (const m in this.X) { if (!(w[m] >= 0.01)) continue; const A = this.X[m], k = ease(w[m]) / (sum || 1) * keep, e = k / (X.w + k); if (k < 1e-4) continue; if (e > 0.999) { X.spine.copy(A.spine); X.hips.copy(A.hips); for (let i = 0; i < NB; i++) X.l[i].copy(A.l[i]); } else { X.spine.slerp(A.spine, e); X.hips.slerp(A.hips, e); for (let i = 0; i < NB; i++) X.l[i].slerp(A.l[i], e); } X.w += k; } const mv = ease(w.move) / (sum || 1) * keep;
    const hand = 1 - X.w; b.pose(o, X, { hand: { 1: hand, [-1]: hand }, foot: 1 - X.w, idx: M.idx ?? 0, fist: M.fistK, bars: M.w.ride ?? 0 }); const g = gnd / (sum || 1); if (g > 0.02 && !(M.s.seated && !M.ground.includes(M.key(M.s.mode)))) { this.G ??= { stance: (s) => this.gait.stance(s) }; const G = this.G; G.w = near ? 1 : g * g; if (M.s.seated) G.w = 0; G.still = this.gait.still; G.v = this.gait.v; G.ground = M.s.ground ?? null; G.reset = this.reset; G.lock = mv > 0.6 && !this.reset; if (G.w > 0) b.plant(dt, this.at, G); this.reset = false; } else this.reset = true;
    const talk = Math.max(w.talk || 0, M.s.speak ? 1 : 0), F = this.f ??= {}; F.sleep = w.sleep > 0.5 ? 1 : 0; this.tk = (this.tk || 0) + ((talk > 0.5 ? 1 : 0) - (this.tk || 0)) * (1 - Math.exp(-dt * 8)); { const l = this.talks ? this.ctx.voice?.level?.(this.talks) || 0 : 0; this.lv = (this.lv || 0) + (l - (this.lv || 0)) * (1 - Math.exp(-dt * 22)); if (this.lv > 0.02) this.said = 0.5; else this.said = (this.said || 0) - dt; F.voice = this.said > 0 ? this.lv : -1; } F.talk = this.tk; F.smile = 0.35 * Math.max(ease(w.greet || 0), this.wv >= 0 ? this.waveK || 0 : 0) + (M.s.glad || 0) + 0.45 * ease(Math.max(w.cheer || 0, w.clap || 0)) + 0.10 * talk; F.effort = 0.55 * smooth(2.5, 4.5, this.gait.v) * mv + 0.6 * (w.climb + (w.lift || 0) + (w.dig || 0) * 0.5); F.cold = M.cold; F.down = (w.sitbench || 0) * (1 - (M.lk || 0)) + (w.sketch || 0) * (M.rd || 0) + (w.dig || 0) + w.gather * 0.6 + w.stoke * 0.6; F.gx = this.gaze.y * 0.25; F.gy = this.gaze.p * 0.2; this.body.face(dt, F);
    this.body.write(); b.back(o); return o;
  }
  // Our bones follow the real body: everything that hangs on them does too.
  carry(bones, o) { for (let i = 0; i < 27; i++) { const p = BONES[i].parent; if (p < 0) { bones[i].position.copy(o.P[i]); bones[i].quaternion.copy(o.R[i]); } else { _q.copy(o.R[p]).invert(); bones[i].position.copy(o.P[i]).sub(o.P[p]).applyQuaternion(_q); bones[i].quaternion.copy(_q).multiply(o.R[i]); } } }
  // Our straw hat was cut for the sculpted head: moved to where these eyes are, and widened for the hair.
  hatFit(kind) { if (kind !== 'hat') { const e = this.bip.rp[52].clone().add(this.bip.rp[53]).multiplyScalar(0.5), y = e.y - 1.6715 + 0.006, z = e.z + 0.070 + 0.006, M = (x) => new THREE.Matrix4().makeTranslation(x.x, x.y, x.z), c = V(0, 1.70, 0.014); this.body.U.uHatC.value.set(1, 1.688 + y + 0.026 + 0.24 * z, -0.24); return M(V(0, y, z)).multiply(M(c)).multiply(new THREE.Matrix4().makeScale(...(this.bip.k < 1 ? [0.99, 0.95, 1.0] : [1.06, 1.02, 1.07]))).multiply(M(c.negate())); } const e = this.bip.rp[52].clone().add(this.bip.rp[53]).multiplyScalar(0.5), k = 1.13, c = V(0, 1.7155, 0.013), y = e.y - 1.6715 - 0.004, z = e.z + 0.070 + 0.010, M = (x) => new THREE.Matrix4().makeTranslation(x.x, x.y, x.z); this.body.U.uHatC.value.set(1, c.y + y + 0.030 + 0.155 * (c.z + z), -0.155); return M(V(0, y, z)).multiply(M(c)).multiply(new THREE.Matrix4().makeScale(k, 1.02, k)).multiply(M(c.negate())); }
  arms(va) { this.bip.arms(va.out, this.body.view, this.M.idx ?? 0, this.M.w.ride ?? 0); }
  dispose() { this.body.dispose(); }
}
void _r; void _w;
