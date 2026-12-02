/**
 * 3D view of the ride: low-poly world, all riders, chase camera behind me and
 * floating name labels. Same inputs as the 2D views (smoothed riders), so it
 * needs no protocol changes.
 */
import { TEAM_KITS, botKit } from "../view/botKits.js";
import { RiderLooks } from "./riderLooks.js";
import { CAMERA_MODES, ChaseCamera } from "./chaseCamera.js";
import { STATUE_MOMENT, clipFor, mirrorPlant, mirrorPose } from "./clips.js";
import * as THREE from "../three.js";
import { TIME_MODES, TIME_PRESETS, environmentAt, resolvePreset } from "../world/daylight.js";
import { SEASONS } from "../world/seasons.js";
import { precipitationAt, weatherFor } from "../world/weather.js";
import { lerp3, lookAt, multiply, normalize, perspective, placement, scale, sub, transformPoint } from "./math.js";
import { cameraFromMatrices } from "./engine/camera.js";
import { engineFor } from "./engine/engine.js";
import { createWorldScene } from "./scene/worldScene.js";
import { createTracker } from "./scene/tracker.js";
import { RIDER_GEOMETRY } from "./riderGeometry.js";
import { blend, poseAt } from "./riderPose.js";
import { CROWD, cheer, crowdShare } from "./crowd.js";
import { PLINTHS, statueSlots } from "./statues.js";
import { COACH_KIT, isCoach } from "./studioLayout.js";
import { StudioFloors } from "./studioLayer.js";
import { StudioCamera } from "./studioCamera.js";
import { assignSpots, nearestGym } from "../workout/gymSpots.js";
import { seatCadence, layoutOf, placedVehicles } from "./vehicleScene.js";
import { buildWorld, riddenSurface } from "./world.js";
import { bikeOnRoad, riderPosition } from "../world/roads.js";
import { LeanEaser, leanAngle } from "./lean.js";
import { sceneOf } from "./worldScene.js";
import { goalBoardSpot } from "./boards.js";
import { anchorGoalBoards, resolvePending } from "../ride/goalBoards.js";
import { resolveBiome } from "./biomes/index.js";
import { LabelVisibility, labelLook } from "./labels.js";
import { WHEEL_GAP, wheelGaps } from "./wheelGaps.js";
import { formatWheelGap } from "../util/format.js";
import { groundHeight, labelInSight, plotBoxes } from "./labelSight.js";
import { isRemote } from "../view/remoteRiders.js";
import { QUALITY_LEVELS, qualitySettings, renderPixelRatio } from "./quality.js";
import { DRONE_LENS, GYM_LENS, RIDE_LENS, depthStep, droneLens, gymLens, lensFor } from "./lenses.js";
import { isWebGl2Available } from "./webgl.js";

export { DRONE_LENS, GYM_LENS, RIDE_LENS, depthStep, droneLens, gymLens, isWebGl2Available };
import { ResolutionGovernor, drawnScale } from "./engine/resolutionScale.js";
import { UploadQueue, uploadCandidates } from "./engine/preload.js";
import { createImpostorBake } from "./bake/impostorBake.js";
import { createFarBackdrop } from "./engine/farBackdrop.js";

export { CAMERA_MODES, TIME_MODES, TIME_PRESETS };

const WORLD_UP = Object.freeze([0, 1, 0]);
/** In first person only riders this close to my eye are hidden (metres): the wheel in front is a metre or two off. */
const FIRST_PERSON_NEAR_HIDE = 0.3;

const SCENE = Object.freeze({
  fovY: (58 * Math.PI) / 180,
  shadowRange: 65,
  spectatorDistance: 260,
  /** Golden lemons show from this far behind to this far ahead of my rider (metres along the road). */
  lemonReach: { behind: 30, ahead: 260 },
  shadowMapSize: 2048,
  labelDistance: 80,
  /** My best lap's ghost (ride/ghostLap.js): see-through, pale, unshaded a little. */
  ghost: { alpha: 0.38, unlit: 0.4, tint: [0.75, 0.9, 1] },
  nearCameraHide: 4,
});

export function hexToRgb(hex) {
  const value = hex.trim().replace("#", "");
  const full = value.length === 3 ? [...value].map((c) => c + c).join("") : value;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n) || full.length !== 6) return [0.6, 0.6, 0.6];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** A colour code's sRGB tint as the linear colour the world scene's rider layer takes. */
export function linearOf(tint) {
  return tint.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
}

/** Bot teams' kit colours as tints (#64). */
const KIT_TINTS = new Map(Object.entries(TEAM_KITS).map(([team, hex]) => [team, hexToRgb(hex)]));

/** A bot's jersey: its team's kit, else the bot grey. */
function botTint(rider, tints) {
  return (botKit(rider) && KIT_TINTS.get(rider.team)) || tints.bot;
}

/**
 * Projects a world point to CSS pixels. Returns null when it is behind the camera.
 * @returns {{x: number, y: number, depth: number} | null}
 */
export function projectToScreen(viewProjection, point, width, height) {
  const [x, y, z, w] = transformPoint(viewProjection, point);
  if (w <= 0 || z < -1 || z > 1) return null;
  return { x: (x * 0.5 + 0.5) * width, y: (1 - (y * 0.5 + 0.5)) * height, depth: w };
}

/**
 * The label over a rider: the name, plus a badge for a bot or the app of a
 * remote rider. Names come from other players and apps: text only.
 */
export function riderLabelElement(rider, myId) {
  const element = document.createElement("div");
  element.className = rider.id === myId ? "label3d me" : rider.ghost ? "label3d ghost" : "label3d";
  const name = document.createElement("span");
  name.textContent = rider.name;
  element.append(name);
  const badgeText = rider.is_bot ? "bot" : isRemote(rider) ? rider.app : null;
  if (badgeText) {
    const badge = document.createElement("span");
    badge.className = isRemote(rider) ? "badge badge-remote" : "badge";
    badge.textContent = badgeText;
    element.append(badge);
  }
  return element;
}

/**
 * Chooses which name labels to show: the nearest riders first, skipping
 * labels that would overlap one already placed. My own rider gets no label
 * (it is always right in front of the camera and would cover the others).
 * @param {{rider: object, distance: number, screen: {x: number, y: number}}[]} candidates
 */
export function visibleLabels(candidates, myId, { charWidth = 7, padding = 22, height = 20 } = {}) {
  const ordered = candidates.filter((c) => c.rider.id !== myId).sort((a, b) => a.distance - b.distance);
  const placed = [];
  const shown = [];
  for (const candidate of ordered) {
    const badge = candidate.rider.is_bot ? 4 : isRemote(candidate.rider) ? candidate.rider.app.length + 1 : candidate.rider.device === "paddle" ? 3 : 0;
    const width = (candidate.rider.name.length + badge) * charWidth + padding;
    const box = { left: candidate.screen.x - width / 2, right: candidate.screen.x + width / 2, top: candidate.screen.y - height, bottom: candidate.screen.y };
    const overlaps = placed.some((o) => box.left < o.right && o.left < box.right && box.top < o.bottom && o.top < box.bottom);
    if (overlaps) continue;
    placed.push(box);
    shown.push(candidate);
  }
  return shown;
}

/**
 * The gym camera (#77): metres from the framed spot towards the road, eye height
 * above it, how far above it the camera aims, how far the picture is shifted
 * down the screen (normalised device units: a little, as the HUD keeps to the
 * corners), and the swing from the chase camera or a previous spot (seconds).
 */
export const GYM_CAMERA = Object.freeze({ back: 4.5, up: 1.5, aim: 0.6, screenY: -0.1, swingS: 1.5 });
/**
 * Where a gym's workout riders leave their bikes: by the mat's road edge
 * (`back` metres from its centre towards the road), in two rows from `aside`
 * metres left and right of the centre outwards, `gap` apart, so they stand
 * clear of the gym camera's view of the mat; the gravel there lies `lift`
 * below the mat's top.
 */
