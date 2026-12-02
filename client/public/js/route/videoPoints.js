/**
 * Builds a video route's distance-to-time table (ADR 0030) from the GPS track
 * recorded with the footage. Plain functions, used by tools/video-route.mjs.
 */

/**
 * Track points that carry a time, in file order.
 * @param {string} text GPX document
 * @returns {{lat: number, lon: number, time: number}[]} `time` in seconds since the epoch
 */
export function parseGpxTimes(text) {
  const fixes = [];
  const trkpt = /<(?:[\w-]+:)?trkpt\b([^>]*?)>([\s\S]*?)<\/(?:[\w-]+:)?trkpt\s*>/g;
  for (const match of text.matchAll(trkpt)) {
    const lat = Number(/\blat\s*=\s*["']([^"']+)["']/.exec(match[1])?.[1]);
    const lon = Number(/\blon\s*=\s*["']([^"']+)["']/.exec(match[1])?.[1]);
    const time = Date.parse(/<(?:[\w-]+:)?time\s*>\s*([^<\s]+)\s*</.exec(match[2])?.[1] ?? "") / 1000;
    if (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(time)) fixes.push({ lat, lon, time });
  }
  if (fixes.length < 2) throw new Error("the GPX has no track points with a time");
  return fixes;
}

/**
 * The route distance nearest to a point, searched forward from `from`: a
 * track that crosses or doubles back on itself must not jump to the other pass.
 */
function distanceNear(route, x, y, from, reach) {
  let best = from;
  let bestGap = Infinity;
  const to = Math.min(route.length, from + reach);
  for (let d = from; d <= to; d += 1) {
    const p = route.positionAt(d);
    const gap = Math.hypot(p.x - x, p.y - y);
    if (gap < bestGap) [best, bestGap] = [d, gap];
  }
  // Refine between the neighbouring metres.
  for (let d = Math.max(from, best - 1); d <= Math.min(to, best + 1); d += 0.1) {
    const p = route.positionAt(d);
    const gap = Math.hypot(p.x - x, p.y - y);
    if (gap < bestGap) [best, bestGap] = [d, gap];
  }
  return best;
}

/**
 * `[distance_m, time_s]` rows for the manifest: each fix projected onto the
 * finished route, so distances are the ones riders have.
 * @param {{x: number, y: number, time: number}[]} fixes in route coordinates (metres), in order
 * @param {{length: number, positionAt: (d: number) => {x: number, y: number}}} route RouteGeometry
 * @param {{videoStart: number, duration?: number, step?: number, reach?: number}} options
 *   `videoStart`: the time of the video's first frame, on the fixes' clock;
 *   `duration`: the video's length in seconds; `step`: metres between rows;
 *   `reach`: how far ahead of the last row a fix may land.
 */
export function videoPoints(fixes, route, { videoStart, duration = Infinity, step = 5, reach = 150 }) {
  const rows = [];
  let at = 0;
  for (const fix of fixes) {
    const time = fix.time - videoStart;
    if (time < 0 || time > duration) continue;
    at = distanceNear(route, fix.x, fix.y, at, reach);
    const last = rows[rows.length - 1];
    if (last && (at - last[0] < step || time <= last[1])) continue;
    rows.push([Math.round(at * 100) / 100, Math.round(time * 1000) / 1000]);
  }
  if (rows.length < 2) throw new Error("the track and the video do not overlap");
  return rows;
}
