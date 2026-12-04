/**
 * Joining film recordings (#174), the pure part: which parts are there, the camera track of a route, and the ffmpeg
 * arguments. The parts are the bench page's film reports (public/js/bench/filmRun.js); filmJoin.mjs does the I/O.
 */

/** The menu loop plays at 30 fps, a route at 60 (video/film.js). */
const FPS = "30";
const ROUTE_FPS = 60;

/** The part indices of `0..partCount-1` none of `reports` (`{part}`) is. */
export function missingParts(reports, partCount) {
  const have = new Set(reports.map((r) => r.part));
  return Array.from({ length: partCount }, (_, i) => i).filter((i) => !have.has(i));
}

/** Parts in order, refusing a gap (`part N missing`). */
export function orderedParts(reports) {
  const parts = [...reports].sort((a, b) => a.part - b.part);
  parts.forEach((p, i) => {
    if (p.part !== i) throw new Error(`part ${i} missing`);
  });
  return parts;
}

/** A route's camera track (`track.json`) from its parts: part 0's `meta`, every part's `rows` in order. */
export function assembleTrack(reports) {
  const parts = orderedParts(reports);
  const { meta } = parts[0];
  if (!meta) throw new Error("part 0 has no meta");
  return { version: 2, ...meta, width: parts[0].width, height: parts[0].height, frames: parts.flatMap((p) => p.rows ?? []) };
}

/** A route's video from its joined H.264 parts, or from JPEG frames (`jpeg`, encoded here). */
export function routeFfmpegArgs(input, output, { jpeg = false, fps = ROUTE_FPS } = {}) {
  const rate = String(fps);
  if (jpeg) return ["-y", "-f", "image2pipe", "-framerate", rate, "-i", input, "-c:v", "libx264", "-preset", "slow", "-b:v", "12M", "-g", rate, "-bf", "0", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output];
  return ["-y", "-f", "h264", "-framerate", rate, "-i", input, "-c", "copy", "-movflags", "+faststart", output];
}

/**
 * A lower quality of a route's video: the same frames scaled to `height` (so one track serves both), a key frame a
 * second for cheap jumps, no B-frames.
 */
export function ladderArgs(input, output, { height, bitrate, fps = ROUTE_FPS }) {
  const rate = String(fps);
  return ["-y", "-i", input, "-vf", `scale=-2:${height}`, "-fps_mode", "passthrough", "-c:v", "libx264", "-preset", "medium", "-b:v", bitrate, "-maxrate", bitrate, "-bufsize", bitrate.replace(/\d+/, (n) => String(2 * Number(n))), "-g", rate, "-bf", "0", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output];
}

/**
 * The menu loop from `frameCount` recorded frames: frames 30 to the end, the last second crossfading into frames
 * 0–29, so the file's end flows into its start (it plays with `loop`). Encoded again at about 2 Mbit/s.
 */
export function menuFfmpegArgs(input, output, frameCount, { jpeg = false } = {}) {
  const fps = Number(FPS);
  const offset = (frameCount - 2 * fps) / fps;
  const filter = [
    "[0:v]split[a][b]",
    `[a]trim=start_frame=${fps}:end_frame=${frameCount},setpts=PTS-STARTPTS[a1]`,
    `[b]trim=start_frame=0:end_frame=${fps},setpts=PTS-STARTPTS[b1]`,
    `[a1][b1]xfade=transition=fade:duration=1:offset=${offset}[v]`,
  ].join(";");
  return ["-y", "-f", jpeg ? "image2pipe" : "h264", "-framerate", FPS, "-i", input, "-filter_complex", filter, "-map", "[v]", "-c:v", "libx264", "-preset", "slow", "-b:v", "2M", "-maxrate", "3M", "-bufsize", "6M", "-g", FPS, "-pix_fmt", "yuv420p", "-movflags", "+faststart", output];
}

/** The still picture shown before (or instead of) a video: its first frame. */
export function posterArgs(video, jpg) {
  return ["-y", "-i", video, "-frames:v", "1", "-q:v", "3", jpg];
}