export const BIKE_RACK = Object.freeze({ back: 3, aside: 4.6, gap: 0.7, lift: 0.06 });
/**
 * The workout's side view (an inset beside the front view): `distance` metres
 * to my rider's left, `up` above the mat, looking at `aim` above it, through
 * a lens `fovY` high (radians). It follows the body along the mat (poses are
 * planted on the feet, so a plank reaches forward from the spot), easing
 * over about `followS` seconds.
 */
export const SIDE_CAMERA = Object.freeze({ distance: 2.6, up: 1.1, aim: 1, fovY: (55 * Math.PI) / 180, followS: 0.8 });
/** Crossfade between two clips when a rider's exercise changes (seconds). */
const CLIP_FADE_S = 0.3;
/**
 * The impostor bake's share of a frame (ms): within the ride's frames, and while the first world waits for it (the
 * loading screen, nothing else to draw); how long the first world waits at most before it shows without the pictures.
 */
const BAKE = Object.freeze({ frameMs: 4, firstMs: 40, firstWaitMs: 10_000 });

/** Towards the road from a gym (its riders face that way). */
const towardsRoad = (gym) => [-Math.sin(gym.yaw), 0, -Math.cos(gym.yaw)];

/** The gym camera's pose: on the road side of `focus` (the mat centre by default), a little above it, looking at it. */
export function gymCameraPose(gym, settings = GYM_CAMERA, focus = gym.center) {
  const [fx, fy, fz] = focus;
  const [dx, , dz] = towardsRoad(gym);
  return { eye: [fx + dx * settings.back, fy + settings.up, fz + dz * settings.back], target: [fx, fy + settings.aim, fz] };
}

/** The way a rider at `spot` faces: (−sin yaw, 0, −cos yaw). */
/** The unit [x, z] of a forward vector on the ground (straight ahead of the world when it points up or down). */
const groundHeading = ([x, , z]) => {
  const length = Math.hypot(x, z);
  return length > 1e-6 ? [x / length, z / length] : [0, -1];
};
const facingOf = (spot) => [-Math.sin(spot.yaw), 0, -Math.cos(spot.yaw)];


/** The side camera's pose for a rider at `spot`: from the rider's left, level with them, framing `ahead` metres in front of the feet. */
export function sideCameraPose(spot, ahead = 0, settings = SIDE_CAMERA) {
  const forward = facingOf(spot);
  // Their left is (−cos yaw, 0, sin yaw).
  const left = [-Math.cos(spot.yaw), 0, Math.sin(spot.yaw)];
  const [x, y, z] = spot.position.map((v, k) => v + forward[k] * ahead);
  return { eye: [x + left[0] * settings.distance, y + settings.up, z + left[2] * settings.distance], target: [x, y + settings.aim, z] };
}

/**
 * The GL viewport of an on-screen `box` (CSS pixels, like `canvas`, both from
 * getBoundingClientRect) in device pixels from the canvas's bottom left,
 * clipped to the canvas; null when nothing of it is on the canvas.
 */
export function insetViewport(box, canvas, ratio) {
  if (!box) return null;
  const left = Math.max(box.left, canvas.left);
  const top = Math.max(box.top, canvas.top);
  const right = Math.min(box.left + box.width, canvas.left + canvas.width);
  const bottom = Math.min(box.top + box.height, canvas.top + canvas.height);
  if (right - left < 1 || bottom - top < 1) return null;
  const x = Math.round((left - canvas.left) * ratio);
  const y = Math.round((canvas.top + canvas.height - bottom) * ratio);
  return { x, y, width: Math.round((right - canvas.left) * ratio) - x, height: Math.round((canvas.top + canvas.height - top) * ratio) - y };
}

/**
 * A fixed camera on the gym mat; swings over from where the last camera was
 * (`from`), unless that is null. With `cut` (reduced motion) a new spot is
 * framed at once instead of swung to.
 */
export class GymCamera {
  mode = "gym";
  #cut;
  #gym;
  #settings;
  #focus;
  #pose;
  #from;
  #blend;

  constructor(gym, from = null, settings = GYM_CAMERA, { cut = false } = {}) {
    this.#cut = cut;
    this.#gym = gym;
    this.#settings = settings;
    this.#focus = gym.center;
    this.#pose = gymCameraPose(gym, settings);
    this.#from = from?.eye && from?.target ? { eye: [...from.eye], target: [...from.target] } : null;
    this.#blend = this.#from ? 0 : 1;
    this.swingS = settings.swingS;
    this.update(0, 0, 0);
  }

  setMode() {}

  cycle() {
    return this.mode;
  }

