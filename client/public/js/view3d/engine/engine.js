/**
 * One engine per canvas. It owns the `WebGLRenderer`, the scene target the
 * scene draws into, and the post chain that
 * presents it. Views on the same canvas (menu, ride, studio, gym) share it;
 * a view never disposes it.
 */
import * as THREE from "../../three.js";
import { qualitySettings } from "../quality.js";
import { installCanvasGrade, toneMappingFor } from "./canvasGrade.js";

installCanvasGrade();
import { createPost } from "./post.js";

const engines = new WeakMap();

/** Whether the renderer checks each shader for errors (`?shaders`, for shader work); see the constructor. */
const SHADER_CHECKS = /[?&]shaders(?:[=&]|$)/.test(globalThis.location?.search ?? "");

/** Shaders put to first use per frame after a warm-up (each first use asks the driver and waits for its answer). */
const FIRST_USES_PER_FRAME = 3;

/** The layer `preupload` puts its objects and the lights on for its one render (no other object is on it). */
const UPLOAD_LAYER = 31;

/** How long `warm` waits for the driver at most (ms): a stuck compile must not stop the drawing for good. */
const WARM_TIMEOUT_MS = 8000;

/** A full-screen quad's shape and lens, to compile the post chain's materials as its passes draw them. */
const QUAD = new THREE.PlaneGeometry(2, 2);
const QUAD_CAMERA = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
/** A scene of quads with `materials`, only for compiling them. */
const quads = (materials) => {
  const scene = new THREE.Scene();
  for (const material of materials) scene.add(new THREE.Mesh(QUAD, material));
  return scene;
};

/** The side a material's shadow is drawn with, as Three's shadow pass picks it. */
const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

/**
 * Stand-ins for what the sun's shadow pass draws of `root`: per caster, its own depth material or one like the
 * pass's (packed depth), set up from its material as the pass does (`asShadowPass`), on a mesh of its kind. Three reuses a
 * compiled shader by its key, so compiling these readies the pass's own (it compiles them itself on its first frame,
 * outside its compile). Skinned and morphed casters are left to that first frame.
 */
/** What Three's shadow pass copies from a caster's material onto its depth material (its own one too) before drawing. */
function asShadowPass(depth, material) {
  depth.visible = material.visible;
  depth.wireframe = material.wireframe;
  depth.side = material.shadowSide ?? SHADOW_SIDE[material.side];
  depth.alphaMap = material.alphaMap;
  depth.alphaTest = material.alphaTest;
  depth.map = material.map;
  depth.clipShadows = material.clipShadows;
  depth.clippingPlanes = material.clippingPlanes;
  depth.clipIntersection = material.clipIntersection;
  depth.displacementMap = material.displacementMap;
  depth.displacementScale = material.displacementScale;
  depth.displacementBias = material.displacementBias;
}

function shadowStandIns(root) {
  const scene = new THREE.Scene();
  const depthFor = new Map();
  const seen = new Set();
  root.traverse((object) => {
    if (!object.isMesh || !object.castShadow || object.isSkinnedMesh || object.morphTargetInfluences) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      let depth = object.customDepthMaterial;
      if (!depth) {
        if (!depthFor.has(material)) depthFor.set(material, new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
        depth = depthFor.get(material);
      }
      asShadowPass(depth, material);
      const kind = `${depth.uuid}|${object.isInstancedMesh ? (object.instanceColor ? "ic" : "i") : "m"}`;
      if (seen.has(kind)) continue;
      seen.add(kind);
      const standIn = object.isInstancedMesh ? new THREE.InstancedMesh(object.geometry, depth, 1) : new THREE.Mesh(object.geometry, depth);
      if (object.isInstancedMesh && object.instanceColor) standIn.instanceColor = object.instanceColor;
      scene.add(standIn);
    }
  });
  return scene;
}

const defaultRenderer = (canvas, { antialias = false } = {}) => new THREE.WebGLRenderer({ canvas, antialias, powerPreference: "high-performance" });

/** Three's shadow filter for a level: soft PCF, or plain PCF (fewer lookups per pixel). */
const shadowMapType = (settings) => (settings.shadowType === "pcf" ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap);

