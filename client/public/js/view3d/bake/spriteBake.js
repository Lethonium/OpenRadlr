/**
 * Renders the real 3D assets once into canvases, the sprites the 2D views draw: the second output of the
 * shared bake core (`bakeCore.js`; the first is the impostor atlas), lit as the world lights them. The camera is orthographic: from the right of the road and slightly above for the
 * side view (no ground shadow, it reads as a slab edge-on), straight down for the top view (world x to
 * the right, z down, with the asset's real shadow on a catcher ground, so the map draws it unrotated).
 * `createRenderer` and `createCanvas` are injected so tests run without WebGL.
 */
import * as THREE from "../../three.js";
import { qualitySettings } from "../quality.js";
import { createWorldScene } from "../scene/worldScene.js";
import { createTracker } from "../scene/tracker.js";
import { environmentAt, resolvePreset } from "../../world/daylight.js";
import { BakeUnavailable, createBakeCore } from "./bakeCore.js";

/** The longest side of a baked frame, in pixels. */
const MAX_PIXELS = 512;
/** Side view: how far above the road it looks (rad); from the right of the road (+z). */
const SIDE_PITCH = 0.16;
const SIDE_DIRECTION = Object.freeze([0, Math.sin(SIDE_PITCH), Math.cos(SIDE_PITCH)]);
const TOP_DIRECTION = Object.freeze([0, 1, 0]);
/** The shadow catcher's side as a multiple of the asset's reach, its darkness, the sun's shadow box as a multiple of it. */
const CATCHER_REACH = 2.6;
const CATCHER_OPACITY = 0.32;
const SHADOW_BOX_REACH = 1.5;
/**
 * The world's look at High, with a 1024 shadow map: High's 4096 one is 128 MB of GPU memory (its texture and depth
 * buffer) for sprites of at most `MAX_PIXELS`, which a 1024 map still covers more finely than their pixels.
 */
const BAKE_SETTINGS = Object.freeze({ ...qualitySettings("high"), shadowMapSize: 1024 });

/** The baker could not start or go on (no WebGL2, context lost): the shared core's error, by the name the 2D views know. */
export const SpriteBakerUnavailable = BakeUnavailable;

const defaultCanvas = () => document.createElement("canvas");

function defaultRenderer(canvas) {
  return new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
}

