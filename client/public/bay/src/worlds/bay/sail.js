// Wind and the catamaran. The sail trims itself; the skipper steers and decides how much sail stands.
import * as THREE from '../../../lib/three.module.min.js';
import { Boat } from '../../player.js'; import { clamp, lerp, smoothstep } from '../../core/noise.js'; import { REACH as LIMIT } from './layout.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export class Wind { // blows from `from` (yaw towards which one would look to face it), slowly veering, with gusts
  constructor() { this.from = -1.35; this.speed = 6; this.t = 0; }
  step(dt, hour) { this.t += dt; const t = this.t; this.from = -1.35 + 0.5 * Math.sin(t * 0.011) + 0.22 * Math.sin(t * 0.037 + 1) + (hour > 18.5 || hour < 7 ? 1.4 : 0) * 0.6; this.gust = 0.5 + 0.5 * Math.sin(t * 0.13 + 2 * Math.sin(t * 0.05)); this.speed = lerp(4.6, 7.2, this.gust) * (hour > 19.5 || hour < 6 ? 0.8 : 1); }
  // direction it moves to
  get x() { return Math.sin(this.from) * this.speed; } get z() { return Math.cos(this.from) * this.speed; }
}
// Share of the wind speed a course can use. a = angle between bow and the wind's origin, 0..pi
const TABLE = [[0, 0], [0.45, 0.05], [0.66, 0.42], [0.9, 0.72], [1.3, 0.98], [1.75, 1.08], [2.2, 1.0], [2.65, 0.8], [3.142, 0.62]];
export const polar = (a) => { for (let i = 1; i < TABLE.length; i++) if (a <= TABLE[i][0]) { const [a0, v0] = TABLE[i - 1], [a1, v1] = TABLE[i]; return lerp(v0, v1, (a - a0) / (a1 - a0)); } return 0.62; };
const POINT = (a) => (a < 0.62 ? 'into' : a < 1.15 ? 'close' : a < 1.95 ? 'across' : a < 2.7 ? 'behind' : 'downwind');
export class Catamaran extends Boat {
  constructor(rig, x, z, yaw, wind) { super(rig, x, z, yaw); this.wind = wind; this.sail = 0; this.rudder = 0; this.heel = 0; this.side = 1; this.board = 'takeCatamaran'; this.leave = 'leaveCatamaran'; this.sits = 'helm'; this.camFar = 2.7; this.eyeUp = 2.3; this.cat = true; this.luff = 0; this.fill = 0; rig.seats.stern ??= rig.seats.helm; this.moored = true; }
  // Steering by whoever holds the tiller. Forward and back set more or less sail, it stays as set.
  control(P, dt, k, f, s) {
    const b = this;
    if (Math.abs(f) > 0.15) b.sail = clamp(b.sail + f * dt * 0.55); if (b.sail > 0.05) b.moored = false; b.rudder += (s - b.rudder) * (1 - Math.exp(-6 * dt)); b.paddling = f > 0.3 && b.sail < 0.05 ? 1 : f > 0.3 ? 0.4 : 0; b.step(dt, 0, 0, P.W); b.pose(dt, P.W); P.pos.copy(b.pos); P.vel.copy(b.vel); P.yaw = b.yaw; P.speed = b.speed; P.mode = 'helm'; P.turn = b.rudder; P.lean = clamp(Math.abs(b.heel) * 6); P.camYaw += b.yawVel * dt; P.active = true;
  }
  get twa() { return wrap(this.wind.from - this.yaw); }
  step(dt, _t, _s, W) {
    const w = this.wind, a = this.twa, A = Math.abs(a), sp = this.speed, steer = this.rider ? this.rudder : 0; if (!this.rider && this.sail > 0) this.sail = Math.max(0, this.sail - dt * 0.5);
    this.side += (Math.sign(a || 1) - this.side) * (1 - Math.exp(-(A > 2.6 ? 1.2 : 2.6) * dt)); const drive = polar(A) * w.speed * 1.02 * this.sail; this.luff = this.sail * smoothstep(0.72, 0.42, A); this.fill = this.sail * smoothstep(0.42, 0.8, A);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), sx = fz, sz = -fx; let fw = this.vel.x * fx + this.vel.z * fz, sd = this.vel.x * sx + this.vel.z * sz; const want = Math.max(drive, this.paddling ? 1.1 : 0); fw += (want - fw) * (1 - Math.exp(-(want > fw ? 0.42 : 0.3) * dt)); if (this.moored && !this.rider) fw *= Math.exp(-2 * dt); sd *= Math.exp(-3 * dt);
    this.yawVel += (-steer * (0.16 + 0.085 * Math.min(8, Math.abs(fw))) - this.yawVel) * (1 - Math.exp(-2.4 * dt)); this.yaw += this.yawVel * dt; this.vel.set(fx * fw + sx * sd, 0, fz * fw + sz * sd); this.pos.addScaledVector(this.vel, dt); this.heel += (this.side * this.fill * w.speed * 0.012 * Math.abs(Math.sin(a)) - this.heel) * (1 - Math.exp(-1.6 * dt));
    // both hulls against the bed, rocks, jetties and other boats
    const H = this.halfWidth * 0.82, l = this.halfLength; let hit = 0; for (const side of [-1, 1]) for (const q of [0.95, 0.4, -0.2, -0.9]) { const cx = Math.cos(this.yaw), cz = -Math.sin(this.yaw), ox = fx * l * q + cx * H * side, oz = fz * l * q + cz * H * side, p = _p.set(this.pos.x + ox, 0, this.pos.z + oz), bx = p.x, bz = p.z, g = W.hf.heightAt(bx, bz); if (g > -0.42) { W.hf.normalAt(bx, bz, _n); const h = Math.hypot(_n.x, _n.z) || 1, m = Math.min(0.14, (g + 0.42) * 0.6); p.x += _n.x / h * m; p.z += _n.z / h * m; } W.col.push(p, 0.45, -0.3, 0.7); const dx = p.x - bx, dz = p.z - bz, d = Math.hypot(dx, dz); if (d < 1e-4) continue; this.pos.x += dx * 0.6; this.pos.z += dz * 0.6; const vn = (this.vel.x * dx + this.vel.z * dz) / d; if (vn < 0) { this.vel.x -= dx / d * vn * 1.15; this.vel.z -= dz / d * vn * 1.15; hit = Math.max(hit, -vn); } this.yawVel += clamp((ox * dz - oz * dx) * -0.05, -0.05, 0.05); }
    for (const b of W.boats) { if (b === this) continue; const dx = this.pos.x - b.pos.x, dz = this.pos.z - b.pos.z, d = Math.hypot(dx, dz), r = this.halfWidth + b.halfWidth + 0.4; if (d < r && d > 0.01) { this.pos.x += dx / d * (r - d) * 0.5; this.pos.z += dz / d * (r - d) * 0.5; } } if (hit > 0.5 && this.bumpT <= 0) { this.bumpT = 1; W.sound('bump', { pos: this.pos, strength: clamp(hit / 4) }); } this.bumpT -= dt;
    // under a bridge only as far as the mast fits
    { const B = W.parts?.buildings?.bridge, mx = this.pos.x + fx * 0.75, mz = this.pos.z + fz * 0.75, air = B ? B.air(mx, mz) : Infinity; if (air < 13) { this.pos.x -= this.vel.x * dt * 1.6; this.pos.z -= this.vel.z * dt * 1.6; this.vel.multiplyScalar(-0.3); if (this.bumpT <= 0) { this.bumpT = 1.5; W.sound('bump', { pos: this.pos, strength: 0.5 }); W.notice('mast'); } } }
    // out at sea the wind turns everybody round; e = how far one is past the inner line
    const A4 = LIMIT, R = 0, e = Math.max(this.pos.x - A4.x1, A4.x0 - this.pos.x, this.pos.z - A4.z1, A4.z0 - this.pos.z); if (e > R - 40) { const inward = Math.atan2(this.pos.x - clamp(this.pos.x, A4.x0 + 90, A4.x1 - 90), this.pos.z - clamp(this.pos.z, A4.z0 + 90, A4.z1 - 90)), t = wrap(inward - this.yaw); this.yawVel += clamp(t, -1, 1) * dt * 1.6 * smoothstep(R - 40, R, e); this.pos.x = clamp(this.pos.x, A4.x0, A4.x1); this.pos.z = clamp(this.pos.z, A4.z0, A4.z1); if (!this.told) { this.told = true; W.notice('openSea'); } } else if (e < R - 70) this.told = false;
  }
  pose(dt, W) {
    const h = (x, z) => W.waterAt(x, z), fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), cx = Math.cos(this.yaw), cz = -Math.sin(this.yaw), l = this.halfLength * 0.7, w = this.halfWidth * 0.8, b = h(this.pos.x + fx * l, this.pos.z + fz * l), a = h(this.pos.x - fx * l, this.pos.z - fz * l), r = h(this.pos.x + cx * w, this.pos.z + cz * w), q = h(this.pos.x - cx * w, this.pos.z - cz * w), k = 1 - Math.exp(-3.2 * dt); this.lift = (this.lift || 0) + ((a + b + r + q) / 4 - (this.lift || 0)) * k; this.pitch += ((b - a) / (2 * l) * 0.9 + 0.012 * Math.max(0, this.speed - 3) - this.pitch) * k; this.roll += ((r - q) / (2 * w) * 0.6 - this.heel - this.roll) * k;
    const o = this.object; this.pos.y = this.lift; o.position.set(this.pos.x, this.lift, this.pos.z); o.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ'); this.rig.setSail?.({ hoist: this.sail, side: this.side, trim: clamp(1 - (Math.abs(this.twa) - 0.5) / 2.4, 0.08, 1), luff: this.luff, fill: this.fill }); this.rig.setRudder?.(this.rudder); this.rig.update?.(dt, W.time);
    const v = this.speed; if (v > 0.6 && W.water?.wake) for (const s of [-1, 1]) W.water.wake(this.pos.x + cx * w * s - fx * l * 0.9, this.pos.z + cz * w * s - fz * l * 0.9, fx, fz, clamp(v / 7), 0.5 + 0.1 * v);
  }
  /** How the course lies to the wind: 'sailDown', or into, close, across, behind, downwind. */
  get course() { return this.sail < 0.05 ? 'sailDown' : POINT(Math.abs(this.twa)); }
}
const _p = new THREE.Vector3(), _n = new THREE.Vector3();
