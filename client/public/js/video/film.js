/**
 * Film recordings (#174), the pure part: the frames of a recording and how they split into parts. A recording draws
 * the world one frame at a time (frame rate does not matter), so a route gets its frames where riders need them (denser
 * where they climb slowly, sparser where they roll fast downhill) and the start menu's island one full orbit. Each part
 * is one remote command on the bench page (a reload loses one part).
 */

/** Frames per second of a route's video (it plays faster or slower with the rider) and of the menu's loop. */
export const ROUTE_FPS = 60;
export const MENU_FPS = 30;
/** The pace a recording's world (clouds, wind, animals) moves at: frame i is drawn at `d_i / CALM_SPEED` seconds. */
export const CALM_SPEED = 25 / 3.6;
/** A route has as many frames as one every this many metres would give. */
export const FRAME_STEP_M = 0.125;
/** The closest and furthest two frames of a route stand apart (m). */
export const SPACING = Object.freeze({ min: 0.04, max: 0.5 });

const G = 9.81;

/**
 * How fast (m/s) a rider holding `power` watts rides steadily on a `gradePct` % grade: the speed where the power equals
 * the road's pull (gravity, rolling) plus the air's, as the sim's physics have it.
 */
export function steadySpeed(gradePct, { power = 200, massKg = 84, cda = 0.32, crr = 0.004, rho = 1.225 } = {}) {
  const theta = Math.atan(gradePct / 100);
  const need = (v) => v * (massKg * G * (Math.sin(theta) + crr * Math.cos(theta)) + 0.5 * rho * cda * v * v);
  let lo = 0.5;
  let hi = 30;
  if (need(lo) >= power) return lo;
  if (need(hi) <= power) return hi;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (need(mid) < power) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Where a route's frames are (m from its start, ascending, all before `length`): spaced by how fast riders go there,
 * so every spot shows about as many frames a second at its usual speed, within `SPACING`, `budget` frames in all.
 * @param {{length: number, gradeAt: (d: number) => number}} route
 */
export function frameDistances(route, { budget = Math.floor(route.length / FRAME_STEP_M) } = {}) {
  // The usual speed every metre (the grade is measured over a window, so a metre's steps are smooth enough).
  const speeds = Float64Array.from({ length: Math.ceil(route.length) + 1 }, (_, m) => steadySpeed(route.gradeAt(Math.min(m, route.length))));
  const spacing = (d, k) => Math.min(SPACING.max, Math.max(SPACING.min, k * speeds[Math.floor(d)]));
  const count = (k) => {
    let n = 0;
    for (let d = 0; d < route.length; d += spacing(d, k)) n++;
    return n;
  };
  // Frames fall as k (metres of spacing per m/s) grows: the k giving the budget.
  let lo = 1e-4;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = Math.sqrt(lo * hi);
    if (count(mid) > budget) lo = mid;
    else hi = mid;
  }
  const out = [];
  for (let d = 0; d < route.length; d += spacing(d, hi)) out.push(d);
  return Float64Array.from(out);
}

/**
 * A route recording's defaults by its height: 4K draws each pixel once (2× would be 8K) at a higher bit rate, in
 * shorter parts so each part's report stays under the bench relay's 32 MB.
 */
export function filmDefaults(height) {
  return height > 1080 ? { partSize: 200, bitrate: 40_000_000, renderScale: 1 } : { partSize: 600, bitrate: 12_000_000, renderScale: 2 };
}

/** Frames of one full menu orbit turning `orbitRate` radians a second. */
export function menuFrameCount(orbitRate, fps = MENU_FPS) {
  return Math.round(((2 * Math.PI) / orbitRate) * fps);
}

/**
 * The parts of a recording of `frameCount` frames, `partSize` each (the last shorter), but those in `done` (part
 * indices): `{index, from, count}`.
 */
export function filmParts(frameCount, partSize, done = []) {
  const parts = [];
  for (let index = 0; index * partSize < frameCount; index++) {
    if (done.includes(index)) continue;
    const from = index * partSize;
    parts.push({ index, from, count: Math.min(partSize, frameCount - from) });
  }
  return parts;
}

const cm = (v) => Math.round(v * 100) / 100;

/**
 * A frame as stored in a track: the road it shows (m), its camera's eye and target, to the centimetre, then the
 * indices of the track's boards it sees (video/boardSight.js).
 */
export function trackRow(distance, eye, target, seen = []) {
  return [...[distance, ...eye, ...target].map(cm), ...seen];
}

/** The WebCodecs encoder settings: H.264 High in Annex B (raw parts the dev machine joins with ffmpeg). */
export function encoderConfig({ width, height, bitrate, fps = MENU_FPS }) {
  // Level 4.0 carries 1080p at 30 fps; 1080p at 60 needs 4.2, 4K at 60 5.2 (decoders pick by the level).
  const codec = height > 1080 ? "avc1.640034" : fps > 30 && height > 720 ? "avc1.64002A" : "avc1.640028";
  return { codec, width, height, bitrate, framerate: fps, avc: { format: "annexb" }, latencyMode: "quality" };
}

/** Whether the `frameInPart`th frame of a part is a key frame: the first, then one a second (seeking stays cheap). */
export function isKeyFrame(frameInPart, fps = MENU_FPS) {
  return frameInPart % fps === 0;
}

/**
 * A route recording's track metadata: the route, the camera it was filmed with, and the day and season its world
 * was built in (the overlay lights its riders by them, video/overlay.js).
 * @param {{route: {id: string, length: number}, scene: {season?: string, arches?: object[]}, fps: number,
 *   lane: number, fovY: number, boards: object[], goalGround: object[]}} recording
 */
export function routeTrackMeta({ route, scene, fps, lane, fovY, boards, goalGround }) {
  return { route: route.id, length: route.length, fps, lane, fovY, near: 1, far: 9000, timeMode: "day", season: scene.season ?? "summer", arches: scene.arches ?? [], boards, goalGround };
}