/** Whether this device can start a baker: a WebGL2 context can be made. Cheap: no scene is built, and the context is released. */
export function webgl2Available(createCanvas = defaultCanvas) {
  try {
    const gl = createCanvas().getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

/**
 * @param {{season: string, createRenderer?: (canvas: object) => object, createCanvas?: () => object}} options
 * @returns {{start: (job: import("./catalog.js").SpriteJob) => {step: () => object | null, cancel: () => void}, bake: (job: import("./catalog.js").SpriteJob) => {frames: object[], ox: number, oy: number, ppm: number, bytes: number}, lost: () => boolean, liveResources: () => number, dispose: () => void}}
 */
export function createSpriteBaker({ season, createRenderer = defaultRenderer, createCanvas = defaultCanvas }) {
  const canvas = createCanvas();
  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch (error) {
    throw new SpriteBakerUnavailable(error);
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const tracker = createTracker();
  const world = createWorldScene({ season }, { settings: BAKE_SETTINGS, track: tracker.track });
  for (const child of world.scene.children) if (["sky", "clouds", "weather"].includes(child.name)) child.visible = false;
  const fog = world.scene.fog; // the world's environment sets its colour; sprites are drawn without it
  world.scene.fog = null;
  const catcher = new THREE.Mesh(tracker.track(new THREE.PlaneGeometry(1, 1)), tracker.track(new THREE.ShadowMaterial({ opacity: CATCHER_OPACITY })));
  catcher.name = "shadowCatcher";
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  world.scene.add(catcher);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  const core = createBakeCore({ season, track: tracker.track, uniforms: world.uniforms });

  let lit = null;
  /**
   * Lights the scene; only changes when the job's time differs from the last one. A night sprite is lit as by day
   * with the night's lamps on (windows glow, the moon is not blue): the map and side view darken it with the
   * shared night tint, as they do the ground, so the two do not stack.
   */
  function light(night) {
    if (lit === night) return;
    lit = night;
    const day = environmentAt(resolvePreset("day"), season);
    const environment = night ? { ...day, night: 1, moon: day.sun } : day;
    world.scene.fog = fog;
    world.setEnvironment(environment);
    world.scene.fog = null;
    renderer.toneMappingExposure = environment.exposure;
  }

  /** The context is gone (the browser took it back): what it renders now is empty, so nothing more is baked. */
  let contextLost = false;
  canvas.addEventListener?.("webglcontextlost", (event) => {
    event.preventDefault?.();
    contextLost = true;
  });
  const isLost = () => contextLost || Boolean(renderer.getContext?.()?.isContextLost?.());
  const checkContext = () => {
    if (isLost()) {
      contextLost = true;
      throw new SpriteBakerUnavailable(new Error("WebGL context lost"));
    }
  };

  /**
   * Starts baking `job`, one step at a time: the first step builds the asset and frames it, each further step
   * renders one frame, the last returns the sprite (null before), so a 12-frame rider can wait between frames.
   * One job at a time: start the next once this one is done or cancelled. A failing step throws (and frees the
   * asset); a lost context throws SpriteBakerUnavailable.
   */
  function start(job) {
    checkContext();
    let asset = null;
    let shot = null;
    const frames = [];
    const free = () => {
      if (!asset) return;
      asset.dispose();
      asset = null;
    };
    function setUp() {
      light(job.night);
      asset = core.stage(job.id, job.options, { yaw: job.yaw });
      const { object, size, center } = asset;
      world.scene.add(object);
      object.traverse((child) => {
        if (child.isMesh) child.castShadow = true;
      });
      const reach = Math.max(size.x, size.y, size.z);
      catcher.scale.setScalar(reach * CATCHER_REACH);
      catcher.visible = job.view === "top";
      const top = job.view === "top";
      const pad = top ? Math.min(size.y * 0.9, reach * 0.3) : size.y * 0.05;
      const { left: x0, right: x1, top: y1, bottom: y0 } = core.frame(camera, asset, top ? TOP_DIRECTION : SIDE_DIRECTION, { pad });
      let scale = job.ppm;
      const longest = Math.max((x1 - x0) * scale, (y1 - y0) * scale);
      if (longest > MAX_PIXELS) scale *= MAX_PIXELS / longest;
      const width = Math.max(2, Math.ceil((x1 - x0) * scale));
      const height = Math.max(2, Math.ceil((y1 - y0) * scale));
      renderer.setSize(width, height, false);
      const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
      shot = { width, height, scale, center, reach, ox: (origin.x - x0) * scale, oy: (y1 - origin.y) * scale };
    }
    function renderFrame(f) {
      if (f > 0) asset.update?.(job.dt, f * job.dt);
      world.update({ dt: 0, t: 0, camera, focus: shot.center.toArray(), shadowHalf: shot.reach * SHADOW_BOX_REACH });
      renderer.render(world.scene, camera);
      checkContext();
      const copy = createCanvas();
      copy.width = shot.width;
      copy.height = shot.height;
      copy.getContext("2d").drawImage(canvas, 0, 0);
      frames.push(copy);
    }
    return {
      step() {
        try {
          checkContext();
          if (!shot) {
            setUp();
            return null;
          }
          renderFrame(frames.length);
          if (frames.length < job.frames) return null;
          free();
          const { width, height, scale, ox, oy } = shot;
          return { frames, ox, oy, ppm: scale, bytes: width * height * 4 * frames.length };
        } catch (error) {
          free();
          throw error;
        }
      },
      cancel: free,
    };
  }

  return {
    start,
    /** Renders one job in one go. A failing job throws (the caller skips and logs it); the asset is disposed either way. */
    bake(job) {
      const task = start(job);
      for (;;) {
        const sprite = task.step();
        if (sprite) return sprite;
      }
    },
    /** Whether the WebGL context was lost: the views then fall back to the old map. */
    lost: isLost,
    /** Tracked Three.js resources not disposed yet: unchanged by a bake, 0 after `dispose`. */
    liveResources: () => tracker.live(),
    dispose() {
      world.dispose();
      tracker.disposeAll();
      renderer.dispose();
      // A disposed renderer keeps its WebGL context until the garbage collector runs; browsers allow only a few.
      renderer.forceContextLoss?.();
    },
  };
}
