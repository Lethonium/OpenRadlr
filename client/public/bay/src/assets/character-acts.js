// Handwork: gather, work, stoke, warm, drink, sleep, cheer. Every pose is a function of the caller's t (or of a local clock), so it can be scrubbed.
import { clamp, lerp, smoothstep } from '../core/noise.js';
import { curlFor } from './character-props.js';
import { Pose, LIMB, V, rx, ry, rz, mul, kf, B, sideBone, Motion } from './character-rig.js';
const ANK = 0.095, PI = Math.PI, CH = V(0, 1.22, 0.015), S = smoothstep;
const bump = (a, b, c, d, t) => S(a, b, t) * (1 - S(c, d, t));
// Moments (t) that fire onEvent
const picks = (n) => Array.from({ length: n }, (_, i) => [0.36 + 0.24 * i / n, i ? 'pick' : 'grab']);
export const TURNS = [[0.70, 0.80], [0.87, 0.97]], BRUSH = [0.10, 0.60, 4], STOKE = [0.22, 0.40, 0.54, 0.72];
const MARKS = { dredge: () => [[0.36, 'grab']], gather: (a) => picks(a.kind === 'berries' ? 3 : a.kind === 'mushrooms' ? 2 : 1), work: () => [...Array.from({ length: BRUSH[2] }, (_, i) => [BRUSH[0] + (BRUSH[1] - BRUSH[0]) * i / BRUSH[2], 'brush']), ...TURNS.map((x) => [x[0], 'turn'])], stoke: () => [[STOKE[0], 'grab'], [STOKE[1], 'log'], [STOKE[2], 'grab'], [STOKE[3], 'log']] };
const footQ = (sd) => ry(-sd * 0.2), stand = (sd) => V(sd * 0.125, ANK, sd * 0.045 + 0.012);
// wrist position for a palm that touches p: `tip` along the fingers, `gap` off the palm
const wristAt = (sd, p, q, tip = 0.082, gap = 0.026) => p.clone().addScaledVector(LIMB[sd].f.clone().applyQuaternion(q), -tip).addScaledVector(LIMB[sd].n.clone().applyQuaternion(q), -gap);
const H = (sd, f, n) => Pose.hand(sd, V(f[0] * sd, f[1], f[2]).normalize(), V(n[0] * sd, n[1], n[2]).normalize());
const onChest = (P, v) => v.clone().sub(CH).applyQuaternion(P.R[B.chest]).add(P.P[B.chest]);
// Over the right shoulder into the pack, chest space: progress, wrist x, y, z
const PACK = [[0.42, 0.25, 1.27, -0.33], [0.74, 0.29, 1.58, -0.14], [1, 0.205, 1.585, 0.085]];
const CARRY = H(1, [-0.55, 0.35, -0.75], [-0.3, 0.9, 0.35]), OVER = H(1, [-0.12, 0.45, 0.88], [-0.05, -0.88, 0.45]), DROP = H(1, [-0.12, -0.55, 0.83], [-0.1, -0.83, -0.55]);
Object.assign(Motion.prototype, {
  marks(k, a) { return MARKS[k]?.(a) ?? []; },
  // Trunk and legs between standing (k = 0) and one knee down (k = 1); q bends towards the hands.
  body(P, k, q, o = {}) {
    const fp = this.fp ? 1 : 0, p = -lerp(lerp(0, 1.02, q), lerp(0.26, 1.36, q), k) * (fp ? lerp(0.15, 0.36, k) : 1), yw = (o.yaw ?? 0.32) * q, hx = 0.02 * k + (o.x ?? 0);
    const th = 0.165 + (o.sit ?? 0) + 0.28 * fp, side = o.side ?? 0; // on one knee the hips swing about that knee
    const hip = V(hx, lerp(0.944 - 0.17 * q * q, 0.099 + 0.415 * Math.cos(th), k) + (o.y ?? 0), lerp(0.13 * q * (1 - fp) + 0.07 * fp * S(0, 0.2, q), -0.113 + 0.415 * Math.sin(th), k) + (o.z ?? 0)), look = o.look ?? lerp(-0.45, -0.75, k), hd = lerp(p * 0.3 - 0.02, look, o.lk ?? 1), br = 0.010 * Math.sin(this.t * 1.45);
    P.trunk(hip, mul(ry(yw * 0.25), rx(p * 0.72), rz(-0.16 * side)), mul(ry(yw * 0.6), rx(p * 0.92), rz(-0.42 * side)), mul(ry(yw), rx(p * 1.03 - br), rz((o.roll ?? 0) - 0.12 * q * k - 0.60 * side)), mul(ry(yw * 0.5), rx(lerp(p, hd, 0.5))), mul(ry(o.head ?? 0), rx(hd)), -0.07 + 0.05 * q + (o.shrug ?? 0));
    for (const sd of [1, -1]) {
      const a = stand(sd), kn = sd > 0 ? V(0.135, 0.141, 0.292) : V(-0.17, ANK, -0.31), l = Math.sin(PI * clamp(k)); a.lerp(kn, k); a.y += 0.05 * l; a.x += sd * 0.02 * l;
      const pit = sd > 0 ? -1.15 * k : -0.12 * l; P.leg(sd, a, V(sd * lerp(0.2, sd > 0 ? 0.05 : 0.42, k), sd > 0 ? 0 : 0.5 * k, -1), mul(footQ(sd), rx(pit)), sd > 0 ? 0.98 * k : 0);
    }
  },
  // Smallest bend that lets the right hand reach a point. Cached: it only depends on where the point is.
  bend(P, k, w, o) {
    const key = [k, w.x, w.y, w.z, this.fp ? 1 : 0, o?.x ?? 0, o?.side ?? 0, o?.sit ?? 0, o?.yaw ?? 0].map((x) => x.toFixed(3)).join(); if ((this.memo ??= new Map()).has(key)) return this.memo.get(key); if (this.memo.size > 200) this.memo.clear();
    const c = P.cold; P.cold = null; const far = (m) => { this.body(P, k, m, o); return P.P[sideBone(1, B.upper)].distanceTo(w); }; let a = 0, b = 1, best = 9; for (let i = 0; i <= 8; i++) { const d = far(i / 8); if (d < 0.492) { b = i / 8; a = Math.max(0, b - 0.125); break; } if (d < best - 0.01) { best = d; a = b = i / 8; } }
    for (let i = 0; i < 7 && b > a; i++) { const m = (a + b) / 2; if (far(m) > 0.492) a = m; else b = m; } P.cold = c; const q = this.fp ? Math.min(b, 0.6) : b; this.memo.set(key, q); return q;
  },
  // Arm that simply hangs, whatever the trunk does; the starting point for every reach.
  hang(P, sd, flex = 0.24) { const f = V(0, -1, 0).applyQuaternion(P.R[B.chest]), p = Math.atan2(-f.z, -f.y); P.armFK(sd, -p * -0.92 + 0.03, 0.2, flex, 0.5); },
  // Turns by way of a relaxed hand in front, so that the rotation never flips.
  reach(P, sd, e, w, q, curl, pole, bow = 0.07) {
    const h = sideBone(sd, B.hand), u = sideBone(sd, B.upper), pl = P.P[u + 1].clone().sub(P.P[u]).normalize().lerp(pole.clone().normalize(), S(0, 0.5, e)), W = P.P[h].clone().lerp(w, e), l = Math.sin(PI * clamp(e)); W.x += sd * bow * l; W.z -= bow * 0.8 * l;
    const md = Pose.hand(sd, V(-0.15 * sd, -0.45, -0.88).normalize(), V(-0.75 * sd, -0.6, 0.1)); P.arm(sd, W, pl, (bow ? P.R[h].clone().slerp(md, e).slerp(md.clone().slerp(q, e), e) : P.R[h].clone().slerp(q, e)), lerp(0.5, curl, e)); P.act[sd] = { e, w: W };
  },
  // Where each hand is while it works on an item. c = 0..1 through the contact; negative while it arrives.
  handle(kind, c, h, k) {
    const x = clamp(c), it = V(0.04, Math.max(h, -0.08), -0.55), dn = lerp(-0.92, 0.30, S(0.0, 1.5, h)), fw = -Math.sqrt(1 - dn * dn), R = { p: it.clone(), q: H(1, [-0.12, dn, fw], [-0.1, fw, -dn]), curl: 0.95, tip: 0.10, gap: 0.03 }, L = { knee: k, e: 0 }; let rock = 0, open = S(0, -0.35, c);
    if (kind === 'wood') { const up = S(0.45, 1, x) * 0.10; for (const [o, sd] of [[R, 1], [L, -1]]) { o.p = V(sd * 0.17, it.y + up, it.z + up * 0.3); o.q = H(sd, [-0.12, -0.5, -0.86], [-0.05, -0.86, 0.5]); o.curl = lerp(0.88, 0.3, open); o.tip = 0.088; o.gap = 0.055; } L.e = 1; L.knee = 0; R.curl = L.curl; rock = -0.02 * up; }
    else if (kind === 'resin') { const s = x * 2, u = s - Math.floor(Math.min(s, 1.999)), d = S(0, 0.72, u), off = Math.sin(PI * S(0.72, 1, u)) * 0.035 * (s < 1 ? 1 : 0), y = s < 1 ? lerp(0.075, -0.075, d) + 0.15 * S(0.72, 1, u) : lerp(0.075, -0.075, d); R.p.add(V(0.02, y, off - 0.02)); R.q = H(1, [-0.30, 0.52 - 0.35 * d * (1 - S(0.72, 1, u)), -0.80], [-0.28, -0.72, -0.60]); R.curl = 0.62; R.tip = 0.125; R.gap = 0.0; L.e = 1; L.knee = 0; L.p = V(-0.13, Math.min(it.y + 0.13, 1.55), -0.575); L.q = H(-1, [-0.10, 0.93, -0.35], [0, -0.1, -1]); L.curl = 0.10; L.tip = 0.06; L.gap = 0.012; }
    else if (kind === 'berries' || kind === 'mushrooms') {
      const n = kind === 'berries' ? 3 : 2, s = Math.min(x * n, n - 1e-3), i = Math.floor(s), u = s - i, O = [[0, 0], [0.055, 0.03], [-0.045, 0.045]], a = O[i], b = O[Math.min(i + 1, n - 1)], m = S(0.45, 0.95, u), last = i === n - 1; const lift = last ? 0.05 * S(0.35, 0.9, u) : 0.055 * Math.sin(PI * S(0.3, 1, u));
      R.p.add(V(lerp(a[0], b[0], m), lift + 0.01, lerp(a[1], b[1], m))); const tw = kind === 'mushrooms' ? 0.55 * Math.sin(PI * S(0, 0.5, u)) : 0; R.q = mul(ry(tw), H(1, [-0.16, dn, fw], [-0.25, fw, -dn])); R.curl = lerp(0.58, 0.74, bump(0, 0.12, 0.6, 0.95, u)) - 0.12 * open; R.tip = 0.135; R.gap = 0.045;
      if (kind === 'berries') { L.e = 1; L.knee = 0; L.p = V(-0.075, Math.max(it.y + 0.03, 0.10), -0.41); L.q = H(-1, [-0.62, -0.12, -0.78], [-0.1, 0.99, -0.1]); L.curl = 0.42; L.tip = 0.08; L.gap = 0; }
    } else if (kind === 'moss') { const u = S(0.15, 1, x); R.p.add(V(0, 0.02 + 0.09 * u, 0.05 + 0.10 * u - 0.06 * S(0, 0.2, x))); R.q = H(1, [-0.15, lerp(-0.42, -0.1, u), -0.9], [lerp(-0.05, -0.95, u), lerp(-0.9, 0.3, u), 0.4]); R.curl = lerp(0.30, 0.85, S(0, 0.25, x)); R.tip = 0.11; R.gap = 0.022; L.e = 1; L.knee = 0; L.p = V(-0.13, it.y + 0.005, -0.50); L.q = H(-1, [-0.25, -0.30, -0.92], [0, -0.95, 0.3]); L.curl = 0.12; L.tip = 0.09; L.gap = 0.016; }
    else { const g = S(0.72, 0.86, x), j = Math.sin(x * PI * 2 / 0.24) * S(0, 0.1, x) * (1 - S(0.62, 0.72, x)); R.p.add(V(0.01 * j, 0.03 + 0.012 * j + 0.10 * g, 0.018 * j + 0.13 * g)); R.q = mul(rz(0.10 * j), H(1, [-0.10, dn, fw], [-0.35, fw, -dn])); R.curl = lerp(1.12, 0.5, open); R.tip = 0.084; R.gap = 0.03; rock = 0.012 * j + 0.05 * g; }
    return { R, L, rock };
  },
  gather(P) {
    const { t = 0, h = 0.4, kind = 'scrap' } = this.a.gather, k = S(0.80, 0.62, h), c = (t - 0.35) / 0.25, G = this.handle(kind, c, h, k), w0 = wristAt(1, G.R.p, G.R.q, G.R.tip, G.R.gap), ref = this.handle(kind, 0, h, k).R, tr = wristAt(1, ref.p, ref.q, ref.tip, ref.gap);
    const q = this.bend(P, k, tr), b = S(0, 0.32, t) * (1 - S(0.62, 0.95, t)), o = { lk: bump(0, 0.18, 0.62, 0.84, t), look: Math.atan2(h - lerp(1.55, 0.85, k), 0.42 + 0.3 * (1 - k)) * 0.72, z: G.rock * b * 2, head: -0.18 * bump(0.72, 0.84, 0.92, 1, t) };
    this.body(P, k * b, q * b, o); P.act = {};
    // right hand: out to the item, then over the shoulder into the pack
    this.hang(P, 1); const e = S(0.08, 0.34, t), g = clamp((t - 0.60) / 0.32), ez = g * g * (3 - 2 * g); let w = w0, hq = G.R.q, curl = G.R.curl;
    if (g > 0) { const A = PACK.map(([u, ...v]) => { const p = onChest(P, V(...v)); return [u, p.x, p.y, p.z]; }); w = V(...kf([[0, w0.x, w0.y, w0.z], ...A], ez)); const C = P.R[B.chest], z = (x) => C.clone().multiply(x); hq = hq.clone().slerp(z(CARRY), S(0, 0.42, ez)).slerp(z(OVER), S(0.42, 0.78, ez)).slerp(z(DROP), S(0.78, 1, ez)); curl = lerp(lerp(curl, 0.8, S(0, 0.4, ez)), 0.35, S(0.94, 1, t)); }
    this.reach(P, 1, e, w, hq, curl, V(0.75, -0.55, 0.45).lerp(V(0.75, 0.35, -0.75), S(0.35, 0.85, ez)), h < 0.5 ? 0.07 : 0.02);
    // left hand: helps, or rests on the raised knee
    const l = G.L; this.hang(P, -1); if (l.e) { let p = l.p, el = S(0.06, 0.33, t) * (1 - S(kind === 'wood' ? 0.74 : 0.60, kind === 'wood' ? 0.90 : 0.80, t)); let lw = wristAt(-1, p, l.q, l.tip, l.gap); if (kind === 'wood' && g > 0) { const mid = w.clone().add(V(-0.30, -0.03, -0.02)); lw = lw.lerp(mid, S(0, 0.3, ez)); } this.reach(P, -1, el, lw, l.q, l.curl, V(-0.8, -0.55, 0.4)); }
    else this.onKnee(P, -1, l.knee * b);
  },
  onKnee(P, sd, e) { const K = P.P[sideBone(sd, B.shin)], T = P.P[sideBone(sd, B.thigh)], f = K.clone().sub(T).normalize().add(V(-sd * 0.25, -0.1, 0)).normalize(), p = K.clone().lerp(T, 0.16).add(V(0, 0.092, 0.01)), q = Pose.hand(sd, f, V(-sd * 0.05, -1, -0.25)); this.reach(P, sd, e, p.addScaledVector(f, -0.055).add(V(0, 0.012, 0)), q, 0.42, V(sd * 0.85, -0.2, 0.5)); },
  // Under water: body level, one hand scoops the ribbon plants and pulls. h counts from the body's origin.
  dredge(P) {
    const { t = 0, h = -0.35 } = this.a.dredge, dip = bump(0, 0.3, 0.6, 0.9, t), pit = -1.24 - 0.22 * dip, QB = rx(pit), QH = rx(-1.34 - 0.06 * dip), y = clamp(h, -0.62, 0.25), a = this.t * 4.2; P.act = {};
    P.trunk(V(0, -0.20 + 0.012 * Math.sin(this.t * 2), 0.32 + (this.fp ? 0.40 * dip : 0)), mul(ry(0.05 * dip), QH), mul(ry(0.12 * dip), rx(pit * 0.97)), mul(ry(0.20 * dip), QB), rx(pit * 0.66), rx(-0.35 - 0.35 * dip), 0.12);
    for (const sd of [1, -1]) { const s = Math.sin(a) * sd, n = V(sd * 0.085, -0.80, 0.05 + 0.10 * s).applyQuaternion(QH).add(P.P[0]); P.leg(sd, n, V(sd * 0.2, 0, -1).applyQuaternion(QH), mul(QH, rx(-1.05 + 0.18 * s)), 0); }
    const c = clamp((t - 0.35) / 0.25), tug = 0.035 * Math.sin(PI * S(0, 0.45, c)) + (this.fp ? 0.10 : 0.24) * S(0.5, 1, c), item = V(0.05, y + 0.05 + tug * 0.45, -0.68 + tug), q0 = H(1, [-0.12, -0.55, -0.82], [-0.45, -0.70, 0.52]), rest = V(0.22, -0.26, -0.48), e = S(0.05, 0.34, t), g = clamp((t - 0.60) / 0.32), ez = g * g * (3 - 2 * g);
    let w = rest.lerp(wristAt(1, item, q0, 0.084, 0.026), e), hq = H(1, [-0.1, -0.05, -1], [-0.2, -1, 0]).slerp(q0, e); if (g > 0) { const A = PACK.map(([u, ...v]) => { const p = onChest(P, V(...v)); return [u, p.x, p.y, p.z]; }), z = (x) => P.R[B.chest].clone().multiply(x); w = V(...kf([[0, w.x, w.y, w.z], ...A], ez)); hq.slerp(z(CARRY), S(0, 0.42, ez)).slerp(z(OVER), S(0.42, 0.78, ez)).slerp(z(DROP), S(0.78, 1, ez)); }
    P.arm(1, w, V(0.9, 0.25, 0.3), hq, lerp(lerp(0.25, 1.2, S(0.33, 0.40, t)), 0.35, S(0.94, 1, t))); P.act[1] = { e: S(0.02, 0.2, t), w };
    const r = this.t * 2.6, lw = V(-(0.40 + 0.09 * Math.sin(r)), -0.24 + 0.02 * Math.cos(2 * r), -0.36 + 0.05 * Math.cos(r)); P.arm(-1, lw, V(-0.9, 0.3, 0.3), Pose.hand(-1, V(-0.5, -0.1, -0.85).normalize(), V(0.35 * Math.cos(r), -1, 0.1)), 0.14); P.act[-1] = { e: 0 };
  },
  work(P) {
    const { t = 0, h = 1.2 } = this.a.work, u = clamp((t - BRUSH[0]) / (BRUSH[1] - BRUSH[0])), ph = u * BRUSH[2] * PI, on = bump(0.02, 0.12, BRUSH[1], 0.665, t), wh = S(0.635, 0.70, t), C = V(0, h, -0.55); P.act = {};
    // angle of the wheel, and of the hands that turn it: grip, turn, let go, reach back
    let hand = 0.55, w = 0, grip = 1; for (let i = 0; i < 2; i++) { const [a, b] = TURNS[i], d = S(a, b, t); w -= 1.25 * d; if (t >= a) hand = 0.55 - 1.25 * d; if (!i && t > b) { const r = S(b, TURNS[1][0], t); hand = -0.70 + 1.25 * r; grip = 1 - Math.sin(PI * r); } } this.wheel = w;
    const sway = 0.02 * Math.cos(ph) * on, eff = Math.max(...TURNS.map(([a, b]) => Math.sin(PI * clamp((t - a) / (b - a))))), q = clamp(0.24 + (1.2 - h) * 0.55, 0.12, 0.8) * S(0, 0.12, t);
    this.body(P, 0, q, { yaw: 0.25 - 0.5 * wh, look: Math.atan2(h - 1.52, 0.55) * 0.75, lk: S(0, 0.1, t), x: sway - 0.012 * eff * hand, y: -0.02 * eff, z: -0.05 * S(0, 0.12, t), roll: -0.10 * eff * hand });
    // right: the brush tip writes arcs around the joint, then both hands go to the wheel
    const th = 0.5 + 1.25 * -Math.cos(ph), tip = C.clone().add(V(0.085 * Math.sin(th), 0.085 * Math.cos(th), 0.015 + 0.03 * (1 - on))), ax = V(-0.55, 0.42 + 0.1 * Math.cos(th), -0.72).normalize(), n = V(-0.62, -0.72, 0.1); n.addScaledVector(ax, -n.dot(ax)).normalize(); const bq = Pose.hand(1, V().crossVectors(n, ax), n), bw = wristAt(1, tip.addScaledVector(ax, -0.16), bq, 0.084, 0.022);
    const pocket = V(0.27, 0.86, -0.05), pk = bump(0.605, 0.645, 0.645, 0.70, t);
    for (const sd of [1, -1]) {
      this.hang(P, sd); const wq = mul(rz(hand), H(sd, [-0.28, 0, -0.96], [-0.96, 0, 0.28])), rim = V(sd * 0.112, 0, 0.045 + 0.05 * (1 - grip)).applyQuaternion(rz(hand)).add(C), ww = wristAt(sd, rim, wq, 0.084, 0.022), wc = lerp(0.55, 1.18, grip);
      if (sd > 0) { const w1 = bw.clone().lerp(ww, wh); w1.lerp(pocket, pk * 0.8); w1.z -= 0.08 * pk; this.reach(P, 1, S(0, 0.10, t), w1, bq.clone().slerp(wq, wh), lerp(1.15, wc, wh), V(0.75, -0.75, 0.25)); }
      else { const jq = H(-1, [-0.62, 0.05, -0.78], [-0.78, 0, 0.62]), jw = wristAt(-1, C.clone().add(V(-0.13, -0.05, 0.02)), jq, 0.08, 0.04), l = S(0.61, 0.69, t); jw.lerp(ww, l); jw.z += 0.04 * Math.sin(PI * l); this.reach(P, -1, S(0, 0.12, t), jw, jq.slerp(wq, l), lerp(0.85, wc, l), V(-0.75, -0.75, 0.25)); }
    }
  },
  stoke(P) {
    const { t = 0, h = 0.4 } = this.a.stoke, [p1, l1, p2, l2] = STOKE, k = S(0, 0.15, t), back = S(0.77, 0.94, t), floor = (i) => V(0.44, 0.075, -0.21 + 0.11 * i), put = (i) => V(0.02 + 0.03 * i, h + 0.075 + 0.085 * i, -0.66 + 0.03 * i), q0 = H(1, [-0.05, -0.55, -0.83], [-0.1, -0.83, 0.55]), q1 = H(1, [-0.12, -0.22, -0.97], [-0.1, -0.97, 0.22]); P.act = {};
    // hand target: floor log, hearth, floor log, hearth
    const K = [[0.12, 0.40, 0.42, -0.26, 0], [p1 - 0.02, ...floor(0).toArray(), 0], [p1 + 0.02, ...floor(0).toArray(), 0], [(p1 + l1) / 2, 0.24, h + 0.24, -0.40, 0.7], [l1 - 0.015, ...put(0).toArray(), 1], [l1 + 0.015, ...put(0).toArray(), 1], [(l1 + p2) / 2, 0.22, h + 0.20, -0.36, 0.5], [p2 - 0.02, ...floor(1).toArray(), 0], [p2 + 0.02, ...floor(1).toArray(), 0], [(p2 + l2) / 2, 0.24, h + 0.26, -0.40, 0.7], [l2 - 0.015, ...put(1).toArray(), 1], [l2 + 0.015, ...put(1).toArray(), 1], [0.80, 0.18, h + 0.20, -0.38, 0.6]];
    const [x, y, z, m] = kf(K, t), hq = q0.clone().slerp(q1, m), w = wristAt(1, V(x, y, z), hq, 0.086, 0.05), A = this.bend(P, 1, wristAt(1, floor(0), q0, 0.086, 0.05), { side: 1, sit: 0.35, yaw: -0.5 }), C = this.bend(P, 1, wristAt(1, put(0), q1, 0.086, 0.05)), dn = Math.max(bump(0.13, p1 - 0.02, p1 + 0.03, 0.31, t), bump(0.45, p2 - 0.02, p2 + 0.03, 0.62, t)), up = Math.max(bump(0.26, l1 - 0.02, l1 + 0.02, 0.49, t), bump(0.58, l2 - 0.02, l2 + 0.02, 0.80, t)), q = clamp(A * dn + C * up + 0.08 * (1 - back));
    this.body(P, k, q, { yaw: lerp(lerp(0.10, 0.42, m), -0.5, dn), side: dn, sit: 0.35 * dn + 0.62 * back, look: lerp(lerp(-0.50, -0.80, dn), -0.22, back), head: -0.75 * dn, lk: S(0, 0.15, t) }); this.hang(P, 1); this.hang(P, -1); this.onKnee(P, -1, S(0.06, 0.18, t));
    const off = S(0.79, 0.93, t), T = P.P[sideBone(1, B.thigh)], N = P.P[sideBone(1, B.shin)], f = N.clone().sub(T).normalize().add(V(-0.35, 0, -0.55)).normalize(), rest = T.clone().lerp(N, 0.55).add(V(0.0, 0.05, -0.10)).addScaledVector(f, -0.07), rq = Pose.hand(1, f, V(-0.1, -0.75, 0.65));
    const held = (t > p1 && t < l1) || (t > p2 && t < l2), near = Math.min(Math.abs(t - p1), Math.abs(t - l1), Math.abs(t - p2), Math.abs(t - l2)); this.reach(P, 1, S(0.03, 0.16, t), w.lerp(rest, off), hq.slerp(rq, off), lerp(held ? 0.92 : lerp(0.92, 0.45, S(0, 0.03, near)), 0.40, off), V(0.85, lerp(-0.35, -0.2, off), 0.45)); P.act[1].e *= 1 - off;
    this.logs = [0, 1].map((i) => { const a = i ? p2 : p1, b = i ? l2 : l1; return t < a ? floor(i).add(V(0, -0.025, 0)) : t < b ? null : put(i).add(V(0, -0.03, 0)); });
  },
  warm(P) {
    const T = this.mt.warm, sh = Math.sin(T * 0.55) + 0.35 * Math.sin(T * 1.27 + 1), cy = (T % 9.5) / 9.5, rub = bump(0.52, 0.60, 0.82, 0.90, cy), s = Math.sin(T * 9.2) * rub, br = Math.sin(T * 1.3); P.act = {};
    this.body(P, 0, 0.17, { yaw: 0, x: 0.026 * sh, look: -0.26 + 0.05 * Math.sin(T * 0.4), head: 0.10 * Math.sin(T * 0.31), roll: 0.025 * sh, shrug: 0.05 });
    for (const sd of [1, -1]) {
      this.hang(P, sd); const o = H(sd, [-0.10, 0.80, -0.58], [-0.12, -0.55, -0.82]), op = V(sd * (0.15 + 0.008 * br), 1.045 + 0.008 * Math.sin(T * 0.9 + sd), -0.42 - 0.01 * br), rq = H(sd, [-0.10, 0.72, -0.68], [-1, -0.06, -0.08]), rp = V(sd * 0.004, 1.09 + 0.024 * s * sd, -0.355 - 0.018 * s * sd);
      const w = wristAt(sd, op, o, 0.085, 0).lerp(wristAt(sd, rp, rq, 0.085, 0.017), rub); this.reach(P, sd, 1, w, o.slerp(rq, rub), lerp(0.16, 0.06, rub), V(sd * 0.75, -0.8, 0.35));
    }
    P.rub = rub; P.s = s;
  },
  drink(P) {
    const { t = 0 } = this.a.drink, m = kf([[0.14, 0], [0.28, 1], [0.41, 1], [0.52, 0], [0.59, 0], [0.70, 1], [0.84, 1], [0.95, 0]], t)[0], sip = Math.max(bump(0.26, 0.33, 0.36, 0.43, t) * 0.8, bump(0.68, 0.76, 0.79, 0.86, t)), g = this.cup ?? { r: 0.042, h: 0.095 }, tilt = 0.12 * m + (g.r > 0.055 ? 0.5 : 0.72) * sip; P.act = {}; P.sip = [m, tilt];
    this.body(P, 0, 0, { yaw: 0, look: lerp(-0.10, 0.02 + 0.20 * sip, m) - 0.10 * bump(0, 0.1, 0.12, 0.25, t), roll: 0, x: 0.012 * Math.sin(this.t * 0.6) }); const R = P.R[B.head], Rm = rx(tilt), mouth = V(0, 0.024, -0.118).applyQuaternion(R).add(P.P[B.head]), low = V(0.02, 1.13, -0.31), c = low.lerp(mouth.sub(V(0, g.h / 2 - 0.004, g.r).applyQuaternion(Rm)), m);
    for (const sd of [1, -1]) { this.hang(P, sd); if (sd > 0 && this.cup) this.level(P, 1, 'cup', ry(0), V(0.215, 0.165, -0.27)); const q = mul(Rm, H(sd, [-0.36, 0.10, -0.93], [-0.93, 0, 0.36])), p = c.clone().add(V(0, sd > 0 ? 0.004 : -0.012, 0).applyQuaternion(Rm)), w = wristAt(sd, p, q, 0.082, 0.012 + (sd > 0 ? g.grip ?? g.r : g.r + 0.004)); this.reach(P, sd, S(0, sd > 0 ? 0.12 : 0.16, t) * (sd > 0 ? 1 : 1 - S(0.93, 1, t)), w, q, sd > 0 ? g.curl ?? 0.75 : curlFor(g.r) * 0.92, V(sd * 0.6, -0.9, 0.12), sd > 0 && this.cup ? 0 : 0.07); }
  },
  // On the back. Composed standing, then laid down: head towards -Z, origin on the mattress under the middle of the body.
  sleep(P) {
    const T = this.mt.sleep, u = (T / 5.6) % 1, b = u < 0.42 ? S(0, 0.42, u) : 1 - S(0.42, 0.92, u); P.act = { 1: { e: 0 }, [-1]: { e: 0 } };
    P.trunk(V(0, 0.95, 0), rx(0.02), rx(0.01 + 0.012 * b), rx(-0.02 + 0.020 * b), mul(ry(0.10), rx(-0.16)), mul(ry(0.26), rx(-0.24)), -0.02 + 0.03 * b);
    for (const sd of [1, -1]) P.leg(sd, V(sd * 0.115, 0.115, sd > 0 ? 0.035 : 0.02), V(sd * 0.55, 0, -1), mul(ry(-sd * 0.42), rx(-0.55)), 0);
    P.arm(1, V(0.095, 1.095, -0.172 - 0.011 * b), V(0.9, -0.35, 0.42), H(1, [-0.93, -0.28, 0.10], [0.10, 0.05, 0.99]), 0.28); P.arm(-1, V(-0.305, 0.925, 0.030), V(-0.85, 0, 0.35), H(-1, [0.05, -1, 0.02], [-0.45, 0.02, 0.90]), 0.42);
    this.after = (p) => { p.move(V(0, 0.118, 0.90), mul(rx(-PI / 2), ry(PI))); p.fromLocal(); };
  },
  cheer(P) {
    const T = this.mt.cheer, c = 2.3, u = (T % c) / c, hop = Math.floor(T / c) % 2 === 0, x = clamp((u - 0.20) / 0.16), y = hop ? 0.055 * 4 * x * (1 - x) : 0, dip = (hop ? 1 : 0.35) * (Math.sin(PI * S(0.04, 0.21, u)) * 0.05 + Math.sin(PI * S(0.35, 0.56, u)) * 0.045), up = S(0, 0.55, T), pump = Math.sin(T * PI * 4 / c); P.act = {};
    P.trunk(V(0.012 * pump, 0.944 + y - dip, 0.01), mul(rx(-0.4 * dip)), mul(ry(0.05), rx(-0.9 * dip + 0.02)), mul(ry(0.10), rx(-0.6 * dip + 0.06), rz(0.05)), mul(rx(0.06)), mul(ry(0.06 * pump), rx(0.13)), 0.02);
    for (const sd of [1, -1]) { const a = stand(sd), k = y > 0 ? S(0, 0.03, y) : 0; a.y += y * 0.92 + 0.012 * k; P.leg(sd, a, V(sd * 0.2, 0, -1), mul(footQ(sd), rx(-0.42 * k)), 0); }
    this.hang(P, 1); this.hang(P, -1, 0.3); const s = P.P[sideBone(1, B.upper)], w = s.clone().add(V(0.13 + 0.030 * pump, 0.475 - 0.02 * Math.abs(pump), -0.10)); this.reach(P, 1, up, w, mul(rz(-0.16 * pump), H(1, [0.10, 0.98, -0.12], [-0.25, -0.12, -0.96])), 0.30, V(0.9, -0.2, -0.25), 0.16);
    const l = P.P[sideBone(-1, B.upper)].clone().add(V(-0.05, -0.27 + 0.03 * pump, -0.27)); this.reach(P, -1, up * 0.9, l, H(-1, [-0.35, 0.65, -0.65], [-0.93, 0, 0.35]), 1.15, V(-0.7, -0.8, 0.4)); P.pump = pump;
    if (hop && x > 0 && x < 1) this.hopped = true; else if (this.hopped) { this.hopped = false; if (x >= 1) this.emit('step', { side: 'both', soft: true }); }
  },
});
export { wristAt, H as handOf, bump };
