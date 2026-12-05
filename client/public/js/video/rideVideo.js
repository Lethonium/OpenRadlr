/**
 * The ride's Video view (#174): plays a route's recording (bench/filmRun.js) in step with my distance and speed
 * (video/playback.js), and tells the overlay each shown frame, so riders are drawn with that frame's camera.
 */
import { frameOf, shownDistance, steer, videoTimeOf } from "./playback.js";

/** How far a recording's route length may be off the route's (m) before it counts as a recording of another path. */
const STALE_M = 1;
/** How many frames a video may be off its track's (rounding of its length) before they count as two recordings. */
const FRAMES_OFF = 2;
/** Camera tracks by route, kept for the session (a second pick of the view doesn't fetch it again). */
const TRACKS = new Map();

/** Where the server keeps a route's video in a quality (its height) and its camera track. */
export const routeVideoUrls = (routeId, quality = 720) => ({ video: `/video/routes/${encodeURIComponent(routeId)}/video-${quality}.mp4`, track: `/video/routes/${encodeURIComponent(routeId)}/track.json` });

async function trackFor(routeId, fetch) {
  if (TRACKS.has(routeId)) return TRACKS.get(routeId);
  try {
    const response = await fetch(routeVideoUrls(routeId).track);
    if (!response.ok) return null;
    const track = await response.json();
    if (!Array.isArray(track?.frames) || !track.frames.length) return null;
    TRACKS.set(routeId, track);
    return track;
  } catch {
    return null;
  }
}

/**
 * Starts `routeId`'s video in `video`, in `quality` (a height the server lists), unless its track was recorded on
 * a route of another length than `routeLength` (the route changed since). It loads from `startDistance` (m) on, where
 * the rider is. `onFail` once with "track" or "video" when it can't go on (null is returned when it never started), also
 * when the video's length doesn't fit its track (one of the two replaced without the other).
 * @returns {Promise<{routeId: string, track: object, update: (me: {distance: number, speed: number}) => void, dispose: () => void}|null>}
 */
export async function createRideVideo({ video, fetch, routeId, routeLength = null, quality = 720, startDistance = null, onFail = () => {} }) {
  const track = await trackFor(routeId, fetch);
  // A recording of the route before its path changed would draw riders off the road: refused like a missing one.
  if (!track || (routeLength !== null && Math.abs(track.length - routeLength) > STALE_M)) {
    onFail("track");
    return null;
  }
  // Without being told which frame is shown, riders can't be drawn with its camera.
  if (typeof video.requestVideoFrameCallback !== "function") {
    onFail("video");
    return null;
  }
  let failed = false;
  let disposed = false;
  const onError = () => {
    if (failed || disposed) return;
    failed = true;
    onFail("video");
  };
  const frameCount = track.frames.length;
  // Its frames must be the track's, or riders are drawn with another frame's camera, off the road.
  const onMetadata = () => {
    if (Number.isFinite(video.duration) && Math.abs(Math.round(video.duration * track.fps) - frameCount) > FRAMES_OFF) onError();
  };
  video.addEventListener("error", onError);
  video.addEventListener("loadedmetadata", onMetadata);
  // A media fragment: the browser fetches from there, not the video's start the first update would jump away from.
  const start = startDistance === null ? "" : `#t=${videoTimeOf(startDistance, track).toFixed(2)}`;
  video.src = routeVideoUrls(routeId, quality).video + start;
  /** The frame on screen, once the browser has said so. */
  let presented = null;
  const shown = (_now, metadata) => {
    if (disposed) return;
    const frame = frameOf(metadata.mediaTime, track.fps, frameCount);
    presented = frame;
    video.requestVideoFrameCallback(shown);
  };
  video.requestVideoFrameCallback(shown);
  const setRate = (rate) => {
    try {
      video.playbackRate = rate;
    } catch {
      // Outside what this browser plays: as fast as it goes, it catches up by jumping.
      try {
        video.playbackRate = Math.min(2, Math.max(0.5, rate));
      } catch {
        // Left as it was.
      }
    }
  };
  return {
    routeId,
    track,
    /** The frame on screen and the road it shows (for drawing on every ride frame, also while the video stands). */
    current() {
      const frame = presented ?? frameOf(video.currentTime, track.fps, frameCount);
      return { frame, shown: shownDistance(frame, track), track };
    },
    update({ distance, speed }) {
      if (failed || disposed) return;
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : frameCount / track.fps;
      const next = steer({ distance, speed, currentTime: video.currentTime, duration }, track);
      if (next.seekTo !== null) video.currentTime = next.seekTo;
      if (next.pause) {
        if (!video.paused) video.pause();
        return;
      }
      // A small change is left: changing the rate every frame makes some decoders stutter.
      if (Math.abs(video.playbackRate - next.rate) > 0.02 * next.rate) setRate(next.rate);
      if (video.paused) Promise.resolve(video.play()).catch(() => {});
    },
    dispose() {
      disposed = true;
      video.removeEventListener("error", onError);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.pause();
      video.removeAttribute("src");
      video.load();
    },
  };
}