/**
 * The scene target: half-float HDR with a depth texture the post chain reads, stored as 32-bit floats: an Adreno 540
 * reads the default 24-bit depth so coarsely that the occlusion drew stripes and checkers on flat ground.
 */
export function sceneTarget(width, height, samples) {
  const depthTexture = new THREE.DepthTexture(width, height, THREE.FloatType);
  return new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples, depthTexture });
}

export class Engine {
  /** null: shadow maps as the level says; true/false: drawn this frame or not (a cinematic recording). */
  shadowHold = null;
  #createPost;
  #setTimeout;
  #onDispose;
  #post = null;
  #disposed = false;
  /** The camera of `preupload`: sees only the layer its objects are put on for it. */
  #uploadCamera = null;
  /** Frames begun, for drawing the shadow map every few frames. */
  #frames = 0;
  /** Compiled shaders not yet put to first use, a few per frame (see `warm`). */
  #unused = [];

  /**
   * @param {HTMLCanvasElement | null} canvas
   * @param {{createRenderer?: (canvas: HTMLCanvasElement | null) => object,
   *   createPost?: typeof createPost, settings?: import("../quality.js").QualitySettings, setTimeout?: typeof globalThis.setTimeout,
   *   checkShaderErrors?: boolean, antialias?: boolean}} [deps] `settings` the level the target and chain are first built at;
   *   `antialias` the canvas's own MSAA (see `canvasAntialias`), fixed for the context's life;
   *   `checkShaderErrors` asks the driver about every new shader on its first use (each answer stalls the frame); off
   *   unless the page's address has `?shaders` (an invalid shader is still reported by the browser)
   * @param {() => void} [onDispose]
   */
  constructor(canvas, { createRenderer = defaultRenderer, createPost: makePost = createPost, settings = qualitySettings("high"), setTimeout = globalThis.setTimeout, checkShaderErrors = SHADER_CHECKS, antialias = false } = {}, onDispose = () => {}) {
    this.canvas = canvas;
    this.#createPost = makePost;
    // Called as a plain function: a browser's own `setTimeout` throws when called as a method of something else.
    this.#setTimeout = (fn, ms) => setTimeout(fn, ms);
    this.#onDispose = onDispose;
    this.renderer = createRenderer(canvas, { antialias });
    if (this.renderer.debug) this.renderer.debug.checkShaderErrors = checkShaderErrors;
    this.renderer.autoClear = false;
    // A frame is several render calls: `info` counts from `beginFrame` on, so `frameStats` sees the whole frame.
    if (this.renderer.info) this.renderer.info.autoReset = false;
    // The world's sun casts soft shadows; a level without a shadow map just leaves `castShadow` off.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = shadowMapType(settings);
    // Every frame tone maps with ACES (Low on the canvas in `beginFrame`, with its grade: canvasGrade.js; the others in
    // the chain's last pass). Set from the start: Low's shaders bake it in, and ones warmed before the first frame would
    // otherwise be compiled again.
    this.renderer.toneMapping = toneMappingFor(settings);
    // Sizes are CSS pixels; the ratio scales the drawing buffer.
    this.renderer.setPixelRatio(1);
    this.settings = settings;
    /** The scene's size in device pixels as drawn: the canvas's, times the resolution scale. */
    this.size = { width: Math.max(1, canvas?.width ?? 1), height: Math.max(1, canvas?.height ?? 1) };
    /** How often the scene's drawing size changed (the frame rate readout puts hitches down to it). */
    this.resizes = 0;
    /** The canvas's drawing buffer in device pixels. */
    this.canvasSize = { ...this.size };
    this.target = null;
    this.#configureTarget();
    this.clearColor = new THREE.Color(0, 0, 0);
  }

