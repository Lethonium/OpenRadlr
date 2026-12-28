/**
 * Joins a film's recorded parts (filmSend.mjs) into the files the server serves from OPENRADLR_VIDEO_DIR (#174), a
 * dev aid. Needs ffmpeg (docs/performance-bench.md "Film recordings" runs it in a container that has it):
 *
 *   node filmJoin.mjs menu             → <out>/menu/island.mp4 + island.jpg
 *   node filmJoin.mjs rolling-hills    → <out>/routes/rolling-hills/video-1080.mp4, video-720.mp4 + track.json
 *                                        (from a 4K recording: video-2160.mp4 too)
 *
 * `--out dir` (default ~/.cache/openradlr/videos). The videos stay out of git.
 */
import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { assembleTrack, ladderArgs, menuFfmpegArgs, orderedParts, posterArgs, routeFfmpegArgs } from "./filmJoinPlan.mjs";

/** The lower qualities made from a route's recording (those below its own height), with their bit rates. */
const LADDER = [
  { height: 1080, bitrate: "12M" },
  { height: 720, bitrate: "5M" },
];

const [name, ...rest] = process.argv.slice(2);
if (!name) {
  console.error("usage: node filmJoin.mjs menu|<route id> [--out dir]");
  process.exit(2);
}
const outAt = rest.indexOf("--out");
const out = outAt >= 0 ? rest[outAt + 1] : join(homedir(), ".cache/openradlr/videos");
const dir = join(homedir(), ".cache/openradlr/film", name);
// One part at a time (a 4K route's parts are gigabytes of base64 together): its pictures go straight into the joined
// file, the rest (rows, meta) is kept.
const files = readdirSync(dir)
  .filter((f) => /^part-\d+\.json$/.test(f))
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
if (files.length === 0) throw new Error(`no parts in ${dir}`);
const jpeg = Boolean(JSON.parse(readFileSync(join(dir, files[0]), "utf8")).jpeg);
const input = join(dir, jpeg ? "joined.mjpeg" : "joined.h264");
const joined = openSync(input, "w");
const parts = orderedParts(
  files.map((f) => {
    const { h264, jpeg: frames, ...part } = JSON.parse(readFileSync(join(dir, f), "utf8"));
    if (Boolean(frames) !== jpeg) throw new Error("mixed H.264 and JPEG parts: record them one way");
    for (const b64 of jpeg ? frames : [h264]) writeSync(joined, Buffer.from(b64, "base64"));
    return part;
  }),
);
closeSync(joined);
const total = parts.reduce((sum, p) => sum + p.count, 0);
if (total !== parts[0].frameCount) throw new Error(`${total} of ${parts[0].frameCount} frames recorded`);

const ffmpeg = (args) => {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
  if (run.status !== 0) throw new Error(`ffmpeg ${args.join(" ")} failed`);
};
if (name === "menu") {
  mkdirSync(join(out, "menu"), { recursive: true });
  ffmpeg(menuFfmpegArgs(input, join(out, "menu/island.mp4"), total, { jpeg }));
  ffmpeg(posterArgs(join(out, "menu/island.mp4"), join(out, "menu/island.jpg")));
  console.log(`${join(out, "menu")}: island.mp4, island.jpg`);
} else {
  const at = join(out, "routes", name);
  mkdirSync(at, { recursive: true });
  // Frame i is the road at the track's i-th distance: a lost frame (B-frames across a part's seam) would shift the rest.
  const check = (file) => {
    const counted = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", join(at, file)], { encoding: "utf8" });
    if (Number(counted.stdout.trim()) !== total) throw new Error(`${file} has ${counted.stdout.trim()} frames, not ${total}: record without B-frames`);
  };
  const top = `video-${parts[0].height}.mp4`;
  ffmpeg(routeFfmpegArgs(input, join(at, top), { jpeg, fps: parts[0].fps }));
  check(top);
  const files = [top];
  for (const { height, bitrate } of LADDER.filter((q) => q.height < parts[0].height)) {
    const file = `video-${height}.mp4`;
    ffmpeg(ladderArgs(join(at, top), join(at, file), { height, bitrate, fps: parts[0].fps }));
    check(file);
    files.push(file);
  }
  writeFileSync(join(at, "track.json"), JSON.stringify(assembleTrack(parts)));
  console.log(`${at}: ${files.join(", ")}, track.json (${total} frames)`);
}
