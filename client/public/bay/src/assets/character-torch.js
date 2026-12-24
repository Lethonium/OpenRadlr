// The arm that carries a torch: forearm forward at the height of the waist, turning with the look. Laid over standing, walking, running and jumping. State: torch = { k, yaw, pitch } or null.
import { clamp, smoothstep as S } from '../core/noise.js'; import { Pose, V, Q, rx, ry, mul, B, sideBone } from './character-rig.js';
const aim = (yaw, pitch) => mul(ry(yaw), rx(pitch));
// The torch is square to the hand; so the thumb's side points along the beam and the fingers close underneath.
const hand = (q) => { const a = V(0, 0, -1).applyQuaternion(q), f = V(-0.45, -0.89, 0).normalize().applyQuaternion(q); return { f, n: V().crossVectors(a, f), a }; };
const OVER = ['move', 'jump', 'sit'];
export function teachTorch(M) {
  for (const m of OVER) { const base = M[m]; M[m] = function (P, ...x) { base.call(this, P, ...x); const t = this.s.torch; if (!t) return; const k = S(0, 1, t.k), run = m === 'move' ? S(2.4, 4, this.v) : 0, bob = 0.012 * Math.sin(this.phase * 12.566) * Math.min(1, this.v), yaw = t.yaw, pit = clamp(t.pitch, -0.8, 0.7), sh = P.P[sideBone(1, B.upper)], q = aim(yaw, pit), H = hand(q);
    const w = sh.clone().add(V(0.02 + 0.03 * run, -0.33 + 0.05 * run + bob + 0.16 * pit, -0.27).applyQuaternion(ry(yaw * 0.7))), hq = Pose.hand(1, H.f.clone(), H.n.clone()), u = [1, 2, 3, 4, 5, 6].map((i) => sideBone(1, i)), R = u.map((i) => P.R[i].clone()); P.arm(1, w, V(0.45, -0.9, 0.55), hq, 1.15); u.forEach((i, j) => { P.R[i].copy(R[j].slerp(P.R[i], k)); }); for (const i of u.slice(1)) P.place(i); }; }
}
// First person: the torch sits low on the right and points where one looks.
export function teachView(va) { for (const m of OVER) { const base = va[m]; if (!base) continue; va[m] = function (P, ...x) { base.call(this, P, ...x); const t = this.M.s.torch; if (!t) return; const T = this.pose('_torch'), H = hand(Q()), b = 0.006 * Math.sin(this.M.phase * 12.566) * Math.min(1, this.M.v); T.fist = null; this.put(T, 1, V(0.235, -0.225 + b, -0.50), H.f, H.n, 1.15, V(0.6, -0.9, 0.35)); this.mix1(P, T, S(0, 1, t.k), 1); }; } }
