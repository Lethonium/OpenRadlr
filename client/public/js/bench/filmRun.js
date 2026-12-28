/**
 * Film recordings on the bench page (#174, docs/performance-bench.md "Film recordings"), a dev aid: a remote command
 * `{mode: "film", film: "menu"|"route", part, partSize, width, height, bitrate, renderScale}` draws one part of a
 * recording frame by frame at Ultra (frame rate does not matter: every frame waits until the world is fully built),
 * encodes it with WebCodecs and returns it for the report. The dev machine joins the parts (client/filmJoin.mjs).
 *
 * Route: the chase camera a rider at each of the route's frame distances (video/film.js `frameDistances`, denser where
 * it climbs) would have, on an empty road (riders, lemons and the like are drawn live over the video), the world's
 * clock at a calm pace, with the distance and camera of every frame for the overlay. The boards stand with blank faces
 * (their posters are drawn over the video, each rider's own). Menu: the start menu's drone orbit.
 *
 * English on purpose (`// i18n-ok`): a dev page.
 */
import { CALM_SPEED, FRAME_STEP_M, MENU_FPS, filmDefaults, ROUTE_FPS, encoderConfig, filmParts, frameDistances, isKeyFrame, menuFrameCount, routeTrackMeta, steadySpeed, trackRow } from "../video/film.js";
import { seenBoards } from "../video/boardSight.js";
import { sampleGoalGround } from "../video/goalGround.js";
import { groundHeight } from "../view3d/labelSight.js";
import * as THREE from "../three.js";
import { FullScreenQuad } from "../../vendor/three/addons/postprocessing/Pass.js";
import { setHiddenLayers, setImpostorNear, setPixelShare, setQualityOff } from "../view3d/quality.js";
import { enableLiveCinematic } from "../view3d/liveCinematic.js";
import { View3D } from "../view3d/view3d.js";
import { halton } from "../view3d/cinematic.js";
import { CINE_SEED, setCinematicClose, setCinematicPlants } from "../view3d/assets/nature/cinematic/kit.js";
import { setCinematicBuildings, setCinematicBuildingsClose } from "../view3d/assets/buildings/cinematic/kit.js";
import { shotCamera } from "./stills.js";
import { groundPatches } from "./groundPatches.js";
import { setSunJitter, setSunPoint } from "../view3d/scene/worldScene.js";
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

const cm = (v) => Math.round(v * 100) / 100;
/** The boards as the overlay needs them for their posters (view3d/boards.js `placeBoards`). */
const trackBoards = (boards = []) => boards.map(({ kind, distance, position, yaw }) => ({ kind, distance: cm(distance), position: position.map(cm), yaw: Math.round(yaw * 1e4) / 1e4 }));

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

const QUAD_VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"; // i18n-ok
const LINEAR = "vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }"; // i18n-ok
const SRGB = "vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }";

/**
 * A sum of finished frames on the GPU (a cinematic test): `add()` copies what the canvas shows now into a texture and
 * adds it (as linear light) to a float sum, `show()` draws the average back onto the canvas. No read-back per sample.
 */
function gpuAverage(renderer, canvas) {
  const [w, h] = [canvas.width, canvas.height];
  const type = renderer.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType;
  const make = () => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  let a = make();
  let b = make();
  const frame = new THREE.FramebufferTexture(w, h);
  const add = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { sum: { value: null }, frame: { value: frame }, first: { value: 1 } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: `uniform sampler2D sum, frame; uniform float first; varying vec2 vUv; ${LINEAR}
      void main() { gl_FragColor = vec4(lin(texture2D(frame, vUv).rgb), 1.0) + (1.0 - first) * texture2D(sum, vUv); }`,
    depthTest: false,
    depthWrite: false,
  }));
  const show = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { sum: { value: null } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: `uniform sampler2D sum; varying vec2 vUv; ${SRGB}
      void main() { vec4 s = texture2D(sum, vUv); gl_FragColor = vec4(srgb(s.rgb / s.a), 1.0); }`,
    depthTest: false,
    depthWrite: false,
  }));
  let count = 0;
  return {
    reset() {
      count = 0;
    },
    add() {
      renderer.setRenderTarget(null);
      renderer.copyFramebufferToTexture(frame);
      add.material.uniforms.sum.value = a.texture;
      add.material.uniforms.first.value = count === 0 ? 1 : 0;
      renderer.setRenderTarget(b);
      add.render(renderer);
      [a, b] = [b, a];
      count += 1;
    },
    show() {
      show.material.uniforms.sum.value = a.texture;
      renderer.setRenderTarget(null);
      show.render(renderer);
    },
    dispose() {
      for (const resource of [a, b, frame, add, show]) resource.dispose();
    },
  };
}

