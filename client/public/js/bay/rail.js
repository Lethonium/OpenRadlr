/**
 * A bicycle on one of the island's ways (ways.js). The server says how far a rider is, in which lane and how fast; the rail moves there
 * smoothly and works out where the wheels stand, how the bike leans and how the legs turn.
 */
import { BIKE } from "../../bay/src/bike-model.js";
import { clamp } from "../../bay/src/core/noise.js";

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const GRAVITY = 9.8;
/** Metres off a rider's place that are no longer ridden out but jumped (a teleport, the first news). */
const JUMP_M = 25;
/** Two lines that meet at a junction lie at most this far apart: a rider glides from the one to the other. */
const GLIDE_M = 8;
/** The way's direction evened out over a few metres, so nobody jerks from one short segment to the next. */
export function headingAt(way, s) {
  // Not across the sea to the ferry's other harbour.
  const [from, to] = way.stretch?.(s) ?? [-Infinity, Infinity];
  const a = way.placeAt(Math.max(from, s - 1.6));
  const b = way.placeAt(Math.min(to - 0.01, s + 1.6));
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [(b.x - a.x) / length, (b.z - a.z) / length];
}

export class Rail {
  /** The way it is on (ways.js). */
  way;
  #ground;
  #target = { s: 0, lane: 1, speed: 0, age: 0 };
  /** Metres along the way; null until the first news. */
  s = null;
  speed = 0;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  lean = 0;
  steer = 0;
  /** True once after a jump, for a camera that should jump along. */
  jumped = false;
  #lane = 1;
  #power = 0;
  #yawRate = 0;
  #crank;
  #roll = 0;
  #pedal = 0;
  #stopped = 0;
  #joins = false;
  /** What is left over of the step from the line it rode before to this one (metres east and south); it fades. */
  #slip = { x: 0, z: 0 };

  /**
   * @param {{way: import("./ways.js").Way, ground: (x: number, z: number, near: number) => number, crank?: number}} options
   *   ground: height under a wheel, near: the way's own height there
   */
  constructor({ way, ground, crank = 0 }) {
    this.way = way;
    this.#ground = ground;
    this.#crank = crank;
  }

  /** Rides on along another way that is here already: the next news says where on it. */
  follow(way) {
    if (way === this.way) return;
    this.#joins = this.s !== null;
    this.way = way;
  }

