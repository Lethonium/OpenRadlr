/**
 * My own bicycle in a ride through the bay. To the bay's person (player.js) it is a bicycle like the ones they can
 * take, but the server moves it: the rail follows my rider's distance, and the camera turns along with the road.
 */
import { clamp } from "../../bay/src/core/noise.js";
import { bikeKey, makeBike } from "./bikes.js";
import { placeBike } from "./ferry.js";
import { Rail, groundOf } from "./rail.js";
import { RestVisit, restPlace } from "./restVisit.js";

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** After looking around by hand, the view swings back behind the rider (seconds). */
const LOOK_BACK_S = 2.5;

export class GuidedBike {
  #world;
  #lastYaw = null;
  #still = 0;
  #key = null;
  #deck = null;
  /** How far I am on it: 1 in the saddle, 0 on foot, for a break at a rest spot. */
  k = 1;
  #visit = null;
  #toldBefore = false;
  /** @type {{ferries: import("./ferry.js").Ferries, boat: number, place: number} | null} my place on the ferry */
  #aboard = null;
  /** The camera has to be set anew: I just came on board. */
  #boarded = false;
  /** Where the camera looks from, turned from straight behind (radians): the side view. */
  side = 0;

  /** @param {object} world @param {ReturnType<import("./figure.js").figureOf>} figure @param {import("./ways.js").Way} way */
  constructor(world, figure, way) {
    this.#world = world;
    this.rail = new Rail({ way, ground: groundOf(world) });
    this.ride(figure);
  }

  /** Gives me the bicycle of this figure, unless it is the one I have. */
  ride(figure) {
    const key = bikeKey(figure);
    if (key === this.#key) return;
    this.#key = key;
    this.model?.object.removeFromParent();
    this.model?.dispose();
    this.model = makeBike(this.#world.ctx, figure);
    this.object = this.model.object;
    this.#world.scene.add(this.object);
  }

  get v() {
    return this.rail.speed;
  }

  get pitch() {
    return this.rail.pitch;
  }

  get lean() {
    return this.rail.lean;
  }

  get state() {
    return { ...this.rail.state, on: this.k, fit: this.model.fit };
  }

  mount(person) {
    person.bike = this;
  }

  /** The bay's person asks for these on its bicycles; mine is only left for a break (`rest`) and with the ride. */
  release() {}
  dismount() {}

  /** Where I take my break: the server's `rest` of my rider, null for none. */
  rest(rest) {
    const seated = !this.#toldBefore;
    this.#toldBefore = true;
    if (rest && restPlace(rest.spot, rest.seat)) {
      if (this.#visit?.isAt(rest.spot, rest.seat) && !this.#visit.leaving) return;
      this.#visit = new RestVisit(rest.spot, rest.seat, { ground: groundOf(this.#world), seated });
    } else this.#visit?.leave(this.rail);
  }

  /** My place on the ferry, null when I'm not on board. After it the rail begins anew, on the other side. */
  board(ferries, ferry) {
    if (!ferry) {
      this.#aboard = null;
      return;
    }
    if (this.#aboard?.boat === ferry.boat && this.#aboard.place === ferry.place) return;
    this.#aboard = { ferries, boat: ferry.boat, place: ferry.place };
    this.#boarded = true;
    this.#visit = null;
    this.rail.s = null;
  }

  /** One step of my person, called by player.js instead of walking. */
  control(person, dt) {
    const { rail } = this;
    if (this.#aboard) return this.#onDeck(person, dt);
    person.deck = null;
    rail.step(dt);
    if (rail.s === null) return;
    this.#visit?.step(dt, rail);
    if (this.#visit?.done) this.#visit = null;
    this.k = this.#visit?.on ?? 1;
    if (this.k <= 0) return this.#onFoot(person, dt);
    const yaw = rail.yaw;
    person.pos.set(rail.x, rail.y, rail.z);
    person.vel.set(-Math.sin(yaw) * rail.speed, 0, -Math.cos(yaw) * rail.speed);
    Object.assign(person, { yaw, speed: rail.speed, mode: "ride", grounded: true, turn: clamp(-rail.steer * 2, -1, 1), surface: this.#world.surfaceAt(rail.x, rail.z) });
    this.#lookAlong(person, dt);
  }

  #onFoot(person, dt) {
    const { x, y, z, yaw, speed, mode } = this.#visit;
    person.pos.set(x, y, z);
    person.vel.set(-Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed);
    Object.assign(person, { yaw, speed, mode, grounded: true, turn: 0, surface: this.#world.surfaceAt(x, z) });
    this.#lookAlong(person, dt);
  }

  #onDeck(person, dt) {
    const { ferries, boat, place } = this.#aboard;
    const at = ferries.deck(boat, place);
    this.k = 0;
    this.#deck = at;
    person.pos.set(at.x, at.y, at.z);
    person.vel.set(0, 0, 0);
    Object.assign(person, { yaw: at.yaw, speed: 0, mode: at.mode, grounded: true, turn: 0, surface: "timber", deck: at });
    if (this.#boarded) {
      this.#boarded = false;
      this.faceRoad(person);
    } else this.#turnAlong(person, dt, ferries.turned(boat));
  }

  /** Where the camera looks when nobody turns it: along the road, over the rail of the ferry, or at the view of a rest spot. */
  get #ahead() {
    if (this.#aboard) return this.#deck.ahead;
    const visit = this.#visit;
    return visit && this.k < 1 && !visit.leaving ? visit.view : this.rail.yaw + this.side;
  }

  #lookAlong(person, dt) {
    const { rail } = this;
    if (rail.jumped) {
      rail.jumped = false;
      this.faceRoad(person);
      return;
    }
    this.#turnAlong(person, dt, rail.turned);
  }

  /** The view turns along with what carries me, and swings back a while after I turned it by hand. */
  #turnAlong(person, dt, turned) {
    const byHand = this.#lastYaw !== null && Math.abs(wrapAngle(person.camYaw - this.#lastYaw)) > 0.002;
    this.#still = byHand ? 0 : this.#still + dt;
    person.camYaw += turned;
    if (this.#still > LOOK_BACK_S) person.camYaw += wrapAngle(this.#ahead - person.camYaw) * (1 - Math.exp(-1.2 * dt));
    this.#lastYaw = person.camYaw;
  }

  /** The camera behind (or beside) the rider at once, or facing the view of their rest spot. */
  faceRoad(person) {
    person.camYaw = this.#ahead;
    person.camReady = false;
    this.#lastYaw = person.camYaw;
  }

  show() {
    if (this.#aboard) {
      const { ferries, boat, place } = this.#aboard;
      placeBike(this.model, ferries.bike(boat, place));
    } else if (this.rail.s !== null) this.rail.place(this.model);
    this.model.lod(this.#world.camera.position.distanceTo(this.object.position));
  }
}
