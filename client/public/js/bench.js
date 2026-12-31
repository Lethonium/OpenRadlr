/**
 * Dev-only performance bench (`/bench.html`, docs/performance-bench.md): rides the ride's own 3D world alone over
 * the same stretches at every graphics level, with dynamic resolution and the automatic level out of the way, and
 * reports what this device holds. Each variant (a level, or a level with one effect off) is measured on a page of
 * its own: the run is kept in sessionStorage and the page reloads between variants, so every one starts from a
 * fresh page and GPU. Not loaded by the app.
 *
 * English on purpose (`// i18n-ok`): a dev page, like the workbench.
 */
import { View3D } from "./view3d/view3d.js";
import { buildScene } from "./view3d/worldScene.js";
import { MENU_PIXEL_SHARE, canvasAntialias, renderPixelRatio, qualitySettings, setHiddenLayers, setPixelShare, setQualityOff } from "./view3d/quality.js";
import { RouteGeometry } from "./route/geometry.js";
import { fetchMapNeighbours, fetchMapNetwork, roadNetworkOf } from "./route/worldMap.js";
import { SEASONS, biomeForSeason } from "./world/seasons.js";
import { BAY_ROUTE_ID, isBayRoute, loadBayRide } from "./bay/bayRoute.js";
import { STUTTER_MS, headroom, refreshHz, summarize, verdict } from "./bench/benchStats.js";
import { enableLiveCinematic } from "./view3d/liveCinematic.js";
import { bayStretches, beginVariant, benchSpots, currentVariant, finished, recordVariant, resumeRun, startRun } from "./bench/benchPlan.js";
import { benchReport } from "./bench/benchReport.js";
import { GpuTimer } from "./bench/gpuTimer.js";
import { Stretch } from "./bench/stretch.js";
import { createTimings, medianTimes } from "./bench/timings.js";
import { HitchLog } from "./view/fpsMeter.js";
import { glMemoryBytes, installGlMemory } from "./util/glMemory.js";
import { droneLens } from "./view3d/lenses.js";
import { MenuCamera } from "./view3d/menuCamera.js";
import { newPrograms, programOwner } from "./bench/shaderNames.js";
import { runFilm } from "./bench/filmRun.js";

// Every WebGL context is counted: the report says how much GPU memory a level holds (util/glMemory.js).
installGlMemory(globalThis.HTMLCanvasElement?.prototype);
installGlMemory(globalThis.OffscreenCanvas?.prototype);
import { appendLog, commandChoice, commandUrl, nextCommand, sendProgress, sendReport } from "./bench/remote.js";

/** The run in progress (sessionStorage: it survives the reloads between variants, not the tab). */
const RUN_KEY = "openradlr.bench.run";
/** The last finished run (localStorage), shown on the start screen. */
const LAST_KEY = "openradlr.bench.last";
/** The rider's speed (m/s): 30 km/h. */
const SPEED = 30 / 3.6;
const SETTLE_MS = 3000;
const MEASURE_MS = 10_000;
/** How long the bay's loading stretch is measured (ms): a phone needs several seconds for an area. */
const LOADING_MS = 20_000;
/** How long a stretch waits for land that is still being made before it starts (ms). */
const LAND_LIMIT_MS = 60_000;
/** How far a stretch rides (m), with some to spare. */
const STRETCH_M = Math.ceil((SPEED * (SETTLE_MS + MEASURE_MS)) / 1000) + 12;
/** How long a variant may take to build and warm its world before it is given up (ms). */
const READY_LIMIT_MS = 90_000;
/** The same for the bay, which computes its ground and plants on the device. */
const BAY_READY_LIMIT_MS = 240_000;
/** A fixed summer noon (UTC seconds), so the sky and the clouds are the same every run. */
const NOON_UTC = Date.UTC(2026, 6, 1, 12) / 1000;
const ME = "bench";
const COLORS = Object.freeze({ me: "#ffcf5a", human: "#4fb3ff", bot: "#a0a8b0", remote: "#c58cff" });

