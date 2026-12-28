// Skeleton, two-bone IK and all procedural motion. Bind pose = A-pose, every bone world-aligned, facing -Z. No GL in here.
import * as THREE from '../../lib/three.module.min.js';
import { clamp, lerp, smoothstep } from '../core/noise.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);
const ARM = 40 * Math.PI / 180;
export const ARM_DIR = [Math.sin(ARM), -Math.cos(ARM), 0], PALM_N = [-Math.cos(ARM), -Math.sin(ARM), 0]; // right side, mirror x for the left
export const LEN = { upper: 0.285, fore: 0.255 };
const SH = [0.175, 1.43, 0.012], along = (d, n = 0, z = 0) => [SH[0] + ARM_DIR[0] * d + PALM_N[0] * n, SH[1] + ARM_DIR[1] * d + PALM_N[1] * n, SH[2] + z];
const SIDE = [ // name, parent (offset inside the side block, or -bone-1 for the trunk), bind position
  ['clav', -3, [0.03, 1.43, 0.01]], ['upper', 0, SH], ['fore', 1, along(LEN.upper)], ['hand', 2, along(LEN.upper + LEN.fore)],
  ['finger', 3, along(LEN.upper + LEN.fore + 0.088)], ['tip', 4, along(LEN.upper + LEN.fore + 0.124)], ['thumb', 3, along(LEN.upper + LEN.fore + 0.022, 0.01, -0.034)],
  ['thigh', -1, [0.092, 0.92, 0]], ['shin', 7, [0.098, 0.505, -0.004]], ['foot', 8, [0.102, 0.095, 0.012]], ['toe', 9, [0.102, 0.035, -0.10]]];
