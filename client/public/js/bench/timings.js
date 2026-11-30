// Where a frame's main-thread time goes, for the performance bench: the 3D view times its phases (the scene's layer
// updates as `scene:<layer>`, the draw, the post chain, the labels, the uploads ahead) into these. Pure: the clock
// is passed in. English labels on purpose (// i18n-ok): a dev report.

/**
 * A frame's timings: `add(name, ms)`, `time(name, fn)` runs `fn` and adds its time, `take()` hands the frame's
 * totals over and starts the next frame empty.
 * @param {() => number} now
 */
export function createTimings(now) {
  let frame = {};
  const add = (name, ms) => {
    frame[name] = (frame[name] ?? 0) + ms;
  };
  return {
    now,
    add,
    time(name, fn) {
      const start = now();
      try {
        return fn();
      } finally {
        add(name, now() - start);
      }
    },
    take() {
      const taken = frame;
      frame = {};
      return taken;
    },
  };
}

/**
 * The median time (ms) of each part over `frames`, a part missing from a frame counting as 0 there.
 * @param {readonly Record<string, number>[]} frames
 */
export function medianTimes(frames) {
  const names = new Set(frames.flatMap((frame) => Object.keys(frame)));
  const result = {};
  for (const name of names) {
    const sorted = frames.map((frame) => frame[name] ?? 0).sort((a, b) => a - b);
    result[name] = sorted[Math.max(0, Math.ceil(sorted.length / 2) - 1)];
  }
  return result;
}

const ms = (value) => value.toFixed(1);
/** The scene layers named in the line: the costliest few. */
const TOP_LAYERS = 3;

/**
 * The report's CPU line: the phases, the costliest first, the scene update with its costliest layers; null without
 * timings.
 * @param {Record<string, number>} medians
 */
export function cpuLine(medians) {
  const layers = Object.entries(medians).filter(([name]) => name.startsWith("scene:")).map(([name, value]) => [name.slice(6), value]).sort((a, b) => b[1] - a[1]);
  const phases = Object.entries(medians).filter(([name]) => !name.startsWith("scene:"));
  if (layers.length) phases.push(["scene", layers.reduce((sum, [, value]) => sum + value, 0)]);
  if (phases.length === 0) return null;
  phases.sort((a, b) => b[1] - a[1]);
  const named = layers.slice(0, TOP_LAYERS).map(([name, value]) => `${name} ${ms(value)}`).join(", ");
  return `cpu ${phases.map(([name, value]) => `${name} ${ms(value)}${name === "scene" && named ? ` (${named})` : ""}`).join(" · ")}`;
}