const el = (id) => document.getElementById(id);
const canvas = el("world3d");
const params = new URLSearchParams(location.search);
/** The name this page answers to under remote control (`?remote=tablet`), else null. */
const remote = params.get("remote");
/** The season a valid `value` names, else summer (the bench's fixed day). */
const seasonOf = (value) => (SEASONS.includes(value) ? value : "summer");
/** The season to build the world in: `?season=winter` or a remote command's `season`, else summer. */
let season = seasonOf(params.get("season"));
/** A remote command the page is about to start (kept over the move to its URL). */
const COMMAND_KEY = "openradlr.bench.command";
/** The console's errors and warnings during a remote run. */
const LOG_KEY = "openradlr.bench.log";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Set when the status line is tapped: the variant being measured ends at its next frame and is not recorded. */
let stopping = false;

const readJson = (storage, key) => {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
const saveRun = (run) => sessionStorage.setItem(RUN_KEY, JSON.stringify(run));

/** Calls `onFrame(time)` every animation frame until it returns false or the run is stopped. */
function frames(onFrame) {
  return new Promise((resolve, reject) => {
    const step = (time) => {
      try {
        if (stopping || onFrame(time) === false) resolve();
        else requestAnimationFrame(step);
      } catch (error) {
        reject(error);
      }
    };
    requestAnimationFrame(step);
  });
}

/** Keeps the screen on while the bench runs (a dimmed phone throttles); not everywhere. */
async function keepAwake() {
  try {
    await navigator.wakeLock?.request("screen");
  } catch {
    // Without it the rider keeps the screen on by hand.
  }
}

function showStatus(text) {
  const status = el("status");
  status.hidden = false;
  status.textContent = text;
}

// ---- the device

/** The display's refresh rate, from a second of frames that draw nothing. */
async function measureRefresh() {
  const intervals = [];
  let last = null;
  let first = null;
  await frames((time) => {
    first ??= time;
    if (last !== null) intervals.push(time - last);
    last = time;
    return time - first < 1000;
  });
  return refreshHz(intervals);
}

/**
 * The GPU's name, whether it can time frames, its largest texture and whether fragment shaders have full floats (a
 * GPU without them draws depth effects with bands and blotches), from a context of its own (dropped again).
 */
function gpuOfDevice() {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return { gpu: null, gpuTimer: false };
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const gpuTimer = new GpuTimer(gl).available;
  const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const highp = (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0) >= 23;
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return { gpu, gpuTimer, maxTexture, highp };
}

async function deviceHeader(mode, ref, route) {
  const info = await fetch("api/info").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const build = info?.build ? `${info.version ?? ""} ${info.build.sha ?? ""}`.trim() : (info?.version ?? null);
  return {
    started: new Date().toISOString(),
    mode,
    ref,
    build,
    route: route ?? info?.routes?.[0]?.id ?? info?.route?.id ?? null,
    device: navigator.userAgent,
    ...gpuOfDevice(),
    cores: navigator.hardwareConcurrency ?? null,
    memory: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : null,
    screen: `${screen.width}x${screen.height} css, ${globalThis.devicePixelRatio ?? 1}x, window ${innerWidth}x${innerHeight}`, // i18n-ok
    refreshHz: await measureRefresh(),
  };
}

// ---- the world

async function fetchRouteFile(id) {
  const response = await fetch(id ? `api/route?id=${encodeURIComponent(id)}` : "api/route");
  if (!response.ok) throw new Error(`route ${id ?? "default"}: HTTP ${response.status}`); // i18n-ok
  return response.json();
}

async function fetchNetworkFile(mapId) {
  const response = await fetch(`api/map?id=${encodeURIComponent(mapId)}`);
  if (!response.ok) throw new Error(`map ${mapId}: HTTP ${response.status}`); // i18n-ok
  return response.json();
}

/** The ride's world for `routeId` at `level`, built as a ride builds it (in the world worker). */
async function loadWorld(routeId, level) {
  const info = await fetch("api/info").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const listed = Array.isArray(info?.routes) ? info.routes : [];
  const routeFile = await fetchRouteFile(routeId);
  const [others, network] = await Promise.all([fetchMapNeighbours(routeFile, listed, fetchRouteFile), fetchMapNetwork(routeFile, fetchNetworkFile)]);
  const scene = await buildScene(routeFile, others, { network, biome: biomeForSeason(season), season, detail: level });
  const route = new RouteGeometry(routeFile);
  const routes = new Map([[route.id, route], ...others.map((file) => [file.id, new RouteGeometry(file)])]);
  return { route, routes, network: network ? roadNetworkOf(network) : null, scene };
}

const touchDevice = () => Boolean(globalThis.matchMedia?.("(pointer: coarse)").matches);

/** The bay's view as a ride uses it, built, with nothing adapting. */
async function openBay(run, variant) {
  const route = new RouteGeometry(await fetchRouteFile(run.route));
  const { BayView } = await loadBayRide();
  const view = new BayView(el("world"), { scene: null, route, quality: variant.level, touch: false, volume: () => ({ muted: true, level: 0 }), steady: true });
  await view.loading;
  return { view, route, surface: view.engine.renderer.domElement };
}

/** The island's view as a ride uses it. */
async function openIsland(run, variant) {
  const world = await loadWorld(run.route, variant.level);
  const view = new View3D(canvas, el("labels3d"), world.route, world.scene, {
    weather: { date: null, override: null },
    quality: variant.level,
    antialias: canvasAntialias({ level: variant.level, coarsePointer: touchDevice() }),
    touch: touchDevice(),
  });
  view.routes = world.routes;
  view.network = world.network;
  return { view, route: world.route, surface: canvas, overview: world.scene.overview };
}

/** The resolution `view` draws at, in device pixels. */
function drawnSize(view, level) {
  if (view.drawnSize) return view.drawnSize;
  const width = Math.round(canvas.clientWidth);
  const height = Math.round(canvas.clientHeight);
  const ratio = renderPixelRatio(width, height, globalThis.devicePixelRatio || 1, qualitySettings(level), { touch: view.touch }) * Math.sqrt(view.pixelShare) * view.drawScale;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

// ---- one variant

const round1 = (values) => values.map((v) => Math.round(v * 10) / 10);

/** Measures the run's current variant on this page and returns its result. */
async function measureVariant(run, label) {
  const variant = currentVariant(run);
  // The resolution governor is off (the frames measure the level as built) unless the run keeps it (`?dynres`).
  setQualityOff([...variant.off, ...(run.dynres ? [] : ["dynres"])]);
  setHiddenLayers(variant.hide ?? []);
  setPixelShare(variant.pixels ?? 1);
  // `?cinematic`: the live Cinematic level (Ultra with the grown world, liveCinematic.js).
  enableLiveCinematic(Boolean(run.cinematic));
  const began = performance.now();
  showStatus(`${label}\nbuilding the world…`); // i18n-ok
  const bay = isBayRoute(run.route);
  const { view, route, surface, overview } = await (bay ? openBay : openIsland)(run, variant);
  const builtMs = performance.now() - began;
  const readyLimitMs = bay ? BAY_READY_LIMIT_MS : READY_LIMIT_MS;
  view.setTimeMode("day");
  // A GPU out of memory drops the context: the variant ends there, as failed.
  let lost = false;
  surface.addEventListener("webglcontextlost", () => (lost = true), { once: true });
  // `?lens=drone`: the start menu's drone view flying its orbit over the island, no riders, instead of the ride.
  const drone = run.lens === "drone" && overview ? new MenuCamera(overview, { intro: false }) : null;
  if (drone) {
    view.lens = droneLens(overview);
    view.camera = drone;
    view.pixelShare = MENU_PIXEL_SHARE;
  }
  // `?camera=drone`: the ride camera's drone mode (high behind the rider), as a recording can use it.
  if (!drone && run.camera) view.camera.setMode?.(run.camera);
  let lastTime = null;
  /** The most memory the variant held (MB): the JS heap where the browser tells it, the GPU's estimate. */
  const memory = { heapMb: null, glMb: 0 };
  const draw = (time, distance) => {
    if (lost) throw new Error("WebGL context lost (out of GPU memory?)"); // i18n-ok
    const heap = globalThis.performance?.memory?.usedJSHeapSize;
    if (heap) memory.heapMb = Math.max(memory.heapMb ?? 0, Math.round(heap / 1048576));
    memory.glMb = Math.max(memory.glMb, Math.round(glMemoryBytes().total / 1048576));
    if (drone) {
      drone.update(lastTime === null ? 0 : (time - lastTime) / 1000);
      lastTime = time;
      view.render({ riders: [], myId: null, timeS: time / 1000, utcSeconds: NOON_UTC + time / 1000, colors: COLORS });
      return;
    }
    view.render({ riders: [{ id: ME, distance, lane: 0, speed: SPEED, power: 200, cadence: 85 }], myId: ME, myCadence: 85, timeS: time / 1000, utcSeconds: NOON_UTC + time / 1000, colors: COLORS });
  };

  const spots = bay ? bayStretches(route.length, STRETCH_M, run.at, run.route) : benchSpots(route.length, STRETCH_M, run.at).map((at) => ({ at, reload: null }));
  // Shaders compiled, impostors baked, layers built: until then the frames say nothing about the device.
  showStatus(`${label}\ncompiling and baking…`); // i18n-ok
  await frames((time) => {
    draw(time, spots[0].at);
    return view.busy && performance.now() - began < readyLimitMs;
  });
  const readyMs = Math.round(performance.now() - began);
  if (view.busy) return { ...variant, timedOut: true, readyMs };

  const gpu = new GpuTimer(view.engine.renderer?.getContext?.());
  // The shaders compiled from here on, named by the mesh they were compiled for.
  const renderer = view.engine.renderer;
  const programs = () => renderer?.info?.programs ?? [];
  const seenPrograms = new Set(programs());
  const programOf = (material) => renderer.properties.get(material).currentProgram;
  view.timings = createTimings(() => performance.now());
  /** Each measured frame's main-thread time by part. */
  const parts = [];
  const results = [];
  for (const [index, { at, reload }] of spots.entries()) {
    const waited = performance.now();
    showStatus(`${label}\nmaking the land around ${(at / 1000).toFixed(1)} km…`); // i18n-ok
    await frames((time) => {
      draw(time, at);
      return view.landComing && performance.now() - waited < LAND_LIMIT_MS;
    });
    const stretch = new Stretch({ settleMs: SETTLE_MS, measureMs: reload ? LOADING_MS : MEASURE_MS });
    /** The area taken away and made anew while this stretch is measured, and how long it took. */
    const loading = reload ? { area: reload, began: null, readyMs: null } : null;
    // What the frame before each stutter did: new shaders, uploads, textures, or nothing counted ("?").
    let hitches;
    const stutters = [];
    const compiled = [];
    /** This stretch's frames' main-thread time by part (added to the variant's once it is done). */
    const stretchParts = [];
    let start;
    let counted;
    let calls;
    let triangles;
    /** The governor's scales summed over the measured frames (`?dynres`). */
    let scales;
    /** Starts the stretch's tallies afresh (at its start, and when a hidden page makes it start over). */
    const restart = () => {
      hitches = new HitchLog({ hitchMs: STUTTER_MS });
      stutters.length = 0;
      compiled.length = 0;
      stretchParts.length = 0;
      start = null;
      counted = 0;
      calls = 0;
      triangles = 0;
      scales = 0;
    };
    restart();
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      stretch.pause();
      gpu.reset();
      restart();
    };
    document.addEventListener("visibilitychange", onHide);
    gpu.reset();
    await frames((time) => {
      start ??= time;
      const before = performance.now();
      gpu.begin();
      draw(time, at + (SPEED * (time - start)) / 1000);
      gpu.end();
      const cpu = performance.now() - before;
      const phase = stretch.frame(time, cpu);
      if (loading && phase === "measuring" && loading.began === null) {
        loading.began = performance.now();
        view.reloadArea(loading.area).then(() => (loading.readyMs = Math.round(performance.now() - loading.began)));
      }
      stretch.gpu(gpu.poll());
      const hitch = hitches.frame(time, view.frameWork());
      if (hitch && phase !== "settling") stutters.push({ at: Math.round(at + (SPEED * (time - start)) / 1000), ms: hitch.ms, tags: hitch.tags });
      if (programs().length !== seenPrograms.size) {
        const here = Math.round(at + (SPEED * (time - start)) / 1000);
        for (const program of newPrograms(programs(), seenPrograms)) if (phase !== "settling") compiled.push({ at: here, name: programOwner(program, view.worldScene.scene, programOf) });
      }
      const frameParts = view.timings.take();
      // What the timed parts leave of the frame's drawing: placing riders, the light, starting the frame.
      const timed = Object.values(frameParts).reduce((sum, ms) => sum + ms, 0);
      if (phase === "measuring") stretchParts.push({ ...frameParts, other: Math.max(0, cpu - timed) });
      if (phase === "measuring" && view.frameStats) {
        counted += 1;
        calls += view.frameStats.calls;
        triangles += view.frameStats.triangles;
        scales += view.drawScale ?? 1;
      }
      showStatus(`${label}\nstretch ${index + 1}/${spots.length} at ${(at / 1000).toFixed(1)} km · ${phase}\ntap here to stop`); // i18n-ok
      return phase !== "done";
    });
    document.removeEventListener("visibilitychange", onHide);
    parts.push(...stretchParts);
    results.push({ at: Math.round(at), loading, ...stretch.result(), stutters, compiled, calls: counted ? Math.round(calls / counted) : null, triangles: counted ? Math.round(triangles / counted) : null, scale: counted ? Math.round((scales / counted) * 100) / 100 : null });
  }

  const ridden = results.filter((r) => !r.loading);
  const all = (key) => ridden.flatMap((r) => r[key]);
  const summary = summarize({ frameMs: all("frameMs"), cpuMs: all("cpuMs"), gpuMs: all("gpuMs") });
  const mean = (key) => {
    const known = ridden.map((r) => r[key]).filter((v) => v !== null);
    return known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null;
  };
  const drawn = drawnSize(view, variant.level);
  return {
    ...variant,
    summary,
    verdict: verdict(summary),
    headroom: headroom(summary),
    calls: mean("calls"),
    triangles: mean("triangles"),
    drawn: `${drawn.width}x${drawn.height}`, // i18n-ok
    memory,
    builtMs: Math.round(builtMs),
    readyMs,
    cpuParts: medianTimes(parts),
    loading: results.filter((r) => r.loading).map((r) => ({ area: r.loading.area, readyMs: r.loading.readyMs, summary: summarize(r), stutters: r.stutters }))[0] ?? null,
    spots: ridden.map((r) => ({
      at: r.at,
      summary: summarize(r),
      restarts: r.restarts,
      stutters: r.stutters,
      compiled: r.compiled,
      frameMs: round1(r.frameMs),
      cpuMs: round1(r.cpuMs),
      gpuMs: round1(r.gpuMs),
    })),
  };
}

// ---- the run

async function continueRun(stored) {
  let run = resumeRun(stored);
  if (finished(run)) return finish(run);
  el("panel").hidden = true;
  keepAwake();
  const variant = currentVariant(run);
  const label = `${variant.level}${variant.label ? `, ${variant.label}` : ""} · ${run.results.length + 1}/${run.variants.length}`; // i18n-ok
  run = beginVariant(run);
  saveRun(run);
  if (run.remoteId) sendProgress(fetch, remote, run.remoteId, label);
  let result;
  try {
    result = await measureVariant(run, label);
  } catch (error) {
    console.error(error);
    result = { ...variant, error: String(error?.message ?? error) };
  }
  // Stopped meanwhile: `finish` has ended the run, which must not be saved again and go on.
  if (stopping) return;
  saveRun(recordVariant(run, result));
  location.reload();
}

async function finish(run) {
  sessionStorage.removeItem(RUN_KEY);
  const last = { header: run.header, results: run.results };
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify(last));
  } catch {
    // Too big for this browser's storage: the report is still shown.
  }
  showReport(last, "This run"); // i18n-ok
  if (!run.remoteId || !remote) return;
  el("note").textContent = "Sending the report to the dev machine…"; // i18n-ok
  const log = readJson(sessionStorage, LOG_KEY) ?? [];
  const sent = await sendReport({ fetch, sleep, name: remote, id: run.remoteId, text: benchReport(last.header, last.results), json: last, log });
  sessionStorage.removeItem(LOG_KEY);
  if (!sent) el("note").textContent = "The report did not reach the dev machine: copy it by hand."; // i18n-ok
  waitForCommands();
}

