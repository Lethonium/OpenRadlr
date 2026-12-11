/**
 * Holds a render loop at a frame rate below the display's (live Cinematic's 30 fps on a 60 Hz screen): an even pace
 * instead of frames jumping between one and two vsyncs.
 */
export class FrameCap {
  /** @param {number} fps */
  constructor(fps) {
    // 4 ms short of the interval: a vsync that comes a little early still counts, so 60 Hz draws every second one.
    this.interval = 1000 / fps - 4;
    this.last = null;
  }

  /** Whether the frame at `timeMs` should be drawn (and, if so, counts it as drawn). */
  due(timeMs) {
    if (this.last !== null && timeMs - this.last < this.interval) return false;
    this.last = timeMs;
    return true;
  }
}