  /**
   * Sizes the canvas in device pixels, and the scene target and the chain at `scale` of that: the scene is drawn
   * smaller and the chain's last pass stretches it over the canvas. Only the canvas is resized when the window is:
   * a canvas's size change waits for the GPU to finish its queued frames, the targets' does not.
   * @param {number} width CSS pixels
   * @param {number} height CSS pixels
   * @param {number} [pixelRatio]
   * @param {number} [scale] the share of the canvas's resolution the scene is drawn at (dynamic resolution)
   */
  resize(width, height, pixelRatio = 1, scale = 1) {
    const fullWidth = Math.max(1, Math.round(width * pixelRatio));
    const fullHeight = Math.max(1, Math.round(height * pixelRatio));
    const deviceWidth = Math.max(1, Math.round(fullWidth * scale));
    const deviceHeight = Math.max(1, Math.round(fullHeight * scale));
    // Low has no target and draws straight to the canvas: there the canvas itself is drawn smaller (the page stretches it).
    const canvasWidth = this.target ? fullWidth : deviceWidth;
    const canvasHeight = this.target ? fullHeight : deviceHeight;
    if (canvasWidth !== this.canvasSize.width || canvasHeight !== this.canvasSize.height) {
      this.canvasSize = { width: canvasWidth, height: canvasHeight };
      this.renderer.setSize(canvasWidth, canvasHeight, false);
    }
    if (deviceWidth === this.size.width && deviceHeight === this.size.height) return;
    this.resizes += 1;
    this.size = { width: deviceWidth, height: deviceHeight };
    this.target?.setSize(deviceWidth, deviceHeight);
    this.#post?.setSize(deviceWidth, deviceHeight);
  }

  /**
   * Applies a quality level: the target's samples and the chain are rebuilt.
   * @param {import("../quality.js").QualitySettings} settings
   */
  setQuality(settings) {
    if (settings === this.settings) return;
    this.settings = settings;
    this.renderer.shadowMap.type = shadowMapType(settings);
    this.#configureTarget();
  }

