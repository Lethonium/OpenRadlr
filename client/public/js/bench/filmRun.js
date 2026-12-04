/**
 * Film recordings on the bench page (#174, docs/performance-bench.md "Film recordings"), a dev aid: a remote command
 * `{mode: "film", film: "menu"|"route", part, partSize, width, height, bitrate, renderScale}` draws one part of a
 * recording frame by frame at Ultra (frame rate does not matter: every frame waits until the world is fully built),
 * encodes it with WebCodecs and returns it for the report. The dev machine joins the parts (client/filmJoin.mjs).
 *
 * Route: the chase camera a rider at `i × METRES_PER_FRAME` would have, on an empty road (riders, lemons and the like
 * are drawn live over the video), with the camera of every frame for the overlay. Menu: the start menu's drone orbit.
 *
 * English on purpose (`// i18n-ok`): a dev page.
 */
import { FILM_FPS, METRES_PER_FRAME, encoderConfig, filmParts, isKeyFrame, menuFrameCount, routeFrameCount, trackRow } from "../video/film.js";
import { setHiddenLayers, setPixelShare, setQualityOff } from "../view3d/quality.js";
import { View3D } from "../view3d/view3d.js";
import { droneLens } from "../view3d/lenses.js";
import { MENU_CAMERA, MenuCamera } from "../view3d/menuCamera.js";

/** Layers kept out of a recording: drawn live over the video, or changing from ride to ride. */
export const FILM_HIDDEN = Object.freeze(["riders", "lemons", "highlight", "crowd", "weather"]);
/** How long one frame may wait for the world to finish building before it is taken anyway (ms). */
const SETTLE_LIMIT_MS = 20_000;
/** Frames drawn before a route part's first, so the chase camera has settled. */
const WARM_FRAMES = 60;
const ME = "film";
const COLORS = Object.freeze({ me: "#ffcf5a", human: "#4fb3ff", bot: "#a0a8b0", remote: "#c58cff" });
/** The field of view of the ride's camera (view3d.js SCENE.fovY), stored in the track for the overlay. */
const FOV_Y = (58 * Math.PI) / 180;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const base64 = (bytes) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes]));
  });

/** An encoder for `config` whose output is collected; `finish()` flushes it and gives the Annex B bytes. */
function collectingEncoder(config) {
  const chunks = [];
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      chunks.push(bytes);
    },
    error: (error) => (failure = error),
  });
  encoder.configure(config);
  return {
    encode(frame, keyFrame) {
      if (failure) throw failure;
      encoder.encode(frame, { keyFrame });
    },
    async finish() {
      await encoder.flush();
      encoder.close();
      if (failure) throw failure;
      const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
      let at = 0;
      for (const c of chunks) {
        out.set(c, at);
        at += c.length;
      }
      return out;
    },
  };
}

/**
 * Records the part `command.part` and returns the report's json (see the file comment). `loadWorld(routeId, level)`
 * builds the ride's world as the bench does; `progress(label)` tells the relay how far it got.
 */