/**
 * Records the part `command.part` and returns the report's json (see the file comment). `loadWorld(routeId, level)`
 * builds the ride's world as the bench does; `progress(label)` tells the relay how far it got.
 */
export async function runFilm(command, { canvas, loadWorld, progress = () => {}, noonUtc }) {
  // `film: "ground"`: no frames, only the ground under goal boards along the route, for a track recorded without it.
  if (command.film === "ground") {
    progress("building the world");
    const world = await loadWorld(command.route ?? null, "ultra");
    return { film: "ground", route: world.route.id, count: 0, goalGround: sampleGoalGround(world.route, groundHeight(world.scene.ground)) };
  }
  // `film: "stills"` (a cinematic test): one frame per `command.shots` entry, a fixed camera each (stills.js).
  const film = command.film === "menu" ? "menu" : command.film === "stills" ? "stills" : "route";
  const defaults = filmDefaults(command.height ?? 1080);
  const { width = 1920, height = 1080, partSize = defaults.partSize, bitrate = film === "menu" ? 6_000_000 : defaults.bitrate, renderScale = defaults.renderScale } = command;
  const fps = film === "menu" ? MENU_FPS : ROUTE_FPS;
  // A recording draws Ultra as it is, whatever live Cinematic this page used before.
  enableLiveCinematic(false);
  setQualityOff(["dynres", ...(command.cinematic?.off ?? [])]);
  setImpostorNear(command.cinematic?.impostorNear ?? 1);
  // `cinematic.rider`: keeps the recording's own rider in the picture (a test: for size against the trees).
  // `cinematic.hide`: more layers left out (a test: the grass rings, to see the detailed ground alone).
  setHiddenLayers([...FILM_HIDDEN.filter((name) => !(command.cinematic?.rider && name === "riders")), ...(command.cinematic?.hide ?? [])]);
  setPixelShare(1);
  // The canvas at the output size in CSS pixels, drawn at `renderScale` device pixels each (Ultra allows 2).
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, position: "fixed", left: "0", top: "0" });
  // `cinematic: {samples, sunDisk}` (a test): grown plants, and every frame the average of `samples` draws, each
  // moved by part of an output pixel and lit from another point of the sun's disc (radians across).
  // `suns`: the sun's points per frame (its shadow map is drawn once for each); `close`: the full trees' reach (m);
  // `camera`: the ride camera's mode (chase, close, drone, side).
  const cine = command.cinematic ? { samples: 8, sunDisk: 0.035, suns: 4, close: 40, gpu: true, ...command.cinematic } : null;
  setCinematicPlants(Boolean(cine) && cine.grown !== false);
  setCinematicClose(cine?.close ?? 40);
  // `buildings`: the generative buildings (default on), `buildingsClose` their reach (m).
  setCinematicBuildings(Boolean(cine) && cine.buildings !== false);
  setCinematicBuildingsClose(cine?.buildingsClose ?? 250);
  // `level`: a live level to draw at (a test: High against Ultra), Ultra by default.
  const level = ["low", "medium", "high", "ultra"].includes(command.level) ? command.level : "ultra";
  progress("building the world");
  const world = await loadWorld(command.route ?? null, level);
  const view = new View3D(canvas, document.getElementById("labels3d"), world.route, world.scene, { weather: { date: null, override: null }, quality: level, antialias: true, touch: false });
  view.routes = world.routes;
  view.network = world.network;
  view.setTimeMode("day");
  if (cine?.camera && film === "route") view.camera.setMode?.(cine.camera);
  if (cine?.rig && cine.camera && film === "route") view.camera.override = { [cine.camera]: cine.rig };
  view.fixedPixelRatio = renderScale;

  const shots = film === "stills" ? command.shots ?? [] : null;
  let patches = null;
  const still = shots ? { eye: null, target: null } : null;
  if (still) {
    // The drone's reach and haze, with the ride's near plane and sun shadows.
    view.lens = Object.freeze({ ...droneLens(world.scene.overview), near: 1, shadows: true });
    view.camera = still;
    view.viewOffset = [0, 0];
  }
  const heightAt = groundHeight(world.scene.ground);
  const distances = film === "route" ? frameDistances(world.route) : null;
  const frameCount = shots ? shots.length : distances ? distances.length : menuFrameCount(MENU_CAMERA.orbitRate);
  const part = shots ? { index: 0, from: 0, count: shots.length } : filmParts(frameCount, partSize).find((p) => p.index === command.part);
  if (!part) throw new Error(`part ${command.part}: the film has ${Math.ceil(frameCount / partSize)} parts`); // i18n-ok
  const lane = Math.floor(world.route.lanes / 2);
  const boards = world.scene.boards ?? [];
  const drone = film === "menu" ? new MenuCamera(world.scene.overview, { intro: false }) : null;
  if (drone) {
    view.lens = droneLens(world.scene.overview);
    view.camera = drone;
    view.viewOffset = [0, 0];
    for (let i = 0; i < part.from; i++) drone.update(1 / MENU_FPS);
  }
  /** Draws the drone's frame `i`, or the road at `distance` m (the world's clock at the calm pace there). */
  const draw = (i, distance = distances?.[i]) => {
    if (still) {
      const { eye, target, place } = shotCamera(shots[i], { plan: world.scene.plan, route: world.route }, heightAt);
      Object.assign(still, { eye, target });
      // A shot's detailed ground, made when the shot is first drawn.
      if (patches?.shot !== i) {
        patches?.made && (view.worldScene.scene.remove(patches.made.object), patches.made.dispose());
        const made = shots[i].ground ? groundPatches(shots[i].ground, place, heightAt, { uniforms: view.worldScene.uniforms }) : null;
        if (made) view.worldScene.scene.add(made.object);
        patches = { shot: i, made };
      }
    }
    const timeS = drone ? i / MENU_FPS : still ? 0 : distance / CALM_SPEED;
    const riders = drone || still ? [] : [{ id: ME, distance, lane, speed: steadySpeed(world.route.gradeAt(distance)), power: 0, cadence: 0 }];
    view.render({ riders, myId: drone ? null : ME, timeS, utcSeconds: noonUtc + timeS, colors: COLORS });
  };
  if (distances) for (let k = WARM_FRAMES; k > 0; k--) draw(part.from, distances[part.from] - k * FRAME_STEP_M);

  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const context = out.getContext("2d", { alpha: false });
  context.imageSmoothingQuality = "high";
  const sum = cine ? new Float32Array(width * height * 3) : null;
  const scratch = cine ? document.createElement("canvas") : null;
  if (scratch) Object.assign(scratch, { width, height });
  const scratchContext = scratch?.getContext("2d", { alpha: false, willReadFrequently: true });
  if (scratchContext) scratchContext.imageSmoothingQuality = "high";
  const toLinear = Float32Array.from({ length: 256 }, (_, v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const toSrgb = (c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const timing = { draw: 0, add: 0, frame: 0, frames: 0 };
  // Made at the first frame it sums, once the canvas has its drawing size (stills draw no warm-up frames before).
  let gpu = null;
  /** Draws frame `i` `cine.samples` times (the first is already on the canvas) and puts their average on `out`. */
  const accumulate = (i) => (cine.gpu ? accumulateGpu(i) : accumulateCpu(i));
  const jitter = (s, base) => {
    view.viewOffset = [base[0] + (2 * (halton(s, 2) - 0.5)) / width, base[1] + (2 * (halton(s, 3) - 0.5)) / height];
    const r = cine.sunDisk * 0.5 * Math.sqrt(halton(s, 5));
    const a = 2 * Math.PI * halton(s, 7);
    setSunJitter(r * Math.cos(a), 0, r * Math.sin(a));
  };
  // `shadowStep`: metres each sun point keeps its own shadow map (scene/worldScene.js `setSunPoint`); 0: drawn again
  // whenever the sun moves, every frame.
  const keepShadows = Boolean(cine?.gpu) && (cine.shadowStep ?? 4) > 0;
  /** Lights the frame from sun point `at` (of `cine.suns`), with that point's own shadow map when they are kept. */
  const sunAt = (at) => {
    const r = cine.sunDisk * 0.5 * Math.sqrt(halton(at + 1, 5));
    const a = 2 * Math.PI * halton(at + 1, 7);
    setSunJitter(r * Math.cos(a), 0, r * Math.sin(a));
    if (keepShadows) setSunPoint(at, { step: cine.shadowStep ?? 4 });
  };
  const accumulateGpu = (i) => {
    gpu ??= gpuAverage(view.engine.renderer, canvas);
    const base = [...view.viewOffset];
    gpu.reset();
    let sun = -1;
    for (let s = 0; s < cine.samples; s++) {
      const t = performance.now();
      view.viewOffset = [base[0] + (2 * (halton(s + 1, 2) - 0.5)) / width, base[1] + (2 * (halton(s + 1, 3) - 0.5)) / height];
      CINE_SEED.value = halton(s + 1, 11);
      // The sun moves `suns` times a frame; its shadow map is drawn again only then.
      const at = Math.floor((s * cine.suns) / cine.samples);
      if (at !== sun) {
        sun = at;
        sunAt(at);
      }
      // Kept maps are drawn when the scene finds them due; else the sun's one map whenever the sun moves.
      view.engine.shadowHold = keepShadows ? false : s === 0 || at !== Math.floor(((s - 1) * cine.suns) / cine.samples);
      draw(i);
      const t1 = performance.now();
      gpu.add();
      timing.draw += t1 - t;
      timing.add += performance.now() - t1;
    }
    view.viewOffset = base;
    // With kept maps the frame's first draws (settling the next frame) stay on point 0, so no map is drawn for nothing.
    if (keepShadows) sunAt(0);
    else {
      view.engine.shadowHold = null;
      setSunJitter(0, 0, 0);
    }
    gpu.show();
    // Waits for the GPU (a one-pixel read), so the frame's time is what the GPU took.
    const gl = view.engine.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    context.drawImage(canvas, 0, 0, width, height);
  };
  const accumulateCpu = (i) => {
    sum.fill(0);
    const base = [...view.viewOffset];
    for (let s = 0; s < cine.samples; s++) {
      const t = performance.now();
      if (s > 0) {
        jitter(s, base);
        draw(i);
      }
      const t1 = performance.now();
      timing.draw += t1 - t;
      scratchContext.drawImage(canvas, 0, 0, width, height);
      const px = scratchContext.getImageData(0, 0, width, height).data;
      for (let p = 0, q = 0; p < px.length; p += 4, q += 3) {
        sum[q] += toLinear[px[p]];
        sum[q + 1] += toLinear[px[p + 1]];
        sum[q + 2] += toLinear[px[p + 2]];
      }
      timing.add += performance.now() - t1;
    }
    view.viewOffset = base;
    setSunJitter(0, 0, 0);
    const image = context.createImageData(width, height);
    const n = cine.samples;
    for (let p = 0, q = 0; p < image.data.length; p += 4, q += 3) {
      image.data[p] = toSrgb(sum[q] / n);
      image.data[p + 1] = toSrgb(sum[q + 1] / n);
      image.data[p + 2] = toSrgb(sum[q + 2] / n);
      image.data[p + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  };
  const config = encoderConfig({ width, height, bitrate, fps });
  const h264 = !shots && (await VideoEncoder.isConfigSupported(config)).supported;
  const shotTimes = [];
  const encoder = h264 ? collectingEncoder(config) : null;
  const jpegs = [];
  const rows = [];
  const started = performance.now();
  if (keepShadows) {
    sunAt(0);
    view.engine.shadowHold = false;
  }
  for (let k = 0; k < part.count; k++) {
    const i = part.from + k;
    if (drone && k > 0) drone.update(1 / MENU_FPS);
    // Drawn again until nothing is left to build or bake, then taken: no frame shows half-loaded scenery.
    const began = performance.now();
    draw(i);
    while (view.busy && performance.now() - began < SETTLE_LIMIT_MS) {
      // A hidden tab draws nothing: the part fails (and is recorded again) rather than taking a half-built frame.
      if (document.hidden) throw new Error("the tab was hidden while recording: keep it in front"); // i18n-ok
      await nextFrame();
      draw(i);
    }
    // `wait`: frames drawn for this long more (ms), for layers that stream in after `busy` (a test aid).
    for (const t0 = performance.now(); performance.now() - t0 < (command.wait ?? 0); ) {
      await nextFrame();
      draw(i);
    }
    // In the same task as the draw: a WebGL canvas's picture is gone once it has been shown.
    if (cine) {
      const t = performance.now();
      accumulate(i);
      // Counted from the second frame: the first waits for the world to build.
      if (k > 0 || shots) {
        timing.frame += performance.now() - t;
        timing.frames += 1;
      }
      if (shots) shotTimes.push({ tris: Math.round(patches?.made?.tris ?? 0), name: shots[i].name ?? String(i), ms: Math.round(performance.now() - t), settle: Math.round(t - began), eye: still.eye.map(Math.round), target: still.target.map(Math.round), camera: view.worldCamera.position.toArray().map(Math.round) });
    }
    else context.drawImage(canvas, 0, 0, width, height);
    if (distances) rows.push(trackRow(distances[i], view.camera.eye, view.camera.target, seenBoards(view.camera.eye, distances[i], boards, world.route, view.sight)));
    if (encoder) {
      const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, isKeyFrame(k, fps));
      frame.close();
    } else {
      jpegs.push(await base64(await new Promise((resolve) => out.toBlob((blob) => blob.arrayBuffer().then((b) => resolve(new Uint8Array(b))), "image/jpeg", 0.92))));
    }
    if (k % 30 === 0) progress(`frame ${k + 1}/${part.count}`);
    // Lets the page breathe (and the relay's progress go out) without waiting a whole frame each time.
    if (k % 10 === 9) await nextFrame();
    if (document.hidden) throw new Error("the tab was hidden while recording: keep it in front"); // i18n-ok
  }
  const json = { film, part: part.index, from: part.from, count: part.count, frameCount, width, height, fps };
  if (encoder) json.h264 = await base64(await encoder.finish());
  else json.jpeg = jpegs;
  if (distances) json.rows = rows;
  if (shots) json.shots = shotTimes;
  if (part.index === 0) {
    if (!shots) json.meta = drone
      ? { orbitRate: MENU_CAMERA.orbitRate }
      : routeTrackMeta({ route: world.route, scene: world.scene, fps, lane, fovY: FOV_Y, boards: trackBoards(world.scene.boards), goalGround: sampleGoalGround(world.route, view.sight.height) });
  }
  view.dispose();
  enableLiveCinematic(false);
  setSunPoint(null);
  setSunJitter(0, 0, 0);
  if (cine) {
    const per = (v) => Math.round(v / Math.max(1, timing.frames));
    json.cinematic = { ...cine, msPerFrame: Math.round((performance.now() - started) / part.count), steady: { frame: per(timing.frame), draw: per(timing.draw), add: per(timing.add) }, renderScale, canvas: [canvas.width, canvas.height] };
  }
  gpu?.dispose();
  setImpostorNear(1);
  return json;
}