export const BONES = [{ name: 'hips', parent: -1, p: V(0, 0.95, 0) }, { name: 'spine', parent: 0, p: V(0, 1.05, 0.01) }, { name: 'chest', parent: 1, p: V(0, 1.22, 0.015) }, { name: 'neck', parent: 2, p: V(0, 1.475, 0.015) }, { name: 'head', parent: 3, p: V(0, 1.575, 0.01) }];
export const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, clav: 0, upper: 1, fore: 2, hand: 3, finger: 4, tip: 5, thumb: 6, thigh: 7, shin: 8, foot: 9, toe: 10 };
export const sideBone = (s, k) => 5 + (s > 0 ? 0 : 11) + k;
for (const s of [1, -1]) for (const [name, par, p] of SIDE) BONES.push({ name: name + (s > 0 ? 'R' : 'L'), parent: par < 0 ? -par - 1 : sideBone(s, par), p: V(p[0] * s, p[1], p[2]) });
// Modes with hands at work (see character-acts.js). `dredge` = gather while swimming.
export const ACTS = ['gather', 'dredge', 'work', 'stoke', 'warm', 'drink', 'sleep', 'cheer'], GROUND = ['move', 'gather', 'work', 'stoke', 'warm', 'drink', 'cheer'];
const NB = BONES.length, OFF = BONES.map((b) => (b.parent < 0 ? V() : b.p.clone().sub(BONES[b.parent].p)));
export const EYE = V(0, 1.672, -0.075);
const rx = (a) => Q().setFromAxisAngle(AX, a), ry = (a) => Q().setFromAxisAngle(AY, a), rz = (a) => Q().setFromAxisAngle(AZ, a);
const mul = (...q) => q.reduce((a, b) => a.multiply(b), Q());
const basis = (x, y, z) => Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
const frame = (d, n) => { const x = d.clone().normalize(), z = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return basis(x, V().crossVectors(z, x), z); };
// Rotation that carries bind direction d0 / bend axis n0 onto d / n.
const carry = (d0i, d, n) => frame(d, n).multiply(d0i);
const LIMB = {};
for (const s of [1, -1]) {
  const P = (k) => BONES[sideBone(s, k)].p, seg = (a, b) => P(b).clone().sub(P(a)), nA = V().crossVectors(seg(1, 2), V(0, 0, -1)).normalize(), nL = V(-1, 0, 0);
  const f = V(ARM_DIR[0] * s, ARM_DIR[1], 0), n = V(PALM_N[0] * s, PALM_N[1], 0);
  LIMB[s] = { up: frame(seg(1, 2), nA).invert(), fo: frame(seg(2, 3), nA).invert(), th: frame(seg(7, 8), nL).invert(), sh: frame(seg(8, 9), nL).invert(), lt: seg(7, 8).length(), ls: seg(8, 9).length(), f, n, hand: frame(f, n).invert(), curl: V().crossVectors(f, n).normalize(), flex: nA };
}
// Smooth curve through keys [[t, a, b...]] with flat ends; no overshoot past neighbouring keys.
export function kf(K, t) {
  const n = K.length; if (t <= K[0][0]) return K[0].slice(1); if (t >= K[n - 1][0]) return K[n - 1].slice(1); let i = 0; while (K[i + 1][0] < t) i++; const a = K[Math.max(i - 1, 0)], b = K[i], c = K[i + 1], d = K[Math.min(i + 2, n - 1)], h = c[0] - b[0], u = (t - b[0]) / h, q = u * u, r = q * u;
  const sl = (p, m, s, j) => { if (p === m || m === s) return 0; const x = (m[j] - p[j]) / (m[0] - p[0]), y = (s[j] - m[j]) / (s[0] - m[0]); return x * y <= 0 ? 0 : 2 * x * y / (x + y); };
  return b.slice(1).map((_, k) => { const j = k + 1; return (2 * r - 3 * q + 1) * b[j] + (r - 2 * q + u) * sl(a, b, c, j) * h + (3 * q - 2 * r) * c[j] + (r - q) * sl(b, c, d, j) * h; });
}
// Catmull-Rom through periodic keys [[time, a, b, c...], ...]
export function cyc(keys, u) {
  const n = keys.length; u -= Math.floor(u); let i = n - 1; while (i > 0 && keys[i][0] > u) i--; if (u < keys[0][0]) i = n - 1;
  const K = (j) => keys[((j % n) + n) % n], T = (j) => K(j)[0] + Math.floor(j / n); if (u < keys[0][0]) u += 1;
  const t0 = T(i - 1), t1 = T(i), t2 = T(i + 1), t3 = T(i + 2), h = t2 - t1, t = (u - t1) / h, a = K(i - 1), b = K(i), c = K(i + 1), d = K(i + 2), o = [];
  for (let k = 1; k < b.length; k++) { const m1 = (c[k] - a[k]) / (t2 - t0) * h, m2 = (d[k] - b[k]) / (t3 - t1) * h, q = t * t, r = q * t; o.push((2 * r - 3 * q + 1) * b[k] + (r - 2 * q + t) * m1 + (3 * q - 2 * r) * c[k] + (r - q) * m2); }
  return o;
}
export class Pose {
  constructor() { this.R = Array.from({ length: NB }, Q); this.P = Array.from({ length: NB }, () => V()); this.L = Array.from({ length: NB }, Q); this.hip = V(); this.miss = 0; this.cold = null; this.fist = null; this.act = null; }
  place(i) { const p = BONES[i].parent; this.P[i].copy(OFF[i]).applyQuaternion(this.R[p]).add(this.P[p]); }
  trunk(hip, h, s, c, n, hd, shrug = 0) {
    const k = this.cold; if (k) { const a = k.a; s = mul(s.clone(), ry(k.x * 0.4), rx(-0.05 * a)); c = mul(c.clone(), ry(k.x), rx(-0.21 * a + k.y * 0.5), rz(k.y * 0.7)); n = mul(n.clone(), rx(-0.24 * a)); hd = mul(hd.clone(), ry(k.y * 0.6), rx(-0.07 * a + k.x * 0.5)); shrug += 0.27 * a + k.y * 0.8; } // hunched, shivering
    this.hip.copy(hip); this.P[0].copy(hip); [h, s, c, n, hd].forEach((q, i) => this.R[i].copy(q)); for (let i = 1; i < 5; i++) this.place(i);
    for (const sd of [1, -1]) { const k = sideBone(sd, 0); this.R[k].copy(c).multiply(rz(shrug * sd)); this.place(k); this.place(k + 1); this.place(sideBone(sd, 7)); }
  }
  ik(root, target, l1, l2, pole, sd, kind) {
    const S = this.P[root], d = target.clone().sub(S), D = d.length(), mx = (l1 + l2) * 0.997; this.miss = Math.max(this.miss, D - l1 - l2); d.normalize(); const L = clamp(D, Math.abs(l1 - l2) + 0.03, mx);
    const a = (l1 * l1 + L * L - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0)), pp = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const n = V().crossVectors(d, pp).negate(), up = d.clone().multiplyScalar(a).addScaledVector(pp, h), lo = d.clone().multiplyScalar(L).sub(up), M = LIMB[sd];
    this.R[root].copy(carry(kind ? M.th : M.up, up, n)); this.R[root + 1].copy(carry(kind ? M.sh : M.fo, lo, n)); this.place(root + 1); this.place(root + 2);
  }
  arm(sd, wrist, pole, handQ, curl = 0.5) { const u = sideBone(sd, 1); this.ik(u, wrist, LEN.upper, LEN.fore, pole, sd, 0); this.handTo(sd, handQ, curl); }
  armFK(sd, swing, out, flex, curl, inward = 0) {
    const u = sideBone(sd, 1), M = LIMB[sd]; this.R[u].copy(this.R[2]).multiply(rx(swing)).multiply(rz((out - ARM) * sd)); this.R[u + 1].copy(this.R[u]).multiply(Q().setFromAxisAngle(M.flex, flex));
    this.R[u + 1].premultiply(Q().setFromAxisAngle(AY.clone().applyQuaternion(this.R[2]), inward * sd)); this.place(u + 1); this.place(u + 2); this.handTo(sd, this.R[u + 1].clone(), curl);
  }
  handTo(sd, hq, curl) {
    if (sd > 0 && this.fist) curl = lerp(curl, this.fist.c, this.fist.k); // fingers close around what they hold
    const u = sideBone(sd, 1), M = LIMB[sd], F = this.R[u + 1], H = this.R[u + 2]; H.copy(hq ?? F);
    if (hq) { const r = F.clone().invert().multiply(H); let t = 2 * Math.atan2(r.x * M.f.x + r.y * M.f.y + r.z * M.f.z, r.w); if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; F.multiply(Q().setFromAxisAngle(M.f, clamp(t, -2, 2) * 0.5)); }
    this.place(u + 3); this.R[u + 3].copy(H).multiply(Q().setFromAxisAngle(M.curl, curl)); this.place(u + 4); this.R[u + 4].copy(this.R[u + 3]).multiply(Q().setFromAxisAngle(M.curl, curl * 1.25));
    this.place(u + 5); this.R[u + 5].copy(H).multiply(Q().setFromAxisAngle(M.f, -curl * 0.45 * sd));
  }
  // Palm orientation from finger direction f and palm normal n.
  static hand(sd, f, n) { return frame(f, n).multiply(LIMB[sd].hand); }
  leg(sd, ankle, pole, footQ, toe = 0) { const t = sideBone(sd, 7), M = LIMB[sd]; this.ik(t, ankle, M.lt, M.ls, pole, sd, 1); this.R[t + 2].copy(footQ); this.place(t + 3); this.R[t + 3].copy(footQ).multiply(rx(toe)); }
  // Rebuild absolute rotations and joint positions from the local ones (after blending).
  fromLocal() { this.P[0].copy(this.hip); for (let i = 0; i < NB; i++) { const p = BONES[i].parent; if (p < 0) this.R[i].copy(this.L[i]); else { this.R[i].copy(this.R[p]).multiply(this.L[i]); this.place(i); } } return this; }
  blend(o, e) { this.hip.lerp(o.hip, e); this.L.forEach((q, i) => q.slerp(o.L[i], e)); return this; }
  move(p, q) { this.hip.applyQuaternion(q).add(p); this.L[0].premultiply(q); return this; }
  finish() { for (let i = 0; i < NB; i++) { const p = BONES[i].parent; if (p < 0) this.L[i].copy(this.R[i]); else this.L[i].copy(this.R[p]).invert().multiply(this.R[i]); } return this; }
}
export const strideOf = (v) => (v < 1.9 ? 0.5 + 0.53 * v : 1.507 + 0.47 * (v - 1.9));
const ANK = 0.095, HEEL = V(0, -ANK, 0.055), BALL = V(0, -ANK, -0.112);
export const PADDLE = { length: 1.4, blade: 1.16, low: 0.52 };
//        t     grip x,y,z            blade centre x,y,z      feather
const STROKE = [[0.00, 0.03, 0.65, -0.42, 0.74, -0.24, -0.86, 0], [0.18, 0.10, 0.63, -0.43, 0.83, -0.33, -0.60, 0], [0.36, 0.17, 0.60, -0.44, 0.87, -0.33, -0.20, 0], [0.50, 0.19, 0.52, -0.45, 0.92, -0.20, 0.08, 0.15],
  [0.64, 0.08, 0.42, -0.40, 1.08, 0.02, -0.06, 0.9], [0.82, -0.02, 0.50, -0.35, 1.02, 0.05, -0.62, 0.8]];