export async function runFilm(command, { canvas, loadWorld, progress = () => {}, noonUtc }) {
  const film = command.film === "menu" ? "menu" : "route";
  const { width = film === "menu" ? 1920 : 1280, height = film === "menu" ? 1080 : 720, partSize = 900, bitrate = film === "menu" ? 6_000_000 : 4_000_000, renderScale = 2 } = command;
  setQualityOff(["dynres"]);
  setHiddenLayers([...FILM_HIDDEN]);
  setPixelShare(1);
  // The canvas at the output size in CSS pixels, drawn at `renderScale` device pixels each (Ultra allows 2).
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, position: "fixed", left: "0", top: "0" });
  progress("building the world");
  const world = await loadWorld(command.route ?? null, "ultra");
  const view = new View3D(canvas, document.getElementById("labels3d"), world.route, world.scene, { weather: { date: null, override: null }, quality: "ultra", antialias: true, touch: false });
  view.routes = world.routes;
  view.network = world.network;
  view.setTimeMode("day");
  view.fixedPixelRatio = renderScale;

  const frameCount = film === "menu" ? menuFrameCount(MENU_CAMERA.orbitRate) : routeFrameCount(world.route.length);
  const part = filmParts(frameCount, partSize).find((p) => p.index === command.part);
  if (!part) throw new Error(`part ${command.part}: the film has ${Math.ceil(frameCount / partSize)} parts`); // i18n-ok
  const lane = Math.floor(world.route.lanes / 2);
  const drone = film === "menu" ? new MenuCamera(world.scene.overview, { intro: false }) : null;
  if (drone) {
    view.lens = droneLens(world.scene.overview);
    view.camera = drone;
    view.viewOffset = [0, 0];
    for (let i = 0; i < part.from; i++) drone.update(1 / FILM_FPS);
  }
  const draw = (i) => {
    const timeS = i / FILM_FPS;
    const riders = drone ? [] : [{ id: ME, distance: i * METRES_PER_FRAME, lane, speed: METRES_PER_FRAME * FILM_FPS, power: 0, cadence: 0 }];
    view.render({ riders, myId: drone ? null : ME, timeS, utcSeconds: noonUtc + timeS, colors: COLORS });
  };
  if (!drone) for (let i = part.from - WARM_FRAMES; i < part.from; i++) draw(i);

  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const context = out.getContext("2d", { alpha: false });
  context.imageSmoothingQuality = "high";
  const config = encoderConfig({ width, height, bitrate });
  const h264 = (await VideoEncoder.isConfigSupported(config)).supported;
  const encoder = h264 ? collectingEncoder(config) : null;
  const jpegs = [];
  const rows = [];
  for (let k = 0; k < part.count; k++) {
    const i = part.from + k;
    if (drone && k > 0) drone.update(1 / FILM_FPS);
    // Drawn again until nothing is left to build or bake, then taken: no frame shows half-loaded scenery.
    const began = performance.now();
    draw(i);
    while (view.busy && performance.now() - began < SETTLE_LIMIT_MS) {
      // A hidden tab draws nothing: the part fails (and is recorded again) rather than taking a half-built frame.
      if (document.hidden) throw new Error("the tab was hidden while recording: keep it in front"); // i18n-ok
      await nextFrame();
      draw(i);
    }
    // In the same task as the draw: a WebGL canvas's picture is gone once it has been shown.
    context.drawImage(canvas, 0, 0, width, height);
    if (!drone) rows.push(trackRow(view.camera.eye, view.camera.target));
    if (encoder) {
      const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FILM_FPS), duration: Math.round(1e6 / FILM_FPS) });
      encoder.encode(frame, isKeyFrame(k));
      frame.close();
    } else {
      jpegs.push(await base64(await new Promise((resolve) => out.toBlob((blob) => blob.arrayBuffer().then((b) => resolve(new Uint8Array(b))), "image/jpeg", 0.92))));
    }
    if (k % 30 === 0) progress(`frame ${k + 1}/${part.count}`);
    // Lets the page breathe (and the relay's progress go out) without waiting a whole frame each time.
    if (k % 10 === 9) await nextFrame();
    if (document.hidden) throw new Error("the tab was hidden while recording: keep it in front"); // i18n-ok
  }
  const json = { film, part: part.index, from: part.from, count: part.count, frameCount, width, height, fps: FILM_FPS };
  if (encoder) json.h264 = await base64(await encoder.finish());
  else json.jpeg = jpegs;
  if (!drone) json.rows = rows;
  if (part.index === 0) {
    json.meta = drone
      ? { orbitRate: MENU_CAMERA.orbitRate }
      : { route: world.route.id, length: world.route.length, metresPerFrame: METRES_PER_FRAME, fps: FILM_FPS, lane, fovY: FOV_Y, near: 1, far: 9000, timeMode: "day", season: "summer", arches: world.scene.arches ?? [] };
  }
  view.dispose();
  return json;
}
