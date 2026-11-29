// The performance bench's numbers (docs/performance-bench.md): what a stretch of frames says about a device.
// Pure: frame, CPU and GPU times (ms) in.

/** The frame budget at 60 fps (ms). */
export const BUDGET_60 = 1000 / 60;
/** A frame longer than this (ms) is a stutter: three or more refreshes of a 60 Hz screen without a new picture. */
export const STUTTER_MS = 50;
/** Frame times (ms) against which a stretch holds 60 fps: p95 (one refresh plus jitter) and p99 (never two missed). */
const HOLDS_60 = Object.freeze({ p95: 20, p99: 34 });
/** The p95 frame time (ms) against which a stretch holds 30 fps. */
const HOLDS_30_P95 = 36;

/** The nearest-rank percentile of sorted values, null for none. */
function percentile(sorted, share) {
  if (sorted.length === 0) return null;
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];
}

const sortedOf = (values) => [...values].sort((a, b) => a - b);

/**
 * What a stretch's frames came to.
 * @param {{frameMs: readonly number[], cpuMs: readonly number[], gpuMs: readonly number[]}} samples
 *   `frameMs` the intervals between frames, `cpuMs` the time each frame's drawing took on the main thread, `gpuMs`
 *   the GPU's time per frame (empty where it could not be timed)
 */
export function summarize({ frameMs, cpuMs, gpuMs }) {
  const sorted = sortedOf(frameMs);
  const count = sorted.length;
  const share = (limit) => (count ? sorted.filter((ms) => ms > limit).length / count : null);
  return {
    frames: count,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: count ? sorted[count - 1] : null,
    stutters: sorted.filter((ms) => ms > STUTTER_MS).length,
    over60: share(HOLDS_60.p95),
    over30: share(HOLDS_30_P95),
    cpu: percentile(sortedOf(cpuMs), 0.5),
    gpu: percentile(sortedOf(gpuMs), 0.5),
  };
}

/**
 * Whether a stretch holds 60 fps ("60"), 30 fps ("30") or neither ("slow"); null without frames. Any stutter is
 * "slow": the old renderer never stuttered, and that is the bar.
 * @param {{frames: number, p95: number|null, p99: number|null, stutters: number}} summary
 * @returns {"60"|"30"|"slow"|null}
 */
export function verdict({ frames, p95, p99, stutters }) {
  if (!frames) return null;
  if (stutters > 0) return "slow";
  if (p95 <= HOLDS_60.p95 && p99 <= HOLDS_60.p99) return "60";
  return p95 <= HOLDS_30_P95 ? "30" : "slow";
}

/**
 * How much of the 60 fps budget the busier of CPU and GPU uses (0.5 is half; above 1 it cannot hold 60), to two
 * places. On a screen that waits for its refresh, a device at 15 ms and one at 5 ms both show 16.7 ms frames: this
 * tells them apart. Null when neither was timed.
 * @param {{cpu: number|null, gpu: number|null}} summary
 */
export function headroom({ cpu, gpu }) {
  const busiest = Math.max(cpu ?? -1, gpu ?? -1);
  if (busiest < 0) return null;
  return Math.round(((busiest * 60) / 1000) * 100) / 100;
}

/**
 * The display's refresh rate (Hz) from the intervals of frames that drew nothing: the median interval's rate,
 * rounded. Null without intervals.
 * @param {readonly number[]} intervals
 */
export function refreshHz(intervals) {
  const median = percentile(sortedOf(intervals), 0.5);
  return median ? Math.round(1000 / median) : null;
}