export class Motion {
  constructor(phase = 0) {
    this.s = { mode: 'stand', speed: 0, turn: 0, side: 1, effort: null }; this.w = { move: 1, jump: 0, tread: 0, swim: 0, paddle: 0, climb: 0, board: 0, sit: 0, ...Object.fromEntries(ACTS.map((k) => [k, 0])) }; this.poses = Object.fromEntries(Object.keys(this.w).map((k) => [k, new Pose()]));
    this.phase = 0; this.swimPh = 0; this.padPh = phase; this.t = phase * 7; this.turn = 0; this.sb = 1; this.eff = 0; this.jt = 0; this.land = 0; this.v = 0; this.dy = 0; this.out = new Pose(); this.pad = { grip: V(), q: Q(), w: 0 }; this.emit = () => {}; this.off0 = phase; this.fr = Object.fromEntries(Object.keys(this.w).map((k) => [k, { p: V(), q: Q() }])); this.tmp = new Pose();
    this.a = Object.fromEntries(ACTS.map((k) => [k, {}])); this.mt = Object.fromEntries(ACTS.map((k) => [k, 0])); this.slow = 0; this.ghost = new Pose(); this.gk = 0; this.ghosts = 0; this.fp = false; this.cold = 0; this.clk = phase * 5; this.fist = null; this.fistK = 0; this.carry = 'none'; this.thick = 0.03; this.cup = null; this.logs = []; this.wheel = 0; this.acts = ACTS; this.ground = GROUND;
  }
  // The object's origin moved by (p, q) as seen from its new place: poses of the old modes are kept where they were.
  rebase(p, q) { for (const m in this.w) { if (this.w[m] < 1e-3 || m === this.key(this.s.mode)) continue; const f = this.fr[m]; f.p.applyQuaternion(q).add(p); f.q.premultiply(q); } }
  snap() { const k = this.key(this.s.mode); for (const m in this.w) { this.w[m] = m === k ? 1 : 0; this.fr[m].p.set(0, 0, 0); this.fr[m].q.identity(); } }
  key(m) { return m === 'stand' || m === 'walk' || m === 'run' ? 'move' : m === 'gather' && this.s.swim ? 'dredge' : Object.hasOwn(this.w, m) ? m : 'move'; }
  // A jump inside one mode (next item, scrubbing back) fades from the last picture instead of popping.
  freeze() { if (!this.sum) return; this.ghost.hip.copy(this.out.hip); this.out.L.forEach((q, i) => this.ghost.L[i].copy(q)); this.gk = 1; this.ghosts++; }
  act(k, s, fresh) {
    const A = this.a[k], t = clamp(s.t ?? (fresh ? 0 : A.t ?? 0)), was = A.t ?? 0, h0 = A.h, k0 = A.kind; for (const n of ['h', 'kind']) if (s[n] !== undefined) A[n] = s[n]; else if (fresh) delete A[n]; const other = k0 !== A.kind || Math.abs((h0 ?? A.h ?? 0) - (A.h ?? 0)) > 0.05;
    if (fresh) { this.mt[k] = 0; A.last = t > 0.05 ? t : -1; if (this.w[k] > 0.02) this.freeze(); } else if (t < was - 0.2 || (was > 0.05 && Math.abs(t - was) > 0.3) || other) { this.freeze(); if (t < was) A.last = t > 0.05 ? t : -1; } else if (t < was) A.last = Math.min(A.last, t); A.t = t; }
  set(s) { const a = this.key(this.s.mode); Object.assign(this.s, s); if (s.mode && s.swim === undefined) this.s.swim = false; { const k = this.key(this.s.mode); if (k in this.a) this.act(k, s, k !== a); if (k !== a) { const y = k === 'move' || k in this.a ? 0.944 : null; this.slow = k === 'sleep' || a === 'sleep' ? 1 : (a in this.a || k in this.a) && y ? clamp((y - this.out.hip.y) / 0.45) * 0.85 + 0.15 : 0; if (a === 'gather' || a === 'dredge' || a === 'cheer') this.slow = Math.max(this.slow, 0.7); } } const sd = this.s.side; this.s.side = sd === 'left' || sd === 'L' || sd < 0 ? -1 : 1; const b = this.key(this.s.mode); if (a !== b) { if (b === 'jump') this.jt = 0; if (a === 'jump' && b === 'move') { this.land = 1; this.emit('step', { side: 'both' }); } if (b === 'swim') this.swimPh = 0.2; if (b === 'paddle' && this.w.paddle < 0.02) { this.padPh = this.off0; this.sb = this.s.side; } } }
  update(dt) {
    const s = this.s, k = this.key(s.mode), sp = Math.max(0, s.mode === 'stand' ? 0 : s.speed || 0); this.cold += (clamp(s.cold || 0) - this.cold) * (1 - Math.exp(-dt * 2.5)); this.clk += dt; this.t += dt * (1 - 0.35 * this.cold * (k === 'move' || k in this.a ? 1 : 0)); this.v += (sp - this.v) * (1 - Math.exp(-dt * (this.gait ? 24 : 9)));
    const rate = k === 'jump' ? 9 : k === 'move' && this.w.jump > 0.02 ? 9 : lerp(4.2, 1.6, this.slow); let sum = 0; for (const m in this.w) { const t = m === k ? 1 : 0; this.w[m] += clamp(t - this.w[m], -dt * rate, dt * rate); sum += this.w[m]; }
    this.turn += (clamp(s.turn || 0, -3, 3) - this.turn) * (1 - Math.exp(-dt * 7)); this.land *= Math.exp(-dt * 7); this.jt += dt;
    this.sb += clamp(s.side - this.sb, -dt * 3.2, dt * 3.2); const te = s.effort == null ? (sp > 0.08 ? 1 : 0) : clamp(s.effort); this.eff += clamp(te - this.eff, -dt * 2.4, dt * 2.4);
    if (this.gait) { const G = this.gait, on = k === 'move'; if (on && sp > 0.05 && G.still > 0.8 && G.v < 0.05) G.begin(this.sb < 0); G.update(dt, on ? (sp > 0.02 ? this.v : Math.min(this.v, 0.4) * 0.2) : 0, on ? (sd) => this.emit('step', { side: sd > 0 ? 'right' : 'left' }) : null); this.phase = G.phase; }
    else if (k === 'move' && sp > 0.02) { const p0 = this.phase; this.phase += sp * dt / strideOf(this.v); if (Math.floor(this.phase) > Math.floor(p0)) this.emit('step', { side: 'right' }); if (Math.floor(this.phase + 0.5) > Math.floor(p0 + 0.5)) this.emit('step', { side: 'left' }); }
    if (k === 'swim') { const p0 = this.swimPh; this.swimPh += dt * (0.3 + sp * 0.32); if (Math.floor(this.swimPh - 0.24) > Math.floor(p0 - 0.24)) this.emit('stroke', { side: 'both' }); }
    if (k === 'tread') { const p0 = this.t; if (Math.floor(p0 / 1.6) > Math.floor((p0 - dt) / 1.6)) this.emit('stroke', { side: 'both', soft: true }); }
    if (k === 'paddle' && this.eff > 0.3) { const p0 = this.padPh; this.padPh += dt * (0.48 + 0.1 * Math.min(sp, 3)); if (Math.floor(this.padPh) > Math.floor(p0) && this.eff > 0.6) this.emit('paddle', { side: s.side > 0 ? 'right' : 'left' }); }
    if (k in this.a) { const A = this.a[k]; for (const [m, n] of this.marks(k, A)) if (A.last < m && A.t >= m) this.emit(n, { side: 'right', kind: A.kind, t: m }); A.last = Math.max(A.last ?? -1, A.t); }
    for (const m of this.acts) if (this.w[m] > 0) this.mt[m] += dt; const cold = this.chill(); this.fistK += clamp((this.fist ? 1 : 0) - this.fistK, -dt * 6, dt * 6); if (this.fist) this.fistC = this.fist; const fist = this.fistK > 1e-3 ? { c: this.fistC.c, k: this.fistK } : null;
    let acc = 0; const o = this.out;
    for (const m in this.w) { const w = this.w[m] * this.w[m] * (3 - 2 * this.w[m]); if (this.w[m] < 1e-2) continue; const p = this.poses[m]; p.cold = cold; p.fist = m === 'drink' || !this.shows(m) ? null : fist; this[m](p); p.finish(); if (this.after) { this.after(p); this.after = null; } p.move(this.fr[m].p, this.fr[m].q); acc += w; const e = w / acc; if (e > 0.999) { o.hip.copy(p.hip); p.L.forEach((q, i) => o.L[i].copy(q)); } else { o.hip.lerp(p.hip, e); p.L.forEach((q, i) => o.L[i].slerp(q, e)); } }
    this.plantFeet(o); if (this.gk > 0) { this.gk = Math.max(0, this.gk - dt * 1.9); o.blend(this.ghost, smoothstep(0, 1, this.gk)); }
    for (const m in this.w) if (this.w[m] < 1e-3) { this.fr[m].p.set(0, 0, 0); this.fr[m].q.identity(); }
    this.pad.w = (this.w.paddle + this.w.board) / sum; this.sum = sum; return o;
  }
  // Items stay out of sight while both hands are needed.
  shows(m) { return !(m === 'paddle' || m === 'climb' || m === 'board' || m === 'swim' || m === 'work' || m === 'stoke' || m === 'warm' || m === 'sleep'); }
  // Shivering: two close frequencies around 8 to 10 Hz that beat, in bursts.
  chill() { const a = this.cold, t = this.clk; if (a < 0.01) return null; const e = a * (0.35 + 0.65 * smoothstep(-0.3, 0.9, Math.sin(t * 0.9) + 0.6 * Math.sin(t * 2.3 + 1))); return { a, e, x: 0.0095 * e * (Math.sin(t * 53) + 0.6 * Math.sin(t * 61.7 + 1)), y: 0.0070 * e * (Math.sin(t * 57.3 + 2) + 0.6 * Math.sin(t * 48.1)) }; }
  // While two standing poses mix, the feet follow the mixed ankle position, so they neither slide nor sink.
  plantFeet(o) {
    let n = 0, s = 0; for (const m in this.w) if (this.w[m] >= 1e-2) { if (!this.ground.includes(m) || this.fr[m].p.lengthSq() > 1e-6 || Math.abs(this.fr[m].q.w) < 0.99999) return; n++; s += this.w[m] ** 2 * (3 - 2 * this.w[m]); } if (n < 2) return; o.fromLocal(); const F = [];
    for (const sd of [1, -1]) { const a = V(), k = V(); let toe = 0; for (const m of this.ground) if (this.w[m] >= 1e-2) { const p = this.poses[m], e = this.w[m] ** 2 * (3 - 2 * this.w[m]) / s, i = sideBone(sd, 7); a.addScaledVector(p.P[i + 2], e); k.addScaledVector(p.P[i + 1].clone().sub(p.P[i]).normalize(), e); k.addScaledVector(p.P[i + 1].clone().sub(p.P[i + 2]).normalize(), e); toe += 2 * Math.asin(clamp(p.R[i + 2].clone().invert().multiply(p.R[i + 3]).x, -1, 1)) * e; } F.push([sd, a, k, toe]); }
    for (const [sd, a, k, toe] of F) { const i = sideBone(sd, 7), q = o.R[i + 2].clone(); o.leg(sd, a, k, q, toe); } o.finish();
  }
  foot(P, sd, ph, L, D, run, amt) { // one leg of the gait; stance moves back exactly with the ground
    const u = ph - Math.floor(ph), T = D * L; let z, pitch, lift = 0;
    const strike = lerp(0.36, 0.08, run) * amt, off = -lerp(0.85, 0.95, run) * amt;
    if (u < D) { const k = u / D; z = -T / 2 + T * k; pitch = strike * (1 - smoothstep(0, 0.2, k)) + off * smoothstep(lerp(0.42, 0.34, run), 1.03, k); }
    else { const k = (u - D) / (1 - D), m = L * (1 - D), q = k * k, r = q * k; z = (2 * r - 3 * q + 1) * T / 2 + (r - 2 * q + k) * m - (3 * q - 2 * r) * T / 2 + (r - q) * m; pitch = lerp(off * 0.88, strike, smoothstep(0.05, 0.75, k)); lift = Math.sin(Math.PI * Math.pow(k, 0.75)) ** 1.5 * lerp(0.045, 0.27, run) * amt; }
    z += lerp(0, 0.05, run) - 0.02; const Rf = rx(pitch), piv = pitch > 0 ? HEEL : BALL; const a = piv.clone().sub(piv.clone().applyQuaternion(Rf)); a.y += ANK + lift; a.z += z;
    const stance = u < D; return { a, Rf, stance, u, grip: stance ? 1 : smoothstep(0.86, 1, u), toe: stance && pitch < 0 ? -pitch * 0.85 : 0 };
  }
  move(P) {
    const v = this.v, amt = smoothstep(0.02, 0.45, v), run = smoothstep(1.9, 2.9, v), L = strideOf(v), D = lerp(0.61 - 0.035 * v, clamp(0.42 - 0.034 * v, 0.24, 0.4), run), ph = this.phase, t = this.t, tw = ph * Math.PI * 2;
    const idle = 1 - amt, br = Math.sin(t * 1.45), shift = Math.sin(t * 0.37) + 0.4 * Math.sin(t * 0.83 + 1), lean = clamp(this.turn * v * 0.045, -0.24, 0.24);
    const F = {}; for (const sd of [1, -1]) { const f = this.foot(P, sd, ph + (sd > 0 ? 0 : 0.5), L, D, run, amt); const st = V(sd * 0.125, ANK, sd * 0.045 + 0.012), yaw = -sd * lerp(0.2, 0.06, amt); f.a.x += sd * lerp(0.085, 0.045, run); f.a.lerp(st, idle); f.Rf = Q().slerp(f.Rf, amt); f.Rf.premultiply(ry(yaw)); F[sd] = f; }
    const mid = Math.sin(tw - 0.55), sway = 0.018 * mid * amt * (1 - run * 0.5) + 0.022 * shift * idle; // over the stance foot
    let y = 0.95 - 0.006 - run * 0.045 - 0.1 * this.land + idle * br * 0.0015; y += amt * lerp(0.012 * -Math.cos(tw * 2 - 0.6), 0.032 * -Math.cos((ph * 2 - D) * Math.PI * 2), run) - amt * 0.012;
    for (const sd of [1, -1]) { const f = F[sd]; const dx = f.a.x - sd * 0.092 - sway, dz = f.a.z, w = idle > 0.5 ? 1 : f.grip; if (w) { const lim = f.a.y + Math.sqrt(Math.max(0.822 ** 2 - dx * dx - dz * dz, 0.2)) + 0.03; const d = y - lim; y -= w * (d > 0.012 ? d : d > -0.012 ? (d + 0.012) ** 2 / 0.048 : 0); } }
    const py = 0.10 * amt * Math.cos(tw) * (1 + run * 0.6), fw = -(0.025 * amt * (1 - run) + run * (0.14 + 0.022 * v)), roll = 0.035 * amt * Math.sin(tw - 0.4) - 0.03 * shift * idle;
    const H = mul(rz(-lean), ry(py), rx(fw * 0.5), rz(roll)), S = mul(rz(-lean), ry(-py * 0.1), rx(fw * 0.9 - 0.05 * this.land), rz(roll * -0.2)), C = mul(rz(-lean), ry(-py * 1.1), rx(fw * 1.15 - 0.01 * br * idle - 0.12 * this.land), rz(-roll * 0.5));
    const look = this.turn * 0.22 * amt + idle * 0.22 * Math.sin(t * 0.23) * smoothstep(0.2, 0.8, Math.sin(t * 0.31)), N = mul(rz(-lean * 0.6), ry(look * 0.4), rx(fw * 0.6)), Hd = mul(rz(-lean * 0.25), ry(look), rx(fw * 0.15 + 0.012 * Math.sin(tw * 2) * amt - 0.02));
    P.trunk(V(sway, y, 0), H, S, C, N, Hd, -0.07 + 0.012 * br * idle);
    for (const sd of [1, -1]) { const f = F[sd]; const Sj = P.P[sideBone(sd, 7)], v2 = f.a.clone().sub(Sj), dl = v2.length(), mx = lerp(0.785, 0.822, f.grip); if (!f.stance && dl > mx - 0.03) f.a.copy(Sj).addScaledVector(v2.normalize(), mx - 0.03 * Math.exp(-(dl - mx + 0.03) / 0.03)); // the swinging knee never locks
      P.miss = -9; P.leg(sd, f.a, V(sd * lerp(0.2, 0.06, amt), 0, -1), f.Rf, f.toe * amt); if (f.stance) P.stanceMiss = Math.max(P.stanceMiss ?? -9, P.miss);
      const sw = -Math.cos(tw - 0.25) * sd, cd = this.cold, hug = cd * (1 - 0.6 * amt) * (1 - run), hold = sd > 0 ? this.fistK : 0, st = this.carry, A = lerp(0.1 + 0.2 * v, 0.72, run) * amt * (1 - 0.35 * cd) * (1 - hold * (st === 'stick' ? 0.6 : st === 'hang' ? 0.7 : 0)); // arm opposes the leg on its side
      P.armFK(sd, lerp(0.03, -0.12, run) + sw * A + 0.10 * hug, lerp(0.2 - 0.03 * amt, 0.24, run) + 0.008 * br * idle - 0.05 * cd * (1 - run) + hold * (st === 'hang' ? 0.06 + clamp(this.thick - 0.03, 0, 0.13) * 1.5 : st === 'stick' ? 0.04 + clamp(this.thick - 0.03, 0, 0.05) * 2.2 : 0), lerp(0.22 + 0.16 * amt + Math.max(sw, 0) * 0.28 * amt, 1.55 + sw * 0.3, run) * (1 - hold * (st === 'hang' ? 0.5 : 0)) + 0.85 * hug + hold * (st === 'stick' ? 0.12 : 0), lerp(0.5, 1.05, run) + 0.5 * hug, run * 0.35 + 0.62 * hug);
      if (hold > 0.001 && (st === 'cup' || st === 'palm')) this.level(P, smoothstep(0, 1, hold), st, ry(py * -0.5), V(0.215, 0.165 + 0.006 * Math.sin(tw * 2 + 1) * amt, -0.27 - 0.02 * run + 0.012 * sw * amt)); }
  }
  // Right hand carries something level in front of the body: a cup upright, small things on the open palm.
  level(P, e, st, Y, w) {
    const u = sideBone(1, 1), pl = P.P[u + 1].clone().sub(P.P[u]).normalize().lerp(V(0.35, -0.8, 0.5).normalize(), e), q = mul(Y.clone(), st === 'cup' ? Pose.hand(1, V(-0.42, 0.06, -0.9).normalize(), V(-0.9, 0, 0.42).normalize()) : Pose.hand(1, V(-0.40, 0.05, -0.92).normalize(), V(-0.42, 0.9, 0.1)));
    P.arm(1, P.P[u + 2].clone().lerp(w.applyQuaternion(Y).add(P.P[0]), e), pl, P.R[u + 2].clone().slerp(q, e), 0.5);
  }
  jump(P) {
    const t = this.jt, k = smoothstep(0.0, 0.18, t), f = smoothstep(0.35, 0.75, t), wob = Math.sin(this.t * 7) * f * 0.12;
    P.trunk(V(0, 0.95 + 0.0, 0), rx(-0.1 * k), rx(-0.16 * k), rx(-0.2 * k + 0.05 * f), rx(-0.08), rx(-0.04 - 0.12 * f), 0.05 + 0.08 * f);
    P.leg(1, V(0.1, lerp(ANK + 0.05, lerp(0.42, 0.18, f), k), lerp(0, lerp(-0.24, -0.12, f), k)), V(0.08, 0, -1), rx(-0.25 * k + 0.1 * f), 0); P.leg(-1, V(-0.1, lerp(ANK, lerp(0.2, 0.13, f), k), lerp(0, lerp(0.28, 0.12, f), k)), V(-0.08, 0, -1), rx(-0.75 * k + 0.5 * f), 0.1);
    P.armFK(1, lerp(-0.2, -0.35, f) + wob, lerp(0.3, 0.95, f), lerp(0.9, 0.6, f), 0.4); P.armFK(-1, lerp(0.7, 0.3, f) - wob, lerp(0.3, 0.95, f), lerp(0.9, 0.6, f), 0.4);
  }
  tread(P) {
    const t = this.t, a = t * 3.9, bob = 0.018 * Math.sin(t * 2.3), hy = -0.545 + bob, fw = -0.16; const T = rx(fw);
    P.trunk(V(0, hy, 0.05), mul(ry(0.05 * Math.sin(a)), T), T, mul(ry(-0.05 * Math.sin(a)), T), rx(-0.02), mul(ry(this.turn * 0.2), rx(0.05)), 0.12);
    for (const sd of [1, -1]) { const p = a + (sd > 0 ? 0 : Math.PI), q = t * 3.1; P.leg(sd, V(sd * (0.2 + 0.1 * Math.cos(p)), hy - 0.60 + 0.07 * Math.cos(p + 0.8), -0.02 + 0.17 * Math.sin(p)), V(sd * 0.55, 0, -1), rx(-0.55 + 0.3 * Math.sin(p)), 0);
      const w = V(sd * (0.44 + 0.13 * Math.sin(q)), -0.17 + 0.03 * Math.cos(q * 2) + bob, -0.27 + 0.05 * Math.cos(q)), f = V(sd * 0.62, -0.05, -0.78).normalize(); P.arm(sd, w, V(sd * 0.7, -0.8, 0.5), Pose.hand(sd, f, V(sd * -0.35 * Math.cos(q), -1, 0.1)), 0.12); }
  }
  swim(P) { // breaststroke: glide, out-sweep, in-sweep, recovery with the whip kick
    const u = this.swimPh, rise = cyc([[0, 0], [0.3, 0.1], [0.5, 1], [0.68, 0.55], [0.85, 0.05]], u)[0], pit = -1.31 + 0.20 * rise, QB = rx(pit), QH = rx(-1.40 + 0.05 * rise);
    P.trunk(V(0, -0.20 + 0.012 * Math.sin(this.t * 2), 0.32), mul(ry(0), rz(-this.turn * 0.1), QH), rx(pit * 0.97), QB, rx(pit * 0.62), mul(ry(this.turn * 0.15), rx(-0.22 + 0.16 * rise)), 0.22);
    const c = P.P[2].clone().add(V(0, 0.2, 0).applyQuaternion(QB));
    const [ax, ay, az] = cyc([[0, 0.09, 0.49, -0.06], [0.22, 0.12, 0.49, -0.07], [0.36, 0.40, 0.36, -0.16], [0.5, 0.33, 0.06, -0.27], [0.62, 0.12, 0.08, -0.22], [0.8, 0.08, 0.38, -0.12]], u), sweep = cyc([[0, 0], [0.25, 0.2], [0.42, 1], [0.58, 0.8], [0.75, 0]], u)[0];
    const [lx, ly, lz] = cyc([[0, 0.085, -0.845, 0.02], [0.4, 0.09, -0.84, 0.03], [0.62, 0.17, -0.44, 0.30], [0.72, 0.34, -0.50, 0.24], [0.84, 0.22, -0.78, 0.07]], u), fl = cyc([[0, -1.15], [0.42, -1.1], [0.64, 0.05], [0.74, 0.1], [0.88, -0.8]], u)[0];
    for (const sd of [1, -1]) { const w = V(ax * sd, ay, az).applyQuaternion(QB).add(c), f = w.clone().sub(P.P[sideBone(sd, 1)]).normalize().lerp(V(-0.35 * sd * sweep, 0, -1), 0.35 + 0.3 * sweep).normalize(), n = V(-0.1 * sd + 0.2 * sd * sweep, -1, 0.75 * sweep); P.arm(sd, w, V(sd, 0.45, 0.1), Pose.hand(sd, f, n), 0.1);
      const a = V(lx * sd, ly, lz).applyQuaternion(QH).add(P.P[0]); P.leg(sd, a, V(sd * 0.75, 0, -1).applyQuaternion(QH), mul(QH, ry(-sd * 0.5 * (fl > -0.5 ? 1 : 0.2 + (1.15 + fl))), rx(fl)), 0); }
  }
  paddle_(sb, e) { // paddle placement for the current side, object space
    const k = cyc(STROKE, this.padPh), R = [-0.20, 0.31, -0.34, 0.88, 0.20, -0.68, 1.2], m = k.map((x, i) => lerp(R[i], x, e)); const sx = Math.sin(sb * Math.PI / 2), up = 1 - sx * sx;
    const g = V(m[0] * sx, m[1] + 0.02 * up, m[2] - 0.12 * up), b = V(m[3] * sx, m[4] + 0.75 * up, m[5] - 0.15 * up), d = b.sub(g).normalize(), y = d.clone().negate();
    const z = V(0, 0, 1).addScaledVector(y, -y.z).normalize().applyAxisAngle(y, m[6] * sx), x = V().crossVectors(y, z); return { g, d, x, q: basis(x, y, z) };
  }
  paddle(P) {
    const e = smoothstep(0, 1, this.eff), sb = this.sb, a = this.paddle_(sb, e), sx = Math.sin(sb * Math.PI / 2), u = this.padPh, [tw, ln] = cyc([[0, 0.66, 0.42], [0.2, 0.46, 0.37], [0.38, 0.05, 0.24], [0.52, -0.16, 0.14], [0.68, 0.02, 0.17], [0.84, 0.46, 0.32]], u);
    this.pad.grip.copy(a.g); this.pad.q.copy(a.q); const yaw = lerp(0.03, tw, e) * sx, l = -lerp(0.1, ln, e), br = 0.01 * Math.sin(this.t * 1.5), side = -0.05 * sx * e;
    P.trunk(V(0, 0.10, 0), mul(ry(yaw * 0.12), rx(0.06)), mul(ry(yaw * 0.5), rx(l * 0.55), rz(side)), mul(ry(yaw), rx(l + br), rz(side * 1.5)), mul(ry(yaw * 0.45), rx(l * 0.5)), mul(ry(yaw * 0.12 + this.turn * 0.1), rx(-0.05)), -0.03);
    for (const sd of [1, -1]) {
      this.hold(P, a, sd, sb, PADDLE.low);
      P.leg(sd, V(sd * 0.086, -0.182, -0.50 + (sd > 0 ? 0.015 : 0)), V(sd * 0.42, 1, -0.2), mul(ry(sd * 0.03), rx(0.05)), 0);
    }
  }
  hold(P, a, sd, sb, lowAt) { // one hand on the shaft or the T-grip
      const low = smoothstep(-1, 1, sb * sd), pt = a.g.clone().addScaledVector(a.d, lowAt * low - 0.004), S = P.P[sideBone(sd, 1)];
      const aT = a.x.clone().multiplyScalar(sb >= 0 ? 1 : -1), aL = a.d.clone().negate(), nT = a.d.clone(), fT = V().crossVectors(nT, aT).multiplyScalar(sd); // top hand: palm on the T-grip
      const h = pt.clone().sub(S).normalize().add(V(sd * 0.25, 0.1, -0.25)), fL = h.addScaledVector(aL, -h.dot(aL)).normalize(), nL = V().crossVectors(aL, fL).multiplyScalar(sd);
      const q = Pose.hand(sd, fT, nT).slerp(Pose.hand(sd, fL, nL), low), f = LIMB[sd].f.clone().applyQuaternion(q), n = LIMB[sd].n.clone().applyQuaternion(q);
      P.arm(sd, pt.addScaledVector(f, -0.082).addScaledVector(n, -0.026), V(sd * lerp(0.9, 0.55, low), -0.75, 0.35), q, lerp(1.15, 1.25, low));
  }
  sit(P) {
    const t = this.t, br = Math.sin(t * 1.35), lk = 0.38 * Math.sin(t * 0.21) * smoothstep(0.1, 0.8, Math.sin(t * 0.29 + 0.6)), sh = 0.02 * Math.sin(t * 0.17);
    P.trunk(V(0, 0.10, 0), mul(rz(sh), rx(0.10)), mul(rz(sh * 0.5), rx(-0.02)), mul(ry(lk * 0.12), rx(-0.13 - 0.012 * br)), mul(ry(lk * 0.5), rx(-0.08)), mul(ry(lk), rx(-0.03 + 0.03 * Math.sin(t * 0.4))), -0.05 + 0.014 * br);
    for (const sd of [1, -1]) { P.leg(sd, V(sd * 0.155, -0.45 + 0.095, -0.40 + (sd > 0 ? 0.05 : -0.01)), V(sd * 0.22, 0.6, -1), ry(-sd * 0.16), 0);
      const K = P.P[sideBone(sd, 8)], H = P.P[sideBone(sd, 7)], on = H.clone().lerp(K, 0.74), f = K.clone().sub(H).normalize().add(V(-sd * 0.32, -0.10, 0)).normalize(), n = V(-sd * 0.10, -1, 0); // palm on the thigh
      P.arm(sd, on.add(V(-sd * 0.004, 0.106, 0.045)).addScaledVector(f, -0.045), V(sd * 0.75, -0.5, 0.6), Pose.hand(sd, f, n), 0.34); }
  }
  // Out of the water over a deck edge. Origin = final standing spot, edge `back` behind it, water `drop` below it.
  climb(P) {
    const t = clamp(this.s.t ?? 0), e = this.s.back ?? 0.5, dr = this.s.drop ?? 0.6, y0 = -dr - 0.545, hang = Math.max(y0, -0.87), kick = Math.sin(this.t * 7) * (1 - smoothstep(0.2, 0.4, t));
    const [hy, hz, pit, hd] = kf([[0, lerp(y0, hang, 0.45), e + 0.36, -0.14, 0.25], [0.11, hang, e + 0.35, -0.10, 0.22], [0.17, hang - 0.03, e + 0.36, -0.14, 0.18], [0.30, -0.42, e + 0.30, -0.42, 0.10], [0.43, 0.02, e + 0.235, -0.74, 0.02], [0.53, 0.13, e + 0.16, -0.92, -0.10], [0.64, 0.23, e + 0.045, -0.94, -0.22], [0.75, 0.45, 0.17, -0.74, -0.26], [0.87, 0.76, 0.05, -0.36, -0.14], [1, 0.944, 0, 0, -0.02]], t);
    const effort = Math.sin(this.t * 23) * 0.004 * smoothstep(0.17, 0.25, t) * smoothstep(0.5, 0.42, t), roll = kf([[0, 0], [0.40, 0], [0.52, 0.11], [0.62, -0.10], [0.78, 0.05], [1, 0]], t)[0], yaw = kf([[0, 0], [0.42, 0], [0.55, -0.12], [0.66, 0.10], [0.85, 0], [1, 0]], t)[0];
    P.trunk(V(0.05 * roll * 4, hy + effort, hz), mul(ry(yaw), rx(pit * 0.80), rz(roll)), mul(ry(yaw * 0.6), rx(pit * 0.95), rz(roll * 0.5)), mul(ry(yaw * 0.3), rx(pit)), mul(rx(lerp(pit, hd, 0.5))), rx(hd), 0.16 * smoothstep(0.05, 0.12, t) * smoothstep(0.7, 0.45, t) - 0.07 * smoothstep(0.7, 1, t));

    for (const sd of [1, -1]) {
      // hands: reach, plant on the planks, push off, last push on the thigh
      const HQ = Pose.hand(sd, V(-0.16 * sd, 0, -1).normalize(), V(0, -1, 0)), plant = V(sd * 0.225, 0.040, e - 0.075), S = P.P[sideBone(sd, 1)], rel = smoothstep(sd > 0 ? 0.645 : 0.625, sd > 0 ? 0.80 : 0.76, t), re = 1 - smoothstep(0, 0.10 + (sd > 0 ? 0 : 0.025), t);
      const w = plant.clone().add(V(0, 0.10 * re * re, 0.10 * re)), hq = HQ.clone().multiply(rx(0.35 * re));
      // legs first: the thigh push needs the knee
      const flut = V(sd * 0.13, hy - 0.70 + 0.05 * kick * sd, hz + 0.06 + 0.13 * kick * sd), kneel = V(sd * 0.135, 0.105, e + 0.10), end = V(sd * 0.125, ANK, sd * 0.045 + 0.012);
      if (sd > 0) { const a = smoothstep(0.41, 0.55, t), b = smoothstep(0.73, 0.90, t), p = flut.lerp(kneel, a).lerp(end, b); p.y += 0.10 * Math.sin(Math.PI * a) + 0.10 * Math.sin(Math.PI * b); p.z += 0.10 * Math.sin(Math.PI * a); p.x += 0.10 * Math.sin(Math.PI * a); P.leg(1, p, V(0.25, lerp(-0.1, -0.25, a) * (1 - b), -1), mul(ry(-0.2 * b), rx(lerp(-1.0, lerp(-1.35, 0, b), a) - 0.4 * Math.sin(Math.PI * b))), 0.45 * a * (1 - b)); }
      else { const a = smoothstep(0.53, 0.69, t), p = flut.lerp(end, a), k = Math.sin(Math.PI * a); p.y += 0.36 * k; p.x -= 0.17 * k; p.z += 0.08 * k; P.leg(-1, p, V(-0.45 * k - 0.15, 0.2 * k, -1), mul(ry(0.2 * a), rx(-0.95 * (1 - a))), 0); }
      const Kn = P.P[sideBone(sd, 8)], th = Kn.clone().add(V(0, 0.10, 0.07)), hangS = S.clone().add(V(sd * 0.10, -0.50, -0.07)), off = smoothstep(0.80, 0.98, t), tgt = (sd < 0 ? th : th.lerp(hangS, 0.35)).lerp(hangS, off); w.lerp(tgt, rel); w.y += 0.07 * Math.sin(Math.PI * rel);
      hq.slerp(Pose.hand(sd, V(-0.1 * sd, lerp(-0.5, -1, off), lerp(-0.85, -0.12, off)).normalize(), V(-sd * lerp(0.2, 1, off), lerp(-1, 0, off), 0)), rel);
      const up = smoothstep(-0.35, 0.10, S.y); P.arm(sd, w, V(sd * 0.62, lerp(-0.55, 0.25, up) * (1 - rel), 0.8), hq, lerp(0.12, 0.45, rel) + 0.25 * re);
    }
    if (t > 0.84) this.after = (p) => { const T = this.tmp, v = this.v; this.v = 0; this.move(T); T.finish(); this.v = v; p.blend(T, smoothstep(0.84, 1, t)).fromLocal(); };
  }
  // Into the boat, from a dock or out of the water. Origin = seat top. Runs both ways.
  board(P) {
    const t = clamp(this.s.t ?? 0), fr = this.s.from ?? { x: 1.1, y: 0.4, z: 0 }, s = fr.x < 0 ? -1 : 1, wet = !!this.s.wet, y0 = fr.yaw ?? Math.atan2(fr.x, fr.z), floor = -0.182, W = -0.195;
    const turn = kf([[0, 1], [0.30, 1], [0.76, 0], [1, 0]], t)[0], yw = y0 * turn, fwd = V(-Math.sin(y0), 0, -Math.cos(y0)), rt = V(Math.cos(y0), 0, -Math.sin(y0)), far = -s; let hip, pit, hd, feet = {};
    const seatFoot = (sd) => V(sd * 0.086, floor, -0.50 + (sd > 0 ? 0.015 : 0)), F = V(fr.x, fr.y, fr.z);
    if (!wet) {
      const y = fr.y + 0.944, k = kf([[0, 0, y, 0, 0], [0.12, 0.05, y - 0.05, -0.12, -0.25], [0.30, 0.36, lerp(fr.y, floor, 0.35) + 0.72, -0.52, -0.40], [0.46, 0.80, 0.46, -0.80, -0.36], [0.62, 1.0, 0.36, -0.86, -0.25], [0.78, 1.0, 0.24, -0.60, -0.10], [0.90, 1, 0.10, -0.20, -0.03], [1, 1, 0.10, -0.1, -0.05]], t), back = smoothstep(0.64, 0.90, t);
      const over = V(-s * 0.02, 0, -0.33), a = F.clone().lerp(over, k[0]).lerp(V(0, 0, 0), back); hip = V(a.x, k[1], a.z); pit = k[2]; hd = k[3];
      for (const sd of [1, -1]) { const st = F.clone().addScaledVector(rt, sd * 0.125).addScaledVector(fwd, -(sd * 0.045 + 0.012)); st.y += ANK; const a0 = sd === far ? smoothstep(0.10, 0.32, t) : smoothstep(0.46, 0.68, t), p = st.lerp(seatFoot(sd), a0), top = Math.max(fr.y + ANK, 0.12); p.y = lerp(p.y, top + 0.16, Math.sin(Math.PI * a0) ** 1.2 * 0.85); feet[sd] = [p, mul(ry(yw * (1 - a0) + sd * 0.03 * a0), rx(-0.30 * Math.sin(Math.PI * a0))), a0]; }
    } else {
      const k = kf([[0, 0, W - 0.50, -0.12, 0.2], [0.10, 0, W - 0.56, -0.10, 0.2], [0.26, 0.10, -0.08, -0.62, 0.05], [0.42, 0.42, 0.30, -1.02, -0.10], [0.58, 0.82, 0.36, -0.95, -0.2], [0.74, 1.0, 0.27, -0.66, -0.12], [0.88, 1, 0.11, -0.20, -0.03], [1, 1, 0.10, -0.1, -0.05]], t), out = V(s * Math.max(Math.abs(fr.x), 0.80), 0, Math.min(fr.z, 0) * 0.5 - 0.15), a = out.lerp(V(-s * 0.02, 0, -0.25), k[0]).lerp(V(0, 0, 0), smoothstep(0.64, 0.90, t)); hip = V(a.x, k[1], a.z); pit = k[2]; hd = k[3];
      const kick = Math.sin(this.t * 7) * 0.12 * (1 - smoothstep(0.2, 0.4, t));
      for (const sd of [1, -1]) { const a0 = sd === far ? smoothstep(0.36, 0.60, t) : smoothstep(0.52, 0.76, t), q = smoothstep(0.1, 0.4, t), p = hip.clone().add(V(0, -0.68 + 0.30 * q, 0)).addScaledVector(fwd, -0.06 - 0.50 * q + kick * sd).addScaledVector(rt, sd * 0.13).lerp(seatFoot(sd), a0); p.y = Math.max(lerp(p.y, 0.32, Math.sin(Math.PI * a0) ** 1.2 * 0.9), -9); feet[sd] = [p, mul(ry(yw * (1 - a0)), rx(-1.0 * (1 - a0))), a0]; }
    }
    P.trunk(hip, mul(ry(yw), rx(pit * 0.7)), mul(ry(yw * 0.9), rx(pit * 0.9)), mul(ry(yw * 0.85), rx(pit)), mul(ry(yw * 0.7), rx(lerp(pit, hd, 0.5))), mul(ry(yw * 0.55), rx(hd)), -0.03);
    for (const sd of [1, -1]) {
      const [p, q, a0] = feet[sd], kd = V(0, 0.35 * a0, -1).applyAxisAngle(AY, yw).add(V(sd * 0.32 * a0, 0, 0)); P.leg(sd, p, kd, q, 0);
      const near = sd !== far, S = P.P[sideBone(sd, 1)], g = wet ? V(s * 0.385, 0.075, near ? -0.05 : -0.42) : near ? V(s * 0.385, 0.075, -0.30) : V(-s * 0.385, 0.075, -0.36); // gunwale holds
      if (wet && !near) g.lerp(V(-s * 0.385, 0.075, -0.36), smoothstep(0.44, 0.58, t));
      const on = wet ? smoothstep(0, 0.08, t) * 0.5 + 0.5 : near ? smoothstep(0.20, 0.36, t) : smoothstep(0.30, 0.46, t), out = V(near ? s : -s, 0, 0), side = V(sd * 0.16, -0.48, -0.12).applyAxisAngle(AY, yw).add(S);
      const gq = Pose.hand(sd, V(0, -0.25, -0.1).addScaledVector(out, wet && near ? -0.9 : 0.9).normalize(), V(0, -1, 0).addScaledVector(out, -0.25)), hq = Pose.hand(sd, V(0, -1, -0.15).applyAxisAngle(AY, yw).normalize(), V(-sd, 0, 0).applyAxisAngle(AY, yw)); if (wet && !near) gq.slerp(Pose.hand(sd, V(-0.9 * s, -0.25, -0.1).normalize(), V(0, -1, 0)), 1);
      const f = LIMB[sd].f.clone().applyQuaternion(gq), w = side.lerp(g.addScaledVector(f, -0.080).add(V(0, 0.026, 0)), on); w.y += 0.10 * Math.sin(Math.PI * clamp(on)) * (wet ? 0 : 1); if (wet && !near) w.y += 0.12 * Math.sin(Math.PI * smoothstep(0.44, 0.58, t));
      P.arm(sd, w, V(sd * 0.7, 0.05, 0.7).applyAxisAngle(AY, yw), hq.slerp(gq, on), lerp(0.4, 0.95, on));
    }
    // The paddle waits on the bottom boards ahead of the seat and is picked up at the end.
    const e0 = this.eff; this.eff = 0; const T = this.tmp; this.paddle(T); T.finish(); this.eff = e0; const pk = smoothstep(0.84, 0.97, t), lie = V(0, -0.262, -0.36), lq = basis(V(1, 0, 0), V(0, 0, 1), V(0, -1, 0));
    this.pad.grip.lerpVectors(lie, this.pad.grip.clone(), pk); this.pad.q.copy(lq.slerp(this.pad.q, pk));
    this.after = (p) => { const e = smoothstep(0.80, 0.985, t); if (e > 0) p.blend(T, e); if (!wet && t < 0.10) { const S = this.tmp2 ??= new Pose(), v = this.v; this.v = 0; this.move(S); S.finish(); this.v = v; S.move(F, ry(y0)); p.blend(S, 1 - smoothstep(0, 0.10, t)); } p.fromLocal(); };
  }
}
export { LIMB, V, Q, rx, ry, rz, mul, basis };
