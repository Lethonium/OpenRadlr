/**
 * Which video frames to hold around the one on screen (ADR 0030). Pure: the
 * frame source asks, then drives the decoder.
 *
 * Frames can only be decoded in order from a key frame, so the window slides
 * forward with the ride and restarts at a key frame when the target jumps
 * (ride start, lap wrap, a rider moved by the server).
 */

/** The indices of the key frames in `samples` (`[offset, size, key]`). */
export const keyFrames = (samples) => samples.flatMap(([, , key], index) => (key ? [index] : []));

/** The group of frames `index` decodes in: from its key frame up to the next one. */
export function groupOf(keys, count, index) {
  let lo = 0;
  let hi = keys.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (keys[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return { start: keys[lo], end: keys[lo + 1] ?? count };
}

export class FrameWindow {
  /**
   * @param {number[][]} samples `[offset, size, key]` per frame
   * @param {{behind?: number, ahead?: number, slots?: number, jump?: number}} [options]
   *   `jump`: how far ahead of the decoder a target may be before skipping there
   *   beats decoding up to it.
   */
  constructor(samples, { behind = 1, ahead = 5, slots = 10, jump = 90 } = {}) {
    this.count = samples.length;
    this.keys = keyFrames(samples);
    this.behind = behind;
    this.ahead = ahead;
    this.slots = slots;
    this.jump = jump;
  }

  group(index) {
    return groupOf(this.keys, this.count, index);
  }

  /**
   * What to decode for `target`. `next` is the frame the decoder would get
   * next, or -1 before the first one.
   * @returns {{restart: boolean, from: number, to: number}} feed frames `from`..`to` in order
   */
  plan(target, next) {
    const first = Math.max(0, target - this.behind);
    const to = Math.min(this.count - 1, target + this.ahead);
    const restart = next < 0 || first < next - this.slots || first > next + this.jump;
    return { restart, from: restart ? this.group(first).start : next, to };
  }

  /** Is a decoded frame worth a texture? Frames on the way to the window are not. */
  keeps(index, target) {
    return index >= target - this.behind && index <= target + this.ahead;
  }

  /**
   * The slot for frame `index`: a free one, else the one holding the frame
   * farthest from `target`. `held[slot]` is the frame in that slot, or -1.
   */
  slotFor(index, target, held) {
    const same = held.indexOf(index);
    if (same >= 0) return same;
    let best = 0;
    for (let slot = 0; slot < held.length; slot += 1) {
      if (held[slot] < 0) return slot;
      if (Math.abs(held[slot] - target) > Math.abs(held[best] - target)) best = slot;
    }
    return best;
  }

  /**
   * The slots to draw for `index` + `phase`: both neighbours when held, else
   * the nearest held frame alone, else null.
   */
  bracket(index, phase, held) {
    const a = held.indexOf(index);
    const b = held.indexOf(index + 1);
    if (a >= 0 && (b >= 0 || phase === 0)) return { a, b: b >= 0 ? b : a, phase: b >= 0 ? phase : 0, interpolate: b >= 0 && phase > 0 };
    let nearest = -1;
    const at = index + phase;
    for (let slot = 0; slot < held.length; slot += 1) {
      if (held[slot] >= 0 && (nearest < 0 || Math.abs(held[slot] - at) < Math.abs(held[nearest] - at))) nearest = slot;
    }
    return nearest < 0 ? null : { a: nearest, b: nearest, phase: 0, interpolate: false };
  }
}
