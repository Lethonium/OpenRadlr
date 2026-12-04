/**
 * Joins a film's recorded parts (filmSend.mjs) into the files the server serves from OPENRADLR_VIDEO_DIR (#174), a
 * dev aid. Needs ffmpeg (docs/performance-bench.md "Film recordings" runs it in a container that has it):
 *
 *   node filmJoin.mjs menu             → <out>/menu/island.mp4 + island.jpg
 *   node filmJoin.mjs rolling-hills    → <out>/routes/rolling-hills/video.mp4 + track.json
 *
 * `--out dir` (default ~/.cache/openradlr/videos). The videos stay out of git.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { assembleTrack, menuFfmpegArgs, orderedParts, posterArgs, routeFfmpegArgs } from "./filmJoinPlan.mjs";

const [name, ...rest] = process.argv.slice(2);
if (!name) {
  console.error("usage: node filmJoin.mjs menu|<route id> [--out dir]");
  process.exit(2);
}
const outAt = rest.indexOf("--out");
const out = outAt >= 0 ? rest[outAt + 1] : join(homedir(), ".cache/openradlr/videos");
const dir = join(homedir(), ".cache/openradlr/film", name);
const parts = orderedParts(readdirSync(dir).filter((f) => /^part-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8"))));
const total = parts.reduce((sum, p) => sum + p.count, 0);
if (total !== parts[0].frameCount) throw new Error(`${total} of ${parts[0].frameCount} frames recorded`);
const jpeg = parts.some((p) => p.jpeg);
if (jpeg && !parts.every((p) => p.jpeg)) throw new Error("mixed H.264 and JPEG parts: record them one way");

const input = join(dir, jpeg ? "joined.mjpeg" : "joined.h264");
writeFileSync(input, Buffer.concat(parts.flatMap((p) => (jpeg ? p.jpeg : [p.h264]).map((b64) => Buffer.from(b64, "base64")))));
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
  ffmpeg(routeFfmpegArgs(input, join(at, "video.mp4"), { jpeg }));
  // Frame i is the road at i × metresPerFrame: a lost frame (B-frames across a part's seam) would shift the rest.
  const counted = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", join(at, "video.mp4")], { encoding: "utf8" });
  if (Number(counted.stdout.trim()) !== total) throw new Error(`video.mp4 has ${counted.stdout.trim()} frames, not ${total}: record without B-frames`);
  writeFileSync(join(at, "track.json"), JSON.stringify(assembleTrack(parts)));
  console.log(`${at}: video.mp4, track.json (${total} frames)`);
}
