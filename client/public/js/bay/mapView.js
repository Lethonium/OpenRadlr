/** Looking closer at the walk's map: which part of its picture shows, and the drags, pinches, wheel turns and taps on it. */
import { onMap } from "./bayMap.js";

/** So far in at most: beyond it the picture is only a blur. */
const MAX_ZOOM = 6;
/** A press that moves less than this is a tap (CSS px). */
const TAP_PX = 8;
/** How much a wheel's pixel zooms; a line of the browsers that count in lines is so many pixels. */
const WHEEL = 0.002;
const LINE_PX = 32;

const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));

/** The part of a map's picture that shows. Places on the map are shares of its edge, from its top left corner. */
export class MapView {
  #picture;
  #zoom = 1;
  #x;
  #z;

  /** @param {{x: number, z: number, size: number}} picture its middle and its edge in metres */
  constructor(picture) {
    this.#picture = picture;
    this.#x = picture.x;
    this.#z = picture.z;
  }

  get zoomed() {
    return this.#zoom > 1;
  }

  /** The land that shows: its middle and its edge in metres. */
  get area() {
    return { x: this.#x, z: this.#z, size: this.#picture.size / this.#zoom };
  }

  /** Zooms in `by` times (out below 1); the place at `at` stays where it is. */
  zoom(by, [sx, sz] = [0.5, 0.5]) {
    const before = this.area.size;
    this.#zoom = Math.min(MAX_ZOOM, Math.max(1, this.#zoom * by));
    const lost = before - this.area.size;
    this.#look(this.#x + (sx - 0.5) * lost, this.#z + (sz - 0.5) * lost);
  }

  /** Moves the land with a finger that went `dx`, `dz` across the map. */
  pan(dx, dz) {
    const { x, z, size } = this.area;
    this.#look(x - dx * size, z - dz * size);
  }

  /** What to draw of the picture: left, top and edge in pixels of an image `width` wide. */
  cut(width) {
    const { x, z, size } = this.area;
    const px = width / this.#picture.size;
    const corner = (middle, at) => (middle - size / 2 - at + this.#picture.size / 2) * px;
    return [corner(x, this.#picture.x), corner(z, this.#picture.z), size * px];
  }

  #look(x, z) {
    const room = (this.#picture.size - this.area.size) / 2;
    this.#x = this.#picture.x + clamp(x - this.#picture.x, room);
    this.#z = this.#picture.z + clamp(z - this.#picture.z, room);
  }
}

/**
 * Whose dot is nearest to the place `at` on a map of `area`, no further off than `reach` (a share of the map's edge). A
 * bot only where no real person is in reach.
 */
export function personAt(area, people, [sx, sz], reach) {
  const nearest = (list) => list
    .map((person) => {
      const [x, z] = onMap(area, person, 1);
      return { person, off: Math.hypot(x - sx, z - sz) };
    })
    .filter(({ off }) => off <= reach)
    .sort((a, b) => a.off - b.off)[0]?.person;
  return nearest(people.filter(({ bot }) => !bot)) ?? nearest(people) ?? null;
}

/**
 * Tells what fingers and the mouse do on the map, in shares of its edge.
 * @param {HTMLCanvasElement} canvas
 * @param {{onPan: (dx: number, dz: number) => void, onZoom: (by: number, at: [number, number]) => void, onTap: (at: [number, number]) => void}} on
 */
export function listenToMap(canvas, { onPan, onZoom, onTap }) {
  /** The fingers on the map, each where it was last. */
  const fingers = new Map();
  /** Where a press that may still be a tap began. */
  let press = null;
  const place = ({ clientX, clientY }) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return [(clientX - left) / width, (clientY - top) / height];
  };
  const middle = ([[ax, az], [bx, bz]]) => [(ax + bx) / 2, (az + bz) / 2];
  const apart = ([[ax, az], [bx, bz]]) => Math.hypot(ax - bx, az - bz);

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button || fingers.size === 2) return;
    canvas.setPointerCapture?.(event.pointerId);
    fingers.set(event.pointerId, place(event));
    press = fingers.size === 1 ? event : null;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!fingers.has(event.pointerId)) return;
    if (press && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < TAP_PX) return;
    press = null;
    const before = [...fingers.values()];
    fingers.set(event.pointerId, place(event));
    const after = [...fingers.values()];
    const [from, to] = after.length === 2 ? [middle(before), middle(after)] : [before[0], after[0]];
    onPan(to[0] - from[0], to[1] - from[1]);
    if (after.length === 2 && apart(before) > 0) onZoom(apart(after) / apart(before), to);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (press && fingers.has(event.pointerId)) onTap(place(event));
  });
  for (const type of ["pointerup", "pointercancel"]) {
    canvas.addEventListener(type, (event) => {
      fingers.delete(event.pointerId);
      press = null;
    });
  }
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    onZoom(Math.exp(-event.deltaY * (event.deltaMode ? LINE_PX : 1) * WHEEL), place(event));
  }, { passive: false });
}
