/**
 * A rider's break at a rest spot (restSpots.js), from the bike to the bench and back: they get off, walk over, stretch
 * and sit down; to ride on they walk back and get on. Pure: it only says where the figure is and what it does.
 */
import { clamp } from "../../bay/src/core/noise.js";
import { restSpot } from "./restSpots.js";

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Getting off or on (seconds). */
const MOUNT_S = 0.8;
const WALK = 1.4;
/** The way back is quicker, so that the bike is ready when the ride goes on (ridePause.js, `getUpS`). */
const BACK = 2.4;
const BACK_S = 2.6;
const STRETCH_S = 12;
/** Those who stand there stretch again after this long. */
const STAND_S = 30;
/** One stands this far beside the bike (bike.js), and before a bench. */
const BESIDE = 0.44;
const BEFORE = 0.62;
/** Under this speed (m/s) the bike stands. */
const STANDS = 0.3;
const TURN = 7;

/**
 * Where a seat's rider ends up: on the bench, or standing beside it when all seats are taken. Null for a spot nobody
 * knows here and for those who come when all places are taken: their break is a plain pause at the bike.
 */
export function restPlace(spotId, seat) {
  const spot = restSpot(spotId);
  if (!spot) return null;
  const { seats, standing } = spot;
  if (seat < seats.length) {
    const at = seats[seat];
    return { yaw: at.yaw, sit: at, y: at.y, x: at.x - Math.sin(at.yaw) * BEFORE, z: at.z - Math.cos(at.yaw) * BEFORE };
  }
  const at = standing[seat - seats.length];
  return at ? { ...at, sit: null } : null;
}

/** The way on foot from a bike ({x, z, yaw}) to the place, as [x, z]. */
export function restWalk(spotId, seat, bike) {
  const side = [Math.cos(bike.yaw), -Math.sin(bike.yaw)];
  const back = [Math.sin(bike.yaw), Math.cos(bike.yaw)];
  const at = (right, behind) => [bike.x + side[0] * right + back[0] * behind, bike.z + side[1] * right + back[1] * behind];
  const place = restPlace(spotId, seat);
  const over = [...restSpot(spotId).way, [place.x, place.z]];
  // One gets off on the left: what lies on the right is reached round the nearer wheel.
  const [dx, dz] = [over[0][0] - bike.x, over[0][1] - bike.z];
  const right = dx * side[0] + dz * side[1] > 0;
  const end = Math.sign(dx * back[0] + dz * back[1]) || 1;
  return [at(-BESIDE, 0), ...(right ? [at(-BESIDE, 1.15 * end), at(0.2, 1.35 * end)] : []), ...over];
}

const lengthOf = (line) => line.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - line[i][0], z - line[i][1]), 0);

export class RestVisit {
  /** 1 on the bike, 0 off it. */
  on = 1;
  /** Back on the bike: the break is over. */
  done = false;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  mode = "stand";
  /** Which way the view is (radians). */
  view;
  #spot;
  #seat;
  #place;
  #ground;
  /** "bike" (still rolling), "off", "go", "stretch", "rest", "back", "on" */
  #stage = "bike";
  #t = 0;
  #line = [];
  #next = 0;
  #pace = WALK;

