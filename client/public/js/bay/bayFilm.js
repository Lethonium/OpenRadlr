/**
 * Film recordings of the Bay Islands' routes (docs/performance-bench.md "Film recordings"), a dev aid: the same parts,
 * frames and report as bench/filmRun.js, drawn by the islands' own engine from the chase camera's place
 * (video/islandCamera.js) on an empty path. The track also gets the ground under the path and the sun, for the riders
 * drawn over the video.
 *
 * English on purpose (`// i18n-ok`): a dev page.
 */
import { World } from "../../bay/src/world.js";
import { bayHour } from "./bayRoute.js";
import { groundOf } from "./rail.js";
import { wayOf } from "./ways.js";
import { CALM_SPEED, ROUTE_FPS, encoderConfig, filmDefaults, filmParts, frameDistances, isKeyFrame, trackRow } from "../video/film.js";
import { ISLAND_FOV, islandCamera } from "../video/islandCamera.js";
import { ISLAND_GROUND_STEP_M, sampleIslandGround } from "../video/islandRoad.js";
import { base64, collectingEncoder } from "../bench/filmEncoder.js";

/** How long the land around the camera may take to be there (ms). */
const LAND_LIMIT_MS = 180_000;
/** Frames drawn before a part's first: the picture's smoothing over time has settled, and birds and clouds move. */
const WARM_FRAMES = 40;
/** The clock's step between two warm-up frames (s). */
const WARM_STEP_S = 1 / 60;

const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (v) => Math.round(v * 1e4) / 1e4;

/** Lets the land around `at` be made, and shows it whole. */
async function landAround(world, [x, , z]) {
  const until = performance.now() + LAND_LIMIT_MS;
  world.areas.update(x, z, 0);
  while (world.areas.busy || !world.areas.complete(x, z)) {
    if (performance.now() > until) throw new Error(`the land at ${Math.round(x)}, ${Math.round(z)} was not ready in time`); // i18n-ok
    world.areas.run();
    await pause(4);
  }
  for (let i = 0; i < 60; i++) world.fade.step(0.25);
}

/** The height of a rider's wheels as the islands' own riders have it (bay/rail.js): the drawn ground, or the path's own height. */
const wheelsOn = (way, ground) => (x, z, near, kind) => (way.solid || kind === "deck" ? near : ground(x, z, near));

/** Records the part `command.part` of an island's route and returns the report's json. */
export async function runBayFilm(command, { route, progress = () => {} }) {
  const defaults = filmDefaults(command.height ?? 1080);
  const { width = 1920, height = 1080, partSize = defaults.partSize, bitrate = defaults.bitrate, level = "ultra" } = command;
  const way = wayOf(route.id);
  const distances = frameDistances(route);
  const frameCount = distances.length;
  const part = filmParts(frameCount, partSize).find((p) => p.index === command.part);
  if (!part) throw new Error(`part ${command.part}: the film has ${Math.ceil(frameCount / partSize)} parts`); // i18n-ok
  const lane = Math.floor(route.lanes / 2);
  const along = (distance) => (distance * way.length) / route.length;

  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, position: "fixed", left: "0", top: "0" });
  document.body.append(canvas);
  const start = way.placeAt(along(distances[part.from]));
  progress("building the islands");
  const world = new World({ canvas, size: () => [width, height], quality: level, muted: true, start: way.solid ? start : null });
  await world.build();
  if (way.solid) await world.goTo(start);
  world.free = true;
  world.pacer.adapt = false;
  world.player.rig.object.visible = false;
  // Every pixel drawn, none made up from the frames before; the picture does not depend on this device's screen.
  world.pipe.setSize(width, height, command.renderScale ?? 1);
  world.pipe.setScale(1);
  world.setHour(bayHour("day"));
  world.ctx.sky.refreshShadows();
  const { camera } = world;
  camera.fov = ISLAND_FOV;
  camera.zoom = 1;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const groundAt = groundOf(world);

  let clock = null;
  /** Draws the path at `distance`, the world's clock at `timeS`. */
  const draw = (distance, timeS) => {
    const view = islandCamera(way, along(distance), { lane, groundAt });
    camera.position.set(...view.eye);
    camera.lookAt(...view.target);
    camera.updateMatrixWorld();
    const dt = clock === null ? 0 : Math.max(0, timeS - clock);
    clock = timeS;
    world.time = timeS - dt;
    world.frame(Math.max(dt, 1e-3));
    return view;
  };
  const begin = distances[part.from];
  const beginS = 100 + begin / CALM_SPEED;
  await landAround(world, islandCamera(way, along(begin), { lane, groundAt }).eye);
  for (let k = WARM_FRAMES; k > 0; k--) {
    draw(Math.max(0, begin - k * 0.05), beginS - k * WARM_STEP_S);
    await pause();
  }

  const config = encoderConfig({ width, height, bitrate, fps: ROUTE_FPS });
  const h264 = "VideoEncoder" in globalThis && (await VideoEncoder.isConfigSupported(config)).supported;
  const encoder = h264 ? collectingEncoder(config) : null;
  const out = Object.assign(document.createElement("canvas"), { width, height });
  const context = out.getContext("2d", { alpha: false });
  context.imageSmoothingQuality = "high";
  const jpegs = [];
  const rows = [];
  for (let k = 0; k < part.count; k++) {
    if (document.hidden) throw new Error("the tab was hidden while recording: keep it in front"); // i18n-ok
    const i = part.from + k;
    if (k % 20 === 0) await landAround(world, camera.position.toArray());
    const { eye, target } = draw(distances[i], 100 + distances[i] / CALM_SPEED);
    // In the same task as the draw: a WebGL canvas's picture is gone once it has been shown.
    context.drawImage(canvas, 0, 0, width, height);
    rows.push(trackRow(distances[i], eye, target));
    if (encoder) {
      const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / ROUTE_FPS), duration: Math.round(1e6 / ROUTE_FPS) });
      encoder.encode(frame, isKeyFrame(k, ROUTE_FPS));
      frame.close();
    } else jpegs.push(await base64(new Uint8Array(await (await new Promise((resolve) => out.toBlob(resolve, "image/jpeg", 0.92))).arrayBuffer())));
    if (k % 30 === 0) progress(`frame ${k + 1}/${part.count}`);
    if (k % 5 === 4) await pause();
  }
  const json = { film: "route", part: part.index, from: part.from, count: part.count, frameCount, width, height, fps: ROUTE_FPS, rows };
  if (encoder) json.h264 = await base64(await encoder.finish());
  else json.jpeg = jpegs;
  if (part.index === 0) {
    const ground = sampleIslandGround(way, route, wheelsOn(way, groundAt));
    json.meta = { route: route.id, length: route.length, fps: ROUTE_FPS, lane, fovY: (ISLAND_FOV * Math.PI) / 180, timeMode: "day", season: "summer", arches: [], boards: [], groundStep: ISLAND_GROUND_STEP_M, ground, sun: world.ctx.sky.lightDir.toArray().map(round) };
  }
  canvas.remove();
  await world.quit();
  return json;
}