  /** Frames `position` (my rider's spot); a changed spot starts a new swing from where the camera is now. */
  focusOn(position) {
    if (Math.hypot(...position.map((v, k) => v - this.#focus[k])) <= 0.01) return;
    this.#from = { eye: [...this.eye], target: [...this.target] };
    this.#focus = position;
    this.#pose = gymCameraPose(this.#gym, this.#settings, position);
    this.#blend = this.#cut ? 1 : 0;
  }

  /** Same signature as the chase camera's; only the time step matters. */
  update(_distance, _lane, dt) {
    this.#blend = Math.min(1, this.#blend + Math.max(0, dt) / this.swingS);
    const t = this.#blend * this.#blend * (3 - 2 * this.#blend);
    const from = this.#from ?? this.#pose;
    this.eye = lerp3(from.eye, this.#pose.eye, t);
    this.target = lerp3(from.target, this.#pose.target, t);
    return this;
  }
}

/** A place on a road ridden against its direction: facing the other way, and its bends turn the other way. */
export function backwards(at) {
  return { ...at, forward: scale(at.forward, -1), curvature: -(at.curvature ?? 0) };
}

/** In the studio, riders this close to the camera (bikes stand 1.4 m apart) would fill the screen. */
const STUDIO_NEAR_HIDE = 1.2;

export class View3D {
  /** Each road rider's eased lean into bends. */
  #leans = new LeanEaser();
  /** The workout's side-view box (see `workoutMode`), null while riding. */
  sideView = null;
  /** The world's objects still to send to the GPU ahead of the camera (`#preload`). */
  #uploads = new UploadQueue();
  /** The scene's lights, which `preupload` keeps on so its shaders are the frames' own. */
  #uploadLights = [];
  /** Whether the queue holds this world's objects; a rebuilt world fills it again. */
  #uploadsFilled = false;
  #wasRebuilding = false;

  /** The share of the canvas's resolution the last frame was drawn at (the frame rate readout). */
  drawScale = 1;
  /** The last frame's draw calls and triangles before the post chain (the dev `?stats` readout); null before one. */
  frameStats = null;
  /** Where each frame's main-thread time goes (the performance bench sets it: bench/timings.js); null untimed. */
  timings = null;
  /**
   * The share of its level's pixels the view draws (the start menu's drone view draws fewer: `MENU_PIXEL_SHARE`).
   * Unlike the resolution governor's scale, it may go below one device pixel per CSS pixel.
   */
  pixelShare = 1;
  /** The looks riders chose (#25): mine from this device, the others' from the server. */
  #looks = new RiderLooks();
  /** Where the side camera frames, metres ahead of my spot; null until the first side view. */
  #sideAhead = null;
  /**
   * The far landscape as a panorama (a trial, `settings.backdrop`; engine/farBackdrop.js): its settings, and the
   * backdrop made on the first ride frame as sharp as the screen (`focal`, pixels a radian), or null.
   */
  #backdrop = null;
  #backdropEye = new THREE.Vector3();
  #labels = new Map();
  /** First person: the gap tags on the backs ahead by rider id, and the lists reused to find them each frame. */
  #gapTags = new Map();
  #gapRiders = [];
  #gapPlaced = new Map();
  #gaps = [];
  #labelVisibility = new LabelVisibility();
  /** Statue rows by gym: `{ tops, xs, model, row }` (the layer draws them; this answers `statueTargets`). */
  #statues = new Map();
  #glow = { gym: null, index: null };
  /** The spin studio building of the valley, null where the world has no site for it. */
  #studio = null;
  #studioSite = null;
  /** Per workout rider: the exercise shown, the pose it fades from and when it changed. */
  #clips = new Map();
  #lastTime = null;
  /** The environment last pushed to the world scene, with the inputs it was made from. */
  #environment = null;
  /** What the day's weather is rolled from (see the constructor's `weather` option). */
  #weatherInput = { date: null, override: null, seed: 0 };
  #weatherCache = null;
  /** The share of the resolution drawn, lowered while frames are slow (see resolutionScale.js). */
  #resolution;
  /** Whether a frame of the world has been drawn (`ready`). */
  #drawn = false;
  /** The level being built ahead (`preloadQuality`): `{quality, plan, detail}`, null when none. */
  #ahead = null;
  /** True until this world's shaders are compiled (see `#warm`); a later level or season warms its own new layers. */
  #needsWarm = true;
  /** When the first world began waiting for its impostor atlas (ms), null before; whether that wait is over for good. */
  #bakeWaitSince = null;
  #bakeWaitOver = false;
  /** The clock (ms) the first bake's wait is timed by. */
  now = () => globalThis.performance.now();
  /** Compiling the shaders ahead: the view draws nothing meanwhile, so the last picture stays and the page runs on. */
  #warming = null;
  timeMode = "day";
  quality = "high";
  lens = RIDE_LENS;
  /** Shifts the picture on screen (normalised device units), e.g. to frame a window in the menu. */
  viewOffset = [0, 0];

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} labelLayer absolutely positioned element over the canvas
   * @param {import("../route/geometry.js").RouteGeometry} route
   * @param {object} [world] the scene from `buildScene` (built here if missing)
   * @param {{engine?: object, weather?: object, quality?: string, antialias?: boolean, onEvent?: (text: string) => void}} [options] `engine` the canvas's engine (tests; the canvas's own is used otherwise), `weather` the day's sky: `date` (a Date,
   *   the weather follows the season, the map and its UTC day; none means clear) and `override` (a fixed weather, `?weather=`), `quality` the graphics level the
   *   scene is built at (building at one level and switching costs the scene twice), `antialias` the canvas's own MSAA
   *   if this view makes the canvas's engine (`canvasAntialias`), `onEvent` hears what the world did (an impostor bake),
   *   for the performance log, `progressive` shows the ground at once and adds the scenery over the next frames
   */
  constructor(canvas, labelLayer, route, world = sceneOf(buildWorld(route)), { engine = null, weather = null, quality = "high", antialias = false, touch = true, onEvent = () => {}, progressive = false, reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    /** A touch screen draws its level's share of the pixels, a desktop all of them (`renderPixelRatio`). */
    this.touch = touch;
    this.route = route;
    /** The scene's biome, for its sky and lighting overrides. */
    this.biome = resolveBiome(world.biome ?? "temperate");
    /** The map's other routes by id (RouteGeometry), where their riders ride (#14). */
    this.routes = null;
    /** The map's road network (RoadNetwork): riders off every route ride its roads (#15). */
    this.network = null;
    if (QUALITY_LEVELS.includes(quality)) this.quality = quality;
    // One engine per canvas, shared with every other view on it and never disposed here.
    this.engine = engine ?? engineFor(canvas, { settings: qualitySettings(this.quality), antialias });
    this.engine.setQuality(qualitySettings(this.quality));
    this.#resolution = new ResolutionGovernor({ floor: qualitySettings(this.quality).resolutionFloor });
    this.#uploads.setReach(qualitySettings(this.quality).preloadReach);
    /** The season's look of the sky and light (the ground's colours were baked into the world). */
    this.season = SEASONS.includes(world.season) ? world.season : "summer";
    /** The quality level the world's plan was budgeted for (its trees, roadside and animals), or null if unknown. */
    this.planDetail = world.detail ?? null;
    this.tracker = createTracker();
    this.#weatherInput = { date: weather?.date ?? null, override: weather?.override ?? null, seed: world.seed ?? world.terrain?.seed ?? 0 };
    /** The world as a Three.js scene: ground, sea, sky and sun, with its riders, athletes and the studio. */
    // Staged: a new level or season is built over a few frames while this one is still drawn, and swapped in warm.
    // `progressive` (the start menu's island): the ground at once, the scenery over the first frames.
    this.worldScene = createWorldScene(world, { settings: qualitySettings(this.quality), track: this.tracker.track, stage: { progressive } });
    if (typeof this.engine.warm === "function") this.worldScene.setWarm((root) => this.engine.warm(root, this.worldCamera, this.worldScene.scene));
    // The far trees' pictures are baked on this device, on the engine's own renderer (ADR 0036).
    const renderer = this.engine.renderer;
    if (renderer) this.worldScene.setBaker((options) => createImpostorBake({ renderer, ...options }), { onEvent, now: () => this.now() });
    // A restored context brings the baked pictures back empty: the world bakes them again.
    canvas.addEventListener?.("webglcontextrestored", () => this.worldScene.contextRestored?.());
    this.worldCamera = new THREE.PerspectiveCamera();
    this.#placeBackdrop(qualitySettings(this.quality));
    /** Anything with `eye` and `target`; the chase camera updates itself from my rider. */
    /** Whether the rider asked for less motion: the first-person camera then keeps the horizon level. */
    this.reducedMotion = reducedMotion;
    this.camera = new ChaseCamera(route, undefined, { reducedMotion });
    /** The world's scene, which the 2D views draw from too. */
    this.world = world;
    this.overview = world.overview ?? null;
    /** The roadside billboard sites of this world (view3d/boards.js), the posters' basis. */
    this.boards = world.boards ?? [];
    /** The outdoor gyms (#77): where workout riders train. */
    this.gyms = world.gyms ?? [];
    this.#studioSite = world.studio ?? null;
    this.#studio = world.studio ? new StudioFloors(world.studio) : null;
    /** Golden lemons on my route: `{distance, lane, collected}` (ride/lemons.js). */
    this.lemons = [];
    /** Goal boards on my route for the scene: `{position, yaw, slot}`, set by the ride (ride/goalBoards.js). */
    this.goalBoards = [];
    this.crowd = world.crowd ?? { people: [], figure: "person" };
    /** What hides a label: the ground and the plots' boxes, built once per world. */
    this.sight = { height: groundHeight(world.ground), boxes: plotBoxes(world.plan) };
  }

  /** My own look code (#25), drawn at once without waiting for the server; null for the rolled look. */
  setMyLook(code) {
    this.#looks.setMine(code);
  }

  /**
   * A rider's look for its entry, and its jersey: its own look's colour, or the colour code `tint` when `colourCode`
   * (races and events) or when the rider chose no look.
   */
  #dressed(rider, mine, tint, colourCode, lookId) {
    const dressed = this.#looks.of(rider, mine, lookId);
    const own = dressed.look && !colourCode && !rider.ghost;
    return { ...dressed, tint: linearOf(own ? hexToRgb(dressed.look.primary) : tint) };
  }

  /**
   * Whether the view is still settling: compiling shaders ahead, baking its impostors or rebuilding layers for a new level or season. Its
   * frames then say nothing about what the device affords (the automatic level leaves them out).
   */
  get busy() {
    return Boolean(this.#warming) || this.#needsWarm || Boolean(this.worldScene.rebuilding?.()) || Boolean(this.worldScene.baking?.());
  }

  /**
   * Whether the view shows its world as it will be: a frame drawn, and no shaders compiling nor layers being built.
   * A ride that builds its own world keeps the 2D map over the view until then.
   */
  get ready() {
    return this.#drawn && !this.busy;
  }

  /** "auto" (by local clock), "day", "golden", "dusk" or "night". */
  setTimeMode(mode) {
    if (TIME_MODES.includes(mode)) this.timeMode = mode;
  }

  /**
   * A graphics level (see quality.js): "low" has no shadow map or grass and a 1x pixel ratio, for weaker GPUs.
   * `planFollows` when the world is being planned again for it: the world is rebuilt once, by `setPlan` (or
   * `settleQuality` if no plan comes).
   */
  setQuality(quality, { planFollows = false } = {}) {
    if (!QUALITY_LEVELS.includes(quality) || quality === this.quality) return;
    this.quality = quality;
    const settings = qualitySettings(quality);
    // The level built ahead comes with its own plan: nothing more to wait for.
    const ahead = this.#ahead?.quality === quality ? this.#ahead : null;
    this.#ahead = null;
    if (ahead?.plan) {
      this.planDetail = ahead.detail;
      this.sight = { ...this.sight, boxes: plotBoxes(ahead.plan) };
    }
    this.engine.setQuality(settings);
    this.worldScene.setQuality(settings, { planFollows: planFollows && !ahead });
    this.#placeBackdrop(settings);
    this.#resolution.setFloor(settings.resolutionFloor);
    this.#uploads.setReach(settings.preloadReach);
    // What stays also needs new shaders: another target (Low draws to the canvas) and shadows change every material's.
    this.#needsWarm = true;
  }

  /**
   * Running counts of the costly work behind a frame, for the frame rate readout's hitch log: shader programs,
   * geometries and textures on the GPU (each first upload), resolution changes, and a rebuild under way.
   * @returns {import("../view/fpsMeter.js").FrameWork}
   */
  frameWork() {
    const info = this.engine.renderer?.info;
    return {
      shaders: info?.programs?.length ?? 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0,
      resizes: this.engine.resizes ?? 0,
      rebuilding: this.worldScene.rebuilding?.() ?? false,
    };
  }

  /**
   * Builds `quality`'s world ahead without drawing it (the start menu builds the ride's level while it shows its
   * island), on `plan` made at `detail` when the view's own plan was made for another level: a later
   * `setQuality(quality)` then swaps it in at once instead of rebuilding the world on the main thread.
   * @param {string} quality
   * @param {object | null} [plan]
   * @param {string | null} [detail]
   */
  preloadQuality(quality, plan = null, detail = null) {
    if (!QUALITY_LEVELS.includes(quality) || quality === this.quality) return;
    this.#ahead = { quality, plan, detail };
    this.worldScene.preloadQuality?.(qualitySettings(quality), plan ?? undefined);
  }

  /** Whether `quality`'s world is being built ahead (its plan comes with it, so a change to it needs no new plan). */
  preparedFor(quality) {
    return this.#ahead?.quality === quality;
  }

  /** Builds the world for the current level when the plan `setQuality` waited for will not come. */
  settleQuality() {
    this.worldScene.settleQuality();
  }

  /**
   * Swaps in the world's plan made for another quality level (`detail`): the layers it populates are rebuilt.
   * A quality change alone keeps the populations the old plan was budgeted for.
   * @param {object} plan
   * @param {string} detail
   */
  setPlan(plan, detail) {
    this.planDetail = detail;
    this.sight = { ...this.sight, boxes: plotBoxes(plan) };
    this.worldScene.setSeason(this.season, plan);
  }

  /**
   * "spring", "summer", "autumn" or "winter": the light and snow of the world scene, and the woods, fields and verges
   * (rebuilt from the world's plan, no new worker run). The ground's own colours come with the world.
   */
  setSeason(season) {
    if (!SEASONS.includes(season)) return;
    const changed = season !== this.season;
    this.season = season;
    if (changed) this.worldScene.setSeason(season);
  }

  /**
   * The weather to draw from now on (the rider's setting changed): `date` rolls the map's weather of that day, none
   * draws clear skies, `override` a fixed one. The next frame's light and rain follow.
   * @param {{date?: Date|null, override?: object|null}} weather
   */
  setWeather({ date = null, override = null } = {}) {
    this.#weatherInput = { ...this.#weatherInput, date, override };
    this.#weatherCache = null;
    this.#environment = null;
  }

  /** The day's weather: the fixed one if given, else the season's roll for this map and UTC day, or none without a date. */
  #weatherToday() {
    const { date, override, seed } = this.#weatherInput;
    if (override) return override;
    if (!date) return null;
    const key = `${this.season}|${seed}|${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`;
    if (this.#weatherCache?.key !== key) this.#weatherCache = { key, weather: weatherFor({ season: this.season, seed, date }) };
    return this.#weatherCache.weather;
  }

  /**
   * The world scene's environment for a time preset in this season, weather and lens, pushed to the scene only when it
   * changed (the rain's strength is compared to a hundredth).
   */
  #environmentFor(preset, haze, utcSeconds) {
    const weather = this.#weatherToday();
    const precipitation = weather ? Math.round(precipitationAt(weather, utcSeconds) * 100) / 100 : 0;
    const key = `${preset.key}|${this.season}|${haze}|${weather?.kind}|${weather?.strength}|${precipitation}`;
    if (this.#environment?.key !== key) {
      this.#environment = { key, env: environmentAt(preset, this.season, { haze, weather: weather ?? undefined, precipitation }) };
      this.worldScene.setEnvironment(this.#environment.env);
    }
    return this.#environment.env;
  }

  /**
   * Glowing bands drawn on top of the world (the menu's picked route).
   * @param {{band: {positions: Float32Array, colors: Float32Array}, glow?: number}[]} bands from `buildHighlight`
   */
  setHighlights(bands) {
    this.worldScene.setHighlights(bands.map(({ band, glow = 1 }) => ({ band, glow })));
  }

  /** The poster atlas canvas and each world board's slot in it (posters/choose.js, posters/paint.js). */
  setBoardPosters(atlas, slotOf, slotCount) {
    this.worldScene.setBoardPosters(atlas, slotOf, slotCount);
  }

  /** The canvas with the two goal posters side by side; `setGoalBoards` says where they stand. */
  setGoalPosters(canvas) {
    this.worldScene.setGoalPosters(canvas);
  }

  /** The goal boards to draw now, `{position, yaw, slot: 0|1}[]` (at most two; none by default). */
  setGoalBoards(boards) {
    this.goalBoards = boards ?? [];
  }

  /** The goal boards of this ride (ride/goalBoards.js planGoalBoards), anchored ahead of my rider as they come into reach; `[]` takes them all down. */
  setGoalPlan(planned) {
    this.#goalPlan = planned ?? [];
    this.#goalAnchors.clear();
    if (!this.#goalPlan.length) this.goalBoards = [];
  }

  /** How the ride stands, `{rideM, durationS, elevationGainM, speedMps}`, for placing the boards of a time or climb goal. */
  setGoalRide(ride) {
    this.#goalRide = ride;
  }

  #goalPlan = [];
  #goalAnchors = new Map();
  #goalRide = null;
  #goalSlots = [null, null];

  /** Called with `(slot, text)` when a goal poster needs painting into the sheet that `setGoalPosters` takes. */
  onGoalPoster = null;

  /** The goal boards now in reach of my rider, standing beside the road like the other boards: `{position, yaw, slot}`. */
  #goalFrames(me) {
    const ride = this.#goalRide;
    if (!ride || (me.route && me.route !== this.route.id)) return [];
    const planned = [];
    for (const board of this.#goalPlan) {
      if (!board.at.pending) planned.push(board);
      else if (this.#goalAnchors.get(board.id)) planned.push({ ...board, at: { rideM: 0 } });
      else {
        const rideM = resolvePending(board, { distanceM: ride.rideM, ...ride });
        if (rideM !== null) planned.push({ ...board, at: { rideM } });
      }
    }
    const anchored = anchorGoalBoards(planned, this.#goalAnchors, { rideM: ride.rideM, routeId: this.route.id, routeDistance: me.distance, routeLength: this.route.length, loop: Boolean(this.route.loop) });
    const taken = new Set();
    return anchored.map(({ text, distance }) => {
      let slot = this.#goalSlots.findIndex((shown, i) => shown === text && !taken.has(i));
      if (slot < 0) {
        slot = [0, 1].find((i) => !taken.has(i));
        this.#goalSlots[slot] = text;
        this.onGoalPoster?.(slot, text);
      }
      taken.add(slot);
      return { ...goalBoardSpot(this.route, distance, this.sight.height), slot };
    });
  }

  /**
   * The gyms' statue rows (#77), replacing the previous ones.
   * @param {{gym: object, figures: string[], material: string}[]} rows from `statueRows`
   */
  setStatues(rows) {
    const figure = this.biome.workoutFigure ?? "rider";
    this.worldScene.setStatues(rows.map((row) => ({ ...row, figure })));
    this.#statues.clear();
    for (const { gym, figures } of rows) {
      const row = gym.statueRow;
      this.#statues.set(gym, {
        tops: figures.map((exercise) => PLINTHS[STATUE_MOMENT[exercise].plinth][1]),
        xs: statueSlots(figures.length).map((slot) => slot.x),
        row,
        model: placement(row.position, row.yaw),
      });
    }
  }

  /** Where the studio stands (`scene.studio`), or null. */
  get studioSite() {
    return this.#studioSite;
  }

  /** How many rooms the studio has now; the building grows or shrinks by floors. */
  setStudioRooms(rooms) {
    this.#studio?.setRooms(rooms);
  }

  /** Lights the ring of plinth `index` at `gym`; `null` switches the glow off. */
  setStatueGlow(gym, index) {
    this.#glow = { gym, index };
  }

  /** World-space plinth tops of `gym`'s statue row, with the row's yaw and the plinth height. */
  statueTargets(gym) {
    const entry = this.#statues.get(gym);
    if (!entry) return [];
    return entry.xs.map((x, i) => ({ position: transformPoint(entry.model, [x, entry.tops[i], 0]).slice(0, 3), yaw: entry.row.yaw, top: entry.tops[i] }));
  }


  /** The golden lemons of my route (ride/lemons.js), or none: `{distance, lane, collected}[]`. */
  setLemons(lemons) {
    this.lemons = lemons ?? [];
  }

  /** Back to riding after the menu: chase camera, ride lens, nothing highlighted. */
  /** Follows my rider onto another route or road (#15); the world stays as built. */
  setRoute(route) {
    this.route = route;
    if (this.camera instanceof ChaseCamera) this.camera.route = route;
  }

  rideMode() {
    this.sideView = null;
    this.camera = new ChaseCamera(this.route, undefined, { reducedMotion: this.reducedMotion });
    this.lens = RIDE_LENS;
    this.viewOffset = [0, 0];
    this.setHighlights([]);
  }

  /**
   * The workout's fixed camera on `gym`'s mat: it swings over from the chase
   * camera, or is there at once with reduced motion. With a `sideView` element
   * my rider is also drawn from the side into that element's box.
   */
  workoutMode(gym, { reducedMotion = false, sideView = null } = {}) {
    this.camera = new GymCamera(gym, reducedMotion ? null : this.camera, GYM_CAMERA, { cut: reducedMotion });
    this.viewOffset = [0, GYM_CAMERA.screenY];
    /** The element whose box on the canvas shows my rider from the side, or null. */
    this.sideView = sideView;
    this.#sideAhead = null;
  }

  setCameraMode(mode) {
    this.camera.setMode(mode);
  }

  /** Model matrices for one rider: body, cranks, two pedalling legs (thigh, shin, foot), two wheels. */
  /** A rider on a route: mine, or another route of the map. */
  #onRoute(rider) {
    const route = !rider.route || rider.route === this.route.id ? this.route : this.routes?.get(rider.route);
    // Wheels on the drawn asphalt, which is lifted and cuts across changes of grade (#144 review).
    return route ? { rider, ...bikeOnRoad(route, rider.distance, rider.lane, riddenSurface(this.route)) } : null;
  }

  /** A rider off every route, on a road of the network in either direction. */
  #onRoad(rider) {
    const road = rider.road && this.network?.edges.get(rider.road.edge);
    if (!road) return null;
    const back = rider.road.dir < 0;
    const offset = Math.min(road.length, Math.max(0, rider.road.offset));
    // Lanes count from the left in riding direction.
    const lane = back ? road.lanes - 1 - rider.lane : rider.lane;
    const at = bikeOnRoad(road, back ? road.length - offset : offset, lane, riddenSurface(this.route));
    return { rider, ...(back ? backwards(at) : at) };
  }

  /**
   * A workout rider's pose: their exercise's clip, faded over from the last one, mirrored on the left side.
   * `plantMesh` is the clip's planted mesh for that side, which the athlete layer holds still.
   */
  #workoutPose(rider, timeS) {
    const exercise = rider.exercise ?? null;
    const side = rider.side === "left" ? "left" : "right";
    let state = this.#clips.get(rider.id);
    if (!state || state.exercise !== exercise) {
      state = { exercise, side, from: state?.last ?? null, changedAt: timeS, fadeAt: timeS, last: null };
      this.#clips.set(rider.id, state);
    } else if (state.side !== side) {
      // A side change fades like a clip change, but the clip itself plays on: `changedAt` (its time fallback) stays.
      state.side = side;
      state.from = state.last;
      state.fadeAt = timeS;
    }
    const clip = clipFor(exercise);
    const since = Number.isFinite(rider.exerciseSince) ? rider.exerciseSince : state.changedAt;
    const flat = poseAt(clip, timeS - since);
    const current = side === "left" ? mirrorPose(flat) : flat;
    const plant = side === "left" ? mirrorPlant(clip.plant) : clip.plant;
    const w = Math.min(1, (timeS - state.fadeAt) / CLIP_FADE_S);
    const pose = state.from && w < 1 ? blend(state.from, current, w) : current;
    state.last = pose;
    return { pose, plantMesh: plant?.mesh ?? null };
  }

