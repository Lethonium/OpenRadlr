/**
 * Film recordings (#174), the pure part: the frames of a recording and how they split into parts. A recording draws
 * the world one frame at a time (frame rate does not matter), so a route gets a frame every `METRES_PER_FRAME` and the
 * start menu's island one full orbit. Each part is one remote command on the bench page (a reload loses one part).
 */

/** Metres of road between two frames of a route recording. */
export const METRES_PER_FRAME = 0.5;
/** Frames per second of every recording. */
export const FILM_FPS = 30;

/** Frames of a route `length` metres long (a loop's last frame is not its first again). */
export function routeFrameCount(length, metresPerFrame = METRES_PER_FRAME) {
  return Math.floor(length / metresPerFrame);
}

/** Frames of one full menu orbit turning `orbitRate` radians a second. */
export function menuFrameCount(orbitRate, fps = FILM_FPS) {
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

/** A frame's camera as stored in a track: eye and target, to the centimetre. */
export function trackRow(eye, target) {
  return [...eye, ...target].map(cm);
}

/** The WebCodecs encoder settings: H.264 High in Annex B (raw parts the dev machine joins with ffmpeg). */
export function encoderConfig({ width, height, bitrate, fps = FILM_FPS }) {
  return { codec: "avc1.640028", width, height, bitrate, framerate: fps, avc: { format: "annexb" }, latencyMode: "quality" };
}

/** Whether the `frameInPart`th frame of a part is a key frame: the first, then one a second (seeking stays cheap). */
export function isKeyFrame(frameInPart, fps = FILM_FPS) {
  return frameInPart % fps === 0;
}
