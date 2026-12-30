// Riding a bicycle: feet on the pedals, hands on the grips, one foot down when it stands, and the leg over the saddle when getting on or off.
// Taught to every Motion, whatever the person wears. State: ride = { crank, steer, on, stop, rush, pedal, tilt } from src/bike.js,
// fit = where another bicycle than ours has its saddle, bars and pedals, and how far one leans forward on it (js/bay/ownBikes.js). Origin = ground between the wheels.
import * as THREE from '../../lib/three.module.min.js';
import { clamp, lerp, smoothstep as S } from '../core/noise.js';
import { wristAt, handOf as H } from './character-acts.js';
import { Pose, V, Q, rx, ry, rz, mul, B, sideBone, Motion } from './character-rig.js';
import { BIKE, AXIS } from '../bike-model.js';
const TOURING = { ...BIKE, axis: AXIS, lean: 0.30, hold: { f: [-0.10, -0.32, -0.94], n: [0, -0.94, 0.32], up: 0.012 } };
const ANK = 0.095, HEADSET = new THREE.Vector3(), sq = Q(), PI = Math.PI;
const Ride = {
  ride(P) {
    const s = this.s.ride || { crank: 1.57, steer: 0, on: 1, stop: 1, rush: 0, pedal: 0, tilt: 0 }, BIKE = s.fit ?? TOURING, on = clamp(s.on), seat = S(0.42, 0.92, on), T = this.t, br = 0.010 * Math.sin(T * (1.5 + 2.5 * s.rush)), c = s.crank, work = s.pedal, look = this.turn, r = s.rush * work; P.act = {};
    // on foot beside it, then over the saddle; pressing hard the hips rock a little and the back goes down
    const side = 1 - S(0.15, 0.80, on), hop = Math.sin(PI * S(0.2, 0.9, on)) * 0.05, hip = V(-0.40 * side + 0.012 * r * Math.sin(c) - 0.03 * s.stop * seat, lerp(0.945, BIKE.saddle[1] + 0.098, seat) + hop - 0.03 * s.stop * seat, lerp(-0.02, BIKE.saddle[2] - 0.015, seat) - 0.02 * r);
    const pit = lerp(-0.05, -BIKE.lean - 0.24 * s.rush * TOURING.lean / BIKE.lean + 0.07 * s.stop, S(0.1, 0.9, on)), sway = 0.035 * r * Math.sin(c), up = -s.tilt * 0.55 * seat, hd = lerp(-0.02, 0.05, on) + 0.10 * s.rush, yw = 0.10 * look;
    P.trunk(hip, mul(ry(-0.10 * side), rx(pit * 0.62), rz(sway)), mul(ry(-0.06 * side + yw * 0.3), rx(pit * 0.9), rz(up * 0.4)), mul(ry(yw * 0.6), rx(pit - br), rz(up * 0.7 - sway)), mul(ry(yw), rx(pit * 0.35), rz(up)), mul(ry(yw * 1.8), rx(hd), rz(up)), -0.03 + br + 0.03 * s.rush);
    // hands: the grips turn with the bars
    sq.setFromAxisAngle(BIKE.axis, s.steer); HEADSET.fromArray(BIKE.h0); const { f, n, up: rise } = BIKE.hold; for (const q of [1, -1]) { const g = V(q * BIKE.grip[0], BIKE.grip[1] + rise, BIKE.grip[2]).sub(HEADSET).applyQuaternion(sq).add(HEADSET), hq = mul(sq.clone(), H(q, [q * f[0], f[1], f[2]], [q * n[0], n[1], n[2]])), w = wristAt(q, g, hq, 0.078, 0.028); P.arm(q, w, V(q * (0.75 + 0.2 * s.rush), -0.62, 0.35), hq, 1.12); P.act[q] = { e: 1, w: w.clone() }; }
    // feet: pedals, the ground, and the way over the carrier
    for (const q of [1, -1]) {
      const a = c + (q > 0 ? 0 : PI), py = BIKE.bb[1] + Math.cos(a) * BIKE.crank, pz = BIKE.bb[2] - Math.sin(a) * BIKE.crank, tip = -0.10 + 0.20 * Math.sin(a) * work - 0.16 * Math.cos(a) * work, fq = rx(-tip), pedal = V(q * (BIKE.pedal + 0.004), py + 0.012, pz - 0.015).add(V(0, ANK, 0.095).applyQuaternion(fq)); let A = pedal, R = fq, pole = V(q * 0.10, 0.5, -1);
      if (q < 0) { const t = Math.max(1 - S(0.60, 0.98, on), s.stop * S(0.8, 1, on)), gx = lerp(-0.36, -0.30, seat), G = V(gx, ANK - gx * -s.tilt * 0.9, lerp(0.03, 0.02, seat)); A = pedal.clone().lerp(G, t); A.y += 0.06 * Math.sin(PI * t); R = fq.clone().slerp(mul(rz(-s.tilt), ry(0.12)), t); }
      else { const t = S(0.08, 0.86, on), G = V(-0.26, ANK, 0.06), M = V(0.02, 1.02, 0.80), k = 1 - t; if (t < 0.999) { A = G.multiplyScalar(k * k).addScaledVector(M, 2 * k * t * 1.15).addScaledVector(pedal, t * t); const l = A.clone().sub(P.P[sideBone(1, 7)]), mx = 0.835; if (l.length() > mx) A.copy(P.P[sideBone(1, 7)]).addScaledVector(l, mx / l.length()); const h = Math.sin(PI * t); R = mul(ry(-0.5 * h), rx(-0.75 * h)).slerp(fq, S(0.7, 1, t)); pole = V(lerp(0.1, 0.9, h), 0.5, -1 + 0.6 * h); } }
      P.leg(q, A, pole, R, q < 0 && s.stop < 0.5 || q > 0 ? 0.05 : 0);
    }
  },
};
export function teachRide(M) {
  M.acts = [...M.acts, 'ride']; M.w.ride = 0; M.poses.ride = new Pose(); M.fr.ride = { p: V(), q: Q() }; M.a.ride = {}; M.mt.ride = 0; const shows = M.shows; Object.assign(M, Ride, { shows(m) { return m === 'ride' ? false : shows.call(this, m); } }); void Motion; void B;
}
export const RIDE_VIEW = { ride(P) { this.work_(P, 'ride', 'sit'); } };
