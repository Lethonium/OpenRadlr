// What a performance bench run measures and how far it has got (docs/performance-bench.md). The run state is
// plain data, kept in sessionStorage: every variant is measured on a page of its own, reloaded in between.
// Pure.
import { QUALITY_LEVELS, offSwitchesAt, qualityLevel } from "../view3d/quality.js";

/** Where along the route (share of its length) each measured stretch starts. */
const SPOT_SHARES = Object.freeze([0.15, 0.5, 0.8]);

/**
 * @typedef {{level: string, off: string[]}} Variant a graphics level with `?off=` switches applied (besides `dynres`,
 *   which every variant has off)
 * @typedef {{mode: "quick"|"full", ref: string, route: string|null, startedAt: string, variants: Variant[],
 *   results: object[], begun: number|null}} Run
 */

/**
 * The variants of a run: every level as it is; a full run adds the reference level once with each effect it draws
 * switched off (dynamic resolution is off throughout, so it is never one of them).
 * @param {"quick"|"full"} mode
 * @param {string} ref the reference level (unknown ones are Medium)
 * @returns {Variant[]}
 */
export function benchVariants(mode, ref) {
  const levels = QUALITY_LEVELS.map((level) => ({ level, off: [] }));
  if (mode !== "full") return levels;
  const reference = QUALITY_LEVELS.includes(ref) ? ref : "medium";
  return [...levels, ...offSwitchesAt(reference).filter((name) => name !== "dynres").map((name) => ({ level: reference, off: [name] }))];
}

/**
 * Where the measured stretches start (metres along the route): at 15, 50 and 80 % of it, but early enough that a
 * stretch of `stretchM` metres fits before its end, and never before its start.
 * @param {number} length the route's length (m)
 * @param {number} stretchM how far a stretch rides (m)
 */
export function benchSpots(length, stretchM) {
  return SPOT_SHARES.map((share) => Math.max(0, Math.min(share * length, length - stretchM)));
}

/**
 * A new run.
 * @param {{mode: "quick"|"full", ref: string, route: string|null, startedAt: string}} options
 * @returns {Run}
 */
export function startRun({ mode, ref, route, startedAt }) {
  return { mode, ref: qualityLevel(ref), route, startedAt, variants: benchVariants(mode, ref), results: [], begun: null };
}

/** The variant to measure next, null when the run is finished. */
export function currentVariant(run) {
  return run.variants[run.results.length] ?? null;
}

/** Whether every variant has its result. */
export function finished(run) {
  return run.results.length >= run.variants.length;
}

/** The run as its next variant starts measuring (saved first: a page that dies on it is found by `resumeRun`). */
export function beginVariant(run) {
  return { ...run, begun: run.results.length };
}

/** The run with the current variant's result. */
export function recordVariant(run, result) {
  return { ...run, results: [...run.results, result], begun: null };
}

/**
 * The run as a page finds it on loading: a variant begun and never recorded took its page down (out of memory, a
 * lost GPU), and is recorded as crashed, so the run goes on with the next instead of crashing again.
 */
export function resumeRun(run) {
  if (run.begun === null || run.begun !== run.results.length) return run;
  const variant = currentVariant(run);
  return recordVariant(run, { ...variant, crashed: true });
}
