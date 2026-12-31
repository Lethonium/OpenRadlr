// Movements of the bay: helm, crew, sketch, point, dig, lift, for people who live there sitbench, greet, talk, and clap for those who watch the riders, stretch for a rider's break. Taught to one Motion at a
// time, so the hiker's own movements never know about them. State fields are listed in STATE.
import { clamp, lerp, smoothstep } from '../core/noise.js';
import { wristAt, handOf as H, bump } from './character-acts.js';
import { Pose, V, Q, rx, ry, rz, mul, cyc, B, sideBone, Motion, ACTS } from './character-rig.js';
const S = smoothstep, PI = Math.PI, ANK = 0.095, fr = (x) => x - Math.floor(x), ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const MODES = ['helm', 'crew', 'sketch', 'point', 'dig', 'lift', 'sitbench', 'greet', 'talk', 'clap', 'stretch'], STATE = ['t', 'lean', 'look', 'lookAt', 'line', 'grip', 'floor', 'seated'];
const DIGS = 5, PULLS = 6, STROKE = 0.40, D0 = 0.16, D1 = 0.84, L0 = 0.08, L1 = 0.92;
//            u    tip x, y, z          blade: down, roll
const DIG = [[0, 0.02, 0.10, 0.02, -0.80, 0], [0.26, 0, -0.075, -0.035, -0.92, 0], [0.42, 0, -0.065, 0.015, -0.62, 0.05], [0.60, 0.03, 0.055, 0.05, -0.12, 0.10], [0.76, 0.17, 0.10, 0.03, -0.22, 0.95], [0.88, 0.12, 0.13, 0.03, -0.55, 0.35]];
//            u    needle hand x, y, z
const MEND = [[0, 0.055, 0.285, -0.365], [0.20, 0.000, 0.262, -0.385], [0.36, 0.045, 0.300, -0.350], [0.62, 0.250, 0.420, -0.280], [0.74, 0.255, 0.425, -0.275], [0.90, 0.120, 0.330, -0.340]];
const HEAD = V(0, 1.575, 0), CLAPS = 3.4; // a second
// How far the hands are apart (0-1): together at every whole u, quick to meet and slower to part.
const apart = (u) => { const x = fr(u); return x < 0.62 ? S(0, 0.62, x) : 1 - S(0.62, 1, x) ** 1.6; };
const Acts = {
  // Seated on a bench or edge, feet `floor` metres below the seat.
  bench(P, o = {}) {
    const p = o.pitch ?? -0.05, y = o.yaw ?? 0, br = 0.012 * Math.sin(this.t * 1.35), fl = this.s.floor ?? 0.45, hy = o.head ?? 0, hp = o.look ?? -0.03;
    P.trunk(V(o.x ?? 0, 0.10, o.z ?? 0.01), mul(ry(y * 0.12), rx(0.08 + p * 0.2)), mul(ry(y * 0.45), rx(p * 0.6)), mul(ry(y), rx(p - br), rz(o.roll ?? 0)), mul(ry(lerp(y, hy, 0.5)), rx(lerp(p, hp, 0.45))), mul(ry(hy), rx(hp), rz(o.tilt ?? 0)), -0.05 + br + (o.shrug ?? 0));
    for (const sd of [1, -1]) P.leg(sd, V(sd * 0.105, -fl + ANK, -0.40 + (sd > 0 ? 0.045 : -0.02) - 0.12 * S(0.40, 0.15, fl)), V(sd * 0.20, 0.7, -1), ry(-sd * 0.13), 0);
  },
  base(P, o = {}) { if (this.s.seated) this.bench(P, { ...o, pitch: o.sitPitch }); else this.body(P, 0, o.q ?? 0, { yaw: 0, lk: 1, look: -0.02, ...o, yaw: o.yaw ?? 0 }); },
  rest(P, sd) { // the idle arm: hanging, or a hand on the thigh
    if (!this.s.seated) return this.hang(P, sd); const K = P.P[sideBone(sd, B.shin)], T = P.P[sideBone(sd, B.thigh)], f = K.clone().sub(T).normalize().add(V(-sd * 0.34, -0.10, 0)).normalize(); P.arm(sd, T.clone().lerp(K, 0.72).add(V(-sd * 0.004, 0.106, 0.045)).addScaledVector(f, -0.045), V(sd * 0.75, -0.5, 0.6), Pose.hand(sd, f, V(-sd * 0.10, -1, 0)), 0.34); },
  // Head angles towards this.at (object space), eased in pre().
  aim(P, y0 = 0, p0 = 0, k = 1) { return [lerp(y0, this.gz.y, this.gz.k * k), lerp(p0, this.gz.p, this.gz.k * k)]; },
  // At the tiller. Origin = the edge that is sat on, -Z = bow. side 1: starboard edge, looking inboard to port.
  helm(P) {
    const s = this.s, sd = s.side, L = this.ln, tn = clamp(this.turn, -1, 1), fl = s.floor ?? 0.25, T = this.t, br = 0.012 * Math.sin(T * 1.3), F = sd * 1.10, wob = 0.03 * Math.sin(T * 0.9) + 0.02 * Math.sin(T * 1.7 + 1), pit = lerp(-0.10, 0.60, L) + wob * (0.4 + 0.6 * L); P.act = {};
    const up = 0.34 * S(0.80, 0.96, Math.sin(T * 0.33 + 0.5)), gl = 0.30 * S(0.5, 0.95, Math.sin(T * 0.21 + 2)), [hy, hp] = this.aim(P, sd * (0.10 + 0.35 * up + gl) + tn * -0.12, -0.03 + 0.75 * up);
    P.trunk(V(sd * (0.02 + 0.13 * L), 0.10 - 0.015 * L, 0), mul(ry(F * 0.92), rx(0.10 + 0.34 * L)), mul(ry(F * 0.84), rx(pit * 0.72)), mul(ry(F * 0.72 - tn * 0.10), rx(pit - br), rz(-0.05 * tn)), mul(ry(lerp(F * 0.55, hy, 0.55)), rx(pit * 0.35)), mul(ry(hy), rx(hp), rz(-sd * 0.10 * L)), -0.04 + br);
    for (const q of [1, -1]) { const a = V(q * 0.115, -fl + ANK, -0.52 - 0.04 * L - 0.10 * S(0.30, 0.05, fl)).applyQuaternion(ry(F)); P.leg(q, a, V(q * 0.16, 0.9, -1).applyQuaternion(ry(F)), mul(ry(F - q * 0.10), rx(0.10 * L)), 0); }
    const aft = -sd, g = s.grip ? V(s.grip.x, s.grip.y, s.grip.z) : V(-sd * lerp(0.16, -0.05, L) - tn * 0.13, 0.31 + 0.04 * L, 0.32 - 0.03 * Math.abs(tn)), bar = V(-sd * 0.62 - tn * 0.25, -0.10, 0.70).normalize(); // the bar runs from the hand inboard and aft
    const a = bar.clone().multiplyScalar(-aft * -1), n = V(0, -1, 0); n.addScaledVector(a, -n.dot(a)).normalize(); const f = V().crossVectors(n, a).multiplyScalar(aft); if (f.dot(V(-sd, 0, 0)) < 0) { f.negate(); } const tq = Pose.hand(aft, f, n), tw = wristAt(aft, g, tq, 0.084, 0.030); P.arm(aft, tw, V(sd * 0.55, -0.55, 0.75), tq, 1.12); P.act[aft] = { e: 1, w: tw.clone() }; this.tiller.copy(g);
    const fw = sd, k = this.rp, edge = V(sd * (0.075 + 0.05 * L), 0.022, -0.27), eq = H(fw, [0.10 + 0.5, -0.30, -0.8], [0.05, -1, 0.2]), ew = wristAt(fw, edge, eq, 0.075, 0.014), sh = V(-sd * lerp(0.17, -0.04, L), 0.34 + 0.05 * L + 0.012 * Math.sin(T * 1.1), -0.31), sq = H(fw, [-0.55, 0.10, -0.80], [-0.35, -0.90, 0.1]); // free hand: the edge, or the sheet
    const w = ew.lerp(wristAt(fw, sh, sq, 0.084, 0.026), k); w.y += 0.10 * Math.sin(PI * k); P.arm(fw, w, V(sd * 0.75, -0.55, 0.30), eq.slerp(sq, k), lerp(0.85, 1.15, k)); P.act[fw] = { e: 1, w: w.clone() };
    if (k > 0.5 && s.line) this.rope = { a: V(s.line.x, s.line.y, s.line.z), h: [sh], end: V(-sd * 0.16, -fl + 0.02, -0.30), sag: 0.02 };
  },
  // Sitting forward, a line in both hands, eyes wandering.
  crew(P) {
    const T = this.t, fl = this.s.floor ?? 0.25, br = 0.012 * Math.sin(T * 1.25), w0 = 0.75 * Math.sin(T * 0.19) + 0.35 * Math.sin(T * 0.43 + 1), up = 0.25 * S(0.6, 0.95, Math.sin(T * 0.27 + 2)), [hy, hp] = this.aim(P, w0, -0.02 + up), y = hy * 0.16 + 0.05 * Math.sin(T * 0.3), pit = 0.10 + 0.05 * this.ln + 0.02 * Math.sin(T * 0.23); P.act = {};
    P.trunk(V(0, 0.10, 0.03), mul(ry(y * 0.2), rx(0.20)), mul(ry(y * 0.5), rx(pit * 0.4)), mul(ry(y), rx(-pit * 0.9 - br)), mul(ry(lerp(y, hy, 0.5)), rx(-0.06)), mul(ry(hy), rx(hp), rz(0.05 * Math.sin(T * 0.31))), -0.06 + br);
    for (const sd of [1, -1]) P.leg(sd, V(sd * (sd > 0 ? 0.16 : 0.13), -fl + ANK, (sd > 0 ? -0.40 : -0.56) - 0.06 * S(0.3, 0.05, fl)), V(sd * 0.36, 0.9, -0.9), ry(-sd * 0.20), 0);
    const tug = 0.02 * Math.sin(T * 0.8) + 0.03 * S(0.7, 1, Math.sin(T * 0.37)), R = V(0.135, 0.315 + br, -0.335 + tug), L = V(-0.095, 0.300 - 0.6 * tug, -0.445 + 0.5 * tug);
    for (const [sd, p] of [[1, R], [-1, L]]) { const q = H(sd, [-0.62, 0.05, -0.78], [-0.42, -0.88, 0.22]), w = wristAt(sd, p, q, 0.084, 0.024); P.arm(sd, w, V(sd * 0.85, -0.45, 0.35), q, 1.10); P.act[sd] = { e: 1, w: w.clone() }; }
    const s = this.s.line; this.rope = { a: s ? V(s.x, s.y, s.z) : V(-0.42, 0.02 - fl * 0.3, -1.25), h: [L, R], end: V(0.20, 0.02 - fl, -0.16), sag: 0.05 };
  },
  // An open notebook at chest height. page = centre, tilt and half size of the page, object space; the hands hold its sides.
  sketch(P) {
    const T = this.t, r = this.rd, br = 0.008 * Math.sin(T * 1.4), [hy, hp] = this.aim(P, 0.18 * Math.sin(T * 0.24) * (1 - r), 0.02), sz = this.pageSize; P.act = {};
    this.base(P, { q: 0.02, look: lerp(hp, -0.60, r), head: lerp(hy, 0, r), x: 0.012 * Math.sin(T * 0.37), sitPitch: -0.06 }); const c = V(0, 1.225 + 0.05 * r + br, -0.315).sub(V(0, this.s.seated ? 0.80 : 0, 0)), q = rx(-lerp(0.95, 0.80, r)); this.page.p.copy(c); this.page.q.copy(q);
    for (const sd of [1, -1]) { const [w, hq] = this.pageHand(sd, sz); w.applyQuaternion(q).add(c); hq.premultiply(q); P.arm(sd, w, V(sd * 0.62, -0.95, 0.15), hq, 0.16); P.act[sd] = { e: 0 }; }
  },
  // Wrist and hand for one side of a page that lies in the xy plane and faces +z: fingers behind it, thumb on top.
  pageHand(sd, sz) { const q = H(sd, [-0.90, 0.38, -0.12], [-0.10, 0.10, 1]), edge = V(sd * (sz.x - 0.004), -Math.min(0.03, sz.y * 0.3), -0.005); return [wristAt(sd, edge, q, 0.052, 0.012), q]; },
  // One arm out towards lookAt (or straight ahead); the index finger is stretched by the hand bones.
  point(P) {
    const T = this.t, [hy, hp] = this.aim(P, 0, 0.03), y = clamp(hy, -1.3, 0.9), u = 1; P.act = {}; this.base(P, { q: 0.03, yaw: y * 0.45 - 0.10, look: hp * 0.8, head: hy, roll: 0.01, sitPitch: -0.08 });
    const sh = P.P[sideBone(1, B.upper)], d = V(-Math.sin(y) * Math.cos(hp), Math.sin(hp) + 0.03, -Math.cos(y) * Math.cos(hp)).normalize(), w = sh.clone().addScaledVector(d, 0.505).add(V(0, 0.006 * Math.sin(T * 1.7), 0)), n = V(-0.80 * Math.cos(y), -0.60, 0.80 * Math.sin(y)), q = Pose.hand(1, d.clone(), n); this.hang(P, 1); P.arm(1, w, V(0.45, -0.9, 0.1), q, 1.30 * u); P.act[1] = { e: 1, w: w.clone() }; this.rest(P, -1); P.act[-1] = { e: 0 };
  },
  // On one knee with a trowel. h = height of the soil.
  dig(P) {
    const { h = 0 } = this.a.dig, t = this.given ? this.a.dig.t ?? 0 : null, k = t == null ? 1 : S(0, D0 * 0.9, t) * (1 - S(D1 + 0.02, 1, t)), ph = t == null ? this.mt.dig * 0.92 : clamp((t - D0) / (D1 - D0)) * DIGS, on = t == null ? 1 : bump(D0 * 0.5, D0, D1, D1 + 0.07, t), u = fr(ph), [x, y, z, dn, rl] = cyc(DIG, u), O = V(0.07, h, this.fp ? -0.60 : -0.52); P.act = {};
    const pose = (x, y, z, dn, rl) => { const a = V(-0.10, dn, -Math.sqrt(Math.max(1 - dn * dn, 0.05))).normalize(), n = V(-0.86, -0.25, 0.28).applyAxisAngle(a, rl); n.addScaledVector(a, -n.dot(a)).normalize(); const q = Pose.hand(1, V().crossVectors(n, a), n); return [wristAt(1, O.clone().add(V(x, y, z)).addScaledVector(a, -0.215), q, 0.084, 0.022), q]; };
    const [w0] = pose(...DIG[1].slice(1)), q = this.bend(P, 1, w0) + 0.06, low = S(0.10, -0.07, y); this.body(P, k, q * k * lerp(0.80, 1, low), { look: -0.72, lk: k, z: -0.012 * low * k, roll: -0.05 * S(0.05, 0.17, x) }); const [w, hq] = pose(x, y, z, dn, rl); this.hang(P, 1); this.reach(P, 1, on, w, hq, 1.12, V(0.75, -0.40, 0.45), 0.05); this.hang(P, -1); this.onKnee(P, -1, k); P.act[1].e = on; P.act[-1] = { e: 0 };
  },
  // Hand over hand on a line that comes up from `line` (default: below and just in front). api.pulled counts the metres hauled in.
  lift(P) {
    const t = this.given ? this.a.lift.t ?? 0 : null, ph = this.haul, on = t == null ? 1 : bump(0, L0, L1, 1, t), u = fr(ph), i = Math.floor(ph), e = S(0.02, 0.96, u), T = this.t, sit = this.s.seated ? 0.80 : 0, s = this.s.line; P.act = {};
    this.base(P, { q: (0.40 - 0.16 * e) * on, yaw: (i % 2 ? -0.16 : 0.16) * Math.sin(PI * u) * on, look: -0.55, lk: on, y: -0.02 * Math.sin(PI * u) * on, z: 0.03 * on, sitPitch: -0.20 + 0.10 * e }); const top = V(0, 1.27 - sit, -0.32), low = V(0, 1.27 - STROKE - sit, -0.40), H2 = [];
    for (const sd of [1, -1]) { const mine = (i % 2 === 0) === (sd > 0), p = mine ? low.clone().lerp(top, e) : top.clone().lerp(low, S(0.10, 0.92, u)), open = mine ? 0 : Math.sin(PI * S(0.05, 0.95, u)); p.x += sd * (0.012 + 0.085 * open); p.z -= 0.05 * open; const q = H(sd, [-0.72, lerp(0.30, -0.05, (1.27 - sit - p.y) / STROKE), -0.62], [-0.55, -0.42, 0.72]), w = wristAt(sd, p, q, 0.084, 0.024); this.hang(P, sd); this.reach(P, sd, on, w, q, lerp(1.20, 0.35, open), V(sd * 0.85, -0.6, 0.35), 0.03); if (open < 0.7) H2.push([p.y, p]); }
    H2.sort((a, b) => a[0] - b[0]); if (on > 0.4) this.rope = { a: s ? V(s.x, s.y, s.z) : V(0, -1.6, -0.52), h: H2.map((x) => x[1]), end: V(-0.26, 0.015 - (this.s.seated ? this.s.floor ?? 0.45 : 0), -0.20), sag: 0, run: this.pulled };
  },
  // Mending a net on a bench. look 0..1: the work rests and the head goes to lookAt.
  sitbench(P) {
    const u = fr(this.mend / 3.0), l = this.lk, T = this.t, [x, y, z] = cyc(MEND, u), pull = S(0.10, 0.25, x), [hy, hp] = this.aim(P, 0, 0.02), br = 0.004 * Math.sin(T * 1.35); P.act = {};
    this.bench(P, { pitch: lerp(-0.26, -0.10, l), yaw: hy * 0.22 * l - 0.06 * pull * (1 - l), look: lerp(-0.62 + 0.10 * pull, hp, l), head: lerp(-0.06 - 0.10 * pull, hy, l), tilt: 0.05 * l * Math.sin(T * 0.5), roll: 0.02 * Math.sin(T * 0.3) });
    const R = V(x, y + br, z).lerp(V(0.13, 0.235 + br, -0.30), l), L = V(-0.105, 0.275 + br + 0.012 * Math.sin(u * PI * 2), -0.360 - 0.008 * pull).lerp(V(-0.12, 0.225 + br, -0.31), l), rq = H(1, [-0.66, -0.12 + 0.35 * pull, -0.74], [-0.62, -0.62, 0.45]), lq = H(-1, [-0.66, 0.10, -0.74], [-0.40, -0.10, 0.90]); this.netPull = { l: L, r: 1 - pull };
    for (const [sd, p, q, c] of [[1, R, rq, 0.98], [-1, L, lq, 0.80]]) { const w = wristAt(sd, p, q, 0.10, 0.022); P.arm(sd, w, V(sd * 0.85, -0.62, 0.30), q, c); P.act[sd] = { e: 1, w: w.clone() }; }
  },
  greet(P) { // a small wave, then the arm comes down again
    const T = this.given ? (this.a.greet.t ?? 0) * 2.7 : this.mt.greet % 7, up = bump(0, 0.45, 1.9, 2.6, T), wv = Math.sin((T - 0.4) * 9.5) * bump(0.35, 0.6, 1.6, 2.0, T), [hy, hp] = this.aim(P, 0, 0), T0 = this.t; P.act = {}; this.base(P, { yaw: hy * 0.3 - 0.06 * up, look: hp + 0.03 - 0.10 * bump(0.2, 0.45, 0.5, 0.9, T), head: hy, x: 0.012 * Math.sin(T0 * 0.4), tilt: 0.06 * up, roll: -0.02 * up, sitPitch: -0.04 }); this.rest(P, 1); this.rest(P, -1);
    const y = hy * 0.6, s = P.P[sideBone(1, B.upper)], w = s.clone().add(V(0.135 + 0.022 * wv, 0.095, -0.215).applyQuaternion(ry(y))), q = mul(ry(y), rz(-0.26 * wv - 0.05), H(1, [0.02, 0.97, -0.20], [-0.12, -0.18, -0.97])); this.reach(P, 1, up, w, q, 0.14 + 0.06 * wv, V(0.55, -0.85, 0.10), 0.10); P.act[-1] = { e: 0 }; P.act[1].e = up;
  },
  clap(P) { // hands up in front of the chest, the right one onto the left one
    const T = this.mt.clap, b = apart(T * CLAPS), up = S(0, 0.4, T), [hy, hp] = this.aim(P, 0, 0); P.act = {}; this.base(P, { yaw: hy * 0.3, look: hp + 0.02 + 0.02 * b, head: hy, x: 0.014 * Math.sin(T * 2.1), roll: 0.012 * Math.sin(T * 2.1), tilt: 0.05 * Math.sin(T * 1.3), sitPitch: -0.04 }); const y = this.s.seated ? 0.33 : 1.13;
    for (const sd of [1, -1]) { this.rest(P, sd); const w = V(sd * (0.032 + (sd > 0 ? 0.105 : 0.06) * b), y + (sd > 0 ? 0.03 : -0.012) * b, -0.335); this.reach(P, sd, up, w, H(sd, [lerp(-0.10, 0.02, b), 0.74, -0.66], [-1, -0.04, lerp(0.04, -0.12, b)]), 0.08, V(sd * 0.75, -0.80, 0.25), 0.05); P.act[sd].e = up; }
  },
  // Off the bike: both arms up and over to either side, hands in the back and the chest open, then down to the toes. Twelve seconds, once.
  stretch(P) {
    const T = this.mt.stretch, up = bump(0.2, 1.4, 4.9, 5.7, T), over = bump(1.5, 2.3, 2.9, 3.4, T) - bump(3.4, 3.9, 4.5, 5.0, T), open = bump(5.9, 6.9, 8.1, 8.8, T), down = bump(8.7, 10.0, 11.0, 12.0, T), sway = 0.02 * Math.sin(T * 5) * down; P.act = {};
    this.body(P, 0, 1.30 * down + sway - 0.24 * open - 0.05 * up, { yaw: 0, lk: 1, look: 0.18 * up + 0.32 * open - 1.0 * down, side: 0.62 * over, x: -0.045 * over, y: 0.006 * up + 0.14 * down });
    for (const sd of [1, -1]) {
      this.hang(P, sd); const C = P.R[B.chest], at = (x, y, z) => V(sd * x, y, z).applyQuaternion(C).add(P.P[B.chest]), turned = (f, n) => C.clone().multiply(H(sd, f, n)), k = Math.max(up, open, down); if (down > 0.001 && down >= open) this.reach(P, sd, down, V(sd * 0.13, 0.43 + 0.02 * Math.sin(T * 5), -0.34), H(sd, [-0.05, -0.99, -0.10], [-0.5, 0, 0.86]), 0.2, V(sd * 0.5, 0, 1), 0.10); else if (up > open) this.reach(P, sd, up, at(0.055, 0.665, -0.05), turned([-0.10, 0.99, -0.05], [-1, -0.10, 0]), 0.12, V(sd, 0.1, 0.1), 0.18); else if (open > 0) this.reach(P, sd, open, at(0.165, -0.13, 0.115), turned([-0.45, -0.88, 0.05], [-0.15, 0.05, -1]), 0.35, V(sd, -0.1, 0.8), 0.12); P.act[sd] = { ...P.act[sd], e: k };
    }
  },
  talk(P) { // two hands that underline what is said, never in step
    const T = this.mt.talk, sit = this.s.seated ? 0.80 : 0, [hy, hp] = this.aim(P, 0.12 * Math.sin(T * 0.5), 0), nod = 0.035 * Math.sin(T * 2.7) * S(0, 0.7, Math.sin(T * 0.8)), n = (a, b, c) => Math.sin(T * a + b) * 0.6 + Math.sin(T * a * 1.73 + c) * 0.4; P.act = {};
    this.base(P, { yaw: hy * 0.3 + 0.05 * n(0.6, 0, 1), look: hp + nod, head: hy + 0.05 * n(0.9, 2, 0), x: 0.016 * n(0.4, 1, 2), roll: 0.018 * n(0.5, 0, 3), tilt: 0.05 * n(0.7, 1, 0), sitPitch: -0.06 + 0.03 * n(0.5, 2, 1) });
    for (const sd of [1, -1]) { this.rest(P, sd); const e = S(-0.35, 0.45, n(0.55, sd > 0 ? 0 : 2.4, sd)), bt = 0.018 * Math.sin(T * 5.1 + sd) * S(0, 0.5, n(0.9, 1, sd)), op = S(-0.4, 0.8, n(0.8, sd * 2, 0)), w = V(sd * (0.17 + 0.07 * op), 1.075 - sit + 0.05 * n(1.1, sd, 2) + bt, -0.275 - 0.05 * op), q = H(sd, [lerp(-0.45, -0.05, op), 0.22 + bt * 6, -0.88], [-0.60 + 0.25 * op, lerp(0.25, 0.85, op), 0.15]); this.reach(P, sd, e * 0.96, w, q, lerp(0.42, 0.24, op), V(sd * 0.70, -0.85, 0.30), 0.04); P.act[sd].e = e; }
  },
};
const MARKS = { dig: () => Array.from({ length: DIGS }, (_, i) => [D0 + (D1 - D0) * (i + 0.26) / DIGS, 'dig']), greet: () => [[0.17, 'greet']] };
export function teach(M) {
  M.acts = [...ACTS, ...MODES]; M.ground = [...M.ground, 'sketch', 'point', 'dig', 'lift', 'greet', 'talk', 'clap', 'stretch']; for (const k of MODES) { M.w[k] = 0; M.poses[k] = new Pose(); M.fr[k] = { p: V(), q: Q() }; M.a[k] = {}; M.mt[k] = 0; }
  const marks = M.marks, shows = M.shows, P0 = Motion.prototype; Object.assign(M, Acts, { ln: 0, lk: 0, rd: 0.6, rp: 0, gz: { y: 0, p: 0, k: 0 }, at: null, mend: 0, haul: 0, pulled: 0, rope: null, given: false, tiller: V(), page: { p: V(), q: Q() }, pageSize: V(0.15, 0.105, 0), netPull: null, idx: 0,
    marks(k, a) { return MARKS[k] && this.given ? MARKS[k](a) : marks.call(this, k, a); }, shows(m) { return MODES.includes(m) ? m === 'point' || m === 'greet' || m === 'talk' : shows.call(this, m); },
    set(s) { if (s.mode) { for (const k of STATE) if (k !== 't') this.s[k] = s[k]; if (MODES.includes(s.mode)) this.given = s.t !== undefined; if (s.mode === 'helm' && this.s.mode === 'helm' && s.side && Math.sign(s.side) !== this.s.side) this.freeze(); if (s.mode !== this.s.mode && s.mode === 'lift') { this.haul = 0; this.pulled = 0; } } P0.set.call(this, s); },
    update(dt) {
      const s = this.s, k = this.key(s.mode); this.ln = ease(this.ln, clamp(s.lean ?? 0), 3.5, dt); this.lk = ease(this.lk, clamp(s.look ?? 0), 4.5, dt); this.rp = clamp(this.rp + (s.line ? dt : -dt) * 2.5); this.rope = null; this.rd = ease(this.rd, s.look ?? (fr(this.t / 7.5) < 0.64 ? 1 : 0), 5, dt); this.mend += dt * (1 - 0.93 * this.lk) * (this.w.sitbench > 0 ? 1 : 0);
      const A = this.at, h = this.poses[k].P[B.head].y ? this.poses[k].P[B.head] : HEAD, g = this.gz; if (A) { const x = A.x - h.x, z = A.z - h.z, y = A.y - h.y - 0.08, by = this.key(s.mode) === 'helm' ? 1.5 : 1.25; const yw = Math.atan2(-x, -z), back = Math.abs(yw) > 2.5 ? S(3.1, 2.5, Math.abs(yw)) : 1; g.y = ease(g.y, clamp(yw, -by, by), 5, dt); g.p = ease(g.p, clamp(Math.atan2(y, Math.hypot(x, z)), -0.7, 0.6), 5, dt); g.k = ease(g.k, back, 5, dt); } else g.k = ease(g.k, 0, 4, dt);
      if (k === 'lift') { const p0 = this.haul; this.haul = this.given ? clamp(((s.t ?? 0) - L0) / (L1 - L0)) * PULLS * 0.9999 : p0 + dt * 0.95; if (Math.floor(this.haul) > Math.floor(p0) || (p0 === 0 && this.haul > 0)) this.emit('pull', { side: Math.floor(this.haul) % 2 ? 'left' : 'right', t: s.t }); this.pulled = STROKE * (Math.floor(this.haul) + S(0.02, 0.96, fr(this.haul))); }
      if (k === 'clap') { const a = this.mt.clap * CLAPS; if (Math.floor(a + dt * CLAPS) > Math.floor(a)) this.emit('clap', { side: 'both' }); }
      if (k === 'dig' && !this.given) { const a = this.mt.dig * 0.92 - 0.26, b = a + dt * 0.92; if (Math.floor(b) > Math.floor(a)) this.emit('dig', { side: 'right' }); } this.idx = clamp(this.w.point) + 0.45 * clamp(this.w.sitbench); return P0.update.call(this, dt); } });
}
// Camera-side arms for the same movements: hands stay where the body has them; the page is held in front of the lens.
export const VIEWS = {
  helm(P) { this.work_(P, 'helm', 'sit'); }, crew(P) { this.work_(P, 'crew', 'sit'); }, dig(P) { this.work_(P, 'dig'); }, lift(P) { this.work_(P, 'lift'); }, sitbench(P) { this.work_(P, 'sitbench', 'sit'); },
  point(P) { this.move(P); const M = this.M, T = this.pose('_g'); T.fist = null; const y = clamp(M.gz.y * M.gz.k - this.yaw, -0.45, 0.45), p = clamp(M.gz.p * M.gz.k - this.pitch, -0.25, 0.30); this.put(T, 1, V(0.150 - 0.35 * y, -0.115 + 0.35 * p, -0.56), V(-0.13 - Math.sin(y), 0.06 + Math.sin(p), -1), V(-0.80, -0.60, 0), 1.25, V(0.7, -0.75, 0.1)); this.mix1(P, T, 1, 1); },
  greet(P) { this.move(P); const M = this.M, u = M.poses.greet.act?.[1]?.e ?? 0, w = Math.sin(M.mt.greet * 9.5), T = this.pose('_g'); this.put(T, 1, V(0.23 + 0.02 * w, -0.06, -0.45), V(-0.05 - 0.2 * w, 0.97, -0.2), V(-0.12, -0.18, -0.97), 0.15); this.mix1(P, T, u, 1); }, clap(P) { this.move(P); const M = this.M, b = apart(M.mt.clap * CLAPS), u = S(0, 0.4, M.mt.clap), T = this.pose('_g'); for (const sd of [1, -1]) { this.put(T, sd, V(sd * (0.034 + (sd > 0 ? 0.09 : 0.05) * b), -0.20 + (sd > 0 ? 0.025 : -0.01) * b, -0.43), V(-sd * 0.08, 0.80, -0.60), V(-sd, 0, 0.02), 0.08); this.mix1(P, T, u, sd); } }, talk(P) { this.work_(P, 'talk'); }, stretch(P) { this.work_(P, 'stretch'); },
  // The page sits in the lower half of the picture, square to the eye; look 1 lifts it to the middle.
  sketch(P) {
    const M = this.M, sz = M.pageSize, u = M.s.look == null ? 0 : M.rd, near = Math.max(0.37, sz.y * 2.15, sz.x * 1.45), D = lerp(near, near * 0.94, u), b = 0.004 * Math.sin(M.t * 1.4), c = V(0, lerp(-D * 0.335, -D * 0.06, u) + b, -D), q = rx(-lerp(0.30, 0.05, u)); (this.pageAt ??= { p: V(), q: Q() }).p.copy(c).applyQuaternion(this.cam).add(this.eye); this.pageAt.q.copy(this.cam).multiply(q);
    for (const sd of [1, -1]) { const e = H(sd, [-0.80, 0.56, -0.16], [-0.10, 0.10, 1]), w = wristAt(sd, V(sd * (sz.x - 0.004), -sz.y * 0.45, -0.006), e, 0.050, 0.012).applyQuaternion(q).add(c); e.premultiply(q); this.put(P, sd, w, V(0, 0, -1), V(0, -1, 0), 0.12); this.exact(P, sd, w, e, 0.14); }
  },
  exact(P, sd, w, hq, curl) { const C = this.cam, u = sideBone(sd, 1), S0 = V(sd * 0.225, -0.42, 0.02), d = w.clone().sub(S0), l = d.length(); if (l > 0.515) S0.addScaledVector(d, (l - 0.515) / l); P.P[u].copy(S0).applyQuaternion(C).add(this.eye); P.arm(sd, w.clone().applyQuaternion(C).add(this.eye), V(sd * 0.6, -0.9, 0.2).applyQuaternion(C), C.clone().multiply(hq), curl); },
};
// Extra camera pitch in first person: [pitch, weight].
export const looks = (M) => [[-1.12, S(0, 1, M.w.dig) * (M.given ? bump(0, 0.14, 0.86, 1, M.a.dig.t ?? 0) : 1)], [-0.80, S(0, 1, M.w.lift) * (M.given ? bump(0, 0.1, 0.9, 1, M.a.lift.t ?? 0) : 1)]];
