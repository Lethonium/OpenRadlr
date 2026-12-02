/**
 * A route's footage (ADR 0030): which video frame shows the road at a route
 * distance. Built from the video's manifest; pure, no I/O.
 */

const DEFAULT_CAMERA = Object.freeze({ height: 1.3, fov_y: 58, pitch: 0, yaw: 0, lateral: 0 });

const finite = (x) => typeof x === "number" && Number.isFinite(x);
const pair = (x) => Array.isArray(x) && x.length === 2 && x.every((v) => finite(v) && v > 0);

export class VideoTrack {
  /** @param {object} manifest the parsed `video.json` */
  constructor(manifest) {
    const m = manifest;
    if (!m || m.version !== 1) throw new Error("unsupported video manifest version");
    if (!finite(m.fps) || m.fps <= 0) throw new Error("video manifest needs a frame rate");
    if (!pair(m.picture) || !pair(m.frame) || m.frame[0] <= m.picture[0]) throw new Error("video manifest needs picture and frame sizes");
    if (!finite(m.max_flow) || m.max_flow <= 0) throw new Error("video manifest needs max_flow");
    if (typeof m.file !== "string" || typeof m.codec !== "string" || typeof m.description !== "string") throw new Error("video manifest needs file, codec and description");
    if (!Array.isArray(m.samples) || m.samples.length < 2 || !m.samples[0][2]) throw new Error("video manifest needs samples starting with a key frame");
    if (!Array.isArray(m.points) || m.points.length < 2) throw new Error("video manifest needs at least two points");
    for (let i = 0; i < m.points.length; i += 1) {
      const [d, t] = m.points[i];
      const ok = finite(d) && finite(t) && (i === 0 || (d > m.points[i - 1][0] && t >= m.points[i - 1][1]));
      if (!ok) throw new Error("video points must increase in distance and time");
    }
    this.file = m.file;
    this.fps = m.fps;
    this.picture = { width: m.picture[0], height: m.picture[1] };
    /** The picture's share of the frame's width; the rest is the motion strip. */
    this.pictureShare = m.picture[0] / m.frame[0];
    this.maxFlow = m.max_flow;
    this.codec = m.codec;
    this.description = m.description;
    this.samples = m.samples;
    this.frameCount = m.samples.length;
    this.points = m.points;
    const camera = m.camera && typeof m.camera === "object" ? m.camera : {};
    this.camera = Object.fromEntries(Object.entries(DEFAULT_CAMERA).map(([key, fallback]) => [key, finite(camera[key]) ? camera[key] : fallback]));
  }

  /** Whether a route distance lies on the filmed stretch. */
  covers(distance) {
    return distance >= this.points[0][0] && distance <= this.points[this.points.length - 1][0];
  }

  /** Video time in seconds at a route distance, clamped to the filmed stretch. */
  timeAt(distance) {
    const p = this.points;
    let hi = p.length - 1;
    if (distance <= p[0][0]) return p[0][1];
    if (distance >= p[hi][0]) return p[hi][1];
    let lo = 0;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (p[mid][0] <= distance) lo = mid;
      else hi = mid;
    }
    const [d0, t0] = p[lo];
    const [d1, t1] = p[hi];
    return t0 + ((distance - d0) / (d1 - d0)) * (t1 - t0);
  }

  /** The frame at or before a route distance and how far towards the next one (0–1). */
  frameAt(distance) {
    const position = Math.max(0, this.timeAt(distance) * this.fps);
    const last = this.frameCount - 1;
    if (position >= last) return { index: last, phase: 0 };
    const index = Math.floor(position);
    return { index, phase: position - index };
  }
}
