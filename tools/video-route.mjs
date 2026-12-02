#!/usr/bin/env node
/**
 * Makes a video route (ADR 0030, docs/video-routes.md) from the GPX track
 * recorded with the footage and the frame index tools/video-bake.py wrote.
 *
 *   node tools/video-route.mjs ride.gpx --id valley --name "Valley Loop" \
 *     --media media --video valley [--video-start 2026-07-01T10:00:05Z | --offset s] \
 *     [--camera-height m] [--fov deg] [--pitch deg] [--yaw deg] [--lateral m] \
 *     [--description text] [--lanes n] [--out routes/valley.json]
 *
 * Reads <media>/<video>/frames.json, writes <media>/<video>/video.json (the
 * manifest) and the route file (to --out or stdout) with
 * `video.manifest = "<video>/video.json"`. The video starts at --video-start
 * (a time on the track's clock) or --offset seconds after the track's first
 * fix; by default with the first fix. The report goes to stderr.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { RouteGeometry } from "../client/public/js/route/geometry.js";
import { gpxToRoute, projectTrack } from "../client/public/js/route/gpxImport.js";
import { parseGpxTimes, videoPoints } from "../client/public/js/route/videoPoints.js";
import { VideoTrack } from "../client/public/js/route/videoTrack.js";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) args[argv[i].slice(2)] = argv[++i];
    else args._.push(argv[i]);
  }
  return args;
}

/** JSON with each point on its own line, like the committed routes. */
function format(route) {
  const { points, markers, ...rest } = route;
  const head = JSON.stringify(rest, null, 2).slice(0, -2);
  const lines = points.map((p) => `    ${JSON.stringify(p)}`).join(",\n");
  const marks = markers.map((m) => `    ${JSON.stringify(m)}`).join(",\n");
  return `${head},\n  "points": [\n${lines}\n  ],\n  "markers": [\n${marks}\n  ]\n}\n`;
}

const number = (value, fallback) => (value === undefined ? fallback : Number(value));

try {
  const args = parseArgs(process.argv.slice(2));
  if (!args._[0] || !args.id || !args.name || !args.media || !args.video) {
    throw new Error("usage: video-route.mjs ride.gpx --id <id> --name <name> --media <dir> --video <name> [options]");
  }
  const gpx = readFileSync(args._[0], "utf8");
  const directory = path.join(args.media, args.video);
  const frames = JSON.parse(readFileSync(path.join(directory, "frames.json"), "utf8"));

  const { route, report } = gpxToRoute(gpx, { id: args.id, name: args.name, description: args.description, lanes: number(args.lanes, 2) });
  route.video = { manifest: `${args.video}/video.json` };

  // The fixes in the route's own metres: its (0, 0) is the track's first point.
  const timed = parseGpxTimes(gpx);
  const projected = projectTrack(timed.map((fix) => ({ ...fix, ele: 0 })), timed[0]);
  const fixes = projected.map((p, i) => ({ x: p.x, y: p.y, time: timed[i].time }));
  const videoStart = args["video-start"] ? Date.parse(args["video-start"]) / 1000 : timed[0].time + number(args.offset, 0);
  if (!Number.isFinite(videoStart)) throw new Error("--video-start needs a time like 2026-07-01T10:00:05Z");
  const points = videoPoints(fixes, new RouteGeometry(route), { videoStart, duration: frames.duration });

  const manifest = {
    version: 1,
    file: "video.mp4",
    fps: frames.fps,
    picture: frames.picture,
    frame: frames.frame,
    max_flow: frames.max_flow,
    codec: frames.codec,
    description: frames.description,
    camera: { height: number(args["camera-height"], 1.3), fov_y: number(args.fov, 58), pitch: number(args.pitch, 0), yaw: number(args.yaw, 0), lateral: number(args.lateral, 0) },
    points,
    samples: frames.samples,
  };
  new VideoTrack(manifest); // the client's own check
  writeFileSync(path.join(directory, "video.json"), JSON.stringify(manifest));
  const json = format(route);
  if (args.out) writeFileSync(args.out, json);
  else process.stdout.write(json);

  const err = (text) => process.stderr.write(`${text}\n`);
  const [first, last] = [points[0], points[points.length - 1]];
  err(`route      ${(report.length / 1000).toFixed(2)} km, ${report.climb.toFixed(0)} m up`);
  err(`footage    ${(frames.duration / 60).toFixed(1)} min, ${frames.picture.join("x")} at ${frames.fps.toFixed(2)} fps`);
  err(`covered    ${(first[0] / 1000).toFixed(2)} to ${(last[0] / 1000).toFixed(2)} km (video ${first[1].toFixed(0)} to ${last[1].toFixed(0)} s)`);
  err(`filmed at  ${(((last[0] - first[0]) / (last[1] - first[1])) * 3.6).toFixed(1)} km/h on average`);
  if (first[0] > 50 || last[0] < report.length - 50) err("warning    the footage does not cover the whole lap; the picture holds its first or last frame there");
} catch (error) {
  process.stderr.write(`video-route: ${error.message}\n`);
  process.exit(1);
}
