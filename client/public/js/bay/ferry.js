/**
 * The ferry in the bay's world (#337): two boats that go to and fro by the timetable alone (ferryTimetable.js), where
 * people and their bikes are on board, and the queue on the pier. Who takes it is the server's `riders[].ferry`.
 */
import * as THREE from "../../bay/lib/three.module.min.js";
import { DECK_Y, RACK, SEATS } from "../../bay/src/worlds/bay/boats-ship.js";
import { boatPose, ferryLines, ferryMarks } from "../ride/ferryMarks.js";
import { BOATS, ROUND_S } from "../ride/ferryTimetable.js";
import { pierLane, wayAlong } from "./ways.js";

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** The boats' hulls: nobody takes them for the old excursion boat at the jetty, or one for the other. */
const PAINTS = ["#1c5a66", "#a8402a"];

const rail = (z, yaw) => ({ x: 1.75, y: DECK_Y.main, z, yaw });
const fore = (x, z, yaw) => ({ x, y: DECK_Y.fore, z, yaw });
/** Where people are on board, in the order they came, in the ship's own space: the benches, the starboard rail, the foredeck. */
export const DECK_PLACES = Object.freeze([
  ...SEATS.map((seat) => ({ ...seat, sit: true })),
  // Between the posts of the upper deck.
  ...[rail(3.57, -Math.PI / 2), rail(2.36, -1.3), rail(1, -1.8), rail(-1.1, -Math.PI / 2)],
  ...[fore(1.05, -4.6, -0.7), fore(-1.05, -4.6, 0.7), fore(0.9, -5.75, -0.35), fore(-0.9, -5.75, 0.35)],
]);
const STANDING = DECK_PLACES.length - SEATS.length;
/** Where their bikes stand: in the rack on the open stern, every other one a little farther back so that the bars pass, then along the port rail. */
export const BIKE_PLACES = Object.freeze([
  ...Array.from({ length: RACK.n }, (_, i) => ({ x: RACK.x + i * RACK.step, z: 5.55 + (i % 2) * 0.22, lean: 0.05 })),
  ...[0.4, 2.15, 3.75].map((z) => ({ x: -1.76, z, lean: 0.14 })),
]);

/** Clocks this far apart (seconds) are not brought together smoothly: the page slept. */
const JUMP_S = 2;
/** How much faster or slower than the clock a boat goes to be where it should. */
const CATCH_UP = 0.3;
/** Rocking: metres up and down, and radians to the side and lengthways. */
const HEAVE = 0.05;
const ROLL = 0.016;
const PITCH = 0.008;
/** In the queue: metres from one row to the next, and from the middle of the pier. After so many rows they stand in the first again. */
const ROW_M = 2.1;
const ABREAST_M = 0.45;
const ROWS = 8;
/** Walls thinner than this both ways are posts: the camera doesn't mind them. */
const POST = 0.06;

/** Whether a place is on one of the ferry's piers. @returns {(x: number, z: number) => boolean} */
export function pierFinder(network) {
  const lines = (network?.ferries ?? []).flatMap(({ ends }) => ends.map(({ road }) => network.road(road).nodes.map(({ x, y }) => ({ x, z: -y }))));
  const near = (x, z, a, b) => {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < 0.6;
  };
  return (x, z) => lines.some((line) => line.some((b, i) => i > 0 && near(x, z, line[i - 1], b)));
}

/**
 * A rider's place along the pier and their lane: in the queue, when they wait for the ferry or have just landed.
 * @param {Ferries | null} ferries @param {object} rider @param {number} s metres along the way they are on
 */
export function inQueue(ferries, { ferry, lane }, s) {
  if (!ferries || !ferry || ferry.boat !== undefined) return { s, lane };
  const { back, lane: beside } = ferries.queue(ferry.place);
  return { s: ferry.ashore ? s + back : s - back, lane: beside };
}

export class Ferries {
  #world;
  #network;
  #lines;
  #boats;
  #ways = new Map();
  /** Seconds into the round: where the boats are drawn, and what the clock says. Null until the first news. */
  #clock = null;
  #told = 0;
  /** My own place on board. */
  #mine = null;

