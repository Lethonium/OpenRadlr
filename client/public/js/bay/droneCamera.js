/**
 * The drone over a ride on the islands. It is not fixed to the bicycle: it flies after it with a weight of its own, so it falls back when
 * the rider sprints, swings wide through bends and drifts from side to side. It flies over the trees, and where a crown would hide the
 * rider it looks for another angle.
 *
 * @typedef {{x: number, y: number, z: number}} Place y up; a yaw of 0 looks along -z
 */
import { clamp } from "../../bay/src/core/noise.js";

/** Its usual place: metres from the rider, and how steeply it looks down (radians). */
const DISTANCE = 22;
const STEEP = 0.7;
/** How far it wanders from there: to each side and up and down (radians), nearer and further (metres). */
const DRIFT = { side: 0.55, steep: 0.08, distance: 2.5 };
/** Its pull towards the place it wants (1/s), and how much of the rider's speed it flies along with by itself. */
const PULL = 1.1;
const ALONG = 0.85;
/** The hardest it speeds up, brakes and turns (m/s²). */
const THRUST = 6;
/** How fast it follows the road's direction and goes over to another angle (1/s). */
const FOLLOW = 0.5;
const CHANGE = 1;
/** Metres over the ground that it wants, and that it never goes below. */
const CLEAR = 6;
const LOWEST = 1.5;
/** The rider's chest (metres), and how far ahead of it along the road the drone looks: the road and the horizon belong in the picture. */
const CHEST = 1;
const LOOK_AHEAD = 10;
/** The moments of the ride ahead for which it plans its angle (seconds): it takes a while to get there. */
const PLAN = [0.7, 1.4, 2.1, 2.8, 3.5, 4.3, 5.2, 6.2];
/** So much better (share of those moments in which the rider is in sight) an angle has to be to change to it. */
const WORTH = 0.05;
/** Further than this from its rider (metres) it does not fly but is there. */
const JUMP_M = 60;
const LONGEST_STEP = 1 / 30;

/** Angles to try when leaves are in the way: turned from its place, and steeper (radians); `effort`: the further from its usual one, the more sight it must bring. */
const ANGLES = [0, 0.4, 0.8, 1.2, 1.6]
  .flatMap((turn) => [0, 0.2, 0.4].flatMap((steeper) => (turn ? [{ turn, steeper }, { turn: -turn, steeper }] : [{ turn, steeper }])))
  .map((angle) => ({ ...angle, effort: 0.1 * Math.abs(angle.turn) + 0.15 * angle.steeper }));

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (rate, dt) => 1 - Math.exp(-rate * dt);
const wave = (time, period, from = 0) => Math.sin((2 * Math.PI * time) / period + from);

export class DroneCamera {
  /** Where it is, and the point it looks at. */
  eye = { x: 0, y: 0, z: 0 };
  target = { x: 0, y: 0, z: 0 };
  #sees;
  #floorAt;
  #still;
  #speed = { x: 0, y: 0, z: 0 };
  /** The rider's speed, evened out (m/s). */
  #along = { x: 0, z: 0 };
  #flying = false;
  #last = null;
  #time = 0;
  #heading = 0;
  #angle = ANGLES[0];
  #turn = 0;
  #steeper = 0;
  /** Of each angle how much it is worth, and which one is looked at next: one in every step. */
  #worth = ANGLES.map(({ effort }) => -effort);
  #next = 0;

  /**
   * @param {{sees: (eye: Place, at: Place) => boolean, floorAt: (x: number, z: number) => number, still?: boolean}} options
   *   sees: nothing stands between the two; floorAt: the height of the ground or the water; still: no drifting (reduced motion)
   */
  constructor({ sees, floorAt, still = false }) {
    this.#sees = sees;
    this.#floorAt = floorAt;
    this.#still = still;
  }

