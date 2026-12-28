// The life of the sea bed around the camera, wherever that is: keeps the cells (reef-cells.js) that are near, in a part of the bed's table of a fixed size.
import { clamp } from '../../core/noise.js';
import { offer } from './life-bed.js';
import { CELL_M, planCell } from './reef-cells.js';
import { wallsNear } from './reef-walls.js';
const SPILL = 8, STAY = 15, AT_ONCE = 6; // m that things reach beyond their cell; m further that a cell stays; most cells made in one frame
const REACH = 42, REACH_DRY = 15, OWNER = 'reef';

export class Reef {
  #cells = new Map(); #free = []; #o; #moved = false; #seen = { x: 1e9, z: 0, dry: false, idle: 0 };
  /**
   * @param {object} o
   * @param {import('./seabed.js').Seabed} o.land
   * @param {{d: Float32Array, touch: (i: number) => void}} o.herd the bed's; the places from `base` on, `room` of them, belong to the reef
   * @param {{addSites: (sites: object[]) => void, dropSites: (sites: object[]) => void}} o.fish
   * @param {number} [o.share] 0...1 how much life there is
   */
  constructor({ share = 1, ...o }) { this.#o = { ...o, share }; for (let k = o.room - 1; k >= 0; k--) this.#free.push(o.base + k); this.pos = new Float32Array(o.room * 4); this.shape = new Uint8Array(o.room); }
  get count() { return this.#o.room - this.#free.length; }

  /** @param {{near: (x: number, z: number) => object[], replace: (owner: string, list: object[]) => void}} solid what one bumps into */
  update(eye, dry, solid) {
    const S = this.#seen; if (S.dry === dry && Math.hypot(eye.x - S.x, eye.z - S.z) < 1 && ++S.idle < 20) return; S.dry = dry; S.x = eye.x; S.z = eye.z; S.idle = 0; // nothing new without moving, but ground may have come
    const reach = (dry ? REACH_DRY : REACH) + SPILL, away = (i, j) => Math.hypot(Math.max(0, i * CELL_M - eye.x, eye.x - (i + 1) * CELL_M), Math.max(0, j * CELL_M - eye.z, eye.z - (j + 1) * CELL_M));
    for (const [key, cell] of this.#cells) { cell.away = away(cell.i, cell.j); if (cell.away > reach + STAY) this.#drop(key, cell); }
    if (!dry || eye.y < 7) {
      const wanted = [], ci = Math.floor(eye.x / CELL_M), cj = Math.floor(eye.z / CELL_M), h = Math.ceil(reach / CELL_M);
      for (let j = cj - h; j <= cj + h; j++) for (let i = ci - h; i <= ci + h; i++) { const d = away(i, j); if (d < reach && !this.#cells.has(i + ',' + j) && this.#o.land.held((i + 0.5) * CELL_M, (j + 0.5) * CELL_M)) wanted.push({ i, j, away: d }); }
      wanted.sort((a, b) => a.away - b.away); if (wanted.length > AT_ONCE) S.x = 1e9; // more in the next frame
      for (const cell of wanted.slice(0, AT_ONCE)) if (!this.#make(cell, solid)) break;
    }
    if (this.#moved) { this.#moved = false; solid?.replace(OWNER, [...this.#cells.values()].flatMap((cell) => cell.solids)); }
  }

  /** Puts what is near and in view on the herd's list. */
  show(cam, dry) { const { herd, base } = this.#o, P = this.pos; for (const cell of this.#cells.values()) for (const slot of cell.slots) { const k = slot - base, o = k * 4; offer(herd, this.shape[k], P[o], P[o + 1], P[o + 2], P[o + 3], cam.position, dry, false, slot); } }

  // Where there is no room left, cells further away give theirs up. @returns whether the cell is there now
  #make(cell, solid) {
    const { land, herd, base, fish, share } = this.#o, { i, j } = cell, farther = () => { let far = null; for (const [key, one] of this.#cells) if (one.slots.length && one.away > (far?.[1] ?? cell).away) far = [key, one]; return far; }; if (!this.#free.length && !farther()) return false;
    const { items, sites, solids } = planCell(i, j, land, { share, walls: solid ? wallsNear(i * CELL_M, j * CELL_M, CELL_M, (x, z) => solid.near(x, z)) : [] }); for (let far; this.#free.length < items.length && (far = farther()); ) this.#drop(...far);
    const slots = []; for (const [kind, x, y, z, s, yaw, pitch, roll, tint] of items) { if (!this.#free.length) break; const slot = this.#free.pop(), k = slot - base; slots.push(slot); this.shape[k] = kind; this.pos.set([x, y, z, s], k * 4); herd.d.set([x, y, z, s, yaw, pitch, roll, 0, 0, 0, 0, tint, 0, 0, 0, 0], slot * 16); herd.touch(slot); }
    Object.assign(cell, { slots, sites, solids }); this.#moved ||= solids.length > 0; fish.addSites(sites); this.#cells.set(i + ',' + j, cell); return true;
  }
  #drop(key, { slots, sites, solids }) { this.#moved ||= solids.length > 0; for (let k = slots.length - 1; k >= 0; k--) this.#free.push(slots[k]); this.#o.fish.dropSites(sites); this.#cells.delete(key); }

}
/** How much of it a quality level gets. */
export const reefShare = (veg) => clamp(0.35 + 0.65 * veg);
