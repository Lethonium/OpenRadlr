// The performance bench's report (docs/performance-bench.md): plain text to paste into a chat or an issue.
// English on purpose: a dev page, like the workbench (// i18n-ok throughout). Pure.
import { isBaseline } from "./benchPlan.js";
import { compiledLine } from "./shaderNames.js";
import { cpuLine } from "./timings.js";

/** A number of milliseconds to one place, or a dash. */
const ms = (value) => (value === null || value === undefined ? "-" : value.toFixed(1));
const pad = (text, width) => String(text).padEnd(width);
const padLeft = (text, width) => String(text).padStart(width);
const round1 = (value) => Math.round(value * 10) / 10;

const COLUMNS = "level   fps   p50   p95   p99   max  stut   cpu   gpu  load  calls   tris  ready"; // i18n-ok

/**
 * A level's line: its verdict, frame times, CPU and GPU, how busy, what it draws, how long its world took. `label`
 * starts the line (the level, or the effect switched off), padded to `width`.
 */
function levelLine(result, label = result.level, width = 7) {
  const name = pad(label, width);
  if (result.skipped) return `${name} skipped (a level below it is out of reach)`; // i18n-ok
  if (result.crashed) return `${name} crashed (the page died: out of memory or lost GPU)`; // i18n-ok
  if (result.error) return `${name} failed: ${result.error}`; // i18n-ok
  if (result.timedOut) return `${name} not ready after ${Math.round(result.readyMs / 1000)} s`; // i18n-ok
  const s = result.summary;
  const load = result.headroom === null || result.headroom === undefined ? "-" : `${Math.round(result.headroom * 100)}%`;
  return [
    name,
    pad(result.verdict ?? "-", 4),
    padLeft(ms(s.p50), 5),
    padLeft(ms(s.p95), 5),
    padLeft(ms(s.p99), 5),
    padLeft(Math.round(s.max ?? 0), 5),
    padLeft(s.stutters, 5),
    padLeft(ms(s.cpu), 5),
    padLeft(ms(s.gpu), 5),
    padLeft(load, 5),
    padLeft(result.calls ?? "-", 6),
    padLeft(result.triangles === null || result.triangles === undefined ? "-" : `${Math.round(result.triangles / 1000)}k`, 6),
    padLeft(`${(result.readyMs / 1000).toFixed(1)}s`, 6),
  ].join(" ");
}

/** The resolution drawn, the most memory held (JS heap, GPU estimate) and each stretch's p95 and stutters, so a bad spot shows (a town, a wood). */
function spotsLine(result) {
  // With the resolution governor on, the scale it drew each stretch at on average.
  const scale = (spot) => (typeof spot.scale === "number" && spot.scale < 1 ? ` scale ${spot.scale.toFixed(2)}` : "");
  const parts = (result.spots ?? []).map((spot) => `${(spot.at / 1000).toFixed(1)} km p95 ${ms(spot.summary.p95)} stut ${spot.summary.stutters}${scale(spot)}`); // i18n-ok
  const memory = result.memory ? [["JS", result.memory.heapMb], ["GPU", result.memory.glMb]].filter(([, mb]) => mb > 0) : [];
  if (memory.length) parts.unshift(`mem ${memory.map(([name, mb]) => `${name} ${Math.round(mb)}`).join(" · ")} MB`); // i18n-ok
  if (result.drawn) parts.unshift(`drawn ${result.drawn}`); // i18n-ok
  return parts.length ? `        ${parts.join(" · ")}` : null;
}

/** What it cost to make an area of the bay's island while riding (benchPlan.js BAY_LOADING). */
function loadingLine({ area, readyMs, summary }) {
  const took = readyMs === null ? "not there in time" : `${(readyMs / 1000).toFixed(1)} s`; // i18n-ok
  return `        loading ${area} ${took} · longest ${Math.round(summary.max ?? 0)} ms · p95 ${ms(summary.p95)} · stut ${summary.stutters}`; // i18n-ok
}

/**
 * What the frames before a level's stutters did, tallied over its stretches, the commonest first ("upload 2 · ? 1":
 * `?` is nothing counted, i.e. the GPU, a garbage collection or the browser), or null without stutters.
 * @param {readonly {stutters?: {tags: string[]}[]}[]} spots
 */
