// First-person arms: a second, finer pair of arms posed in camera space. The real body keeps its own arms for shadows and reflections.
import { clamp, lerp, smoothstep } from '../core/noise.js';
import { curlFor } from './character-props.js';
import { Pose, LIMB, BONES, B, EYE, V, Q, rx, ry, mul, basis, cyc, sideBone, LEN } from './character-rig.js';
const ARM = [1, 2, 3, 4, 5, 6], HEAD_EYE = EYE.clone().sub(BONES[B.head].p);
// Paddle stroke for the camera: offsets from the eye, body yaw. t, grip xyz, vector from grip to blade, feather
const VIEW = [[0.00, -0.04, -0.085, -0.58, 0.68, -0.70, -0.86, 0], [0.16, 0.00, -0.105, -0.60, 0.70, -0.82, -0.66, 0], [0.34, 0.05, -0.115, -0.60, 0.76, -0.84, -0.42, 0], [0.48, 0.05, -0.14, -0.58, 0.92, -0.60, -0.20, 0.2],
  [0.64, -0.06, -0.20, -0.54, 1.04, -0.28, -0.44, 0.9], [0.83, -0.08, -0.13, -0.54, 0.88, -0.34, -0.80, 0.7]], REST = [-0.27, -0.27, -0.50, 1.0, 0.03, -0.30, 1.2], LOW = 0.385;
