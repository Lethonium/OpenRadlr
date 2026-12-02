/**
 * A ride's video mode (ADR 0030): the route's footage as the 3D view's
 * backdrop. Puts the track, the frame source and the picture together; the
 * page only loads it, updates it each frame and hands its backdrop to the view.
 */
import { VideoTrack } from "../../route/videoTrack.js";
import { FrameSource, canDecodeVideo, fetchRange } from "./frameSource.js";
import { videoCameraPose } from "./videoCamera.js";
import { VideoPicture } from "./videoPicture.js";

export const VIEW_MODES = Object.freeze(["3d", "2d", "video"]);

/**
 * The view mode to show for a wish: video needs footage and the 3D canvas,
 * 3D needs the canvas, the 2D map always works.
 * @param {string} wanted
 * @param {{has3d: boolean, video: boolean}} have
 */
export function resolveViewMode(wanted, { has3d, video }) {
  if (wanted === "video" && video && has3d) return "video";
  return wanted !== "2d" && has3d ? "3d" : "2d";
}

/** The modes on offer, in the order the toggle steps through them. */
export const offeredViewModes = ({ has3d, video }) => [...(video && has3d ? ["video"] : []), ...(has3d ? ["3d"] : []), "2d"];

/** The mode after `current` among the offered ones. */
export function nextViewMode(current, have) {
  const modes = offeredViewModes(have);
  return modes[(modes.indexOf(current) + 1) % modes.length];
}

/** Where a manifest's video file lies: beside the manifest. */
export const videoFileUrl = (manifestUrl, file) => new URL(file, new URL(manifestUrl, "http://media.invalid")).pathname;

export class VideoMode {
  /**
   * @param {object} parts
   * @param {VideoTrack} parts.track
   * @param {{update: (index: number) => void, frames: (index: number, phase: number) => object | null, dispose: () => void}} parts.source
   * @param {{shown: object | null, draw: () => void, dispose: () => void}} parts.picture
   * @param {object} parts.route RouteGeometry
   */
  constructor({ track, source, picture, route }) {
    this.track = track;
    this.source = source;
    this.picture = picture;
    this.route = route;
  }

  /** Each animation frame: decode around my distance and choose what to draw. */
  update(distance) {
    const { index, phase } = this.track.frameAt(distance);
    this.source.update(index);
    // Nothing held yet (a jump): keep the last picture rather than going black.
    this.picture.shown = this.source.frames(index, phase) ?? this.picture.shown;
  }

  /** What `View3D.setBackdrop` takes. */
  backdrop() {
    const { width, height } = this.track.picture;
    return {
      draw: () => this.picture.draw(),
      pose: (distance, aspect) => videoCameraPose(this.route, distance, this.track.camera, aspect, width / height),
      covers: (distance) => this.track.covers(this.route.wrap(distance)),
    };
  }

  dispose() {
    this.source.dispose();
    this.picture.dispose();
  }
}

/**
 * Loads a route's footage for the 3D view's context.
 * @param {object} options
 * @param {string} options.manifestUrl e.g. `/media/valley/video.json`
 * @param {WebGL2RenderingContext} options.gl
 * @param {object} options.route RouteGeometry
 * @param {(error: unknown) => void} options.onError decoding failed after loading
 */
export async function loadVideoMode({ manifestUrl, gl, route, onError, fetchImpl = globalThis.fetch, scope = globalThis }) {
  if (!canDecodeVideo(scope)) throw new Error("this browser cannot decode video frames");
  const response = await fetchImpl(manifestUrl, { cache: "no-cache" });
  if (!response.ok) throw new Error(`video manifest answered ${response.status}`);
  const track = new VideoTrack(await response.json());
  const support = await scope.VideoDecoder.isConfigSupported({ codec: track.codec });
  if (!support?.supported) throw new Error(`this browser cannot decode ${track.codec}`);
  let picture = null;
  const source = new FrameSource({
    track,
    url: videoFileUrl(manifestUrl, track.file),
    createDecoder: (handlers) => new scope.VideoDecoder(handlers),
    createChunk: (init) => new scope.EncodedVideoChunk(init),
    fetchRange: (url, from, to) => fetchRange(url, from, to, fetchImpl),
    upload: (slot, frame) => picture.upload(slot, frame),
    onError,
  });
  picture = new VideoPicture(gl, track, source.window.slots);
  return new VideoMode({ track, source, picture, route });
}
