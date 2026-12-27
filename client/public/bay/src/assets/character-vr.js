// The body of somebody who wears a headset: the avatar's own arms follow the real hands, below them hang chest and legs without a head.
// Everything is solved in the space of the figure divided by H (how tall the player is against the avatar), so arms and legs have the player's length.
// Space of a hand as WebXR gives it (grip): -Z = towards the thumb, -Y = where the stretched fingers point, +X (right) or -X (left) = back of the hand.
import * as THREE from '../../lib/three.module.min.js';
import { LIMB, B, sideBone, basis } from './character-rig.js'; import { V, Q, clamp, smooth, side, T } from './character-bip.js';
const X = V(1, 0, 0), Y = V(0, 1, 0), A = V(0, 0, -1), I = Q(), PI = Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// How the hand sits on the controller, in degrees; change these when hands look bent in a real headset. The handle does not run square through a fist.
export const TILT = {
  up: 30, // the hand is raised against the handle: more = knuckles higher, closer to where the controller points
  roll: 0, // turned about the forearm: more = palms further down
  turn: 0, // bent at the wrist: more = fingers further inwards
};
const Q0 = { 1: Q(), [-1]: Q() }; // our hand at rest (it hangs 40 degrees outwards), seen from the grip
export function fitHands(o = {}) { Object.assign(TILT, o); for (const s of [1, -1]) Q0[s].setFromAxisAngle(V(1, 0, 0), TILT.up * PI / 180).multiply(Q().setFromAxisAngle(V(0, 1, 0), s * TILT.roll * PI / 180)).multiply(Q().setFromAxisAngle(V(0, 0, 1), s * (TILT.turn - 40) * PI / 180)); }
fitHands();
const FEET = new Set(['move', 'jump', 'gather', 'work', 'stoke', 'warm', 'drink', 'cheer', 'greet', 'talk', 'clap', 'point', 'dig', 'lift', 'sketch']), SEAT = new Set(['paddle', 'sit', 'helm', 'crew', 'ride', 'sitbench']), PALM = [0.082, 0.028], TRUNK = [0, 1, 2, 3, 4, side(1, 0), side(-1, 0)], LEGS = [1, -1].flatMap((s) => [19, 20, 21, 22].map((k) => side(s, k))), PARTS = [...TRUNK, ...LEGS];
const a = V(), b = V(), c = V(), d = V(), e = V(), f = V(), g = V(), h = V(), q = Q(), r = Q(), t = Q(), u = Q(), m4 = new THREE.Matrix4();
// rotation with x along d and z along n (as frame() in character-rig.js, without new objects)
const turn = (o, x, n) => { a.copy(x).normalize(); b.copy(n).addScaledVector(a, -n.dot(a)).normalize(); c.crossVectors(b, a); return o.setFromRotationMatrix(m4.makeBasis(a, c, b)); };
export class VRBody {
  constructor({ M, cap, object, vBones }) {
    const bip = cap.bip, S = (s) => ({ s, k: 0, on: false, w: V(), q: Q(), W: V(), H: Q(), pos: V(), aim: null, grip: 0, index: 0, point: false, free: false, tw: 0, snap: 0, hold: null, sp: V(), sq: Q(), pull: V(), cg: 0.3, ci: 0.3, gone: 0 });
    Object.assign(this, { M, cap, bip, object, vBones, H: 1, by: 0, hy: null, dt: 0, V: Object.create(bip), h: { 1: S(1), [-1]: S(-1) }, std: null, inv: new THREE.Matrix4(), oq: Q(), qi: Q(), show: false, seen: false, hp: V(), hq: Q(), eye: V(), eq: Q(), nk: V(), sh: Q(), lean: Q(), anchors: new Map(), pad: { on: 0, held: 0, top: 0, p: V(), q: Q(), rel: V(), relq: Q(), state: null, last: null }, beam: { p: V(), d: V(0, 0, -1), ok: false } });
    this.V.R = bip.R.map((x) => x.clone()); this.V.P = bip.P.map((x) => x.clone()); this.ft = { 1: V(), [-1]: V() }; const E = bip.rp[T.eyeR].clone().add(bip.rp[T.eyeL]).multiplyScalar(0.5); this.eyeY = E.y; this.e2h = bip.rp[5].clone().sub(E); this.h2n = bip.rp[4].clone().sub(bip.rp[5]); this.n2s = { 1: bip.rp[side(1, 1)].clone().sub(bip.rp[4]), [-1]: bip.rp[side(-1, 1)].clone().sub(bip.rp[4]) };
  }
  tick(dt) { this.dt += dt; if (this.M.key(this.M.s.mode) === 'move' && this.M.w.move > 0.97) { const S = (this.std ??= { R: this.V.R.map(() => Q()), P: this.V.P.map(() => V()) }); for (const i of PARTS) { S.R[i].copy(this.bip.R[i]); S.P[i].copy(this.bip.P[i]); } } }
  // world -> figure
  at(o, p) { return o.set(p.x, p.y, p.z).applyMatrix4(this.inv).multiplyScalar(1 / this.H); }
  // figure -> world
  world(o, p) { return o.copy(p).multiplyScalar(this.H).applyMatrix4(this.object.matrixWorld); }
  solve({ head, hands = [] }) {
    const O = this.object, dt = Math.min(this.dt, 0.1), mode = this.M.key(this.M.s.mode), foot = FEET.has(mode), seat = SEAT.has(mode), fresh = this.hy === null; this.dt = 0; this.seen = true; this.hp.set(head.pos.x, head.pos.y, head.pos.z); this.hq.set(head.quat.x, head.quat.y, head.quat.z, head.quat.w); O.updateWorldMatrix(true, false); this.inv.copy(O.matrixWorld).invert(); O.matrixWorld.decompose(a, this.oq, b); this.qi.copy(this.oq).invert(); g.set(0, 0, -1).applyQuaternion(this.oq); const oy = Math.atan2(-g.x, -g.z);
    // how tall: standing upright shows it; somebody who crouches does not shrink
    if (foot) { a.set(head.pos.x, head.pos.y, head.pos.z).applyMatrix4(this.inv); const want = clamp(a.y / this.eyeY, 0.84, 1.14); if (fresh) this.H = want; else if (want > this.H) this.H = damp(this.H, want, 1.5, dt); else if (want > this.H - 0.06) this.H = damp(this.H, want, 0.05, dt); }
    this.at(this.eye, head.pos); this.eq.copy(this.qi).multiply(q.set(head.quat.x, head.quat.y, head.quat.z, head.quat.w)).normalize();
    // where the body faces: it follows the head late, so that one can look over the shoulder; on a seat it stays
    g.set(0, 0, -1).applyQuaternion(q); h.set(0, 1, 0).applyQuaternion(q); const hw = Math.atan2(-(g.x - h.x * g.y), -(g.z - h.z * g.y)); if (fresh) this.by = hw; else { const j = wrap(hw - this.hy); if (Math.abs(j) > 0.3) this.by += j; } this.hy = hw;
    if (seat) this.by = damp(0, wrap(oy - this.by), fresh ? 99 : 6, dt) + this.by; else { let w = hw; const R = this.h; if (R[1].on && R[-1].on) { a.copy(R[1].pos).add(R[-1].pos).multiplyScalar(0.5).sub(b.set(head.pos.x, head.pos.y, head.pos.z)); if (Math.hypot(a.x, a.z) > 0.15) w = hw + clamp(wrap(Math.atan2(-a.x, -a.z) - hw), -0.8, 0.8) * 0.35; } const o = wrap(w - this.by), go = this.M.v > 0.3 ? 0.08 : 0.5; if (Math.abs(o) > go || this.turning) { this.turning = Math.abs(o) > 0.12; this.by += o * (1 - Math.exp(-5 * dt)); } }
    const yaw = wrap(this.by - oy), hv = wrap(hw - oy); this.sh.setFromAxisAngle(Y, yaw + clamp(wrap(hv - yaw), -1, 1) * (seat ? 0.45 : 0.25));
    this.nk.copy(this.e2h).applyQuaternion(this.eq).add(this.eye); this.nk.add(a.copy(this.h2n).applyQuaternion(q.copy(this.sh).slerp(this.eq, 0.4))); { const k = smooth(0.35, 1.05, -Math.asin(clamp(a.copy(A).applyQuaternion(this.eq).y, -1, 1))); this.nk.add(a.set(0, -0.035 * k, 0.025 + 0.065 * k).applyQuaternion(this.sh)); } /* who looks down does not want to look into the own collar */
    this.torso(mode, foot, seat, yaw); hands.forEach((p, i) => this.read(this.h[i ? 1 : -1], p, dt)); this.snaps(mode, dt); if (mode === 'paddle' || mode === 'board') this.shaft(mode, dt); else { this.pad.on = 0; this.pad.held = 0; this.pad.last = null; } for (const s of [1, -1]) this.arm(this.h[s], dt);
    const v = this.cap.body.view, W = v.sk; this.V.write(W.boneMatrices); W.boneTexture.needsUpdate = true; v.mesh.scale.setScalar(this.H); this.cap.body.own.scale.setScalar(this.H); this.gap();
  }
  // Chest and legs. The neck is where the headset says, the feet are where the captured walk puts them, hips and knees do the rest.
  torso(mode, foot, seat, yaw) {
    const { V: U, bip, nk } = this, S = mode === 'move' ? bip : foot ? this.std : bip; this.show = false; const { R, P } = U; if (!S || !(foot || seat)) { for (const i of TRUNK) { R[i].copy(this.sh).multiply(bip.rq[i]); P[i].copy(bip.rp[i]).sub(bip.rp[4]).applyQuaternion(this.sh).add(nk); } return; } q.setFromAxisAngle(Y, yaw); for (const i of PARTS) { R[i].copy(S.R[i]).premultiply(q); P[i].copy(S.P[i]).applyQuaternion(q); }
    a.set(nk.x - P[4].x, 0, nk.z - P[4].z); const off = a.length(); if (foot && off > 0.28) { a.multiplyScalar(1 - 0.28 / off); for (const i of PARTS) P[i].add(a); } for (const s of [1, -1]) this.ft[s].copy(P[side(s, 21)]);
    if (foot) { P[0].x += 0.45 * (nk.x - P[4].x); P[0].z += 0.45 * (nk.z - P[4].z); } b.copy(S.P[4]).sub(S.P[0]).applyQuaternion(q); const L = b.length(); c.set(nk.x - P[0].x, 0, nk.z - P[0].z); const gap = Math.min(c.length(), 0.9 * L); if (gap > 1e-4) c.setLength(gap); c.y = Math.sqrt(L * L - gap * gap); r.setFromUnitVectors(b.normalize(), d.copy(c).normalize()); const bend = 2 * Math.acos(clamp(Math.abs(r.w), 0, 1));
    this.lean.copy(r); t.copy(I).slerp(r, 0.35); R[0].premultiply(t); R[1].premultiply(t); R[2].premultiply(t.copy(I).slerp(r, 0.7)); R[3].premultiply(r); R[4].premultiply(r); R[side(1, 0)].premultiply(r); R[side(-1, 0)].premultiply(r); for (const i of [1, 2, 3, 4]) U.place(i); R[5].copy(R[4]); P[5].copy(P[4]);
    a.copy(nk).sub(P[4]); const want = a.length(); if (seat) a.clampLength(0, 0.17); else { a.y = Math.max(a.y, 0.28 - P[0].y); a.clampLength(0, 0.7); } const miss = want - a.length(); for (const i of [0, 1, 2, 3, 4, 5]) P[i].add(a); U.place(side(1, 0)); U.place(side(-1, 0)); this.show = miss < 0.2 && bend < 1.0;
    for (const s of [1, -1]) { const l = side(s, 19); U.place(l); e.copy(R[l + 2]); t.copy(R[l + 2]); u.copy(R[l + 3]); U.place(l + 1); U.place(l + 2); U.reach(l, this.ft[s], bip.len[s][2], bip.len[s][3]); R[l + 2].copy(t); R[l + 3].copy(u); U.place(l + 3); }
  }
  // One hand as the headset reports it.
  read(o, p, dt) {
    o.on = !!p && p.seen !== false && !!p.pos; o.k = clamp(o.k + (o.on ? dt : -dt) * 5); if (o.on) { o.pos.set(p.pos.x, p.pos.y, p.pos.z); o.H.copy(this.qi).multiply(q.set(p.quat.x, p.quat.y, p.quat.z, p.quat.w)).normalize(); o.gq = (o.gq ??= Q()).copy(o.H); o.H.multiply(Q0[o.s]); this.at(o.W, p.pos); this.wrist(o.W, o.H, o.s); o.aim = p.aim ? (o.aq ??= Q()).copy(this.qi).multiply(q.set(p.aim.x, p.aim.y, p.aim.z, p.aim.w)).normalize() : null; o.free = !!p.free; }
    const grip = o.on ? clamp(p.grip ?? 0) : 0.05, trig = o.on ? clamp(p.trigger ?? 0) : 0.05; o.grip = grip; o.point = o.on && !!p.point && grip > 0.3; const full = o.item ?? (o.hold ? 1.15 : null); o.cg = damp(o.cg, full ?? 0.22 + 1.1 * grip, 22, dt); o.ci = damp(o.ci, full ?? (o.point ? 0.02 : 0.20 + 1.0 * Math.max(trig, grip * 0.55)), 22, dt);
  }
  // palm point -> wrist of our figure
  wrist(p, H, s) { return p.addScaledVector(a.copy(LIMB[s].f).applyQuaternion(H), -PALM[0]).addScaledVector(a.copy(LIMB[s].n).applyQuaternion(H), -PALM[1]); }
  palm(o, p, H, s) { return o.copy(p).addScaledVector(a.copy(LIMB[s].f).applyQuaternion(H), PALM[0]).addScaledVector(a.copy(LIMB[s].n).applyQuaternion(H), PALM[1]); }
  // Hands that take hold of something: the grips of the bicycle always, tiller, sheet and what the game adds when a hand closes near it.
  snaps(mode, dt) {
    const M = this.M, o = M.out; for (const s of [1, -1]) {
      const n = this.h[s]; let want = 0; if (mode === 'ride' && M.w.ride > 0.6 && !n.free) { const i = sideBone(s, B.hand); n.sp.copy(o.P[i]).multiplyScalar(1 / this.H); n.sq.copy(o.R[i]); n.hold = 'grip'; want = 1; }
      else { if (n.hold === 'grip') n.hold = null; const list = this.points(mode); if (n.hold && (!n.on || n.grip < 0.35 || !list.has(n.hold))) n.hold = null; this.palm(f, n.W, n.H, s); if (!n.hold && n.on && n.grip > 0.55 && !n.shut) { let bd = 9; for (const [k, p] of list) { const D = k.startsWith('sheet') ? this.near(f) : p.p.distanceTo(f); if (D < (p.r ?? 0.17) && D < bd) { bd = D; n.hold = k; } } } n.shut = n.grip > 0.45; if (n.hold) { const p = list.get(n.hold); const line = n.hold.startsWith('sheet'); n.pull.copy(f).sub(p.p).multiplyScalar(this.H); if (n.pull.length() > (line ? 1.2 : 0.5)) n.hold = null; else if (!line) { n.sq.copy(n.H); n.sp.copy(p.p); this.wrist(n.sp, n.H, s); want = 1; } } }
      n.snap = clamp(n.snap + (want - n.snap) * (1 - Math.exp(-22 * dt)));
    }
  }
  points(mode) {
    const L = (this.list ??= new Map()), P = (this.pool ??= {}), put = (k, x, y, z, rad) => { const p = (P[k] ??= { p: V() }); p.p.set(x, y, z).multiplyScalar(1 / this.H); p.r = rad; L.set(k, p); }; L.clear(); if (mode === 'helm' && this.M.tiller) put('tiller', this.M.tiller.x, this.M.tiller.y, this.M.tiller.z, 0.24);
    const R = this.M.rope; if (R) for (let i = 0; i < R.h.length; i++) { this.lay(i, h); put('sheet' + (i || ''), h.x, h.y, h.z, 0.42); } /* a line can be taken anywhere along its way */ for (const [k, v] of this.anchors) { const p = (P[k] ??= { p: V() }); this.at(p.p, v.pos ?? v); p.r = v.r ?? 0.17; L.set(k, p); } return L;
  }
  // Where a line can be taken (figure space, metres): on its way from the block to its end. line(): the same, or the hand that holds it.
  lay(i, o) { const R = this.M.rope; o.copy(R.a).lerp(R.end, 0.42 + 0.26 * i); o.y -= R.sag; return o; }
  near(p) { const R = this.M.rope; d.copy(R.end).sub(R.a); g.copy(p).multiplyScalar(this.H).sub(R.a); return g.addScaledVector(d, -clamp(g.dot(d) / (d.lengthSq() || 1))).length(); }
  line(i, o) { const k = 'sheet' + (i || ''); for (const s of [1, -1]) { const n = this.h[s]; if (n.hold === k && n.out) return this.palm(o, n.out, n.q, s).multiplyScalar(this.H); } return this.lay(i, o); }
  // Paddle between the hands. The upper hand holds the top, the shaft runs through the lower one.
  shaft(mode, dt) {
    const p = this.pad, G = this.h, rest = this.M.pad, ok = mode === 'paddle'; const near = (n) => { this.palm(f, n.W, n.H, n.s); g.copy(f).sub(p.p); d.set(0, -1, 0).applyQuaternion(p.q); const l = clamp(g.dot(d), 0, 0.95); return g.addScaledVector(d, -l).length(); };
    if (!p.on) { p.p.copy(rest.grip).multiplyScalar(1 / this.H); p.q.copy(rest.q); p.on = 1; } let n = 0; for (const s of [1, -1]) { const x = G[s]; x.pad = ok && x.on && !x.hold && x.grip > 0.4 && (x.pad || near(x) < 0.6); if (x.pad) n++; } const was = p.held; p.held = n;
    if (n === 2) {
      const R = this.palm(e, G[1].W, G[1].H, 1).clone(), L = this.palm(f, G[-1].W, G[-1].H, -1).clone(), dy = R.y - L.y; if (was !== 2 || Math.abs(dy) > 0.07) p.top = dy > 0 ? 1 : -1; const top = p.top > 0 ? R : L, low = p.top > 0 ? L : R; d.copy(low).sub(top); if (d.length() < 0.12) d.set(0, -1, 0).applyQuaternion(p.q); else d.normalize(); const up = d.clone().negate(); g.copy(A).applyQuaternion(G[p.top].H); g.addScaledVector(up, -g.dot(up)); h.set(1, 0, 0).applyQuaternion(p.q); if (g.lengthSq() < 0.05) g.copy(h).addScaledVector(up, -h.dot(up)); g.normalize(); if (was && g.dot(h) < 0) g.negate(); q.setFromRotationMatrix(m4.makeBasis(g, up, c.crossVectors(g, up))); const k = was === 2 ? 1 - Math.exp(-40 * dt) : 1 - Math.exp(-14 * dt); p.q.slerp(q, k); p.p.lerp(top.addScaledVector(d, -0.02), was === 2 ? 1 : k);
    } else if (n === 1) { const x = G[1].pad ? G[1] : G[-1]; this.palm(f, x.W, x.H, x.s); if (was !== 1 || p.by !== x.s) { p.by = x.s; q.copy(x.H).invert(); p.rel.copy(p.p).sub(f).applyQuaternion(q); p.relq.copy(q).multiply(p.q); p.rel.clampLength(0, 0.9); } p.p.copy(p.rel).applyQuaternion(x.H).add(f); p.q.copy(x.H).multiply(p.relq); }
    else { const k = 1 - Math.exp(-6 * dt); p.p.lerp(a.copy(rest.grip).multiplyScalar(1 / this.H), k); p.q.slerp(rest.q, k); }
    const S = (p.state ??= { held: 0, top: 0, grip: V(), blade: V(), normal: V(), velocity: V(), side: 1 }); S.held = n; S.top = n === 2 ? (p.top > 0 ? 'right' : 'left') : ''; this.world(S.grip, p.p); this.world(S.blade, a.set(0, -1.16 / this.H, 0).applyQuaternion(p.q).add(p.p)); S.normal.set(0, 0, 1).applyQuaternion(p.q).applyQuaternion(this.oq); a.copy(S.blade).applyMatrix4(this.inv); S.side = a.x > 0 ? 1 : -1; if (p.last && dt > 0) S.velocity.copy(a).sub(p.last).multiplyScalar(1 / dt).applyQuaternion(this.oq); else S.velocity.set(0, 0, 0); (p.last ??= V()).copy(a);
  }
  // Shoulder, elbow, twist, fingers.
  arm(n, dt) {
    const { V: U, bip } = this, s = n.s, { R, P } = U, i = side(s, 0), M = LIMB[s], [l1, l2] = bip.len[s], S = n.S ??= V(), w = n.w, H = n.q; S.copy(this.n2s[s]).applyQuaternion(this.sh); if (this.show) S.applyQuaternion(t.copy(I).slerp(this.lean, 0.7)); S.add(this.nk);
    // the wanted wrist: real, hanging at the side, or on what it holds
    if (n.k < 1) { h.set(s * 0.07, -(l1 + l2) * 0.965, -0.05).applyQuaternion(this.sh).add(S); turn(q, d.set(0, -1, -0.12).applyQuaternion(this.sh), e.set(-s, 0, 0.1).applyQuaternion(this.sh)).multiply(M.hand); h.add(a.copy(bip.palm[s]).applyQuaternion(q)); const k = smooth(0, 1, n.k); w.copy(h).lerp(n.W, k); H.copy(q).slerp(n.H, k); } else { w.copy(n.W); H.copy(n.H); }
    if (n.snap > 0.001) { const k = smooth(0, 1, n.snap); w.lerp(n.sp, k); H.slerp(n.sq, k); } const B0 = this.vBones[sideBone(s, B.hand)]; B0.position.copy(w).multiplyScalar(this.H); B0.quaternion.copy(H); n.out = w; const W = f.copy(w).sub(a.copy(bip.palm[s]).applyQuaternion(H));
    // out of reach the shoulder comes along (that is what shoulders do); far out the arm is left out and the hand stays where it really is
    d.copy(W).sub(S); let D = d.length(); d.multiplyScalar(1 / (D || 1)); const mx = (l1 + l2) * 0.996, over = D - mx; if (over > 0) { S.addScaledVector(d, Math.min(over, 0.16)); D = mx; } n.far = over > (n.far ? 0.17 : 0.24); n.gone = clamp(n.gone + (n.far ? dt : -dt) * 7); const slip = Math.max(0, over - 0.16); D = Math.max(D, Math.abs(l1 - l2) + 0.05);
    // elbow: down and a little out; behind the body when the arm hangs, to the side when it is raised; the hand has a say
    const dn = smooth(0.55, 0.97, -d.y), up = smooth(0.45, 0.97, d.y); e.set(s * (0.42 + 0.7 * up), -1 + dn + 0.8 * up, 0.12 + 0.95 * dn - 0.1 * up).applyQuaternion(this.sh); g.copy(M.f).applyQuaternion(H).multiplyScalar(-l2).add(W).sub(S); g.addScaledVector(d, -g.dot(d)); e.normalize().addScaledVector(g, 1.6); e.addScaledVector(d, -e.dot(d)); if (e.lengthSq() < 1e-4) e.set(0, 0, 1).addScaledVector(d, -d.z); e.normalize();
    const p = (l1 * l1 + D * D - l2 * l2) / (2 * D), k = Math.sqrt(Math.max(0, l1 * l1 - p * p)); g.crossVectors(d, e).negate(); P[i + 1].copy(S); h.copy(d).multiplyScalar(p).addScaledVector(e, k); P[i + 2].copy(S).add(h).addScaledVector(d, slip); turn(q, h, g).multiply(M.up); R[i + 1].copy(q).multiply(bip.K[sideBone(s, B.upper)]); h.copy(d).multiplyScalar(D + slip).add(S).sub(P[i + 2]); turn(r, h, g).multiply(M.fo);
    // the turn of the wrist runs along the forearm: a third at the elbow, nearly all at the wrist
    q.copy(r).invert().multiply(H); let tw = 2 * Math.atan2(q.x * M.f.x + q.y * M.f.y + q.z * M.f.z, q.w); tw = n.tw + wrap(tw - n.tw); if (Math.abs(tw) > 3.6) tw = wrap(tw); n.tw = tw; const z = clamp(tw, -2.6, 2.6); R[i + 2].copy(r).multiply(q.setFromAxisAngle(M.f, z * 0.3)).multiply(bip.K[sideBone(s, B.fore)]); bip.twist(s, t.copy(r).multiply(q.setFromAxisAngle(M.f, z * 0.88)).multiply(bip.K[sideBone(s, B.fore)]), P[i + 2], R, P);
    R[i + 3].copy(H).multiply(bip.K[sideBone(s, B.hand)]); P[i + 3].copy(W); U.curlTo(s, n.ci, n.cg, n.item != null || n.hold ? n.cg : n.point ? 0.9 : 0.25 + 0.9 * n.grip, R, P);
  }
  // An arm that is too short is left out from the elbow on, up to the sleeve and down to the wrist.
  gap() { const u = this.cap.body.U.uArm.value, X = (s, k) => Math.abs(this.bip.rp[side(s, k)].x); for (const s of [1, -1]) { const g = this.h[s].gone, e = X(s, 2), a = g > 0 ? e + (X(s, 1) - e) * 0.45 * g : 0, b = g > 0 ? e + (X(s, 3) - e) * 0.86 * g : 0; if (s > 0) { u.z = a; u.w = b; } else { u.x = a; u.y = b; } } }
  // Where a torch in hand s shines: along the controller's pointing ray, or, unknown, between thumb and fingers. World space.
  ray(s, dir) { const n = this.h[s]; if (n.aim && n.k > 0.5) dir.copy(A).applyQuaternion(n.aim); else dir.copy(A).multiplyScalar(0.77).addScaledVector(LIMB[s].f, 0.64).applyQuaternion(n.q); return dir; }
}
void X; void basis;
