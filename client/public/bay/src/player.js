// Movement: walking on terrain and man-made colliders, swimming and diving, kayak physics, third and first person camera.
// The names of actions are ids (takeKayak, climbOut …); js/bay/ has the words for them.
import * as THREE from '../lib/three.module.min.js';
import { clamp, lerp, smoothstep } from './core/noise.js';
import { EMOTES } from './emotes.js';
import { BIKE, eyesFrom } from './bike-model.js';
const STEP = 0.48, RAD = 0.3, SWIM_DEPTH = 1.25;
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const CELL = 4, cellOf = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL), NONE = [];
export class Colliders {
  constructor(list = []) { const all = Colliders.sorted(list); let step; do step = all.next(); while (!step.done); this.own = step.value; this.areas = new Map(); }
  get count() { let n = this.own.count; for (const { count } of this.areas.values()) n += count; return n; }
  /** Sorts things by where they stand, in small steps. @returns {Iterator} for addAll */
  static *sorted(list) {
    const grid = new Map(); let count = 0, n = 0;
    for (const c of list) {
      if (++n % 50 === 0) yield;
      if (c.kind === 'obb') { c.c = Math.cos(c.yaw || 0); c.s = Math.sin(c.yaw || 0); c.y0 = c.y - c.hy; c.y1 = c.y + c.hy; }
      const r = (c.kind === 'cyl' ? c.r : Math.hypot(c.hx, c.hz)) + 1; if (![c.x, c.z, r].every(Number.isFinite)) continue; count++;
      for (let i = Math.floor((c.x - r) / CELL); i <= Math.floor((c.x + r) / CELL); i++) for (let j = Math.floor((c.z - r) / CELL); j <= Math.floor((c.z + r) / CELL); j++) { const k = i * 4096 + j, a = grid.get(k); if (a) a.push(c); else grid.set(k, [c]); }
    }
    return { grid, count };
  }
  // An area's things come and go together, and at once: they keep a grid of their own.
  addAll(owner, sorted) { this.areas.set(owner, sorted); }
  removeAll(owner) { this.areas.delete(owner); }
  near(x, z) { const k = cellOf(x, z); let all = this.own.grid.get(k) || NONE; for (const { grid } of this.areas.values()) { const more = grid.get(k); if (more) all = all.length ? all.concat(more) : more; } return all; }
  static local(c, x, z) { const dx = x - c.x, dz = z - c.z; return [dx * c.c - dz * c.s, dx * c.s + dz * c.c]; } // inverse of rotation.y = yaw
  static world(c, lx, lz) { return [c.x + lx * c.c + lz * c.s, c.z - lx * c.s + lz * c.c]; }
  inside(c, x, z, pad = 0) { if (c.kind === 'cyl') return Math.hypot(x - c.x, z - c.z) < c.r + pad; const [a, b] = Colliders.local(c, x, z); return Math.abs(a) < c.hx + pad && Math.abs(b) < c.hz + pad; }
  topAt(x, z, maxY) { let y = -Infinity, hit = null; for (const c of this.near(x, z)) if (!c.disabled && c.y1 <= maxY && c.y1 > y && this.inside(c, x, z)) { y = c.y1; hit = c; } return { y, hit }; }
  // Pushes p out of every solid between y0 and y1. Returns true on contact.
  push(p, r, y0, y1) {
    let hit = false;
    for (let n = 0; n < 2; n++) for (const c of this.near(p.x, p.z)) {
      if (c.disabled || c.y1 <= y0 || c.y0 >= y1) continue;
      if (c.kind === 'cyl') { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1e-4, m = c.r + r; if (d < m) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; hit = true; } continue; }
      const [a, b] = Colliders.local(c, p.x, p.z), qx = clamp(a, -c.hx, c.hx), qz = clamp(b, -c.hz, c.hz), dx = a - qx, dz = b - qz, d = Math.hypot(dx, dz); let na = a, nb = b;
      if (d >= r) continue;
      if (d > 1e-5) { na = qx + dx / d * r; nb = qz + dz / d * r; } else { const ex = c.hx - Math.abs(a), ez = c.hz - Math.abs(b); if (ex < ez) na = Math.sign(a || 1) * (c.hx + r); else nb = Math.sign(b || 1) * (c.hz + r); }
      [p.x, p.z] = Colliders.world(c, na, nb); hit = true;
    }
    return hit;
  }
}
export class Boat {
  constructor(rig, x, z, yaw) { this.rig = rig; this.object = rig.object; this.pos = new THREE.Vector3(x, 0, z); this.vel = new THREE.Vector3(); this.yaw = yaw; this.yawVel = 0; this.roll = 0; this.pitch = 0; this.bumpT = 0; this.halfLength = rig.halfLength; this.halfWidth = rig.halfWidth; this.stroke = 0; }
  get speed() { return this.vel.x * -Math.sin(this.yaw) + this.vel.z * -Math.cos(this.yaw); }
  step(dt, thrust, steer, W) {
    const f = _f.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), s = _s.set(f.z, 0, -f.x); let fw = this.vel.dot(f), sd = this.vel.dot(s);
    fw += thrust * dt; fw *= Math.exp(-0.32 * dt - 0.10 * Math.abs(fw) * dt); sd *= Math.exp(-2.6 * dt);
    this.yawVel += steer * dt * (0.75 + 0.35 * Math.min(1, Math.abs(fw))); this.yawVel *= Math.exp(-1.5 * dt); this.yaw += this.yawVel * dt;
    this.vel.copy(f).multiplyScalar(fw).addScaledVector(s, sd); this.pos.addScaledVector(this.vel, dt); this.bumpT -= dt;
    // Hull contact: bow, quarters, stern against the lake bed, docks and other boats.
    const L = this.halfLength; let bumped = 0, g0 = false;
    for (const k of [0.95, 0.5, 0, -0.5, -0.95]) {
      const ox = -Math.sin(this.yaw) * L * k, oz = -Math.cos(this.yaw) * L * k, p = _p.set(this.pos.x + ox, 0, this.pos.z + oz), bx = p.x, bz = p.z, r = this.halfWidth * (1 - 0.6 * k * k);
      const g = W.hf.heightAt(p.x, p.z); if (g > -0.16) { g0 = true; W.hf.normalAt(p.x, p.z, _n); const h = Math.hypot(_n.x, _n.z) || 1, m = Math.min(0.12, (g + 0.16) * 0.7); p.x += _n.x / h * m; p.z += _n.z / h * m; }
      W.col.push(p, r, -0.3, 0.45);
      const dx = p.x - bx, dz = p.z - bz, d = Math.hypot(dx, dz); if (d < 1e-4) continue;
      this.pos.x += dx * 0.9; this.pos.z += dz * 0.9; const nx = dx / d, nz = dz / d, vn = this.vel.x * nx + this.vel.z * nz; if (vn < 0) { this.vel.x -= nx * vn * 1.25; this.vel.z -= nz * vn * 1.25; bumped = Math.max(bumped, -vn); }
      this.yawVel += (oz * nx - ox * nz) * 0.05 * Math.min(1, d * 20);
    }
    if (bumped > 0.35 && this.bumpT < 0) { this.bumpT = 0.6; W.sound('bump', { surface: g0 ? 'rock' : 'dock', strength: Math.min(1, bumped / 2), pos: this.pos }); }
    W.def?.bound(this.pos); this.pose(dt, W, steer);
  }
  pose(dt, W, steer = 0) {
    const L = this.halfLength * 0.7, sx = -Math.sin(this.yaw), sz = -Math.cos(this.yaw), h = (k, w) => W.waterAt(this.pos.x + sx * L * k - sz * w, this.pos.z + sz * L * k + sx * w);
    const a = h(1, 0), b = h(-1, 0), c = h(0, 0.4), d = h(0, -0.4); this.pos.y = damp(this.pos.y, (a + b + c + d) / 4, 5, dt || 1);
    this.pitch = damp(this.pitch, Math.atan2(a - b, 2 * L) + clamp(this.speed * 0.004, -0.02, 0.02), 4, dt || 1); this.roll = damp(this.roll, (d - c) * 0.8 + this.yawVel * 0.05 * this.speed + steer * 0.012 + Math.sin(W.time * 1.1 + this.halfLength + this.pos.x * 0.1) * 0.012, 4, dt || 1);
    this.object.position.copy(this.pos); this.object.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }
}
export class Player {
  constructor(W, rig) {
    this.W = W; this.rig = rig; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.camYaw = 0; this.camPitch = -0.06; this.mode = 'stand'; this.grounded = true; this.boat = null; this.fp = false; this.dist = 4.4; this.distNow = 4.4; this.sens = 1;
    this.eye = new THREE.Vector3(); this.look = new THREE.Vector3(); this.bob = 0; this.fovKick = 0; this.air = 0; this.under = false; this.anchor = new THREE.Vector3(); this.trans = null; this.sitting = null;
  }
  place(x, z, yaw, topY = 4) { this.bike?.release(true); this.leaveBoatHard(); this.trans = this.sitting = null; this.dive = this.swing = this.pull = 0; this.mode = 'stand'; this.grounded = true; this.pos.set(x, Math.max(this.W.hf.heightAt(x, z), this.W.col.topAt(x, z, topY).y), z); if (this.pos.y < -SWIM_DEPTH) { this.pos.y = 0; this.mode = 'tread'; this.swim = true; } else this.swim = false; this.yaw = this.camYaw = yaw; this.vel.set(0, 0, 0); this.camReady = false; }
  leaveBoatHard() { this.trans = null; if (this.boat) { this.free(); this.W.scene.add(this.rig.object); this.boat = null; } }
  free() { this.boat.rider = null; }
  mouse(dx, dy) { this.camYaw -= dx * 0.0022 * this.sens; this.camPitch = clamp(this.camPitch - dy * 0.0020 * this.sens, -1.35, 1.35); }
  // What the E key would do right now.
  action() {
    if (this.trans) return null; if (this.sitting) return { label: 'standUp', run: () => this.standUp() }; if (this.boat) return { label: this.boat.leave, run: () => this.exitBoat() };
    if (this.bike) return this.bike.k < 1 ? null : { label: Math.abs(this.bike.v) < 2.2 ? 'getOff' : '', run: () => this.bike?.dismount() };
    let best = null, bd = 3.3; for (const b of this.W.boats) { const lx = (this.pos.x - b.pos.x) * -Math.sin(b.yaw) + (this.pos.z - b.pos.z) * -Math.cos(b.yaw), k = clamp(lx, -b.halfLength, b.halfLength), d = Math.hypot(this.pos.x - b.pos.x + Math.sin(b.yaw) * k, this.pos.z - b.pos.z + Math.cos(b.yaw) * k); if (d < bd) { bd = d; best = b; } }
    if (this.swim && best) { const c = this.findClimb(); if (c && !c.bank && Math.abs(angDiff(c.yaw, this.camYaw)) < 0.8) return { label: 'climbOut', run: () => this.climb(c) }; }
    if (best && Math.abs(this.pos.y) < 1.6 && (!this.swim || this.dive > -0.4)) return { label: best.board, run: () => this.enterBoat(best) };
    if (this.swim) { const c = this.findClimb(); if (c) return { label: 'climbOut', run: () => this.climb(c) }; return null; }
    { let q = null, qd = 1.7; for (const b of this.W.bikes || []) { const d = b.rider ? 99 : b.near(this); if (d < qd) { qd = d; q = b; } } if (q) return { label: 'takeBike', run: () => q.mount(this) }; }
    const B = this.W.parts?.buildings, f = _s.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)); let door = null, dd = 1.9, seat = null, sd = 1.25;
    for (const d of B?.doors || []) { const x = d.x - this.pos.x, z = d.z - this.pos.z, r = Math.hypot(x, z); if (r < dd && Math.abs(d.y - this.pos.y) < 1.6 && (r < 0.7 || (x * f.x + z * f.z) / r > 0.25)) { dd = r; door = d; } }
    for (const q of this.W.seats?.() ?? []) { const r = Math.hypot(q.x - this.pos.x, q.z - this.pos.z); if (r < sd && Math.abs(q.y - this.pos.y - 0.45) < 0.5) { sd = r; seat = q; } }
    if (door && !(seat && sd < dd * 0.6)) return { label: door.want ?? door.open > 0.5 ? 'closeDoor' : 'openDoor', run: () => { door.want = !(door.want ?? door.open > 0.5); this.W.sound('leave', { pos: this.pos, strength: 0.35 }); } };
    if (seat) return { label: 'sitDown', run: () => this.sit(seat) };
    return null;
  }
  sit(q) { this.sitting = q; this.sitFrom = this.pos.clone(); this.pos.set(q.x, q.y, q.z); this.yaw = q.yaw; this.vel.set(0, 0, 0); this.mode = 'sit'; if (this.fp) this.camYaw = q.yaw; }
  standUp() { this.pos.copy(this.sitFrom); this.sitting = null; this.mode = 'stand'; this.grounded = true; }
  // A deck edge or low bank within reach of the swimmer: { pos (where the feet end up), yaw, drop, back }.
  findClimb() {
    if (this.dive < -0.5) return null; const W = this.W, water = W.waterAt(this.pos.x, this.pos.z); let best = null, bs = 1e9;
    for (let i = 0; i < 24; i++) { const a = this.camYaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, dx = -Math.sin(a), dz = -Math.cos(a);
      for (let d = 0.3; d <= 1.7; d += 0.1) { const x = this.pos.x + dx * d, z = this.pos.z + dz * d, t = W.col.topAt(x, z, 1.5).y; if (t < 0.12) continue; const back = 0.5, sx = x + dx * back, sz = z + dz * back, y = W.col.topAt(sx, sz, 1.6).y; if (Math.abs(y - t) > 0.12) break; const p = new THREE.Vector3(sx, y, sz), q = p.clone(); W.col.push(q, 0.28, y + STEP, y + 1.7); if (q.distanceTo(p) > 0.05) break; const score = d + Math.abs(i) * 0.03; if (score < bs) { bs = score; best = { pos: p, yaw: a, drop: y - water, back }; } break; } }
    if (best) return best; const s = this.findStand(1.6, 1.3, -0.4); if (!s) return null; return { pos: s, yaw: Math.atan2(-(s.x - this.pos.x), -(s.z - this.pos.z)), drop: Math.max(0.35, s.y - water), back: Math.hypot(s.x - this.pos.x, s.z - this.pos.z) * 0.6, bank: true };
  }
  climb(c) { this.trans = { kind: 'climb', t: 0, dur: 2.3, c, from: this.pos.clone(), yaw0: this.yaw, marks: [[0.12, () => this.W.sound('splashOut', { pos: c.pos, strength: 0.7 })], [0.62, () => this.W.sound('step', { pos: c.pos, surface: c.bank ? 'rock' : 'timber' })], [0.86, () => this.W.sound('step', { pos: c.pos, surface: c.bank ? 'rock' : 'timber' })]] }; this.vel.set(0, 0, 0); this.swim = false; this.speed = 0; }
  stepTrans(dt) {
    const T = this.trans, W = this.W; T.t = Math.min(1, T.t + dt / T.dur); while (T.marks[0] && T.t >= T.marks[0][0]) T.marks.shift()[1](); this.vel.set(0, 0, 0); this.speed = 0;
    if (T.kind === 'climb') { this.pos.copy(T.c.pos); const d = angDiff(T.c.yaw, this.yaw); if (this.wasFp) this.camYaw += angDiff(T.c.yaw, this.camYaw) * (1 - Math.exp(-6 * dt)); this.yaw += d * (1 - Math.exp(-9 * dt)); this.mode = 'climb'; const e = smoothstep(0.15, 0.95, T.t); this.anchor.lerpVectors(T.from, T.c.pos, e); this.anchor.y = lerp(T.from.y, T.c.pos.y, smoothstep(0.1, 0.8, T.t)); if (T.t > 0.1 && (T.drip = (T.drip || 0) - dt) < 0) { T.drip = 0.07; W.emit(this.anchor.x, Math.max(0.3, this.anchor.y + 0.7), this.anchor.z, 2, 0.2, 0.35); } if (T.t < 0.35) W.ripple(T.from.x, T.from.z, 0.12, 0.5); }
    else { const b = T.boat; b.vel.multiplyScalar(Math.exp(-3 * dt)); b.step(dt, 0, 0, W); b.pose(dt, W, Math.sin(T.t * Math.PI) * 5 * Math.sign(T.local.x || 1) * 0.35); this.pos.copy(b.pos); this.yaw = b.yaw; this.mode = 'board'; const k = T.kind === 'board' ? T.t : 1 - T.t; T.k = smoothstep(0, 1, k); this.anchor.copy(T.local).lerp(_p.set(0, 0, 0), T.k).add(b.rig.seats.stern); b.object.updateMatrixWorld(); this.anchor.applyMatrix4(b.object.matrixWorld); }
    if (T.t >= 1) { this.trans = null; const b0 = this.boat; if (T.kind === 'climb') { this.mode = 'stand'; this.grounded = true; this.wetT = 8; } else if (T.kind === 'alight') this.finishExit(T); else { this.mode = b0?.sits || 'paddle'; } }
  }
  findStand(r, maxY, minY = -0.7) { // nearest dry-ish standing spot
    for (let d = 0.7; d <= r; d += 0.3) for (let i = 0; i < 12; i++) { const a = this.camYaw + Math.PI + i * Math.PI / 6 * (i % 2 ? 1 : -1), x = this.pos.x + Math.sin(a) * d, z = this.pos.z + Math.cos(a) * d, t = this.W.col.topAt(x, z, maxY).y, y = Math.max(this.W.hf.heightAt(x, z), t); if (y > minY && y < maxY && (t > -1 || this.W.hf.slopeAt(x, z) < 0.7)) { const p = new THREE.Vector3(x, y, z), q = p.clone(); this.W.col.push(q, RAD, y + STEP, y + 1.6); if (q.distanceTo(p) < 0.05) return p; } }
    return null;
  }
  enterBoat(b) {
    const wet = this.swim, w = _p.copy(this.pos); if (wet) w.y = -0.3; const S = b.rig.seats.stern; b.object.updateMatrixWorld(); const local = b.object.worldToLocal(w.clone()).sub(S); local.x = clamp(local.x, -1.7, 1.7) || 1; local.z = clamp(local.z, -1.2, 1.2);
    this.boat = b; b.rider = this; this.swim = false; const o = this.rig.object; b.object.add(o); o.position.copy(S); o.rotation.set(0, 0, 0); b.vel.multiplyScalar(0.3); this.active = false;
    this.trans = { kind: 'board', t: 0, dur: wet ? 2.4 : 1.9, boat: b, local, wet, marks: [[0.35, () => { this.W.sound('enter', { pos: b.pos }); this.W.ripple(b.pos.x, b.pos.z, 0.5, 1.6); }]] };
  }
  exitBoat() {
    const b = this.boat; this.pos.copy(b.pos); const s = this.findStand(3.4, 1.6); let to = s, wet = false; if (!s) { const c = Math.cos(b.yaw), n = Math.sin(b.yaw); to = new THREE.Vector3(b.pos.x + c * 1.15, 0, b.pos.z - n * 1.15); wet = this.W.hf.heightAt(to.x, to.z) < -SWIM_DEPTH; to.y = wet ? -0.3 : this.W.hf.heightAt(to.x, to.z); }
    b.object.updateMatrixWorld(); const local = b.object.worldToLocal(to.clone()).sub(b.rig.seats.stern); const full = local.clone(); local.x = clamp(local.x, -1.7, 1.7); local.z = clamp(local.z, -1.2, 1.2);
    this.trans = { kind: 'alight', t: 0, dur: wet ? 1.7 : 1.8, boat: b, local, wet, to, full, marks: [[0.25, () => this.W.sound('leave', { pos: b.pos })]] };
  }
  finishExit(T) {
    const b = T.boat; this.free(); this.W.scene.add(this.rig.object); this.boat = null; this.yaw = b.yaw; this.vel.set(0, 0, 0); this.dive = 0; if (T.wet) { this.pos.set(T.to.x, 0, T.to.z); this.swim = true; this.mode = 'tread'; this.W.ripple(T.to.x, T.to.z, 1, 0.8); this.W.splash(T.to.x, T.to.z, 0.6); this.W.sound('splashIn', { pos: this.pos }); }
    else { this.pos.copy(T.to); this.swim = false; this.grounded = true; this.mode = 'stand'; }
  }
  step(dt, k) {
    const f = clamp((k.fwd ? 1 : 0) - (k.back ? 1 : 0) + (k.ay || 0), -1, 1), s = clamp((k.right ? 1 : 0) - (k.left ? 1 : 0) + (k.ax || 0), -1, 1);
    this.stepGesture(dt); if (this.trans) return this.stepTrans(dt);
    if (this.sitting) { if (f || s || k.jump) this.standUp(); this.speed = 0; this.anchor.copy(this.pos); return; } this.anchorOn = false;
    if (this.bike) this.bike.control(this, dt, k, f, s); else if (this.boat) this.stepBoat(dt, k, f, s); else if (this.swim) this.stepSwim(dt, k, f, s); else this.stepWalk(dt, k, f, s);
  }
  /** Waves, claps or cheers (emotes.js), on foot only; whoever is walking does it as soon as they stand. @param {{x: number, z: number} | null} to whom the body turns to, also while they move. @returns {boolean} whether this is a place for it */
  express(kind, to = null) {
    if (this.trans || this.boat || this.bike || this.swim || !this.grounded) return false; if (this.sitting) this.standUp(); this.asked = { kind, to, left: EMOTES[kind].s, wait: 1.5, on: false }; return true;
  }
  /** The gesture that can be seen right now, or null. */
  get gesture() { return this.asked?.on ? this.asked.kind : null; }
  stepGesture(dt) {
    const A = this.asked; if (!A) return; const still = this.mode === 'stand' && !this.swim && !this.boat && !this.bike && !this.trans && !this.sitting;
    if (still) { A.on = true; A.left -= dt; if (A.to && !this.fp) this.yaw += angDiff(Math.atan2(this.pos.x - A.to.x, this.pos.z - A.to.z), this.yaw) * (1 - Math.exp(-5 * dt)); } else A.wait -= A.on ? Infinity : dt;
    if (A.left <= 0 || A.wait <= 0) this.asked = null;
  }
  wish(f, s, out) { const c = Math.cos(this.camYaw), n = Math.sin(this.camYaw); out.set(-n * f + c * s, 0, -c * f - n * s); if (out.lengthSq() > 1) out.normalize(); return out; }
  // On foot: a stick that is pushed a little walks slowly; the body sets off and stops with weight, walks a curve instead of snapping round, and takes hills more slowly.
  stepWalk(dt, k, f, s) {
    const W = this.W, w = this.wish(f, s, _w), push = clamp((w.length() - 0.13) / 0.85), moving = push > 0, gRaw = W.hf.heightAt(this.pos.x, this.pos.z), wade = smoothstep(0.1, 1.2, -this.pos.y), run = k.run && moving, x0 = this.pos.x, z0 = this.pos.z; let top0 = moving ? (run ? 4.5 * lerp(0.75, 1, push) : lerp(0.45, 1.75, push)) * (1 - 0.6 * wade) : 0; if (moving) w.normalize();
    const v0 = Math.hypot(this.vel.x, this.vel.z), deck = W.col.topAt(this.pos.x, this.pos.z, this.pos.y + STEP).y > gRaw + 0.03; if (moving && !deck) { W.hf.normalAt(this.pos.x, this.pos.z, _n); const g = -(_n.x * w.x + _n.z * w.z) / Math.max(0.3, _n.y); this.grade = damp(this.grade || 0, g, 5, dt); top0 *= this.grade > 0 ? 1 / (1 + 1.15 * this.grade) : 1 - 0.35 * smoothstep(0.25, 0.8, -this.grade); } else this.grade = damp(this.grade || 0, 0, 5, dt);
    if (!this.grounded || this.wasFp) { const acc = this.grounded ? (moving ? 8 : 9) : 2; this.vel.x = damp(this.vel.x, w.x * top0, acc, dt); this.vel.z = damp(this.vel.z, w.z * top0, acc, dt); this.pull = 0; }
    else {
      const d = moving ? angDiff(Math.atan2(-w.x, -w.z), this.yaw) : 0, quick = lerp(7.5, 3.6, smoothstep(1, 4, v0)), rate = clamp(d * 8, -quick, quick); this.swing = damp(this.swing || 0, moving ? rate : 0, 14, dt); this.yaw += Math.abs(this.swing * dt) > Math.abs(d) && moving ? d : this.swing * dt; // turning round costs speed, a gentle curve does not
      const want = top0 * lerp(0.12, 1, smoothstep(-0.35, 0.75, Math.cos(d))), rise = v0 < 2 ? 4.6 : 4.0, fall = v0 > 2.4 ? 7.5 : 5.5; this.pull = damp(this.pull || 0, clamp((want - v0) * 7, -fall, rise), 16, dt); let v = v0 + this.pull * dt; if ((want - v0) * (want - v) < 0) v = want; if (!moving && v < 0.05) v = 0; v = Math.max(0, v); const ax = -Math.sin(this.yaw) * v, az = -Math.cos(this.yaw) * v; this.vel.x = damp(this.vel.x, ax, 18, dt); this.vel.z = damp(this.vel.z, az, 18, dt); const m = Math.hypot(this.vel.x, this.vel.z); if (m > 1e-3) { this.vel.x *= v / m; this.vel.z *= v / m; } else { this.vel.x = ax; this.vel.z = az; } this.turn = clamp(d, -1, 1);
    }
    if (this.grounded && k.jump && !this.jumpHeld) { this.vel.y = 4.3; this.grounded = false; this.air = 0; W.sound('step', { pos: this.pos, surface: this.surface, run: true }); } this.jumpHeld = k.jump;
    // Steep ground cannot be climbed.
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt, sl = W.hf.normalAt(nx, nz, _n); const onDeck = W.col.topAt(this.pos.x, this.pos.z, this.pos.y + STEP).y > gRaw + 0.03;
    if (sl.y < 0.70 && !onDeck) { const h = Math.hypot(sl.x, sl.z), ux = -sl.x / h, uz = -sl.z / h, up = this.vel.x * ux + this.vel.z * uz; if (up > 0) { this.vel.x -= ux * up; this.vel.z -= uz * up; } if (sl.y < 0.6) { this.vel.x -= ux * 3 * dt * 10 * (0.6 - sl.y); this.vel.z -= uz * 3 * dt * 10 * (0.6 - sl.y); } }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; const px = this.pos.x, pz = this.pos.z; if (W.col.push(this.pos, RAD, this.pos.y + STEP, this.pos.y + 1.7)) { const dx = this.pos.x - px, dz = this.pos.z - pz, d = Math.hypot(dx, dz) || 1, vn = (this.vel.x * dx + this.vel.z * dz) / d; if (vn < 0) { this.vel.x -= dx / d * vn; this.vel.z -= dz / d * vn; } }
    W.def.bound(this.pos);
    const top = W.col.topAt(this.pos.x, this.pos.z, this.pos.y + STEP), g = W.hf.heightAt(this.pos.x, this.pos.z), ground = Math.max(g, top.y); this.onDeck = top.y > g;
    this.surface = this.onDeck ? top.hit?.surface || 'timber' : g < -0.03 ? 'water' : W.surfaceAt(this.pos.x, this.pos.z);
    if (this.grounded) { if (this.pos.y - ground > 0.55) { this.grounded = false; this.vel.y = 0; this.air = 0; } else { this.pos.y = damp(this.pos.y, ground, 22, dt); this.vel.y = 0; } }
    if (!this.grounded) { this.air += dt; this.vel.y -= 11 * dt; this.pos.y += this.vel.y * dt; if (this.pos.y <= ground) { this.pos.y = ground; this.grounded = true; if (this.air > 0.25) W.sound('land', { pos: this.pos, surface: this.surface }); this.vel.y = 0; } }
    if (this.pos.y < -SWIM_DEPTH) { const hard = !this.grounded || this.vel.y < -1; this.swim = true; this.dive = clamp(this.pos.y + 1.2, -1.5, 0); this.grounded = true; if (hard) { W.sound('splashIn', { pos: this.pos }); W.ripple(this.pos.x, this.pos.z, 1.6, 0.9); W.splash?.(this.pos.x, this.pos.z, 1); this.dive = -1.1; } this.pos.y = this.dive; }
    // who pushes against a wall does not walk on the spot
    const went = dt > 0 ? Math.hypot(this.pos.x - x0, this.pos.z - z0) / dt : 0, v = Math.min(Math.hypot(this.vel.x, this.vel.z), went * 1.08 + 0.02); this.blocked = moving && this.grounded && went < 0.36 && top0 > 0.9 ? (this.blocked || 0) + dt : 0; if (this.wasFp || !this.grounded) { if (moving) { const a = Math.atan2(-this.vel.x, -this.vel.z), d = angDiff(a, this.yaw); this.turn = clamp(d, -1, 1); this.yaw += d * (1 - Math.exp(-9 * dt)); } else { this.turn = 0; if (this.fp) this.yaw += angDiff(this.camYaw, this.yaw) * (1 - Math.exp(-8 * dt)); } this.swing = 0; } else if (!moving) this.turn = 0;
    this.mode = !this.grounded && this.air > 0.08 ? 'jump' : v < 0.13 || this.blocked > 0.35 ? 'stand' : v < 2.6 ? 'walk' : 'run'; this.speed = this.mode === 'stand' && (!moving || this.blocked > 0.35) ? 0 : v;
    if (g < -0.05 && !this.onDeck && v > 0.4 && (this.wadeT = (this.wadeT || 0) - dt) <= 0) { this.wadeT = 0.22; W.ripple(this.pos.x, this.pos.z, 0.25, 0.35); }
  }
  // Nobody swims out to sea without end; said once each time.
  keepIn() { const W = this.W, x = this.pos.x, z = this.pos.z; W.def.bound(this.pos); const out = x !== this.pos.x || z !== this.pos.z; if (out && !this.told) W.notice('farOut'); this.told = out || (this.told && Math.hypot(x - this.toldX, z - this.toldZ) < 60); if (out) { this.toldX = x; this.toldZ = z; } }
  stepSwim(dt, k, f, s) {
    const W = this.W; this.dive ??= 0; if (k.jump && this.dive > -0.12 && (this.reach = (this.reach || 0) + dt) > 0.25) { this.reach = 0; const c = this.findClimb(); if (c) { this.climb(c); return; } } const under = this.dive < -0.5, w = this.wish(f, s, _w), pitchMove = under || this.camPitch < -0.55 ? f * Math.sin(this.camPitch) : 0; const flat = under ? Math.cos(this.camPitch) : 1, sp = k.run ? 1.9 : 1.15;
    this.vel.x = damp(this.vel.x, w.x * sp * flat, 2.4, dt); this.vel.z = damp(this.vel.z, w.z * sp * flat, 2.4, dt); let vy = (k.jump ? 1.1 : 0) - (k.dive ? 1.2 : 0) + pitchMove * sp; if (!vy) vy = this.dive < -0.02 ? 0.12 : 0; this.vel.y = damp(this.vel.y, vy, 3, dt);
    const was = this.dive; this.dive += this.vel.y * dt; this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; W.col.push(this.pos, 0.38, this.dive - 0.5, this.dive + 0.35); this.keepIn(); const g = W.hf.heightAt(this.pos.x, this.pos.z); this.dive = clamp(this.dive, Math.min(-0.0001, g + 0.45), 0); if (this.dive === 0 && this.vel.y > 0) this.vel.y = 0;
    if ((was < -0.35) !== (this.dive < -0.35)) { W.ripple(this.pos.x, this.pos.z, 0.8, 0.7); W.sound(this.dive < was ? 'splashIn' : 'splashOut', { pos: this.pos, strength: 0.5 }); }
    this.pos.y = this.dive + (this.dive > -0.2 ? W.waterAt(this.pos.x, this.pos.z) : 0); const v = Math.hypot(this.vel.x, this.vel.z); this.speed = Math.hypot(v, this.vel.y * 0.7);
    if (g > -SWIM_DEPTH + 0.12 && this.dive > -0.9) { this.swim = false; this.pos.y = g; this.grounded = true; this.vel.y = 0; W.sound('splashOut', { pos: this.pos, strength: 0.6 }); }
    if (v > 0.2) { const d = angDiff(Math.atan2(-this.vel.x, -this.vel.z), this.yaw); this.turn = clamp(d, -1, 1); this.yaw += d * (1 - Math.exp(-3.5 * dt)); } else this.turn = 0; this.mode = v > 0.35 || this.dive < -0.7 ? 'swim' : 'tread';
    if (this.dive > -0.4 && (this.ripT = (this.ripT || 0) - dt) <= 0) { this.ripT = v > 0.35 ? 0.16 : 0.5; W.ripple(this.pos.x - Math.sin(this.yaw) * 0.6, this.pos.z - Math.cos(this.yaw) * 0.6, v > 0.35 ? 0.3 : 0.12, 0.4); }
  }
  stepBoat(dt, k, f, s) {
    if (this.boat.control) { this.boat.control(this, dt, k, f, s); return; } // a sailing boat, for example
    const b = this.boat, active = f || s; this.stroke = active ? (this.stroke || 0) + dt * (k.run ? 1.05 : 0.8) : 0; const pulse = 0.55 + 0.9 * Math.max(0, Math.sin(this.stroke * Math.PI * 2 - 0.6)); // thrust comes in strokes
    if (s) this.side = s > 0 ? -1 : 1; else if (f && Math.floor(this.stroke) % 8 === 7) this.side = Math.floor(this.stroke / 8) % 2 ? 1 : -1; this.side ??= 1;
    const push = f * (k.run ? 1.5 : 0.95) * (f < 0 ? 0.6 : 1) * pulse, helm = -s * 1.05 * (0.5 + 0.5 * pulse); b.step(dt, push, helm, this.W); b.pose(dt, this.W); this.pos.copy(b.pos); this.vel.copy(b.vel); this.yaw = b.yaw; this.speed = b.speed; this.mode = 'paddle'; this.turn = s; this.active = !!active; this.back = f < 0;
    this.camYaw += b.yawVel * dt; // the view turns with the boat
  }
  /** On a bicycle the view in first person tilts with the road, but not at every bump. */
  tiltView(dt) { const want = this.bike ? this.bike.pitch * smoothstep(0.2, 0.9, this.bike.k) : 0; this.slope = this.camReady ? damp(this.slope ?? 0, want, 7, dt) : want; }
  /** Where the eyes look in first person (radians, up is positive): on a bicycle along the road and a little down, onto the bars. */
  get eyePitch() { return clamp(this.camPitch + (this.rig.viewPitch || 0) + (this.bike ? (this.slope ?? 0) - 0.18 * smoothstep(0.5, 1, this.bike.k) : 0), -1.4, 1.4); }
  pose(dt) {
    this.tiltView(dt);
    const o = this.rig.object, T = this.trans; if (!this.boat) { o.position.copy(this.pos); o.rotation.set(0, this.yaw, 0, 'YXZ'); if (this.bike) { const b = this.bike, k = b.k; this.bike.show(dt); if (k > 0) o.position.copy(b.object.position); o.rotation.set(b.pitch * smoothstep(0.2, 0.9, k), this.yaw, b.lean * smoothstep(0.35, 0.9, k), 'YXZ'); } if (this.swim && this.dive < -0.4) { this.tilt = damp(this.tilt || 0, clamp(this.vel.y * 0.55, -0.9, 0.8), 3, dt); o.rotation.x = this.tilt; } else this.tilt = 0; }
    // what the figure needs to know: the ground under each foot, and where the player looks
    this.under_ ??= (x, z) => Math.max(this.W.hf.heightAt(x, z), this.W.col.topAt(x, z, this.pos.y + STEP).y); const free = !this.boat && !T && !this.swim && !this.bike && !this.sitting && !this.wasFp; this.view_ ??= { yaw: 0, pitch: 0 }; if (free) { this.view_.yaw = angDiff(this.camYaw, this.yaw) * (this.speed > 2.6 ? 0.35 : 0.75); this.view_.pitch = clamp(this.camPitch + 0.12, -0.5, 0.45) * 0.6; } this.rig.setState({ floor: this.deck?.floor ?? null, ground: this.boat || this.swim || this.bike?.k > 0 || this.mode === 'sit' ? null : this.deck?.ground ?? this.under_, gaze: free ? this.view_ : null });
    if (this.wasFp) this.rig.setView?.({ pitch: this.eyePitch, yaw: angDiff(this.camYaw, this.yaw), back: this.bike ? this.eyesBack ?? 0 : 0 });
    if (T?.kind === 'climb') this.rig.setState({ mode: 'climb', t: T.t, drop: T.c.drop, back: T.c.back, speed: 0, turn: 0 });
    else if (T) this.rig.setState({ mode: 'board', t: T.k ?? 0, from: { x: T.local.x, y: T.local.y, z: T.local.z }, wet: T.wet, speed: 0, turn: 0 });
    else this.rig.setState({ mode: this.gesture ? EMOTES[this.gesture].move : this.mode, speed: this.mode === 'paddle' ? (this.active ? 1 : 0) * (this.back ? -1 : 1) : this.speed, turn: this.turn || 0, side: this.boat?.sits ? 1 : this.side ?? 1, lean: this.lean || 0, ride: this.bike?.state });
    this.rig.update?.(dt, this.W.time);
  }
  camera(cam, dt) {
    const W = this.W, vp = this.fp || this.dist < 1 ? this.eyePitch : clamp(this.camPitch, -1.4, 1.4), cp = Math.cos(vp), dir = _f.set(-Math.sin(this.camYaw) * cp, Math.sin(vp), -Math.cos(this.camYaw) * cp); const isFp = this.fp || this.dist < 1, bare = isFp && !!this.deck; if (this.bare && !bare) this.rig.showArms(true); if (isFp !== this.wasFp) { this.rig.setFirstPerson(isFp); this.wasFp = isFp; this.camReady = false; } if (bare && !this.bare) this.rig.showArms(false); this.bare = bare; /* on a ship's deck the hands hold nothing */
    if (isFp) { this.rig.object.updateWorldMatrix(true, true); this.rig.head.getWorldPosition(_p); if (this.mode === 'swim' && this.dive > -0.3) _p.y = Math.max(_p.y, this.pos.y + 0.16); if (!this.camReady) this.eye.copy(_p); else if (this.bike) this.eye.y += this.pos.y - this.stood; this.stood = this.pos.y; /* on a bicycle the eyes go down a drop with it; only the head's own nodding is evened out */ const kx = this.trans ? 14 : 60; this.eye.set(damp(this.eye.x, _p.x, kx, dt) , damp(this.eye.y, _p.y, 16, dt), damp(this.eye.z, _p.z, kx, dt)); if (!this.trans) { this.eye.x = _p.x; this.eye.z = _p.z; } cam.position.copy(this.eye).addScaledVector(_s.set(dir.x, 0, dir.z), this.mode === 'swim' ? 0.2 : 0.07); if (this.bike) { const k = smoothstep(0.5, 1, this.bike.k), s = Math.sin(this.yaw), c = Math.cos(this.yaw), ahead = (this.pos.x - this.eye.x) * s + (this.pos.z - this.eye.z) * c, E = eyesFrom(this.bike.pitch, this.bike.model?.fit?.grip ?? BIKE.grip, ahead, this.eye.y - this.pos.y); this.eyesBack = (0.07 + E.back) * k; const back = 0.07 * k + E.level * k; cam.position.x += s * back; cam.position.z += c * back; cam.position.y -= E.down * k; } /* a little behind the eyes, so that the bars are in the picture */ cam.lookAt(_p.copy(cam.position).add(dir)); this.camReady = true; }
    else {
      const T = this.trans, hb = T?.kind === 'climb' ? lerp(0.35, 1.55, smoothstep(0.3, 1, T.t)) : T ? lerp(T.wet ? 0.6 : 1.5, 0.75, T.k ?? 0) : 0, h = T ? hb : this.boat ? this.boat.eyeUp || 0.95 : this.swim ? 0.35 : this.mode === 'sit' ? 0.75 : this.bike?.k > 0 ? 1.45 : 1.55, side = this.boat ? 0 : 0.35, t = _p.copy(this.trans ? this.anchor : this.pos); t.y += h; t.x += Math.cos(this.camYaw) * side; t.z -= Math.sin(this.camYaw) * side; if (!this.camReady) { this.look.copy(t); this.camReady = true; } else if (this.deck && this.carried) this.look.add(_s.copy(this.pos).sub(this.carried)); /* a deck takes the camera along */ this.carried = this.deck ? (this.carried || new THREE.Vector3()).copy(this.pos) : null; this.look.x = damp(this.look.x, t.x, 14, dt); this.look.z = damp(this.look.z, t.z, 14, dt); { const e = Math.abs(t.y - this.look.y); this.look.y = damp(this.look.y, t.y, this.boat || this.swim || T ? 9 : lerp(5.5, 14, smoothstep(0.25, 0.9, e)), dt); }
      this.far = damp(this.far ?? 1, this.boat ? this.boat.camFar || 1.45 : this.deck ? 0.72 : this.bike ? (this.mode === 'sit' ? 0.8 : 1.22) : this.mode === 'run' ? 1.10 : 1, 2.2, dt); const want = this.dist * this.far; let d = want; for (let i = 1; i <= 14; i++) { const q = want * i / 14, x = this.look.x - dir.x * q, y = this.look.y - dir.y * q, z = this.look.z - dir.z * q; let hit = y < W.hf.heightAt(x, z) + 0.22 || !!this.deck?.solid(x, y, z); if (!hit) for (const c of W.col.near(x, z)) if (!c.disabled && (c.kind === 'obb' || c.r > 0.6) && y > c.y0 - 0.1 && y < c.y1 + 0.12 && W.col.inside(c, x, z, 0.12)) { hit = true; break; } if (hit) { d = Math.max(0.5, want * (i - 1) / 14); break; } }
      this.distNow = d < this.distNow ? damp(this.distNow, d, 14, dt) : damp(this.distNow, d, 2.6, dt); cam.position.copy(this.look).addScaledVector(dir, -this.distNow);
      const wl = W.waterAt(cam.position.x, cam.position.z); if (!(this.swim && this.dive < -0.45) && W.hf.heightAt(cam.position.x, cam.position.z) < 0) cam.position.y = Math.max(cam.position.y, wl + 0.16); cam.lookAt(_p.copy(cam.position).add(dir));
    }
    const fov = (isFp ? 68 : 58) + (this.mode === 'run' ? 4 : 0) + (this.bike ? clamp(this.speed - 3, 0, 6) * 1.3 : 0) + (this.boat ? clamp(Math.abs(this.speed), 0, 3) : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = damp(cam.fov, fov, 4, dt); cam.updateProjectionMatrix(); }
    this.under = cam.position.y < W.waterAt(cam.position.x, cam.position.z);
  }
}
const _f = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _w = new THREE.Vector3();
