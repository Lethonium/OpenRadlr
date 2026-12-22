/**
 * Riders' kits without hitches. A sharp kit takes longer to paint than a frame has, so a rider wears a small one at
 * once and sharper ones as they are finished: painted a few milliseconds a frame, my own rider first, then the nearest.
 */
import { startPainting, textureOf } from "../assets/riders/person/kit.js";
import { createOwner } from "./tracker.js";

/** The kit a rider wears the moment it appears, texels. */
export const FIRST_KIT = 64;
/** The step between it and a sharp one: every rider gets this before anyone gets more. */
const SECOND_KIT = 256;

/**
 * @param {{now?: () => number, budgetMs?: number}} [options]
 */
export function createKitQueue({ now = () => globalThis.performance.now(), budgetMs = 4 } = {}) {
  /** @type {Set<{look: object, size: number, rank: () => number, onDone: (pixels: Uint8Array) => void, painting: object | null}>} */
  const waiting = new Set();
  /** Small kits first; of one size the one already begun, then the nearest rider's. */
  const before = (a, b) => (a.size !== b.size ? a.size < b.size : Boolean(a.painting) !== Boolean(b.painting) ? Boolean(a.painting) : a.rank() < b.rank());
  const next = () => {
    let best = null;
    for (const ticket of waiting) {
      if (!best || before(ticket, best)) best = ticket;
    }
    return best;
  };
  return {
    waiting: () => waiting.size,
    /** Asks for `look`'s kit; `rank` (lower first) is asked again whenever a new one is begun. Returns a ticket to `cancel`. */
    add(look, size, { rank = () => 0, onDone }) {
      const ticket = { look, size, rank, onDone, painting: null };
      waiting.add(ticket);
      return ticket;
    },
    cancel: (ticket) => waiting.delete(ticket),
    /** Paints for this frame's share. */
    step() {
      if (!waiting.size) return;
      const start = now();
      const over = () => now() - start >= budgetMs;
      while (waiting.size && !over()) {
        const ticket = next();
        ticket.painting ??= startPainting(ticket.look, ticket.size);
        if (!ticket.painting.step(over)) return;
        waiting.delete(ticket);
        ticket.onDone(ticket.painting.pixels);
      }
    },
  };
}

/**
 * Dresses a layer's riders.
 * @param {{track: (resource: any) => any, size: number, now?: () => number}} options `size`: the level's kit, texels
 */
export function createWardrobe({ track, size, now }) {
  const queue = createKitQueue({ now });
  const sizes = [SECOND_KIT, size].filter((one, i, all) => one <= size && all.indexOf(one) === i);
  return {
    waiting: queue.waiting,
    step: queue.step,
    /**
     * Puts `look`'s kit on a rider: `wear` gets a small texture now and a sharper one each time one is ready; the one
     * before is freed.
     * @param {import("../assets/riders/look.js").RiderLook} look
     * @param {{wear: (texture: import("../../three.js").Texture) => void, rank?: () => number}} options
     */
    dress(look, { wear, rank }) {
      let worn = null;
      let ticket = null;
      const put = (pixels, edge) => {
        const previous = worn;
        worn = createOwner(track);
        wear(worn.own(textureOf(pixels, edge)));
        previous?.disposeAll();
      };
      const sharpen = (step) => {
        if (step < sizes.length) ticket = queue.add(look, sizes[step], { rank, onDone: (pixels) => (put(pixels, sizes[step]), sharpen(step + 1)) });
      };
      const first = startPainting(look, FIRST_KIT);
      first.step();
      put(first.pixels, FIRST_KIT);
      sharpen(0);
      return {
        dispose() {
          queue.cancel(ticket);
          worn.disposeAll();
        },
      };
    },
  };
}