  /** News from the server. */
  tell({ s, lane, speed, power = 0 }) {
    this.#target = { s: this.way.wrap(s), lane, speed, age: 0 };
    this.#power = power;
    const joins = this.#joins;
    this.#joins = false;
    if (!joins && this.s !== null && Math.abs(this.way.gap(this.#target.s, this.s)) <= JUMP_M) return;
    const before = this.s;
    this.s = this.#target.s;
    // Onto another way, or another stretch of this one: on from where it is drawn.
    if (before !== null && this.#glide()) return;
    this.#lane = lane;
    this.speed = speed;
    this.#slip = { x: 0, z: 0 };
    this.step(0);
    this.jumped = true;
  }

  /** Keeps the step from the place drawn last to the one at `s`, to be faded; false if it is too long for that. */
  #glide() {
    const { x, z } = this.#on(this.s);
    const slip = { x: this.x - x, z: this.z - z };
    if (Math.hypot(slip.x, slip.z) > GLIDE_M) return false;
    this.#slip = slip;
    return true;
  }

  /** The place in its lane at `s` metres, and the way's direction there. */
  #on(s) {
    const place = this.way.placeAt(s);
    const [dx, dz] = headingAt(this.way, s);
    const aside = this.way.aside(this.#lane, s);
    return { x: place.x - dz * aside, z: place.z + dx * aside, dx, dz, kind: place.kind };
  }

  step(dt) {
    if (this.s === null) return;
    const target = this.#target;
    target.age += dt;
    this.speed = damp(this.speed, target.speed, 4, dt);
    // Where the server's rider must be by now; the rest of the gap closes softly.
    const behind = this.way.gap(target.s + target.speed * Math.min(target.age, 2), this.s);
    const goes = this.speed * dt + behind * (1 - Math.exp(-2.2 * dt));
    // Who is ahead of their place waits for it; nobody who rides rolls backwards.
    this.s = this.way.wrap(this.s + (target.speed > 0 ? Math.max(0, goes) : goes));
    this.#lane = damp(this.#lane, target.lane, 2.5, dt);
    this.#slip.x = damp(this.#slip.x, 0, 1.5, dt);
    this.#slip.z = damp(this.#slip.z, 0, 1.5, dt);
    this.#stand(dt);
    this.#turn(dt);
  }

  /** Both wheels on the ground. */
  #stand(dt) {
    const { way } = this;
    const { x, z, dx, dz, kind } = this.#on(this.s);
    this.x = x + this.#slip.x;
    this.z = z + this.#slip.z;
    const near = way.heightAt(this.s);
    // The bridge's floor is made of steps for walkers, too coarse for two wheels.
    const built = kind === "deck" || kind === "bridge";
    const under = (axle) => (built || (way.solid && !kind) ? way.heightAt(this.s - axle) : this.#ground(this.x - dx * axle, this.z - dz * axle, near));
    const front = under(BIKE.zf);
    const rear = under(BIKE.zr);
    const y = (front + rear) / 2;
    const pitch = clamp(Math.atan2(front - rear, BIKE.zr - BIKE.zf), -0.3, 0.3);
    this.y = dt ? damp(this.y, y, 16, dt) : y;
    this.pitch = dt ? damp(this.pitch, pitch, 9, dt) : pitch;
    const yaw = Math.atan2(-dx, -dz);
    const before = this.yaw;
    this.yaw = dt ? before + wrapAngle(yaw - before) * (1 - Math.exp(-9 * dt)) : yaw;
    /** How much it turned in this step (radians), for a camera that turns along. */
    this.turned = wrapAngle(this.yaw - before);
    if (dt) this.#yawRate = damp(this.#yawRate, this.turned / dt, 6, dt);
  }

  #turn(dt) {
    const v = this.speed;
    const settle = dt || 1;
    const bank = clamp(Math.atan((v * this.#yawRate) / GRAVITY), -0.4, 0.4) + (this.#stopped > 0.5 ? 0.1 : 0);
    this.lean = damp(this.lean, bank, 6, settle);
    this.steer = damp(this.steer, clamp(v > 0.5 ? Math.atan((this.#yawRate * (BIKE.zr - BIKE.zf)) / v) : 0, -0.5, 0.5), 8, settle);
    this.#roll += (v / BIKE.r) * dt;
    const pedalling = this.#power > 5 && v > 0.4;
    this.#pedal = damp(this.#pedal, pedalling ? 1 : 0, 5, dt);
    if (pedalling) this.#crank += (clamp(55 + this.#power / 9, 60, 98) / 60) * 2 * Math.PI * dt;
    this.#stopped = damp(this.#stopped, v < 0.5 ? 1 : 0, 5, dt);
  }

  /** What the figure needs to sit and pedal. */
  get state() {
    return { crank: this.#crank, steer: this.steer, on: 1, stop: this.#stopped, rush: clamp((this.#power - 120) / 330), pedal: this.#pedal, tilt: this.lean, ring: 0 };
  }

  /** Puts a bicycle (createBike) and the figure on it where they are. */
  place(bike, figure = null) {
    for (const object of figure ? [bike.object, figure] : [bike.object]) {
      object.position.set(this.x, this.y, this.z);
      object.rotation.set(this.pitch, this.yaw, this.lean, "YXZ");
    }
    bike.set(this.steer, this.#crank, this.#roll, 0);
  }
}

/** The height under a wheel in a bay world: the ground, or a deck at about the way's height. */
export const groundOf = (world) => (x, z, near) => Math.max(world.hf.heightAt(x, z), world.col.topAt(x, z, near + 0.75).y);