export function stutterCauses(spots) {
  const counts = new Map();
  for (const spot of spots) for (const stutter of spot.stutters ?? []) for (const tag of stutter.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  if (counts.size === 0) return null;
  return [...counts].sort((a, b) => b[1] - a[1]).map(([tag, count]) => `${tag} ${count}`).join(" · ");
}

/** What a variant changed, as the report names it. */
const changeName = (r) => r.label ?? (r.off.length ? `${r.off[0]} off` : r.level);
/** The labels' column width. */
const LABEL_WIDTH = 26;

/**
 * What each change costs at the reference level: the GPU and CPU time (ms, medians) and the p95 frame time saved
 * when the effect is off, the layers left out or fewer pixels drawn, with the verdict the level gets then; the
 * costliest first (GPU time where timed, else the p95). Empty without the reference measured.
 * @param {readonly object[]} results
 * @param {string} ref
 * @returns {{name: string, gpuMs: number|null, cpuMs: number|null, p95Ms: number|null, triangles: number|null, calls: number|null, stutters: number, verdict: string|null}[]}
 */
export function variantCosts(results, ref) {
  const base = results.find((r) => r.level === ref && isBaseline(r) && r.summary);
  if (!base) return [];
  const saved = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : round1(a - b));
  return results
    .filter((r) => r.level === ref && !isBaseline(r) && r.summary)
    .map((r) => ({
      name: changeName(r),
      gpuMs: saved(base.summary.gpu, r.summary.gpu),
      cpuMs: saved(base.summary.cpu, r.summary.cpu),
      p95Ms: saved(base.summary.p95, r.summary.p95),
      triangles: base.triangles === null || base.triangles === undefined || r.triangles === null || r.triangles === undefined ? null : base.triangles - r.triangles,
      calls: base.calls === null || base.calls === undefined || r.calls === null || r.calls === undefined ? null : base.calls - r.calls,
      stutters: r.summary.stutters,
      verdict: r.verdict ?? null,
    }))
    .sort((a, b) => (b.gpuMs ?? b.p95Ms ?? 0) - (a.gpuMs ?? a.p95Ms ?? 0));
}

/** The costs section's heading by the kind of run. */
const COSTS_TITLE = Object.freeze({
  effects: (ref) => `Effects at ${ref} (time saved when off or with fewer pixels; gpu/cpu medians, p95 frame time, fps then):`, // i18n-ok
  scenery: (ref) => `Scenery at ${ref} (time saved when left out; gpu/cpu medians, p95 frame time, fps then):`, // i18n-ok
});

/**
 * The report: device and build, a line per level (with its stretches), and for an effects or scenery run what each
 * change saves.
 * @param {Record<string, unknown>} header
 * @param {readonly object[]} results
 */
export function benchReport(header, results) {
  const lines = [
    `OpenRadlr performance bench · ${header.mode}${header.lens === "drone" ? " · menu drone view" : ""}${header.dynres ? " · resolution governor on" : ""} · ${header.started}`, // i18n-ok
    `build ${header.build ?? "?"} · route ${header.route ?? "default"}`, // i18n-ok
    `device ${header.device}`, // i18n-ok
    `GPU ${header.gpu ?? "?"} · ${header.cores ?? "?"} cores · ${header.memory ?? "? GB"} · ${header.screen} · ${header.refreshHz ?? "?"} Hz · GPU timer ${header.gpuTimer ? "yes" : "no"}`, // i18n-ok
    ...(header.maxTexture ? [`max texture ${header.maxTexture} · fragment highp ${header.highp ? "yes" : "no"}`] : []), // i18n-ok
    ...(header.stopped ? [`stopped after ${header.stopped.done} of ${header.stopped.of} variants`] : []), // i18n-ok
    "",
    COLUMNS,
  ];
  for (const result of results.filter(isBaseline)) {
    lines.push(levelLine(result));
    const spots = spotsLine(result);
    if (spots) lines.push(spots);
    if (result.loading) lines.push(loadingLine(result.loading));
    const causes = stutterCauses(result.spots ?? []);
    if (causes) lines.push(`        stutters after: ${causes}`); // i18n-ok
    const compiled = compiledLine(result.spots ?? []);
    if (compiled) lines.push(`        ${compiled}`);
    const cpu = result.cpuParts ? cpuLine(result.cpuParts) : null;
    if (cpu) lines.push(`        ${cpu}`);
  }
  const failed = results.filter((r) => !isBaseline(r) && !r.summary);
  const costs = variantCosts(results, header.ref);
  if (costs.length || failed.length) {
    lines.push("", (COSTS_TITLE[header.mode] ?? COSTS_TITLE.effects)(header.ref));
    for (const cost of costs) lines.push(`${pad(cost.name, LABEL_WIDTH)} gpu ${ms(cost.gpuMs)} ms · cpu ${ms(cost.cpuMs)} ms · p95 ${ms(cost.p95Ms)} ms · tris ${cost.triangles === null ? "-" : `${Math.round(cost.triangles / 1000)}k`} · calls ${cost.calls ?? "-"} · stut ${cost.stutters} → ${cost.verdict ?? "-"}`); // i18n-ok
    for (const r of failed) lines.push(levelLine(r, changeName(r), LABEL_WIDTH));
  }
  lines.push("", "fps: 60 = p95 ≤ 20 ms, p99 ≤ 34 ms, no stutter; 30 = p95 ≤ 36 ms, no stutter. stut = frames over 50 ms. load = busier of cpu/gpu against 16.7 ms."); // i18n-ok
  return lines.join("\n");
}