  #configureTarget() {
    this.#post?.dispose();
    this.target?.dispose();
    this.#post = null;
    this.target = null;
    // A level drawn straight onto the canvas (Low) has no target and no chain: no grade, no effects.
    if (this.settings.direct) return;
    const { width, height } = this.size;
    this.target = sceneTarget(width, height, this.settings.msaa);
    this.#post = this.#createPost(this.renderer, this.target, this.settings);
  }

  /**
   * Compiles the shaders a scene needs (every material in it, hidden ones too, lit by its lights as they are now)
   * without drawing it. Where the browser compiles in parallel (KHR_parallel_shader_compile) this leaves the main
   * thread free, so the page keeps running instead of freezing on the first frame that would have compiled them.
   * Resolves when they are ready, or after a while in any case.
   * @param {import("../../three.js").Object3D} scene the scene, or new objects about to join `targetScene`
   * @param {import("../../three.js").Camera} camera
   * @param {import("../../three.js").Scene | null} [targetScene] the scene whose lights light `scene`'s objects
   * @returns {Promise<void>}
   */
  warm(scene, camera, targetScene = null) {
    const { renderer } = this;
    if (typeof renderer.compile !== "function") return Promise.resolve();
    // Three picks a shader's tone mapping and output colours by the bound target: bind the one the frames draw into.
    const bound = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    // Drawing to the canvas (Low) bakes the tone mapping into each shader: the frames' one, which no frame may have set yet.
    renderer.toneMapping = toneMappingFor(this.settings);
    const compiles = [this.#compileAhead(scene, camera, targetScene)];
    // The shadow pass draws into its own map (a target, like the scene's) with its own depth shaders.
    // Lit by the scene's lights: their counts are part of every shader's key, the depth shaders' too.
    // No fog: the pass draws without a scene. `compile` reads both while it is called, so they are put back at once.
    if (this.target && this.settings.shadowMapSize > 0) {
      const lights = targetScene ?? scene;
      const fog = lights.fog;
      lights.fog = null;
      compiles.push(this.#compileAhead(shadowStandIns(scene), camera, lights));
      lights.fog = fog;
    }
    // The post chain's shaders too (bloom alone took 0.7 s on its first frame): its passes into targets, its last onto the canvas.
    const post = this.#post?.warmables?.();
    if (post && !targetScene) {
      compiles.push(this.#compileAhead(quads(post.offscreen), QUAD_CAMERA));
      renderer.setRenderTarget(null);
      compiles.push(this.#compileAhead(quads(post.screen), QUAD_CAMERA));
    }
    renderer.setRenderTarget(bound);
    const compiled = Promise.all(compiles);
    const timeout = new Promise((resolve) => this.#setTimeout(resolve, WARM_TIMEOUT_MS));
    return Promise.race([compiled, timeout]).then(() => {
      // Compiled is not used: Three asks each shader for its uniforms on first use, and every answer waits for the
      // driver. Done a few per frame from here, so the frame that first needs them (dusk, say) does not do it all.
      for (const program of renderer.info?.programs ?? []) if (!this.#unused.includes(program)) this.#unused.push(program);
    });
  }

  /**
   * Three's `compileAsync` without its weak spot: compiles `root`'s materials now (in parallel where the browser can)
   * and resolves once their shaders are ready. A material freed meanwhile (a repainted poster) has no shader any more
   * and is not waited for, where Three's own poll throws on it and never resolves.
   */
  #compileAhead(root, camera, targetScene = null) {
    const { renderer } = this;
    const waiting = renderer.compile(root, camera, targetScene);
    return new Promise((resolve) => {
      const check = () => {
        for (const material of waiting) {
          const program = renderer.properties?.get(material)?.currentProgram;
          if (!program || program.isReady()) waiting.delete(material);
        }
        if (waiting.size === 0) resolve();
        else this.#setTimeout(check, 10);
      };
      check();
    });
  }

  /** Binds and clears the frame's destination. Low draws directly to the canvas. */
  beginFrame(env) {
    const { renderer, target } = this;
    // The sun's shadow map is drawn every `shadowEvery` frames (a trial saving: one frame old in between), or, cached
    // (`shadowCache`), only when the scene asks (`refreshShadows`).
    const every = this.settings.shadowEvery ?? 1;
    const cached = Boolean(this.settings.shadowCache);
    renderer.shadowMap.autoUpdate = every <= 1 && !cached && this.shadowHold === null;
    if (every > 1 && !cached) renderer.shadowMap.needsUpdate = this.#frames % every === 0;
    // A cinematic recording draws the shadow maps only when it moves the sun (bench/filmRun.js).
    if (this.shadowHold !== null) renderer.shadowMap.needsUpdate = this.shadowHold;
    this.#frames += 1;
    // A used shader's uniforms are known already: asking again costs nothing.
    if (this.#unused.length) {
      // Only shaders still alive: one freed meanwhile (its material disposed) has nothing left to ask.
      const live = renderer.info?.programs ?? [];
      for (const program of this.#unused.splice(0, FIRST_USES_PER_FRAME)) {
        if (!live.includes(program)) continue;
        program.getUniforms?.();
        program.getAttributes?.();
      }
    }
    renderer.setRenderTarget(target);
    if (!target) {
      renderer.toneMapping = toneMappingFor(this.settings);
      renderer.toneMappingExposure = env?.exposure ?? 1;
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, this.size.width, this.size.height);
    renderer.setClearColor(this.clearColor, 1);
    renderer.clear(true, true, true);
    renderer.info?.reset();
  }

  /** Draws a cached sun shadow map (`settings.shadowCache`, or a cinematic sun point's, `shadowHold`) again in this frame. */
  refreshShadows() {
    if (this.settings.shadowCache || this.shadowHold !== null) this.renderer.shadowMap.needsUpdate = true;
  }

  /** Draw calls and triangles since the last `beginFrame` (the dev `?stats` readout). */
  frameStats() {
    const render = this.renderer.info?.render;
    return { calls: render?.calls ?? 0, triangles: render?.triangles ?? 0 };
  }

  /**
   * Sends `objects` to the GPU without drawing anything (see `preload.js`): the scene is rendered once more into the
   * frame's own destination with a scissor of no size, by a camera that sees only them and `lights` (so their shaders
   * are the variants the frames use). Hidden ones and their hidden parents are shown for it, culling is off and the
   * shadow pass is skipped; everything is put back after.
   * @param {import("../../three.js").Scene} scene
   * @param {import("../../three.js").Camera} camera
   * @param {import("../../three.js").Object3D[]} objects
   * @param {import("../../three.js").Light[]} lights the scene's lights
   */
  preupload(scene, camera, objects, lights) {
    if (objects.length === 0) return;
    const { renderer, target } = this;
    this.#uploadCamera ??= new THREE.PerspectiveCamera();
    const eye = this.#uploadCamera;
    eye.copy(camera, false);
    eye.layers.set(UPLOAD_LAYER);
    const shown = [];
    const culled = [];
    const marked = [];
    for (const object of objects) {
      for (let node = object; node; node = node.parent) {
        if (node.visible) continue;
        node.visible = true;
        shown.push(node);
      }
      if (object.frustumCulled) {
        object.frustumCulled = false;
        culled.push(object);
      }
      if (!object.layers.isEnabled(UPLOAD_LAYER)) {
        object.layers.enable(UPLOAD_LAYER);
        marked.push(object);
      }
    }
    for (const light of lights) {
      if (light.layers.isEnabled(UPLOAD_LAYER)) continue;
      light.layers.enable(UPLOAD_LAYER);
      marked.push(light);
    }
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    try {
      if (target) {
        target.scissor.set(0, 0, 0, 0);
        target.scissorTest = true;
      }
      renderer.setRenderTarget(target);
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 0, 0);
      renderer.render(scene, eye);
    } finally {
      renderer.setScissorTest(false);
      if (target) {
        target.scissor.set(0, 0, this.size.width, this.size.height);
        target.scissorTest = false;
      }
      renderer.shadowMap.autoUpdate = shadows;
      for (const node of shown) node.visible = false;
      for (const object of culled) object.frustumCulled = true;
      for (const object of marked) object.layers.disable(UPLOAD_LAYER);
    }
  }

  /**
   * Renders a scene into the scene target, optionally only inside `rect`
   * (device pixels from the bottom left), which is cleared first.
   * @param {import("../../three.js").Scene} scene
   * @param {import("../../three.js").Camera} camera
   * @param {{x: number, y: number, width: number, height: number}} [rect]
   */
  renderScene(scene, camera, rect) {
    const { renderer, target, size } = this;
    // The target's own viewport and scissor, not the renderer's: a shadow pass inside `render` hands the target back
    // with `setRenderTarget(target)`, which restores these and would draw a rectangle over the whole frame.
    const area = rect ?? { x: 0, y: 0, width: size.width, height: size.height };
    if (target) {
      target.viewport.set(area.x, area.y, area.width, area.height);
      target.scissor.set(area.x, area.y, area.width, area.height);
      target.scissorTest = Boolean(rect);
    }
    renderer.setRenderTarget(target);
    if (rect) {
      renderer.setScissorTest(true);
      renderer.setScissor(rect.x, rect.y, rect.width, rect.height);
      renderer.setViewport(rect.x, rect.y, rect.width, rect.height);
      // The rectangle replaces what was drawn there (a workout's inset over the main view).
      renderer.clear(true, true, true);
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, size.width, size.height);
    }
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    if (target) {
      target.viewport.set(0, 0, size.width, size.height);
      target.scissor.set(0, 0, size.width, size.height);
      target.scissorTest = false;
    }
  }

  /**
   * Runs the post chain to the screen: tone mapping and grade use the environment's exposure.
   * @param {import("../../three.js").PerspectiveCamera} camera
   * @param {{exposure: number}} env
   * @param {{ride?: boolean, height?: number}} [view] `height` is the camera's height above the rider, metres
   */
  present(camera, env, view = {}) {
    const { renderer } = this;
    renderer.toneMapping = toneMappingFor(this.settings);
    renderer.toneMappingExposure = env.exposure;
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, this.canvasSize.width, this.canvasSize.height);
    this.#post?.render(camera, env, view);
  }

  /** Releases the chain, the target and the renderer. Safe to call twice. */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#post?.dispose();
    this.#post = null;
    this.target?.dispose();
    this.renderer.dispose();
    this.#onDispose();
  }
}

/**
 * The engine of a canvas, made on first use.
 * @param {HTMLCanvasElement} canvas
 * @param {ConstructorParameters<typeof Engine>[1]} [deps] only used when the engine is made
 * @returns {Engine}
 */
export function engineFor(canvas, deps) {
  let engine = engines.get(canvas);
  if (!engine) {
    engine = new Engine(canvas, deps, () => engines.delete(canvas));
    engines.set(canvas, engine);
  }
  return engine;
}