  /** Where a gym's bike rack parks the bike of the rider in `slot`: side by side, in the order of the mat's spots (right, left, right...). */
  #rackBike(gym, slot) {
    const across = [Math.cos(gym.yaw), 0, -Math.sin(gym.yaw)];
    const aside = (slot % 2 ? -1 : 1) * (BIKE_RACK.aside + Math.floor(slot / 2) * BIKE_RACK.gap);
    const rack = gym.center.map((v, k) => v + towardsRoad(gym)[k] * BIKE_RACK.back + across[k] * aside);
    rack[1] = gym.center[1] - BIKE_RACK.lift;
    return { position: rack, yaw: gym.yaw };
  }

  /** Workout riders by id at the gym nearest them: the spot each takes, its slot in the bike rack. */
  #gymSpots(placed) {
    const byGym = new Map();
    for (const p of placed) {
      if (p.rider.device !== "workout") continue;
      const gym = nearestGym(this.gyms, [p.position[0], p.position[2]]);
      if (!gym) continue;
      if (!byGym.has(gym)) byGym.set(gym, []);
      byGym.get(gym).push(p.rider.id);
    }
    const spots = new Map();
    for (const [gym, ids] of byGym) {
      const sorted = [...ids].sort((a, b) => a - b);
      for (const [id, spot] of assignSpots(ids, gym)) spots.set(id, { gym, spot, slot: sorted.indexOf(id) });
    }
    return spots;
  }

  /**
   * Draws one frame.
   * @param {{riders: object[], myId: number, myCadence?: number, timeS: number, utcSeconds?: number, colors: {me: string, human: string, bot: string}, colourCode?: boolean}} frame
   *   `timeS` is the scene's clock; `utcSeconds` the wall clock (when the showers fall), read by the caller; `colourCode`
   *   dresses every jersey in the colour code (races and events), else riders wear the looks they chose
   */
  render({ riders, myId, myCadence, timeS, utcSeconds = 0, colors, colourCode = false }) {
    const elapsed = this.#lastTime === null ? 0 : timeS - this.#lastTime;
    const dt = Math.min(0.1, elapsed);
    this.#lastTime = timeS;

    const settings = qualitySettings(this.quality);
    const { shadows } = settings;
    const width = Math.max(1, Math.round(this.canvas.clientWidth));
    const height = Math.max(1, Math.round(this.canvas.clientHeight));
    // While the shaders compile nothing is drawn, so those frames say nothing about the resolution this GPU affords.
    const pixelRatio = renderPixelRatio(width, height, globalThis.devicePixelRatio || 1, settings, { touch: this.touch }) * Math.sqrt(this.pixelShare);
    const scale = drawnScale(this.#warming ? this.#resolution.scale : this.#resolution.sample(elapsed * 1000), pixelRatio);
    this.drawScale = scale;
    // Device pixels of the scene as drawn (the inset's box is measured in them).
    const ratio = pixelRatio * scale;
    this.engine.resize(width, height, pixelRatio, scale);

    // Riders of the map's other routes ride their own route (#14); unknown ones are skipped.
    const onRoads = riders.filter((rider) => !rider.studio).map((rider) => (rider.route === null ? this.#onRoad(rider) : this.#onRoute(rider))).filter(Boolean);
    // Workout riders train at the gym by their road position (#77), not on the road.
    const gymSpots = this.#gymSpots(onRoads);
    const placed = onRoads.map((p) => {
      const at = gymSpots.get(p.rider.id);
      if (!at) return p;
      const facing = [-Math.sin(at.spot.yaw), 0, -Math.cos(at.spot.yaw)];
      return { ...p, position: at.spot.position, forward: facing, gym: at };
    });
    const me = placed.find((p) => p.rider.id === myId);
    const myVehicle = me?.rider.vehicle ? layoutOf(me.rider.vehicle.kind, me.rider.vehicle.seats) : null;
    let myLean = null;
    if (me?.gym && this.camera instanceof GymCamera) this.camera.focusOn(me.gym.spot.position);
    if (this.camera instanceof StudioCamera) {
      // A class in the building: my rider sits in a room, not on the road.
      const seat = riders.find((r) => r.id === myId && r.studio)?.studio;
      if (seat) this.camera.place(seat.room, seat.seat);
      this.camera.cadence = myCadence ?? 0;
      this.camera.update(0, 0, dt);
    } else if (me) {
      // My lean is eased here once a frame; the riders below reuse it.
      myLean = me.gym ? 0 : this.#leans.update(myId, leanAngle(me.rider.speed ?? 0, me.curvature ?? 0), dt);
      this.camera.update(me.rider.distance, me.rider.lane, dt, myVehicle, { position: me.position, forward: me.forward, lean: myLean, cadence: myCadence ?? 0, power: me.rider.power ?? 0, head: this.worldScene.headOf?.(myId) ?? null });
    }
    if (!this.camera.eye) return;

    // My own head on the road; aboard a vehicle the camera looks as the close one.
    const firstPerson = this.camera instanceof ChaseCamera && this.camera.mode === "pov" && Boolean(me) && !myVehicle;
    const lens = lensFor(this.lens, firstPerson);
    // In my own head, the riders right beside and in front of me stay drawn.
    const nearHide = firstPerson ? FIRST_PERSON_NEAR_HIDE : SCENE.nearCameraHide;
    const fovY = (firstPerson && this.camera.fovY) || SCENE.fovY;
    const preset = resolvePreset(this.timeMode);
    const [ox, oy] = this.viewOffset;
    // With the far landscape as a panorama (the ride lens only: it is baked from the road), the live scene ends at its split.
    const backdrop = this.lens === RIDE_LENS && this.#backdrop ? this.#backdropFor(this.engine.size.height / (2 * Math.tan(fovY / 2))) : null;
    const far = backdrop ? backdrop.split : lens.far;
    const lensProjection = perspective(fovY, width / height, lens.near, far);
    const projection = ox || oy ? multiply(placement([ox, oy, 0]), lensProjection) : lensProjection;
    const view = lookAt(this.camera.eye, this.camera.target, this.camera.up ?? WORLD_UP);
    const viewProjection = multiply(projection, view);

    const tints = { me: hexToRgb(colors.me), human: hexToRgb(colors.human), bot: hexToRgb(colors.bot), remote: hexToRgb(colors.remote ?? colors.human) };
    // The coach wears lemon yellow, whatever the theme.
    const coachTint = hexToRgb(COACH_KIT);
    // Road riders go to the world scene's rider layer, workout riders (at the gym) to its athlete layer.
    const roadRiders = [];
    const athletes = [];
    for (const { rider, position, forward, curvature, gym } of placed.filter((p) => !p.rider.vehicle)) {
      const fromCamera = Math.hypot(position[0] - this.camera.eye[0], position[2] - this.camera.eye[2]);
      // Far riders are invisible anyway; riders right at the camera would block the view.
      if (fromCamera > 600 || (fromCamera < nearHide && rider.id !== myId)) continue;
      const cadence = rider.id === myId ? (myCadence ?? 0) : rider.power > 0 ? 85 : 0;
      const tint = rider.ghost ? SCENE.ghost.tint : rider.id === myId ? tints.me : isRemote(rider) ? tints.remote : rider.is_bot ? botTint(rider, tints) : tints.human;
      if (!gym) {
        const mine = rider.id === myId && !rider.ghost;
        const lean = rider.id === myId && myLean !== null ? myLean : this.#leans.update(rider.id, leanAngle(rider.speed ?? 0, curvature ?? 0), dt);
        roadRiders.push({ id: rider.id, me: rider.id === myId, position, forward, lean, cadence, speed: rider.speed ?? 0, power: rider.power ?? 0, grade: this.#gradeOf(rider), ghost: Boolean(rider.ghost), firstPerson: mine && firstPerson, ...this.#dressed(rider, mine, tint, colourCode) });
        continue;
      }
      athletes.push({
        id: rider.id,
        position: gym.spot.position,
        yaw: gym.spot.yaw,
        ...this.#workoutPose(rider, timeS),
        ...this.#dressed(rider, rider.id === myId, tint, colourCode),
        figure: this.biome.workoutFigure ?? "rider",
        bike: this.#rackBike(gym.gym, gym.slot),
      });
    }

    // Seated riders are drawn through their vehicle, once per vehicle, by the world scene's rider layer.
    const vehicles = [];
    this.#leans.forget(new Set(roadRiders.map((r) => r.id)));
    for (const vehicle of placedVehicles(placed)) {
      const { position, forward } = vehicle.at;
      const fromCamera = Math.hypot(position[0] - this.camera.eye[0], position[2] - this.camera.eye[2]);
      const mine = vehicle.seats.some((r) => r?.id === myId);
      if (fromCamera > 600 || (fromCamera < SCENE.nearCameraHide && !mine)) continue;
      const layout = layoutOf(vehicle.kind, vehicle.seats.length);
      if (!layout) continue;
      const seats = vehicle.seats.map((rider) => {
        if (!rider) return null;
        const tint = rider.id === myId ? tints.me : isRemote(rider) ? tints.remote : rider.is_bot ? botTint(rider, tints) : tints.human;
        const { look, lookKey, tint: jersey } = this.#dressed(rider, rider.id === myId, tint, colourCode);
        return { id: rider.id, me: rider.id === myId, cadence: rider.id === myId ? (myCadence ?? seatCadence(rider)) : seatCadence(rider), tint: jersey, look, lookKey };
      });
      vehicles.push({ id: vehicle.id, kind: vehicle.kind, layout, position, forward, speed: vehicle.at.rider.speed ?? 0, seats });
    }

    // The spin studio's riders sit on their bikes in the building, with the coach on every open floor: ordinary riders of the layer.
    let studio;
    if (this.#studio) {
      for (const { rider, position, forward } of [...this.#studio.riders(riders), ...this.#studio.coaches()]) {
        const fromCamera = Math.hypot(position[0] - this.camera.eye[0], position[2] - this.camera.eye[2]);
        const mine = rider.id === myId;
        if (fromCamera > 600 || (fromCamera < STUDIO_NEAR_HIDE && !mine && !isCoach(rider.id))) continue;
        const tint = isCoach(rider.id) ? coachTint : isRemote(rider) ? tints.remote : rider.is_bot ? botTint(rider, tints) : tints.human;
        roadRiders.push({
          id: rider.id,
          lookId: rider.lookId,
          me: mine,
          position,
          forward,
          cadence: rider.cadence ?? (rider.power > 0 ? 85 : 0),
          speed: rider.speed ?? 0,
          grade: 0,
          ghost: false,
          ...this.#dressed(rider, mine, tint, colourCode || isCoach(rider.id), rider.lookId),
          // In my own point of view the camera sits in my head: the body is left out, the bike stays.
          hideBody: mine && this.camera.mode === "pov",
        });
      }
      studio = { floors: this.#studio.floors, open: this.#studio.open };
    }

    const eye = this.camera.eye;
    const forward = normalize(sub(this.camera.target, eye));
    // More riders online, more of the crowd out; the ones near a rider cheer it on.
    const share = crowdShare(riders.filter((r) => !r.is_bot && !r.ghost).length);
    const fans = placed.filter((p) => !p.gym && Math.hypot(p.position[0] - eye[0], p.position[2] - eye[2]) < SCENE.spectatorDistance + CROWD.reachM).map((p) => p.position);
    const crowd = [];
    this.crowd.people.forEach((p, index) => {
      const d = Math.hypot(p.position[0] - eye[0], p.position[2] - eye[2]);
      if (d >= SCENE.spectatorDistance || d <= SCENE.nearCameraHide || (p.rank ?? 0) >= share) return;
      const { yaw, lift, pose } = cheer(p, fans, timeS);
      crowd.push({ index, yaw, lift, pose, flagSwing: Math.sin(timeS * 2.6 + p.phase) * 0.5 });
    });

    const lemons = me && !me.gym ? this.#lemonFrames(me.rider, timeS) : [];
    if (this.#goalPlan.length) this.goalBoards = me && !me.gym ? this.#goalFrames(me.rider) : [];

    // The Three.js scene into the engine's target (ground, sea, sky, riders, features), then the post chain presents it.
    const env = this.#environmentFor(preset, lens.haze, utcSeconds);
    this.#aim(this.worldCamera, view, projection, lens, width / height, far);
    // The shaders are compiled for the frame's shadows: a view from the menu's drone had them off.
    this.worldScene.setShadows?.(shadows && lens.shadows);
    if (this.#warm()) return;
    this.#drawn = true;
    this.engine.beginFrame(env);
    const timings = this.timings;
    this.worldScene.update({ timings, dt, t: timeS, utcSeconds, camera: this.worldCamera, focus: me ? me.position : this.camera.target, heading: groundHeading(me ? me.forward : forward), shadows: shadows && lens.shadows, riders: roadRiders, athletes, vehicles, crowd, lemons, goalBoards: this.goalBoards, studio, statueGlow: this.#glow.gym ? { gym: this.#glow.gym, index: this.#glow.index } : null });
    this.worldScene.stepBake?.(BAKE.frameMs);
    if (this.worldScene.shadowsDue?.()) this.engine.refreshShadows?.();
    if (this.#backdrop?.backdrop) this.#backdrop.backdrop.object.visible = Boolean(backdrop);
    if (backdrop) {
      this.#backdropEye.setFromMatrixPosition(this.worldCamera.matrixWorld);
      const keep = () => backdrop.update(this.worldScene.scene, this.#backdropEye, dt, lens.far);
      if (timings) timings.time("panorama", keep);
      else keep();
    }
    if (timings) timings.time("draw", () => this.engine.renderScene(this.worldScene.scene, this.worldCamera));
    else this.engine.renderScene(this.worldScene.scene, this.worldCamera);

    // The workout's side view: my rider alone (the next spots would stand in the way), into the inset's box.
    if (me?.gym && this.sideView) {
      const box = this.sideView.getBoundingClientRect();
      const canvasBox = this.canvas.getBoundingClientRect?.() ?? { left: 0, top: 0, width, height };
      const rect = insetViewport(box, canvasBox, ratio);
      if (rect) {
        // Ease towards where the body is, so a flow glides instead of jerking the picture.
        const ahead = this.worldScene.athleteAhead(myId);
        this.#sideAhead = this.#sideAhead === null ? ahead : this.#sideAhead + (ahead - this.#sideAhead) * Math.min(1, dt / SIDE_CAMERA.followS);
        const side = sideCameraPose(me.gym.spot, this.#sideAhead);
        const sideProjection = perspective(SIDE_CAMERA.fovY, rect.width / rect.height, lens.near, lens.far);
        const sideView = lookAt(side.eye, side.target);
        this.sideCamera ??= new THREE.PerspectiveCamera();
        this.#aim(this.sideCamera, sideView, sideProjection, lens, rect.width / rect.height);
        // My rider alone: the next spots would stand in the way.
        this.worldScene.isolateAthlete(myId);
        if (backdrop) backdrop.object.visible = false;
        this.engine.renderScene(this.worldScene.scene, this.sideCamera, rect);
        if (backdrop) backdrop.object.visible = true;
        this.worldScene.isolateAthlete(null);
      }
    }

    const labels = () => {
      this.#updateLabels(placed, myId, viewProjection, width, height, this.worldScene.seatHeads(), timeS);
      this.#updateGaps(firstPerson ? me : null, placed, viewProjection, width, height);
    };
    if (timings) timings.time("labels", labels);
    else labels();
    for (const id of this.#clips.keys()) if (!gymSpots.has(id)) this.#clips.delete(id);
    this.frameStats = this.engine.frameStats?.() ?? null;
    const present = () => this.engine.present(this.worldCamera, env, { ride: this.camera instanceof ChaseCamera, height: me ? this.worldCamera.position.y - me.position[1] : 0 });
    if (timings) {
      timings.time("post", present);
      timings.time("preload", () => this.#preload());
    } else {
      present();
      this.#preload();
    }
  }

  /**
   * Sends the next few of the world's objects to the GPU, nearest first, so one coming into view is drawn without
   * uploading its buffers in that frame (see `preload.js`). The queue is filled when the world is shown and again
   * when a rebuilt one (a level or season) is swapped in.
   */
  #preload() {
    if (typeof this.engine.preupload !== "function") return;
    const rebuilding = this.worldScene.rebuilding?.() ?? false;
    if (!this.#uploadsFilled || (this.#wasRebuilding && !rebuilding)) {
      const { scene } = this.worldScene;
      this.#uploads.reset(uploadCandidates(scene));
      this.#uploadLights = [];
      scene.traverse((object) => object.isLight && this.#uploadLights.push(object));
      this.#uploadsFilled = true;
    }
    this.#wasRebuilding = rebuilding;
    const { x, y, z } = this.worldCamera.position;
    const { scene } = this.worldScene;
    // Objects a layer has removed since (a rider that rode off, a rebuilt chunk) are skipped.
    const inScene = (object) => {
      let node = object;
      while (node.parent) node = node.parent;
      return node === scene;
    };
    // What a layer just made ahead (a rider about to turn full) goes first, then the nearest of the world.
    const fresh = [];
    for (const root of this.worldScene.takeFresh?.() ?? []) root.traverse((object) => (object.isMesh || object.isPoints || object.isLine) && fresh.push(object));
    const batch = [...fresh, ...this.#uploads.next([x, y, z]).map((c) => c.object)].filter(inScene);
    if (batch.length) this.engine.preupload(scene, this.worldCamera, batch, this.#uploadLights);
  }

  /**
   * Starts compiling the world's shaders ahead when its level, season or world is new, and says whether the view
   * waits for them (it then draws nothing: the previous picture stays on the canvas and the page keeps running,
   * where drawing would have stalled on each new shader in turn). An engine that cannot compile ahead never waits.
   */
  #warm() {
    if (this.#needsWarm && this.#bakeFirst()) return true;
    if (this.#needsWarm) this.#needsWarm = false;
    else return Boolean(this.#warming);
    if (typeof this.engine.warm === "function") {
      const warming = this.worldScene
        .prepare((scene) => this.engine.warm(scene, this.worldCamera))
        // Not compiled ahead is not broken: the frames compile what they need, as without warming.
        .catch((error) => console.warn("shader warm-up failed", error)) // i18n-ok: a log line
        .then(() => {
          // A newer warm-up (another level meanwhile) keeps the view waiting.
          if (this.#warming === warming) this.#warming = null;
        });
      this.#warming = warming;
    }
    return Boolean(this.#warming);
  }

  /**
   * Whether the first world still waits for its impostor atlas, baking it meanwhile with a loading-screen budget: the
   * world then shows with its far trees from the start, not with 3D ones swapped for pictures a few seconds in. A
   * device too slow for it shows the world after `BAKE.firstWaitMs`; the bake then goes on within the frames.
   */
  #bakeFirst() {
    if (this.#bakeWaitOver) return false;
    if (!this.worldScene.baking?.()) {
      this.#bakeWaitOver = true;
      return false;
    }
    this.#bakeWaitSince ??= this.now();
    const waiting = this.now() - this.#bakeWaitSince <= BAKE.firstWaitMs && this.worldScene.stepBake(BAKE.firstMs, { immediate: true });
    // Only the first world waits: a later level or season bakes within the frames (it is warmed again, see setQuality).
    if (!waiting) this.#bakeWaitOver = true;
    return waiting;
  }

  /** The grade in percent under a rider on a route (0 on a road of the network or on an unknown route). */
  #gradeOf(rider) {
    if (rider.route === null) return 0;
    const route = !rider.route || rider.route === this.route.id ? this.route : this.routes?.get(rider.route);
    return route ? route.gradeAt(rider.distance) : 0;
  }

  /**
   * Points a Three.js camera where the view's matrices look, through the lens' near plane and `far` (the lens' own,
   * or the panorama's split). `userData.worldFar` keeps the lens' far plane: how far the sea and the haze reach.
   */
  #aim(camera, view, projection, lens, aspect, far = lens.far) {
    cameraFromMatrices(camera, view, projection);
    camera.near = lens.near;
    camera.far = far;
    camera.userData.worldFar = lens.far;
    camera.aspect = aspect;
  }

  /** Takes up `settings.backdrop` (the panorama is made on the next ride frame) or drops the panorama. */
  #placeBackdrop(settings) {
    const wanted = settings.backdrop;
    if (this.#backdrop?.settings === wanted) return;
    this.#backdrop?.backdrop?.dispose();
    this.#backdrop = wanted && this.engine.renderer ? { settings: wanted, backdrop: null, focal: 0 } : null;
  }

  /** The panorama for a screen drawing `focal` pixels a radian: made again when that changed by a quarter (a turned device). */
  #backdropFor(focal) {
    const held = this.#backdrop;
    if (!held) return null;
    if (held.backdrop && Math.abs(focal / held.focal - 1) < 0.25) return held.backdrop;
    held.backdrop?.dispose();
    held.backdrop = createFarBackdrop({ renderer: this.engine.renderer, focal, ...held.settings });
    held.focal = focal;
    this.worldScene.scene.add(held.backdrop.object);
    return held.backdrop;
  }

  /** The lemons not yet collected near my rider on my route for the scene: `{position, yaw}`, spinning slowly, bobbing at handlebar height. */
  #lemonFrames(me, timeS) {
    if (!this.lemons.length || (me.route && me.route !== this.route.id)) return [];
    const { behind, ahead } = SCENE.lemonReach;
    const frames = [];
    for (const lemon of this.lemons) {
      if (lemon.collected) continue;
      const gap = this.route.signedGap(me.distance, lemon.distance);
      if (gap < -behind || gap > ahead) continue;
      const { position } = riderPosition(this.route, lemon.distance, lemon.lane);
      const bob = Math.sin(timeS * 2.2 + lemon.distance) * 0.1;
      frames.push({ position: [position[0], position[1] + 1.25 + bob, position[2]], yaw: timeS * 1.6 + lemon.distance });
    }
    return frames;
  }

  /**
   * `seatHeads`: the point over each seated rider's head (riders in vehicles are labelled over their seat).
   * A rider out of sight (behind a house or a hill) gets no label once it has been hidden a moment.
   */
  #updateLabels(placed, myId, viewProjection, width, height, seatHeads, timeS) {
    const eye = this.camera.eye;
    const candidates = [];
    const ids = new Set();
    for (const { rider, position } of placed) {
      if (rider.id === myId) continue;
      const distance = Math.hypot(...position.map((v, i) => v - eye[i]));
      if (distance > SCENE.labelDistance) continue;
      ids.add(rider.id);
      const head = seatHeads.get(rider.id) ?? [position[0], position[1] + RIDER_GEOMETRY.headHeight + 0.55, position[2]];
      if (!this.#labelVisibility.update(rider.id, labelInSight(eye, head, this.sight), timeS)) continue;
      const screen = projectToScreen(viewProjection, head, width, height);
      if (screen) candidates.push({ rider, distance, screen });
    }
    this.#labelVisibility.keep(ids);
    const shown = visibleLabels(candidates, myId);
    for (const { rider, distance, screen } of shown) {
      const label = this.#label(rider, myId);
      const look = labelLook(distance, SCENE.labelDistance);
      label.style.transform = `translate(${screen.x.toFixed(1)}px, ${screen.y.toFixed(1)}px) translate(-50%, -100%) scale(${look.scale.toFixed(3)})`;
      label.style.opacity = look.opacity.toFixed(2);
      label.style.zIndex = String(1000 - Math.round(distance));
    }
    const shownIds = new Set(shown.map((c) => c.rider.id));
    for (const [id, element] of this.#labels) {
      element.hidden = !shownIds.has(id);
      if (!placed.some((p) => p.rider.id === id)) {
        element.remove();
        this.#labels.delete(id);
      }
    }
  }

  /**
   * First person: the wheel gap on the back of each rider just ahead of `me` (my placed rider; null takes them all
   * down). A tag goes where its rider is behind the camera or off the screen.
   */
  #updateGaps(me, placed, viewProjection, width, height) {
    if (!me && this.#gapTags.size === 0) return;
    const riders = this.#gapRiders;
    const byId = this.#gapPlaced;
    riders.length = 0;
    byId.clear();
    if (me) {
      for (const p of placed) {
        if (p.gym) continue;
        riders.push(p.rider);
        byId.set(p.rider.id, p);
      }
      wheelGaps(this.route, me.rider, riders, this.#gaps);
    } else this.#gaps.length = 0;
    const used = new Set();
    for (const { rider, gapM } of this.#gaps) {
      const { position, forward } = byId.get(rider.id);
      const back = [position[0] - forward[0] * 0.35, position[1] + 1.05, position[2] - forward[2] * 0.35];
      const screen = projectToScreen(viewProjection, back, width, height);
      if (!screen) continue;
      let tag = this.#gapTags.get(rider.id);
      if (!tag) {
        tag = document.createElement("div");
        tag.className = "gap3d";
        this.labelLayer.append(tag);
        this.#gapTags.set(rider.id, tag);
      }
      const text = formatWheelGap(gapM);
      if (tag.textContent !== text) tag.textContent = text;
      const look = labelLook(Math.hypot(back[0] - this.camera.eye[0], back[1] - this.camera.eye[1], back[2] - this.camera.eye[2]), WHEEL_GAP.maxM + 5);
      tag.style.transform = `translate(${screen.x.toFixed(1)}px, ${screen.y.toFixed(1)}px) translate(-50%, -50%) scale(${look.scale.toFixed(3)})`;
      used.add(rider.id);
    }
    for (const [id, tag] of this.#gapTags) {
      if (used.has(id)) continue;
      tag.remove();
      this.#gapTags.delete(id);
    }
  }

  #label(rider, myId) {
    let element = this.#labels.get(rider.id);
    if (!element) {
      element = riderLabelElement(rider, myId);
      this.labelLayer.append(element);
      this.#labels.set(rider.id, element);
    }
    // A paddler's device can arrive a snapshot after the rider.
    if (rider.device === "paddle" && !element.querySelector(".badge-paddle")) {
      const badge = document.createElement("span");
      badge.className = "badge badge-paddle";
      badge.textContent = "📱";
      element.append(badge);
    }
    return element;
  }

  dispose() {
    this.#labels.forEach((element) => element.remove());
    this.#labels.clear();
    this.#gapTags.forEach((tag) => tag.remove());
    this.#gapTags.clear();
    // The world scene is this view's; the engine stays for the next view on the canvas.
    this.#backdrop?.backdrop?.dispose();
    this.#backdrop = null;
    this.worldScene.dispose();
    this.tracker.disposeAll();
  }
}
