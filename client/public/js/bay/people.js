/**
 * Everybody else in the bay: riders on their ways, walkers on foot, swimming, on a bicycle or in a boat. Only the
 * nearest few get a body, and a body that is no longer needed is used again for the next person.
 */
import * as THREE from "../../bay/lib/three.module.min.js";
import { EMOTES } from "../../bay/src/emotes.js";
import { bikeKey, makeBike } from "./bikes.js";
import { inQueue, placeBike } from "./ferry.js";
import { figureOf } from "./figure.js";
import { Rail, groundOf } from "./rail.js";
import { RestVisit, restPlace } from "./restVisit.js";
import { shownMode, Trail } from "./roam.js";
import { wayOf } from "./ways.js";

/** Nobody farther away than this is drawn, no name farther than that (metres). */
const RANGE_M = 260;
const NAME_M = 70;
/** Beyond this a body moves only every third frame. */
const CALM_M = 40;
/** Walkers are shown this much late, between two of their messages (seconds). */
const LATE_S = 0.22;
/** Riders this near see what a walker does for them (metres). */
const MEET_M = 40;
const WHEEL_M = 0.345;
const KAYAK = "#2a6fb0";
const HEAD_M = { sit: 1.25, swim: 0.7, tread: 0.7, paddle: 1.5, sail: 2.3 };
const _head = new THREE.Vector3();

export class People {
  #world;
  #labels;
  #max;
  #now;
  #lengths;
  #others = new Map();
  /** Bodies nobody uses at the moment. */
  #spare = [];
  #made = 0;
  #frame = 0;
  #nearest = "";
  #sharp = [];
  /** How many there are: walkers (without me) and riders. Bots are left out: the server lists only as many as fit. */
  counts = { walking: 0, riding: 0 };
  /** @type {import("./ferry.js").Ferries | null} the world's ferries, for riders on them and on their piers */
  ferries = null;

  /**
   * @param {object} world the bay (bay/src/world.js), built
   * @param {{labels: HTMLElement, routes?: {id: string, length_m: number}[], now?: () => number}} options labels: the layer the names
   *   float in; routes: the server's routes, for how long each is there; now: milliseconds
   */
  constructor(world, { labels, routes = [], now = () => performance.now() }) {
    this.#world = world;
    this.#labels = labels;
    this.#max = world.ctx.quality.lean ? 6 : 12;
    this.#now = now;
    this.#lengths = Object.fromEntries(routes.map(({ id, length_m }) => [id, length_m]));
    world.extraMovers = () => this.#sharp;
  }

  /** @returns {Iterable<{kind: "ride" | "walk", bot?: boolean, x: number, y: number, z: number}>} for the map */
  get places() {
    return this.#others.values();
  }

