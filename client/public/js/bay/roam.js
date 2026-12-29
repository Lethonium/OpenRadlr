/**
 * What a walker tells the server: where they are, how they move and how fast, only when something changed (and once a
 * second as a sign of life). The other way round, the place of somebody else between two such messages.
 */
import { EMOTES } from "../../bay/src/emotes.js";

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mm = (v) => Math.round(v * 1000) / 1000;
const MAX_SPEED = 30;
export const SIGN_OF_LIFE_MS = 1000;

/** The modes others can see; anything else (climbing out, boarding) looks like standing. */
const SEEN = new Set(["stand", "walk", "run", "jump", "swim", "tread", "sit", "ride"]);

/** All modes a walker can be shown in, with those of the boats and the gestures. */
const SHOWN = new Set([...SEEN, "paddle", "sail", ...Object.keys(EMOTES)]);

/** Another walker's mode as the figure takes it: they send what they like, and what is not known here stands. */
export const shownMode = (mode) => (SHOWN.has(mode) ? mode : "stand");

/** How a person of the bay looks to the others: swimming, in the kayak, under sail, on a bicycle, on foot, waving (emotes.js). */
function modeOf(person) {
  if (person.trans) return "stand";
  if (person.boat) return person.boat.sits === "helm" ? "sail" : "paddle";
  return person.gesture ?? (SEEN.has(person.mode) ? person.mode : "stand");
}

/**
 * The `roam` message for a person of the bay (player.js).
 * In the kayak the speed says whether they paddle, under sail how much sail stands (0-1).
 */
export function roamOf(person) {
  const mode = modeOf(person);
  const speed = mode === "sail" ? person.boat.sail : mode === "paddle" ? (person.active ? 1 : 0) : Math.min(MAX_SPEED, Math.abs(person.speed || 0));
  return { x: mm(person.pos.x), y: mm(person.pos.y), z: mm(person.pos.z), yaw: mm(wrapAngle(person.yaw)), mode, speed: mm(speed) };
}

/** Whether nothing worth telling happened between two messages. */
export function sameRoam(a, b) {
  return Boolean(a && b) && a.mode === b.mode && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01 && Math.abs(wrapAngle(a.yaw - b.yaw)) < 0.01 && Math.abs(a.speed - b.speed) < 0.05;
}

/** Whether a walker has not gone anywhere between two messages: the sea rocks who treads water. The server's rule (`stands_still` in session.rs). */
export function stoodStill(a, b) {
  return a.mode === b.mode && Math.hypot(a.x - b.x, a.z - b.z) < 1 && Math.abs(wrapAngle(a.yaw - b.yaw)) < 0.1;
}

/** Farther than this between two messages is no walk but a new start (metres). */
const JUMP_M = 12;

/** Somebody else's way: their last few places, looked up a moment late so there is always one to walk towards. */
export class Trail {
  #places = [];

  add(timeS, place) {
    this.#places.push({ t: timeS, ...place });
    if (this.#places.length > 12) this.#places.shift();
  }

  /** @returns {{x: number, y: number, z: number, yaw: number} | null} */
  at(timeS) {
    const places = this.#places;
    while (places.length > 2 && places[1].t <= timeS) places.shift();
    const [a, b = a] = places;
    if (!a) return null;
    if (Math.hypot(b.x - a.x, b.z - a.z) > JUMP_M) return { x: b.x, y: b.y, z: b.z, yaw: b.yaw };
    const k = b === a ? 1 : Math.min(1, Math.max(0, (timeS - a.t) / Math.max(0.02, b.t - a.t)));
    const mix = (key) => a[key] + (b[key] - a[key]) * k;
    return { x: mix("x"), y: mix("y"), z: mix("z"), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k };
  }
}
