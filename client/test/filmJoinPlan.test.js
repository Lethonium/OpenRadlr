import { test } from "node:test";
import assert from "node:assert/strict";
import { assembleTrack, ladderArgs, menuFfmpegArgs, missingParts, posterArgs, routeFfmpegArgs } from "../filmJoinPlan.mjs";

const part = (index, from, rows, meta) => ({ film: "route", part: index, from, count: rows.length, frameCount: 5, width: 1280, height: 720, fps: 30, rows, ...(meta ? { meta } : {}) });
const META = { route: "rolling-hills", length: 2.5, fps: 60, lane: 2, fovY: 1, near: 1, far: 9000, timeMode: "day", season: "summer", arches: [] };

test("the parts not recorded yet", () => {
  assert.deepEqual(missingParts([{ part: 0 }, { part: 2 }], 3), [1]);
});

test("a track joins the rows in part order, whatever order the parts came in", () => {
  const track = assembleTrack([part(1, 3, [[3], [4]]), part(0, 0, [[0], [1], [2]], META)]);
  assert.deepEqual(track.frames, [[0], [1], [2], [3], [4]]);
  assert.equal(track.route, "rolling-hills");
  assert.equal(track.version, 2);
  assert.equal(track.width, 1280);
});

test("a track with a part missing is refused", () => {
  assert.throws(() => assembleTrack([part(0, 0, [[0], [1], [2]], META), part(2, 5, [])]), /part 1 missing/);
});

test("a route's parts are joined without encoding again", () => {
  assert.deepEqual(routeFfmpegArgs("in.h264", "out.mp4"), ["-y", "-f", "h264", "-framerate", "60", "-i", "in.h264", "-c", "copy", "-movflags", "+faststart", "out.mp4"]);
});

test("JPEG parts are encoded on the dev machine", () => {
  const args = routeFfmpegArgs("in.mjpeg", "out.mp4", { jpeg: true });
  assert.deepEqual(args.slice(0, 7), ["-y", "-f", "image2pipe", "-framerate", "60", "-i", "in.mjpeg"]);
  assert.ok(args.includes("libx264"));
});

test("the menu loop crossfades its end into its start at 2 Mbit/s", () => {
  const args = menuFfmpegArgs("in.h264", "out.mp4", 7540);
  const filter = args[args.indexOf("-filter_complex") + 1];
  assert.match(filter, /xfade=transition=fade:duration=1/);
  assert.match(filter, /trim=start_frame=30:end_frame=7540/);
  assert.equal(args[args.indexOf("-b:v") + 1], "2M");
});

test("the poster is the first frame", () => {
  assert.deepEqual(posterArgs("a.mp4", "a.jpg"), ["-y", "-i", "a.mp4", "-frames:v", "1", "-q:v", "3", "a.jpg"]);
});

test("a lower quality is the same frames scaled down, a key frame a second and no B-frames", () => {
  const args = ladderArgs("video-1080.mp4", "video-720.mp4", { height: 720, bitrate: "5M" });
  assert.deepEqual(args.slice(0, 5), ["-y", "-i", "video-1080.mp4", "-vf", "scale=-2:720"]);
  assert.equal(args[args.indexOf("-b:v") + 1], "5M");
  assert.equal(args[args.indexOf("-g") + 1], "60");
  assert.equal(args[args.indexOf("-bf") + 1], "0");
  // Frame for frame: no frame doubled or dropped to fit a frame rate.
  assert.equal(args[args.indexOf("-fps_mode") + 1], "passthrough");
  assert.equal(args.at(-1), "video-720.mp4");
});
