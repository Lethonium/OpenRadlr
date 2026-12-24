// What a sound worker does: runs every job of a build list and hands the samples over without copying them.
import { freeTables } from './audio-dsp.js';
export function work(jobs) {
  const t0 = performance.now(), list = jobs; postMessage({ total: list.length });
  for (const { key, i, run } of list) { const it = run(); let s; while (!(s = it.next()).done); const { sr, n, ch } = s.value; postMessage({ key, i, sr, n, ch }, ch.map((c) => c.buffer)); }
  freeTables(); postMessage({ done: true, ms: performance.now() - t0 });
}