export class ViewArms {
  constructor(M) { this.M = M; this.p = {}; this.out = new Pose(); this.pad = { grip: V(), q: Q() }; this.pitch = 0; this.yaw = 0; this.back = 0; this.eye = V(); this.free = 1; this.lag = [0, 0]; this.last = null; this.ghost = new Pose(); this.seen = 0; }
  pose(k) { return (this.p[k] ??= new Pose()); }
  // targets in camera space: palm point, finger direction, palm normal
  put(P, sd, palm, f, n, curl, pole = V(sd * 0.75, -0.75, 0.25), sh = V(sd * 0.215, -0.33, -0.02)) {
    const M_ = this.M;
    const hq = Pose.hand(sd, f.normalize(), n), F = LIMB[sd].f.clone().applyQuaternion(hq), N = LIMB[sd].n.clone().applyQuaternion(hq), w = palm.clone().addScaledVector(F, -0.075).addScaledVector(N, -0.012);
    const cd = M_.cold; if (cd > 0.01) { const j = M_.chill(); w.x -= sd * 0.022 * cd; w.z += 0.02 * cd; if (j) { w.x += j.x * 0.16; w.y += j.y * 0.26 * sd; } }
    const C = this.cam, u = sideBone(sd, 1); let S = sh; const d = w.clone().sub(S), l = d.length(), mx = LEN.upper + LEN.fore - 0.012; if (l > mx) S = S.clone().addScaledVector(d, (l - mx) / l); // the shoulder is out of sight, so let it follow
    P.P[u].copy(S).applyQuaternion(C).add(this.eye); P.arm(sd, w.applyQuaternion(C).add(this.eye), pole.clone().applyQuaternion(C), C.clone().multiply(hq), curl);
  }
  update(dt, out, bodyYaw, objQ, fwd) { // out: blended body pose (absolute); objQ: world rotation of the object
    const M = this.M, w = M.w, inv = objQ.clone().invert(), yawW = ry(bodyYaw + this.yaw), pit = this.pitch;
    this.eye.copy(HEAD_EYE).applyQuaternion(out.R[B.head]).add(out.P[B.head]).add(V(0, 0, -fwd).applyQuaternion(yawW).applyQuaternion(inv));
    // a little inertia when the view turns
    if (this.last) { const dy = Math.atan2(Math.sin(bodyYaw + this.yaw - this.last[0]), Math.cos(bodyYaw + this.yaw - this.last[0])), dp = pit - this.last[1], k = Math.exp(-dt * 11); this.lag[0] = clamp((this.lag[0] + dy) * k, -0.10, 0.10); this.lag[1] = clamp((this.lag[1] + dp) * k, -0.08, 0.08); } this.last = [bodyYaw + this.yaw, pit];
    this.cam = inv.clone().multiply(yawW).multiply(rx(pit)).multiply(mul(ry(-this.lag[0] * 0.5), rx(-this.lag[1] * 0.5)));
    let acc = 0, held = 0; const o = this.out, g = this.ghost; if (this.seen !== M.ghosts && this.ready) for (const sd of [1, -1]) for (const k of ARM) { const i = sideBone(sd, k); g.P[i].copy(o.P[i]).sub(this.eye0); g.R[i].copy(o.R[i]); } this.seen = M.ghosts; this.ready = true;
    for (const m in w) { if (w[m] < 1e-2) continue; const P = this.pose(m), wm = w[m] * w[m] * (3 - 2 * w[m]); P.fist = M.shows(m) && M.fistK > 1e-3 && M.fistC ? { c: M.fistC.c, k: M.fistK } : null; this.hold = 0; this[m](P, out); held += wm * this.hold; acc += wm; const e = wm / acc;
      for (const sd of [1, -1]) { const u = sideBone(sd, 1); if (e > 0.999) o.P[u].copy(P.P[u]); else o.P[u].lerp(P.P[u], e); for (const k of ARM) { const i = sideBone(sd, k); if (e > 0.999) o.R[i].copy(P.R[i]); else o.R[i].slerp(P.R[i], e); } } }
    if (M.gk > 0) { const e = smoothstep(0, 1, M.gk); for (const sd of [1, -1]) { const u = sideBone(sd, 1); o.P[u].lerp(g.P[u].clone().add(this.eye), e); for (const k of ARM) { const i = sideBone(sd, k); o.R[i].slerp(g.R[i], e); } } } (this.eye0 ??= V()).copy(this.eye);
    this.free = 1 - held / acc; for (const sd of [1, -1]) for (const k of [2, 3, 4, 5, 6]) o.place(sideBone(sd, k));
  }
  move(P) {
    const M = this.M, v = M.v, t = M.t, amt = smoothstep(0.05, 0.9, v), run = smoothstep(2.0, 3.2, v), tw = M.phase * Math.PI * 2, br = Math.sin(t * 1.45);
    for (const sd of [1, -1]) {
      const sw = -Math.cos(tw - 0.25) * sd, up = Math.sin(tw * 2 + 0.6), i = Math.sin(t * 0.6 + sd) * 0.006; // sw > 0: this hand is in front
      const a = V(sd * (0.205 - 0.012 * amt * sw), -0.192 + 0.006 * br + i + amt * (0.030 * sw + 0.008 * up), -0.405 - i - amt * 0.050 * sw), b = V(sd * (0.20 - 0.045 * sw), -0.185 + 0.062 * sw + 0.012 * up, -0.42 - 0.055 * sw);
      this.put(P, sd, a.lerp(b, run), V(-sd * lerp(0.28, 0.24, run), lerp(0.20 + 0.10 * amt * sw, 0.62 + 0.25 * sw, run), -1), V(-sd * lerp(0.62, 1, run), lerp(-1, -0.12, run), lerp(-0.1, 0.1, run)), lerp(0.36 + 0.03 * br, 1.12, run));
    }
    if (M.land > 0.02) for (const sd of [1, -1]) P.P[sideBone(sd, 1)].y -= 0.10 * M.land;
    this.carry(P, amt, tw, br);
  }
  // The right hand with an item in it, by the way it is held.
  carry(P, amt, tw, br) {
    const M = this.M, k = smoothstep(0, 1, M.fistK), st = M.carry; if (k < 0.01 || st === 'none') return; const T = this.pose('_c'), sw = -Math.cos(tw - 0.25) * amt, y = 0.006 * br + 0.010 * Math.sin(tw * 2 + 0.6) * amt; T.fist = P.fist;
    if (st === 'cup') this.put(T, 1, V(0.175, -0.175 + y, -0.43 - 0.02 * sw), V(-0.42, 0.10, -0.9), V(-0.9, 0, 0.42), 0.6); else if (st === 'palm') this.put(T, 1, V(0.165, -0.205 + y, -0.42 - 0.02 * sw), V(-0.42, 0.16, -0.9), V(-0.35, 0.92, 0.12), 0.4);
    else if (st === 'hang') this.put(T, 1, V(0.235, -0.085 + y, -0.46 - 0.02 * sw), V(-0.25, 0.05, -0.97), V(-0.25, -0.96, 0), 1.1); else { const a = V(-0.62, 0.20, -0.76).normalize(), n = V(-0.35, -0.92, 0.05); n.addScaledVector(a, -n.dot(a)).normalize(); this.put(T, 1, V(0.225, -0.195 + y, -0.44 - 0.03 * sw), V().crossVectors(n, a), n, 1); }
    this.mix1(P, T, k, 1);
  }
  mix1(P, o, e, sd) { const u = sideBone(sd, 1); P.P[u].lerp(o.P[u], e); for (const k of ARM) { const i = sideBone(sd, k); P.R[i].slerp(o.R[i], e); } }
  // Hands at work are exactly where the body has them; idle ones rest at the edge of the view as usual.
  work_(P, m, idle = 'move') {
    const A = this.M.poses[m], G = this.pose('_g'), C = this.cam; this[idle](P); let hold = 0; if (!A.act) return;
    for (const sd of [1, -1]) { const e = A.act[sd]?.e ?? 0; if (e < 0.01) continue; const h = sideBone(sd, 3), u = sideBone(sd, 1), w = A.act[sd].w ?? A.P[h], S = V(sd * 0.225, -0.34, 0.02).applyQuaternion(C).add(this.eye).add(V(0, 0, this.back)), d = w.clone().sub(S), l = d.length(); if (l > 0.515) S.addScaledVector(d, (l - 0.515) / l); G.P[u].copy(S);
      const q = A.R[h].clone(); G.arm(sd, w, V(sd * 0.8, -0.6, 0.2).applyQuaternion(C), q, 0.5); for (const k of [4, 5, 6]) G.R[sideBone(sd, k)].copy(A.R[sideBone(sd, k)]); this.mix1(P, G, smoothstep(0, 0.6, e), sd); hold = Math.max(hold, e); }
    this.hold = hold;
  }
  gather(P) { this.work_(P, 'gather'); } dredge(P) { this.work_(P, 'dredge', 'tread'); } work(P) { this.work_(P, 'work'); } stoke(P) { this.work_(P, 'stoke'); }
  warm(P) { const T = this.M.mt.warm, W = this.M.poses.warm, r = W.rub ?? 0, s = W.s ?? 0, b = Math.sin(T * 1.3); for (const sd of [1, -1]) this.put(P, sd, V(sd * lerp(0.145, 0.006, r), lerp(-0.145, -0.150, r) + 0.004 * b + 0.022 * s * sd, lerp(-0.46, -0.37, r) - 0.016 * s * sd), V(-sd * 0.12, lerp(0.86, 0.66, r), lerp(-0.5, -0.72, r)), V(-sd * lerp(0.10, 1, r), lerp(-0.42, -0.04, r), lerp(-0.9, -0.06, r)), lerp(0.16, 0.06, r)); }
  drink(P) { // the mug comes up from below, almost to the lens
    const [m, tilt] = this.M.poses.drink.sip ?? [0, 0], g = this.M.cup ?? { r: 0.042, h: 0.095 }, t = this.M.a.drink.t ?? 0, in_ = smoothstep(0, 0.12, t), Rm = rx(tilt * 0.9), c = V(0, lerp(-0.215, -0.125 - g.h * 0.25, m) - 0.12 * (1 - in_), lerp(-0.40, -0.225 - g.r, m));
    for (const sd of [1, -1]) { const f = V(-0.36 * sd, 0.08, -0.93).applyQuaternion(Rm), n = V(-0.93 * sd, 0, 0.36).applyQuaternion(Rm), N = n.clone().normalize(); this.put(P, sd, c.clone().add(V(0, sd > 0 ? 0.004 : -0.012, 0)).addScaledVector(N, -(sd > 0 ? g.grip ?? g.r : g.r + 0.004)).addScaledVector(f.clone().normalize(), -0.007), f, n, sd > 0 ? g.curl ?? 0.75 : curlFor(g.r) * 0.92, V(sd * 0.7, -0.75, 0.2), V(sd * 0.2, -0.36, 0)); }
  }
  sleep(P) { for (const sd of [1, -1]) this.put(P, sd, V(sd * 0.25, -0.62, -0.25), V(0, -0.2, -1), V(0, -1, 0), 0.4); }
  cheer(P) { this.move(P); const p = this.M.poses.cheer.pump ?? 0, T = this.pose('_g'), k = smoothstep(0, 0.35, this.M.mt.cheer); T.fist = P.fist; this.put(T, 1, V(0.24 + 0.02 * p, -0.02 - 0.015 * Math.abs(p), -0.50), V(-0.10 - 0.16 * p, 0.98, -0.22), V(-0.35, -0.15, -0.93), 0.30, V(0.8, -0.6, 0.1)); this.put(T, -1, V(-0.19, -0.165 + 0.02 * p, -0.42), V(0.25, 0.75, -0.6), V(0.93, 0, 0.3), 1.15); for (const sd of [1, -1]) this.mix1(P, T, k, sd); }
  jump(P) { const k = smoothstep(0, 0.22, this.M.jt), w = Math.sin(this.M.t * 7) * 0.012; for (const sd of [1, -1]) this.put(P, sd, V(sd * lerp(0.24, 0.40, k), lerp(-0.22, -0.155, k) + w * sd, -0.45), V(sd * 0.42 * k, 0.32, -1), V(-sd * (1 - k), -1, -0.25 * k), 0.20, V(sd, -0.55, 0.2)); }
  swim(P) {
    const u = this.M.swimPh, [x, y, z] = cyc([[0, 0.070, -0.150, -0.60], [0.20, 0.085, -0.155, -0.60], [0.34, 0.33, -0.165, -0.54], [0.47, 0.38, -0.185, -0.43], [0.60, 0.19, -0.215, -0.39], [0.74, 0.085, -0.200, -0.41], [0.88, 0.068, -0.165, -0.54]], u), s = cyc([[0, 0], [0.22, 0.1], [0.36, 0.85], [0.48, 1], [0.62, 0.35], [0.78, 0]], u)[0];
    for (const sd of [1, -1]) this.put(P, sd, V(x * sd, y, z), V(sd * (-0.12 + 0.35 * s), 0.10 + 0.10 * s, -1), V(sd * 0.55 * s, -1, 0.75 * s), 0.13, V(sd, -0.35 + 0.5 * s, 0.15), V(sd * 0.20, -0.30, -0.02));
  }
  tread(P) { const q = this.M.t * 3.1; for (const sd of [1, -1]) this.put(P, sd, V(sd * (0.29 + 0.085 * Math.sin(q)), -0.225 + 0.016 * Math.cos(q * 2) + 0.025, -0.45 + 0.03 * Math.cos(q)), V(sd * 0.12 * Math.sin(q), 0.12, -1), V(-sd * 0.5 * Math.cos(q), -1, 0.1), 0.12, V(sd, -0.45, 0.2)); }
  sit(P) { const t = this.M.t, br = Math.sin(t * 1.35); for (const sd of [1, -1]) this.put(P, sd, V(sd * (0.185 + 0.004 * br), -0.225 + 0.005 * br, -0.45), V(-sd * 0.42, 0.02, -1), V(-sd * 0.12, -1, -0.05), 0.40); }
  padPath() {
    const M = this.M, e = smoothstep(0, 1, M.eff), k = cyc(VIEW, M.padPh), m = k.map((x, i) => lerp(REST[i], x, e)), sb = M.sb, sx = Math.sin(sb * Math.PI / 2), up = 1 - sx * sx, r = 0.012 * Math.sin(M.t * 1.5) * (1 - e);
    // Follows the boat rather than the eye, so the blade meets the water; only part of the head's pitch and yaw is taken along.
    const C = this.path, g = V(m[0] * sx, m[1] + r + 0.03 * up, m[2]).applyQuaternion(C).add(this.eye), d = V(m[3] * sx, m[4] + 0.9 * up, m[5] - 0.2 * up).normalize().applyQuaternion(C), y = d.clone().negate(), z = V(0, 0, 1).addScaledVector(y, -y.z).normalize().applyAxisAngle(y, m[6] * sx), x = V().crossVectors(y, z);
    return { g, d, x, q: basis(x, y, z) };
  }
  paddle(P) {
    const M = this.M, C0 = this.cam; this.path = mul(ry(clamp(this.yaw, -1.1, 1.1) * 0.45), rx(this.pitch > 0 ? this.pitch * 0.55 : this.pitch * 0.12)); const a = this.padPath(); this.pad.grip.copy(a.g); this.pad.q.copy(a.q);
    for (const sd of [1, -1]) { // shoulders slide forward out of sight so that both hands always reach
      const u = sideBone(sd, 1), low = smoothstep(-1, 1, M.sb * sd), pt = a.g.clone().addScaledVector(a.d, LOW * low); const S = V(sd * 0.215, -0.33, -0.05).applyQuaternion(this.path).add(this.eye), d = pt.clone().sub(S), l = d.length(); if (l > 0.565) S.addScaledVector(d, (l - 0.565) / l); P.P[u].copy(S); M.hold(P, a, sd, M.sb, LOW);
    } this.cam = C0;
  }
  // A hand planted on something in the object's space; the shoulder slides along out of sight.
  plant(P, sd, w, f, n, curl) { const C = this.cam, u = sideBone(sd, 1), S = V(sd * 0.235, -0.36, 0.0).applyQuaternion(C).add(this.eye), d = w.clone().sub(S), l = d.length(); if (l > 0.525) S.addScaledVector(d, (l - 0.525) / l); P.P[u].copy(S); P.arm(sd, w, V(sd * 0.75, -0.65, 0.25).applyQuaternion(C), Pose.hand(sd, f, n), curl); }
  mix(P, o, e) { for (const sd of [1, -1]) { const u = sideBone(sd, 1); P.P[u].lerp(o.P[u], e); for (const k of ARM) { const i = sideBone(sd, k); P.R[i].slerp(o.R[i], e); } } }
  climb(P) { // grip the edge, then one new hold further in than the body's, so that the hands stay in the picture
    const s = this.M.s, t = s.t ?? 0, e = s.back ?? 0.5, T = this.pose('_a'), r = 1 - smoothstep(0, 0.12, t), g = Math.sin(this.M.t * 23) * 0.002 * smoothstep(0.17, 0.25, t) * smoothstep(0.5, 0.42, t);
    for (const sd of [1, -1]) { const press = smoothstep(0.2, 0.45, t), m = smoothstep(sd > 0 ? 0.24 : 0.29, sd > 0 ? 0.33 : 0.38, t); this.plant(P, sd, V(sd * lerp(0.19, 0.215, m), 0.040 + 0.06 * r + 0.07 * Math.sin(Math.PI * m), e - 0.065 - 0.44 * m + 0.10 * r + g), V(-0.30 * sd, 0, -1).normalize(), V(0, -1, 0), lerp(0.42, 0.10, press)); }
    this.move(T); const k = Math.max(smoothstep(0.44, 0.62, t), smoothstep(0.55, 0.95, Math.abs(this.yaw))); this.mix(P, T, k); // looking away from the edge: hands stay with the view
    this.hold = smoothstep(0, 0.12, t) * (1 - k);
  }
  board(P) { // balance, hold the gunwales, take the paddle
    const M = this.M, t = M.s.t ?? 0, fr = M.s.from ?? { x: 1.1, y: 0.4, z: 0 }, s = fr.x < 0 ? -1 : 1, wet = !!M.s.wet, A = this.pose('_a'), e = M.eff;
    this.move(P); if (!wet) { const jt = M.jt; M.jt = 1; this.jump(A); M.jt = jt; this.mix(P, A, smoothstep(0.06, 0.24, t) * 0.85); }
    else { const k = smoothstep(0.08, 0.30, t), h = smoothstep(0.30, 0.44, t); for (const sd of [1, -1]) this.put(A, sd, V(sd * lerp(0.26, 0.20, k), lerp(-0.16, -0.25, k * (1 - h)) - 0.02 * h, lerp(-0.47, -0.40, k)), V(-sd * 0.15, lerp(0.30, 0.05, k), -1), V(0, -1, lerp(-0.4, 0, k)), lerp(0.85, 0.15, h), V(sd, lerp(-0.6, 0.2, k), 0.3)); this.mix(P, A, 1); }
    const G = this.pose('_b'); for (const sd of [1, -1]) this.plant(G, sd, V(sd * 0.365, 0.085, -1.18), V(sd * 0.45, -0.25, -1).normalize(), V(sd * -0.2, -1, 0), 0.9); const h = smoothstep(0.55, 0.72, t) * (1 - smoothstep(0.55, 0.95, Math.abs(this.yaw))); this.mix(P, G, h);
    M.eff = 0; this.paddle(A); M.eff = e; const b = this.boardK = smoothstep(0.84, 1, t); this.mix(P, A, b); this.hold = h * (1 - b);
  }
}