  /**
   * The riders of the world, each on the way of their route or on board of the ferry; those of a route elsewhere are left out.
   * @param {object[]} riders `distance` in metres of their route
   * @param {{myId?: number | null, lengths?: Record<string, number>}} options lengths: how long a route is on the server, where it is known better than from the server's list; without either it is as long as its way; between: the way of a road between two routes, by its id
   */
  setRiders(riders, { myId = null, lengths = {}, between = null } = {}) {
    const seen = new Set();
    const on = (rider) => wayOf(rider.route) ?? between?.[rider.route] ?? this.ferries?.way(rider.route) ?? null;
    const aboard = (rider) => (this.ferries && rider.ferry?.boat !== undefined ? rider.ferry : null);
    const here = riders.filter((rider) => aboard(rider) ?? on(rider));
    for (const rider of here) {
      if (rider.id === myId) continue;
      const way = on(rider);
      const known = this.#others.has(`r${rider.id}`);
      const other = this.#other(`r${rider.id}`, "ride", rider, seen);
      Object.assign(other, { id: rider.id, bot: Boolean(rider.is_bot), app: rider.app, aboard: aboard(rider) });
      if (other.aboard) {
        // They come off it on the other side.
        other.rail = other.visit = null;
        continue;
      }
      if (other.rail) other.rail.follow(way);
      else other.rail = new Rail({ way, ground: groundOf(this.#world), crank: rider.id % 6 });
      const s = (rider.distance * way.length) / (lengths[rider.route] ?? this.#lengths[rider.route] ?? way.length);
      other.rail.tell({ ...inQueue(this.ferries, rider, s), speed: rider.speed, power: rider.power });
      this.#rest(other, rider.rest ?? null, !known);
    }
    this.#forget("ride", seen);
    this.counts.riding = here.filter((rider) => !rider.is_bot).length;
  }

  /** Starts or ends a rider's break at a rest spot. @param {boolean} seated whether they were there before we came */
  #rest(other, rest, seated) {
    if (rest && restPlace(rest.spot, rest.seat)) {
      if (other.visit?.isAt(rest.spot, rest.seat) && !other.visit.leaving) return;
      other.visit = new RestVisit(rest.spot, rest.seat, { ground: groundOf(this.#world), seated });
    } else other.visit?.leave(other.rail);
  }

  /**
   * The rider a walker at `at` waves to: the nearest one, but those who can read a cheer first. Their place goes on moving with them.
   * @returns {{id: number, name: string, bot: boolean, app?: string, x: number, z: number} | null}
   */
  riderNear(at) {
    let best = null;
    let bestM = Infinity;
    for (const other of this.#others.values()) {
      if (!other.rail) continue;
      const away = Math.hypot(other.rail.x - at.x, other.rail.z - at.z);
      const rank = away + (other.bot || other.app ? MEET_M : 0);
      if (away < MEET_M && rank < bestM) [best, bestM] = [other, rank];
    }
    return best;
  }

  /** The other walkers, as the server lists them. */
  setWalkers(walkers) {
    const seen = new Set();
    for (const walker of walkers) {
      const other = this.#other(`w${walker.id}`, "walk", walker, seen);
      other.trail ??= new Trail();
      other.trail.add(this.#now() / 1000, { x: walker.x, y: walker.y, z: walker.z, yaw: walker.yaw });
      other.mode = shownMode(walker.mode);
      other.speed = walker.speed;
    }
    this.#forget("walk", seen);
    this.counts.walking = walkers.length;
  }

  #other(key, kind, person, seen) {
    seen.add(key);
    let other = this.#others.get(key);
    if (!other) this.#others.set(key, (other = { key, kind, name: person.name, wait: 0 }));
    if (!other.figure || other.look !== person.look) {
      other.look = person.look;
      other.figure = figureOf(person);
      this.#release(other);
    }
    return other;
  }

  #forget(kind, seen) {
    for (const other of [...this.#others.values()]) if (other.kind === kind && !seen.has(other.key)) this.#drop(other);
  }

  #drop(other) {
    this.#release(other);
    other.label?.remove();
    this.#others.delete(other.key);
  }

  /** The connection is gone: nobody is known any more. */
  clear() {
    for (const other of [...this.#others.values()]) this.#drop(other);
    this.counts = { walking: 0, riding: 0 };
  }

  // --- bodies ------------------------------------------------------------------

  #take(other) {
    const { avatar, jacket } = other.figure;
    const fits = this.#spare.filter((body) => body.avatar === avatar);
    // Rather one that has the right bicycle already.
    const index = this.#spare.indexOf(fits.find((body) => body.bikeKey === bikeKey(other.figure)) ?? fits[0]);
    if (index >= 0) {
      const [body] = this.#spare.splice(index, 1);
      body.rig.setColors({ jacket });
      body.rig.object.visible = true;
      other.body = body;
      return;
    }
    if (this.#made >= this.#max) {
      if (!this.#spare.length) return;
      this.#scrap(this.#spare.shift());
    }
    this.#made++;
    other.coming = true;
    this.#world.makePerson({ avatar, jacket }).then(
      (rig) => {
        other.coming = false;
        const body = { rig, avatar };
        rig.onEvent = (event) => event === "clap" && this.#world.sound("clap", { pos: rig.object.position });
        if (this.#others.get(other.key) === other && !other.body && other.figure.avatar === avatar) other.body = body;
        else this.#park(body);
      },
      (error) => {
        other.coming = false;
        this.#made--;
        console.warn("bay: no figure", error.message);
      },
    );
  }

  #park(body) {
    for (const thing of [body.rig, body.bike, body.kayak, body.catamaran]) if (thing) thing.object.visible = false;
    this.#spare.push(body);
  }

  #release(other) {
    if (!other.body) return;
    this.#park(other.body);
    other.body = null;
  }

  #scrap(body) {
    this.#made--;
    for (const thing of [body.rig, body.bike, body.kayak, body.catamaran]) {
      thing?.object.removeFromParent();
      thing?.dispose?.();
    }
  }

  // --- once per frame --------------------------------------------------------------

  step(dt) {
    this.#frame++;
    const eye = this.#world.camera.position;
    const near = [];
    for (const other of this.#others.values()) {
      this.#move(other, dt);
      other.d = Math.hypot(other.x - eye.x, other.y - eye.y, other.z - eye.z);
      if (other.d < RANGE_M) near.push(other);
      else this.#release(other);
      this.#name(other);
    }
    near.sort((a, b) => a.d - b.d);
    // First the far ones give their bodies back, then the near ones take them.
    for (const other of near.slice(this.#max)) this.#release(other);
    for (const other of near.slice(0, this.#max)) {
      if (!other.body && !other.coming) this.#take(other);
      if (other.body) this.#show(other, dt);
    }
    this.#sharpen(near);
  }

  #move(other, dt) {
    if (other.aboard) {
      other.deck = this.ferries.deck(other.aboard.boat, other.aboard.place);
      const { x, y, z, yaw, mode } = other.deck;
      Object.assign(other, { x, y, z, yaw, mode, speed: 0 });
    } else if (other.rail) {
      other.rail.step(dt);
      other.visit?.step(dt, other.rail);
      if (other.visit?.done) other.visit = null;
      const at = other.visit?.on <= 0 ? other.visit : other.rail;
      other.x = at.x;
      other.y = at.y;
      other.z = at.z;
    } else Object.assign(other, other.trail.at(this.#now() / 1000 - LATE_S));
  }

  /** The nearest three are told to the picture's upscaling, which keeps moving things sharp. */
  #sharpen(near) {
    const objects = near.filter((other) => other.body && other.d < 60).slice(0, 3).map((other) => other.body.rig.object);
    const ids = objects.map((object) => object.id).join();
    if (ids === this.#nearest) return;
    this.#nearest = ids;
    this.#sharp = objects.map((object) => ({ object, half: new THREE.Vector3(0.55, 1.1, 0.95), centre: new THREE.Vector3(0, 1.02, 0), self: false }));
    this.#world.movers();
  }

  #show(other, dt) {
    const { body } = other;
    const mode = other.kind === "ride" ? "ride" : other.mode;
    other.wait += dt;
    const moves = other.d < CALM_M || (this.#frame + body.rig.object.id) % 3 === 0;
    for (const [kind, thing] of [["ride", body.bike], ["paddle", body.kayak], ["sail", body.catamaran]]) if (thing) thing.object.visible = kind === mode;
    let state;
    if (mode === "ride") state = this.#onBike(other, dt);
    else if (mode === "paddle" || mode === "sail") state = this.#inBoat(other, mode, dt);
    else {
      body.rig.object.position.set(other.x, other.y, other.z);
      body.rig.object.rotation.set(0, other.yaw, 0, "YXZ");
      state = { mode: EMOTES[mode]?.move ?? mode, speed: other.speed, turn: 0 };
    }
    if (!moves) return;
    body.rig.setState({ floor: null, ground: null, gaze: null, ...state });
    body.rig.update(Math.min(other.wait, 0.1), this.#world.time);
    other.wait = 0;
  }

  #onBike(other, dt) {
    const { body } = other;
    // What a walker takes is one of the bay's bicycles.
    const figure = other.kind === "ride" ? other.figure : { ...other.figure, bike: "touring" };
    const key = bikeKey(figure);
    if (body.bikeKey !== key) {
      body.bike?.object.removeFromParent();
      body.bike?.dispose();
      body.bike = this.#add(makeBike(this.#world.ctx, figure));
      body.bikeKey = key;
    }
    body.bike.object.visible = true;
    body.bike.lod(other.d);
    if (other.aboard) return this.#onDeck(other);
    if (other.visit?.on <= 0) {
      other.rail.place(body.bike);
      const { x, y, z, yaw, mode, speed } = other.visit;
      body.rig.object.position.set(x, y, z);
      body.rig.object.rotation.set(0, yaw, 0, "YXZ");
      return { mode, speed, turn: 0 };
    }
    if (other.rail) {
      other.rail.place(body.bike, body.rig.object);
      return { mode: "ride", speed: other.rail.speed, turn: 0, ride: { ...other.rail.state, on: other.visit?.on ?? 1, fit: body.bike.fit } };
    }
    // Only their place and speed are known.
    const wheel = (other.wheel ??= { roll: 0, crank: 0 });
    const rolls = other.speed > 0.4;
    wheel.roll += (other.speed / WHEEL_M) * dt;
    if (rolls) wheel.crank += other.speed * dt;
    for (const object of [body.bike.object, body.rig.object]) {
      object.position.set(other.x, other.y, other.z);
      object.rotation.set(0, other.yaw, 0, "YXZ");
    }
    body.bike.set(0, wheel.crank, wheel.roll, 0);
    return { mode: "ride", speed: other.speed, turn: 0, ride: { crank: wheel.crank, steer: 0, on: 1, stop: rolls ? 0 : 1, rush: 0, pedal: rolls ? 1 : 0, tilt: 0, ring: 0 } };
  }

  /** On the ferry, their bike in its rack: the first ones have a place for it. */
  #onDeck({ body, aboard, deck, x, y, z, yaw, mode }) {
    const at = this.ferries.bike(aboard.boat, aboard.place);
    body.bike.object.visible = Boolean(at);
    if (at) placeBike(body.bike, at);
    body.rig.object.position.set(x, y, z);
    body.rig.object.rotation.set(0, yaw, 0, "YXZ");
    return { mode, speed: 0, turn: 0, floor: deck.floor, ground: mode === "sit" ? null : deck.ground };
  }

  #inBoat(other, mode, dt) {
    const { body } = other;
    const sailing = mode === "sail";
    const boat = sailing ? (body.catamaran ??= this.#add(this.#world.makeBoat("sail"))) : (body.kayak ??= this.#add(this.#world.makeBoat("kayak", KAYAK)));
    boat.object.visible = true;
    const y = this.#world.waterAt(other.x, other.z);
    boat.object.position.set(other.x, y, other.z);
    boat.object.rotation.set(0, other.yaw, 0);
    const seat = sailing ? boat.seats.helm : boat.seats.stern;
    const c = Math.cos(other.yaw);
    const s = Math.sin(other.yaw);
    body.rig.object.position.set(other.x + seat.x * c + seat.z * s, y + seat.y, other.z + seat.z * c - seat.x * s);
    body.rig.object.rotation.set(0, other.yaw, 0, "YXZ");
    if (!sailing) return { mode: "paddle", speed: other.speed, turn: 0, side: 1 };
    // `speed` is how much sail stands.
    boat.setSail({ hoist: other.speed, side: 1, trim: 0.6, luff: 0, fill: other.speed });
    boat.update?.(dt, this.#world.time);
    return { mode: "helm", speed: 0, turn: 0, side: 1, lean: 0 };
  }

  #add(thing) {
    this.#world.scene.add(thing.object);
    return thing;
  }

  // --- names --------------------------------------------------------------------------

  #name(other) {
    if (!(other.d < NAME_M)) {
      if (other.label) other.label.hidden = true;
      return;
    }
    if (!other.label) {
      other.label = document.createElement("div");
      other.label.className = "label3d";
      other.label.textContent = other.name;
      this.#labels.append(other.label);
    }
    const p = _head.set(other.x, other.y + (HEAD_M[other.rail ? (other.visit?.on <= 0 ? other.visit.mode : "") : other.mode] ?? 2.15), other.z).project(this.#world.camera);
    const away = p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1;
    other.label.hidden = away;
    if (away) return;
    const x = ((p.x + 1) / 2) * this.#labels.clientWidth;
    const y = ((1 - p.y) / 2) * this.#labels.clientHeight;
    other.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    other.label.style.opacity = Math.min(1, (NAME_M - other.d) / 25).toFixed(2);
  }

  dispose() {
    this.clear();
    for (const body of this.#spare.splice(0)) this.#scrap(body);
  }
}