  /**
   * @param {string} spotId
   * @param {number} seat one with a place there (`restPlace`)
   * @param {{ground: (x: number, z: number, near: number) => number, seated?: boolean}} options seated: they were there before we came
   */
  constructor(spotId, seat, { ground, seated = false }) {
    this.#spot = spotId;
    this.#seat = seat;
    this.#place = restPlace(spotId, seat);
    this.#ground = ground;
    this.view = this.#place.yaw;
    if (!seated) return;
    this.on = 0;
    Object.assign(this, { x: this.#place.x, z: this.#place.z, yaw: this.view, y: this.#place.y });
    this.#rest();
  }

  /** Whether this is the break of that spot and seat. */
  isAt(spotId, seat) {
    return this.#spot === spotId && this.#seat === seat;
  }

  get leaving() {
    return this.#stage === "back" || this.#stage === "on";
  }

  /** Back to the bike; whoever is on the way there already turns round. */
  leave(bike) {
    if (this.leaving) return;
    if (this.#stage === "bike") this.done = true;
    else if (this.#stage === "off") this.#to("on");
    else {
      const walk = restWalk(this.#spot, this.#seat, bike);
      const walked = this.#stage === "go" ? walk.slice(0, this.#next) : walk.slice(0, -1);
      if (this.mode === "sit") [this.x, this.z] = [this.#place.x, this.#place.z];
      this.#line = [[this.x, this.z], ...walked.reverse()];
      this.#next = 1;
      this.#pace = Math.max(BACK, lengthOf(this.#line) / BACK_S);
      this.#to("back");
    }
  }

  /** @param {number} dt @param {{x: number, y: number, z: number, yaw: number, speed: number}} bike */
  step(dt, bike) {
    if (this.done) return;
    this.#t += dt;
    // The ride went on without waiting for them.
    if (this.leaving && bike.speed > 1) {
      this.on = 1;
      this.done = true;
      return;
    }
    switch (this.#stage) {
      case "bike":
        if (bike.speed < STANDS) this.#to("off");
        break;
      case "off":
        this.on = clamp(1 - this.#t / MOUNT_S);
        if (this.on > 0) break;
        this.#line = restWalk(this.#spot, this.#seat, bike);
        this.#next = 1;
        [this.x, this.z] = this.#line[0];
        Object.assign(this, { y: this.#ground(this.x, this.z, bike.y), yaw: bike.yaw, mode: "walk" });
        this.#to("go");
        break;
      case "go":
        if (this.#walk(dt)) this.#to("stretch");
        break;
      case "stretch":
        this.#still("stretch", dt);
        if (this.#t >= STRETCH_S) this.#rest();
        break;
      case "rest":
        if (this.#place.sit) break;
        this.#still("stand", dt);
        if (this.#t >= STAND_S) this.#to("stretch");
        break;
      case "back":
        if (this.#walk(dt)) this.#to("on");
        break;
      case "on":
        this.on = clamp(this.on + dt / MOUNT_S);
        this.done = this.on >= 1;
        break;
    }
  }

  #to(stage) {
    this.#stage = stage;
    this.#t = 0;
  }

  #rest() {
    this.#to("rest");
    this.speed = 0;
    const { sit, yaw } = this.#place;
    if (sit) Object.assign(this, { x: sit.x, y: sit.y, z: sit.z, yaw, mode: "sit" });
    else this.mode = "stand";
  }

  #still(mode, dt) {
    this.speed = 0;
    this.mode = mode;
    this.y = this.#ground(this.x, this.z, this.y);
    this.#face(this.view, dt);
  }

  #face(yaw, dt) {
    this.yaw += wrapAngle(yaw - this.yaw) * (1 - Math.exp(-TURN * dt));
  }

  /** @returns {boolean} whether the end of the line is reached */
  #walk(dt) {
    let left = this.#pace * dt;
    while (this.#next < this.#line.length) {
      const [x, z] = this.#line[this.#next];
      const [dx, dz] = [x - this.x, z - this.z];
      const away = Math.hypot(dx, dz);
      if (away > left) {
        this.x += (dx / away) * left;
        this.z += (dz / away) * left;
        this.#face(Math.atan2(-dx, -dz), dt);
        break;
      }
      left -= away;
      [this.x, this.z] = [x, z];
      this.#next += 1;
    }
    // From the bench the ground is under the seat.
    this.y = this.#ground(this.x, this.z, this.y - (this.mode === "sit" ? 0.45 : 0));
    this.speed = this.#pace;
    this.mode = this.#pace > 2.6 ? "run" : "walk";
    return this.#next >= this.#line.length;
  }
}