function showReport(last, title) {
  el("panel").hidden = false;
  el("status").hidden = true;
  el("result").hidden = false;
  el("result-title").textContent = title;
  el("report").textContent = benchReport(last.header, last.results);
  el("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(el("report").textContent);
      el("note").textContent = "Copied."; // i18n-ok
    } catch {
      el("note").textContent = "Copying is blocked here: select the report and copy it by hand."; // i18n-ok
    }
  };
  el("save").onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(last)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `openradlr-bench-${last.header.started.slice(0, 19).replace(/[:T]/g, "-")}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}

const pageChoice = () => ({ from: el("from").value, upTo: el("up-to").value, ref: el("ref").value });

/** Starts a run (`remoteId`: the remote command it answers). */
async function begin(asked, { from, upTo, ref } = pageChoice(), remoteId = null) {
  el("note").textContent = "Measuring the screen…"; // i18n-ok
  for (const button of document.querySelectorAll("button")) button.disabled = true;
  // The bay has its own engine and levels, so a run on its route is always a run of the bay.
  const mode = isBayRoute(params.get("route")) ? "bay" : asked;
  const route = mode === "bay" && !isBayRoute(params.get("route")) ? BAY_ROUTE_ID : params.get("route");
  const header = await deviceHeader(mode, ref, route);
  if (remoteId) header.remote = remote;
  // `?only=pcf,shadow1k`: an effects run of just these switches.
  const only = (params.get("only") ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  // On before the variants are picked: the live Cinematic trials only apply with it.
  enableLiveCinematic(params.has("cinematic"));
  const run = startRun({ mode, from, upTo, ref, only, touch: touchDevice(), route, startedAt: header.started });
  // The report finds its reference by the level the run measures at (an unknown `ref` is measured at Medium).
  header.ref = run.ref;
  // `?lens=drone`: measured in the start menu's drone view.
  const lens = params.get("lens") === "drone" ? "drone" : null;
  if (lens) header.lens = lens;
  // `?dynres`: the resolution governor keeps working, as in the app.
  const dynres = params.has("dynres");
  if (dynres) header.dynres = true;
  // `?cinematic`, `?at=38,6138` (the spots in metres instead of the route's shares) and `?camera=drone`.
  const cinematic = params.has("cinematic");
  const at = params.get("at") ? params.get("at").split(",").map(Number).filter(Number.isFinite) : null;
  const camera = params.get("camera") === "drone" ? "drone" : null;
  if (cinematic) header.cinematic = true;
  if (at) header.at = at;
  if (camera) header.camera = camera;
  saveRun({ ...run, lens, dynres, cinematic, at, camera, header, remoteId });
  location.reload();
}

/** Keeps the console's errors and warnings for a remote run's report. */
function keepLog() {
  const add = (line) => {
    try {
      sessionStorage.setItem(LOG_KEY, JSON.stringify(appendLog(readJson(sessionStorage, LOG_KEY) ?? [], line)));
    } catch {
      // A full storage loses the line, not the run.
    }
  };
  const text = (value) => (value instanceof Error ? (value.stack ?? value.message) : typeof value === "string" ? value : String(value));
  for (const kind of ["error", "warn"]) {
    const original = console[kind].bind(console);
    console[kind] = (...args) => {
      add(`${kind}: ${args.map(text).join(" ")}`);
      original(...args);
    };
  }
  addEventListener("error", (event) => add(`uncaught: ${event.message} at ${event.filename}:${event.lineno}`));
  addEventListener("unhandledrejection", (event) => add(`unhandled: ${text(event.reason)}`));
}

/** Records one part of a film (bench/filmRun.js) and sends it back as the command's report, then waits for the next. */
async function filmCommand(command) {
  keepAwake();
  sessionStorage.removeItem(LOG_KEY);
  const label = `film ${command.film} part ${command.part}`;
  const progress = (text) => {
    el("note").textContent = `${label}: ${text}`;
    sendProgress(fetch, remote, command.id, text);
  };
  let text;
  let json;
  try {
    // The Bay Islands' engine draws its own routes; it is large, so it loads only for them.
    const bay = command.film === "route" && isBayRoute(command.route);
    json = bay
      ? await (await import("./bay/bayFilm.js")).runBayFilm(command, { route: new RouteGeometry(await fetchRouteFile(command.route)), progress })
      : await runFilm(command, { canvas, loadWorld, progress, noonUtc: NOON_UTC });
    text = json.film === "ground" ? `${label}: ${json.goalGround.length} ground samples` : `${label}: ${json.count} frames ${json.width}x${json.height}${json.jpeg ? " (JPEG, no H.264 encoder)" : ""}`; // i18n-ok
  } catch (error) {
    text = `${label} failed: ${error.message}`; // i18n-ok
    console.error(error);
  }
  el("note").textContent = "sending"; // i18n-ok
  await sendReport({ fetch, sleep, name: remote, id: command.id, text, json, log: readJson(sessionStorage, LOG_KEY) ?? [] });
  location.replace(commandUrl(remote, {}));
}

/** Under remote control: waits at the relay for the next run, then moves to its URL and starts it there. */
async function waitForCommands() {
  keepAwake();
  const note = el("note");
  note.textContent = `Remote control as “${remote}”: waiting for a run…`; // i18n-ok
  const info = { gpu: gpuOfDevice().gpu, agent: navigator.userAgent, screen: `${screen.width}x${screen.height}@${globalThis.devicePixelRatio ?? 1}` };
  const command = await nextCommand({
    fetch,
    sleep,
    name: remote,
    info,
    onWaiting: (ok) => (note.textContent = ok ? `Remote control as “${remote}”: waiting for a run…` : "Remote control: the relay is not reachable, trying again…"), // i18n-ok
  });
  sessionStorage.setItem(COMMAND_KEY, JSON.stringify(command));
  location.href = commandUrl(remote, command);
}

// Tapping the status line stops the run: the report shows the variants measured so far.
el("status").addEventListener("click", () => {
  if (stopping) return;
  stopping = true;
  const run = readJson(sessionStorage, RUN_KEY);
  if (!run?.results.length) {
    sessionStorage.removeItem(RUN_KEY);
    location.reload();
    return;
  }
  finish({ ...run, header: { ...run.header, stopped: { done: run.results.length, of: run.variants.length } } }).then(() => location.reload());
});

if (remote) keepLog();
const stored = readJson(sessionStorage, RUN_KEY);
const command = remote ? readJson(sessionStorage, COMMAND_KEY) : null;
sessionStorage.removeItem(COMMAND_KEY);
if (command?.season) season = seasonOf(command.season);
if (stored) continueRun(stored);
else if (command?.mode === "film") filmCommand(command);
else if (command) {
  sessionStorage.removeItem(LOG_KEY);
  begin(command.mode, commandChoice(command, pageChoice()), command.id);
} else {
  for (const mode of ["levels", "effects", "scenery", "bay"]) el(`run-${mode}`).addEventListener("click", () => begin(mode));
  const last = readJson(localStorage, LAST_KEY);
  if (last?.header) showReport(last, "Last report"); // i18n-ok
  if (remote) waitForCommands();
}