  /** Begins at the place of the camera that was used before. */
  takeOff({ x, y, z }) {
    Object.assign(this.eye, { x, y, z });
    Object.assign(this.#speed, { x: 0, y: 0, z: 0 });
    this.#flying = true;
    this.#last = null;
  }

  /** The next picture is taken from its place at once, without a flight there. */
  land() {
    this.#flying = false;
    this.#last = null;
  }

  /** One step after the rider, whose `y` is the road's. @param {Place & {yaw: number, speed: number, ahead?: (seconds: number) => Place}} rider ahead: where the road takes them @param {number} dt seconds */
  update(rider, dt) {
    const far = this.#last && Math.hypot(rider.x - this.#last.x, rider.z - this.#last.z) > JUMP_M;
    if (!this.#flying || far) this.#beThere(rider);
    else if (!this.#last) this.#aim(rider);
    this.#last = { x: rider.x, z: rider.z };
    for (let left = dt; left > 1e-6; left -= LONGEST_STEP) this.#step(rider, Math.min(left, LONGEST_STEP));
    this.target.x = rider.x - Math.sin(this.#heading) * LOOK_AHEAD;
    this.target.y = rider.y + CHEST;
    this.target.z = rider.z - Math.cos(this.#heading) * LOOK_AHEAD;
  }

  /** Takes over the rider's direction and speed. */
  #aim({ yaw, speed }) {
    this.#heading = yaw;
    this.#along = { x: -Math.sin(yaw) * speed, z: -Math.cos(yaw) * speed };
  }

  #beThere(rider) {
    this.#aim(rider);
    ANGLES.forEach(() => this.#look(rider));
    this.#choose();
    this.#turn = this.#angle.turn;
    this.#steeper = this.#angle.steeper;
    Object.assign(this.eye, this.#placeAt(rider, this.#turn, this.#steeper));
    Object.assign(this.#speed, { ...this.#along, y: 0 });
    this.#flying = true;
  }

  #step(rider, dt) {
    this.#time += dt;
    this.#heading += wrapAngle(rider.yaw - this.#heading) * near(FOLLOW, dt);
    const speed = { x: -Math.sin(rider.yaw) * rider.speed, z: -Math.cos(rider.yaw) * rider.speed };
    for (const k of ["x", "z"]) this.#along[k] += (speed[k] - this.#along[k]) * near(1.5, dt);
    this.#look(rider);
    this.#choose();
    this.#turn += (this.#angle.turn - this.#turn) * near(CHANGE, dt);
    this.#steeper += (this.#angle.steeper - this.#steeper) * near(CHANGE, dt);

    const goal = this.#placeAt(rider, this.#turn, this.#steeper);
    const push = {};
    for (const k of ["x", "y", "z"]) push[k] = PULL * PULL * (goal[k] - this.eye[k]) + 2 * PULL * (ALONG * (this.#along[k] ?? 0) - this.#speed[k]);
    const hard = Math.max(1, Math.hypot(push.x, push.y, push.z) / THRUST);
    for (const k of ["x", "y", "z"]) {
      this.#speed[k] += (push[k] / hard) * dt;
      this.eye[k] += this.#speed[k] * dt;
    }
    const lowest = this.#floorAt(this.eye.x, this.eye.z) + LOWEST;
    if (this.eye.y < lowest) {
      this.eye.y = lowest;
      this.#speed.y = Math.max(0, this.#speed.y);
    }
  }

  /** Where it wants to be: behind the rider, `turn` to the right of that and `steeper` than usual. */
  #placeAt({ x, y, z }, turn, steeper) {
    const drift = this.#still ? 0 : 1;
    const t = this.#time;
    const yaw = this.#heading + turn + drift * DRIFT.side * (0.65 * wave(t, 43) + 0.35 * wave(t, 19, 1));
    const steep = clamp(STEEP + steeper + drift * DRIFT.steep * wave(t, 29, 2), 0.3, 1.35);
    const distance = DISTANCE + drift * DRIFT.distance * wave(t, 37, 4);
    const place = { x: x + Math.sin(yaw) * Math.cos(steep) * distance, y: y + CHEST + Math.sin(steep) * distance, z: z + Math.cos(yaw) * Math.cos(steep) * distance };
    place.y = Math.max(place.y, this.#floorAt(place.x, place.z) + CLEAR);
    return place;
  }

  /** Looks along the road ahead from the next angle in turn. */
  #look(rider) {
    const angle = ANGLES[this.#next];
    const ahead = rider.ahead ?? ((s) => ({ x: rider.x + this.#along.x * s, y: rider.y, z: rider.z + this.#along.z * s }));
    const seen = PLAN.filter((s) => {
      const at = ahead(s);
      return this.#sees(this.#placeAt(at, angle.turn, angle.steeper), { ...at, y: at.y + CHEST });
    });
    this.#worth[this.#next] = seen.length / PLAN.length - angle.effort;
    this.#next = (this.#next + 1) % ANGLES.length;
  }

  /** Goes over to the angle from which the rider stays in sight best, if it is worth the way. */
  #choose() {
    const best = this.#worth.indexOf(Math.max(...this.#worth));
    if (this.#worth[best] > this.#worth[ANGLES.indexOf(this.#angle)] + WORTH) this.#angle = ANGLES[best];
  }
}
