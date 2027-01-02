/**
 * Fingers on the walk. One thumb gets a stick wherever it comes down on the left (further out: run), another finger
 * looks around anywhere else, two of them bring the camera closer. Positions are CSS pixels in the walk's box. Pure.
 */
import { clamp } from "../../bay/src/core/noise.js";

/** Radius of the stick, and the part around its middle that does nothing. */
export const STICK_R = 54;
const DEAD = 0.13;
const FULL = 0.84;
/** Radians-to-be per pixel: a finger turns the view this much more than the mouse. */
const TURN = 3.1;

/** @returns {{ax: number, ay: number, run: boolean}} right and forward, -1 to 1 */
export function stickOf(dx, dy, running = false) {
  const length = Math.hypot(dx, dy);
  const push = clamp((length / STICK_R - DEAD) / (FULL - DEAD));
  const k = length > 0.01 ? push / length : 0;
  return { ax: dx * k, ay: 0 - dy * k, run: length > STICK_R * (running ? 0.88 : 1.02) };
}

const soft = (v, dead) => (Math.abs(v) < dead ? 0 : (Math.sign(v) * (Math.abs(v) - dead)) / (1 - dead));

/** In a boat or on a bicycle the two directions mean different things: a small slip sideways must not count. */
export function shapeStick({ ax, ay, run }, situation) {
  if (situation === "sail") return { ax: soft(ax, 0.12), ay: Math.abs(ay) > 0.5 && Math.abs(ay) > Math.abs(ax) * 0.9 ? ay : 0, run: false };
  if (situation === "kayak") return { ax: soft(ax, 0.22), ay: soft(ay, 0.24), run };
  if (situation === "bike") return { ax: Math.sign(ax) * Math.abs(soft(ax, 0.08)) ** 1.35, ay: Math.abs(ay) < 0.2 ? 0 : ay, run };
  return { ax, ay, run };
}

export class TouchStick {
  #fingers = new Map();
  #look = { x: 0, y: 0 };
  #zoom = 1;
  /** The stick's middle and knob while a thumb is on it, else null. */
  stick = null;

  down(id, x, y, { width, height }) {
    const tall = height > width;
    const free = ![...this.#fingers.values()].some((finger) => finger.walks);
    const walks = free && x < width * (tall ? 0.5 : 0.44) && y > height * (tall ? 0.45 : 0.24);
    this.#fingers.set(id, { walks, x, y });
    if (walks) this.stick = { x: clamp(x, 40, width - 40), y: Math.min(y, height - 46), dx: 0, dy: 0, run: false };
    if (walks) this.#push(x, y);
  }

  move(id, x, y) {
    const finger = this.#fingers.get(id);
    if (!finger) return;
    const before = { ...finger };
    finger.x = x;
    finger.y = y;
    if (finger.walks) return this.#push(x, y);
    const other = [...this.#fingers.values()].find((one) => one !== finger && !one.walks);
    if (!other) {
      this.#look.x += x - before.x;
      this.#look.y += y - before.y;
      return;
    }
    const gap = (one) => Math.max(20, Math.hypot(one.x - other.x, one.y - other.y));
    this.#zoom *= gap(before) / gap(finger);
  }

  up(id) {
    if (this.#fingers.get(id)?.walks) this.stick = null;
    this.#fingers.delete(id);
  }

  release() {
    this.#fingers.clear();
    this.stick = null;
    this.#look = { x: 0, y: 0 };
    this.#zoom = 1;
  }

  /** A thumb that wanders off takes the ring along, so turning back works at once. */
  #push(x, y) {
    const { stick } = this;
    const dx = x - stick.x;
    const dy = y - stick.y;
    const over = Math.max(0, 1 - (STICK_R * 1.35) / (Math.hypot(dx, dy) || 1));
    stick.x += dx * over;
    stick.y += dy * over;
    stick.dx = x - stick.x;
    stick.dy = y - stick.y;
    stick.run = stickOf(stick.dx, stick.dy, stick.run).run;
  }

  /** What the fingers ask for since the last call. `turn` in mouse pixels, `zoom` as a factor on the camera's distance. */
  read() {
    const { ax, ay, run } = this.stick ? stickOf(this.stick.dx, this.stick.dy, this.stick.run) : { ax: 0, ay: 0, run: false };
    const out = { ax, ay, run, turn: { x: this.#look.x * TURN, y: this.#look.y * TURN * 0.85 }, zoom: this.#zoom };
    this.#look = { x: 0, y: 0 };
    this.#zoom = 1;
    return out;
  }
}
