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
/** The way's direction evened out over a few metres, so nobody jerks from one short segment to the next. */
function headingAt(way, s) {
  const a = way.placeAt(s - 1.6);
  const b = way.placeAt(s + 1.6);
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
  /** Metres to the side that are left over from the way it was on before; they fade. */
  #over = 0;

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
    if (this.s !== null && !this.#joins) this.#over += this.way.aside(this.#lane, this.s);
    this.#joins = this.s !== null;
    this.way = way;
  }

  /** News from the server. */
  tell({ s, lane, speed, power = 0 }) {
    this.#target = { s: this.way.wrap(s), lane, speed, age: 0 };
    this.#power = power;
    if (this.#joins) {
      this.#joins = false;
      this.s = this.#target.s;
      this.#over -= this.way.aside(this.#lane, this.s);
      return;
    }
    if (this.s !== null && Math.abs(this.way.gap(this.#target.s, this.s)) <= JUMP_M) return;
    this.s = this.#target.s;
    this.#lane = lane;
    this.speed = speed;
    this.#over = 0;
    this.step(0);
    this.jumped = true;
  }

  step(dt) {
    if (this.s === null) return;
    const target = this.#target;
    target.age += dt;
    this.speed = damp(this.speed, target.speed, 4, dt);
    // Where the server's rider must be by now; the rest of the gap closes softly.
    const behind = this.way.gap(target.s + target.speed * Math.min(target.age, 2), this.s);
    this.s = this.way.wrap(this.s + this.speed * dt + behind * (1 - Math.exp(-2.2 * dt)));
    this.#lane = damp(this.#lane, target.lane, 2.5, dt);
    this.#over = damp(this.#over, 0, 1.5, dt);
    this.#stand(dt);
    this.#turn(dt);
  }

  /** Both wheels on the ground. */
  #stand(dt) {
    const { way } = this;
    const place = way.placeAt(this.s);
    const [dx, dz] = headingAt(way, this.s);
    const aside = way.aside(this.#lane, this.s) + (this.#joins ? 0 : this.#over);
    this.x = place.x - dz * aside;
    this.z = place.z + dx * aside;
    const near = way.heightAt(this.s);
    // The bridge's floor is made of steps for walkers, too coarse for two wheels.
    const built = place.kind === "deck" || place.kind === "bridge";
    const under = (axle) => (built || (way.solid && !place.kind) ? way.heightAt(this.s - axle) : this.#ground(this.x - dx * axle, this.z - dz * axle, near));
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

  /** Where I am, and where the way takes me at this speed, for a camera that flies along. */
  get whereabouts() {
    const { x, y, z, yaw, speed, way, s } = this;
    const ahead = (seconds) => {
      const at = way.wrap(s + speed * seconds);
      const place = way.placeAt(at);
      return { x: place.x, y: way.heightAt(at), z: place.z };
    };
    return { x, y, z, yaw, speed, ahead };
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