  /** @param {object} world the bay (bay/src/world.js), built @param {import("../route/network.js").RoadNetwork} network a map with a ferry */
  constructor(world, network) {
    this.#world = world;
    this.#network = network;
    const [ferry] = network.ferries;
    const { ends } = ferry;
    this.#lines = ferryLines(ferry);
    for (const { road } of ends) for (const dir of [1, -1]) this.#ways.set(`${road}:${dir}`, wayAlong(network.road(road), { back: dir < 0, onPier: () => true }));
    this.#boats = PAINTS.slice(0, BOATS).map((paint, i) => {
      const ship = world.mods.boats.createShip(world.ctx, { paint, rack: true });
      // No gangway and no ropes: it never lies as the old one does.
      ship.sail(true);
      ship.object.visible = false;
      world.scene.add(ship.object);
      return { ship, object: ship.object, phase: i * 2, yaw: null, turned: 0 };
    });
    const others = world.extraMovers;
    const movers = this.#boats.map(({ object }) => ({ object, half: new THREE.Vector3(2.5, 2.6, 8.2), centre: new THREE.Vector3(0, 2.1, 0), self: false }));
    world.extraMovers = () => [...movers, ...others()];
    world.movers();
    world.afloat(this.#boats.map(({ object, ship: { halfLength, halfWidth } }) => ({ object, halfLength, halfWidth })));
  }

  /** The way of a pier in one direction: `<road>:1` out to the boat, `<road>:-1` back (ferryPlan.js, onFerry). */
  way(id) {
    return this.#ways.get(id) ?? null;
  }

  /** The server's clock. @param {number} roundS seconds into the boats' round */
  tell(roundS) {
    this.#told = roundS;
    if (this.#clock === null || Math.abs(this.#behind) > JUMP_S) this.#clock = roundS;
  }

  /** How far the boats are behind the clock (seconds), the short way round. */
  get #behind() {
    const gap = (((this.#told - this.#clock) % ROUND_S) + ROUND_S) % ROUND_S;
    return gap > ROUND_S / 2 ? gap - ROUND_S : gap;
  }

  /** Before the people on board move. */
  step(dt) {
    if (this.#clock === null) return;
    this.#told += dt;
    this.#clock += dt;
    const most = CATCH_UP * dt;
    this.#clock += Math.min(most, Math.max(-most, this.#behind));
    this.#boats.forEach((boat, i) => this.#sail(boat, boatPose(this.#lines, this.#clock, i), dt));
  }

  #sail(boat, { x, z, yaw }, dt) {
    const { object, phase } = boat;
    const t = this.#world.time + phase;
    boat.turned = boat.yaw === null ? 0 : wrapAngle(yaw - boat.yaw);
    boat.yaw = yaw;
    object.visible = true;
    object.position.set(x, HEAVE * Math.sin(t * 0.9), z);
    object.rotation.set(PITCH * Math.sin(t * 0.8), yaw, ROLL * Math.sin(t * 1.1), "YXZ");
    object.updateMatrixWorld(true);
    boat.ship.update(dt);
  }

  /** The ferry for a map (view/ferryView.js), the boats where they are drawn. */
  get marks() {
    return ferryMarks(this.#network, this.#clock);
  }

  /** How much a boat turned in this step (radians), for a camera that turns along. */
  turned(boat) {
    return this.#boats[boat].turned;
  }

  /**
   * A place on board. `floor`: what one stands on, and `ground` its height in the floor's own space (character-captured.js);
   * `ahead`: where one looks from there; `solid`: whether the boat is at a place, for the camera.
   */
  deck(boat, place) {
    const { object, yaw, ship } = this.#boats[boat];
    const local = DECK_PLACES[place < DECK_PLACES.length ? place : SEATS.length + ((place - SEATS.length) % STANDING)];
    const { x, y, z } = new THREE.Vector3(local.x, local.y, local.z).applyMatrix4(object.matrixWorld);
    return { floor: object, ground: () => local.y, x, y, z, yaw: yaw + local.yaw, ahead: yaw + local.yaw * 0.6, mode: local.sit ? "sit" : "stand", local, solid: (px, py, pz) => solidAt(ship.local, object.position, yaw, px, py, pz) };
  }

  /** Where I am on board, null when I'm not: my own bike always has a place there. */
  board(mine) {
    this.#mine = mine;
  }

  /** Where the bike of a place stands, or null: there is room for the first ones only. */
  bike(boat, place) {
    const mine = this.#mine?.boat === boat && this.#mine.place >= BIKE_PLACES.length ? this.#mine.place : null;
    if (mine !== null && place === 0) return null;
    const at = BIKE_PLACES[place === mine ? 0 : place];
    if (!at) return null;
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, 0, at.lean, "YXZ")).setPosition(at.x, DECK_Y.main, at.z).premultiply(this.#boats[boat].object.matrixWorld);
    const [position, quaternion, scale] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    matrix.decompose(position, quaternion, scale);
    return { x: position.x, y: position.y, z: position.z, quaternion };
  }

  /** The queue on a pier, two abreast: metres from its end, and the lane there. */
  queue(place) {
    return { back: 1 + ROW_M * (Math.floor(place / 2) % ROWS), lane: pierLane(place % 2 ? -ABREAST_M : ABREAST_M) };
  }
}

/** Stands a bike (bikes.js) where `Ferries.bike` says. */
export function placeBike(bike, { x, y, z, quaternion }) {
  bike.object.position.set(x, y, z);
  bike.object.quaternion.copy(quaternion);
  bike.set(0, 0, 0, 0);
}

/** Whether a ship's own boxes are at a place of the world, a hand's width around them included. */
function solidAt(boxes, at, yaw, x, y, z) {
  const [dx, dz, c, s] = [x - at.x, z - at.z, Math.cos(yaw), Math.sin(yaw)];
  const [lx, ly, lz] = [dx * c - dz * s, y - at.y, dx * s + dz * c];
  if (Math.abs(lx) > 4 || Math.abs(lz) > 9) return false;
  return boxes.some((b) => {
    if (b.kind !== "obb" || (b.hx < POST && b.hz < POST) || Math.abs(ly - b.y) > b.hy + 0.1) return false;
    const [bx, bz, bc, bs] = [lx - b.x, lz - b.z, Math.cos(b.yaw), Math.sin(b.yaw)];
    return Math.abs(bx * bc - bz * bs) < b.hx + 0.12 && Math.abs(bx * bs + bz * bc) < b.hz + 0.12;
  });
}
