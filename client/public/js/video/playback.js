/**
 * Riding a route's recorded video (#174), the pure part: the video's time for a distance, how fast it plays to stay
 * with the rider, and where riders are drawn over it. A recording's frames are spaced by the climb (video/film.js), each
 * one's distance stored in its track row (`[d, eye, target]`), so at 1× it rides `spacing × fps` m/s, faster where the
 * frames are sparse. The video plays continuously, steered by its rate;
 * it only jumps when far off (a join, the loop's end), since seeking a video frame by frame is slow.
 */

/** The slowest and fastest rates browsers play at (Chrome refuses outside 1/16–16; above 4× decoders drop frames). */
export const RATE_MIN = 0.0625;
export const RATE_MAX = 4;
/** Seconds of video off before it jumps instead of catching up. */
export const SEEK_AFTER_S = 2;
/** How much faster (or slower) it plays per second it is behind (ahead). */
export const CATCH_UP_PER_S = 0.5;

const wrap = (value, period) => ((value % period) + period) % period;
/** The shortest way from `from` to `to` on a loop of `period` (negative: backwards). */
const signedGap = (from, to, period) => {
  const gap = wrap(to - from, period);
  return gap > period / 2 ? gap - period : gap;
};

/** The (fractional) frame showing `distance` metres along the route; past the last frame it runs on to the loop's end. */
export function frameAt(distance, { length, frames }) {
  const d = wrap(distance, length);
  let lo = 0;
  let hi = frames.length - 1;
  if (d >= frames[hi][0]) return hi + (d - frames[hi][0]) / Math.max(1e-9, length - frames[hi][0]);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid][0] <= d) lo = mid;
    else hi = mid;
  }
  return lo + (d - frames[lo][0]) / (frames[hi][0] - frames[lo][0]);
}

/** The road (m) between frame `frame` and the next (the last one's: to the loop's end). */
export function spacingAt(frame, { length, frames }) {
  const i = Math.max(0, Math.min(frames.length - 1, Math.floor(frame)));
  return (i + 1 < frames.length ? frames[i + 1][0] : length) - frames[i][0];
}

/** The video's time (s) showing `distance` metres along the route. */
export function videoTimeOf(distance, track) {
  return frameAt(distance, track) / track.fps;
}

/** The frame a video shows at `mediaTime` (s). */
export function frameOf(mediaTime, fps, frameCount) {
  return Math.max(0, Math.min(frameCount - 1, Math.round(mediaTime * fps)));
}

/** The road (metres along the route) frame `frame` shows. */
export function shownDistance(frame, { frames }) {
  return frames[Math.max(0, Math.min(frames.length - 1, frame))][0];
}

/**
 * How the video goes on for a rider at `distance` riding `speed` (m/s) while it is at `currentTime` of `duration`:
 * `{pause, rate, seekTo}` (`seekTo` null: no jump).
 */
export function steer({ distance, speed, currentTime, duration }, track) {
  const frame = frameAt(distance, track);
  const target = Math.min(frame / track.fps, duration);
  const behind = signedGap(currentTime, target, duration);
  const base = Math.max(0, speed) / (spacingAt(frame, track) * track.fps);
  if (Math.abs(behind) > SEEK_AFTER_S) return { pause: base < RATE_MIN, rate: Math.max(RATE_MIN, Math.min(RATE_MAX, base)), seekTo: target };
  const pause = base < RATE_MIN && behind < 1 / track.fps;
  return { pause, rate: Math.max(RATE_MIN, Math.min(RATE_MAX, base + behind * CATCH_UP_PER_S)), seekTo: null };
}

/** How far everything is moved to put my rider on the shown road (m; 0 without my rider). Lemons move by it too. */
export function overlayShift(riders, myId, shown, length) {
  const mine = riders.find((r) => r.id === myId);
  return mine ? signedGap(mine.distance, shown, length) : 0;
}

/**
 * The riders as drawn over the video showing `shown` metres: my rider on the shown road (so it never slides against
 * the picture), everyone else moved by as much, so the gaps between us stay right, also across the loop's seam.
 */
export function overlayDistances(riders, myId, shown, length) {
  const shift = overlayShift(riders, myId, shown, length);
  return riders.map((r) => ({ ...r, distance: r.id === myId ? shown : wrap(r.distance + shift, length) }));
}
