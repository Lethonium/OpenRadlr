/**
 * The far landscape as a panorama (a trial, `?off=panorama` on the bench; ADR 0039): everything beyond `split` metres
 * (far hills, far woods' pictures, far towns and roads, the far sea) is baked into a ring of pictures round the
 * camera and drawn as one backdrop behind the live scene, which the ride lens then clips at the split. The live
 * frame draws far less; the ring is rebaked when the camera has moved `step` metres, one slice a frame, into a
 * second ring that fades in over the first, so no frame carries a whole bake. A jump (a new start) bakes it at once.
 *
 * The ring is `BACKDROP_SLICES` perspective slices round the horizon, each `SLICE.width` wide and `SLICE.height`
 * high (beyond the split, the world only shows near the horizon), side by side in one texture, as sharp as the
 * screen (`ringSize`). Each slice is drawn with multisampling into a small target with depth, then copied into the
 * ring without what lies nearer than the split (by true distance, not the slice's flat near plane): the live scene
 * draws everything nearer (and over a thin strip the panorama keeps before the split, `OVERLAP`, so its soft edge
 * never shows the sky), so nothing shows twice. The lookup aims where the camera's ray meets a sphere of `radius`
 * round the bake point, which keeps the far hills in place as the camera moves away from it. The copy blurs each
 * pixel by its distance (`blurRadius`: sharp at the split, easing in, softest from `BLUR.softest` on), once per bake: the far
 * hills look as the depth of field makes them on the higher levels, at no cost a frame.
 */
import * as THREE from "../../three.js";

/** Slices round the ring, and each one's angles (radians): 45° wide, ±30° about the horizon. */
export const BACKDROP_SLICES = 8;
export const SLICE = Object.freeze({ width: (2 * Math.PI) / BACKDROP_SLICES, height: Math.PI / 3 });
const TAN_X = Math.tan(SLICE.width / 2);
const TAN_Y = Math.tan(SLICE.height / 2);
/**
 * The share of the split from which the panorama keeps what it sees: a strip nearer than the split, which the live
 * scene draws over, so the panorama's soft edge never lets the sky through where the live scene ends.
 */
export const OVERLAP = 0.85;
/** The layers left out of the bake: the sky draws live behind the panorama, and what moves would freeze in it. */
const LEFT_OUT = new Set(["sky", "clouds", "weather", "riders", "athletes", "crowd", "lemons", "highlight", "nightLights", "backdrop"]);

/**
 * Where the panorama baked at `at` is looked up for a camera at `camera` looking along `dir` (unit): the point
 * where the ray meets the sphere of `radius` round `at`, relative to `at` (the shader's `toward`).
 * @param {number[]} dir
 * @param {number[]} camera
 * @param {number[]} at
 * @param {number} radius
 */
export function backdropLook(dir, camera, at, radius) {
  const o = camera.map((value, i) => value - at[i]);
  const b = o[0] * dir[0] + o[1] * dir[1] + o[2] * dir[2];
  const c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - radius * radius;
  const t = -b + Math.sqrt(Math.max(b * b - c, 0));
  return o.map((value, i) => value + t * dir[i]);
}

/** How soft the panorama gets: up to `blur` texels (the level's setting) from `softest` metres on. */
const BLUR = Object.freeze({ softest: 6000 });
/** The copy's taps round a pixel: two rings of six, at half and the full radius. */
const TAPS = Object.freeze(
  [0.5, 1].flatMap((r, ring) => Array.from({ length: 6 }, (_, k) => [r * Math.cos(((k + ring * 0.5) * Math.PI) / 3), r * Math.sin(((k + ring * 0.5) * Math.PI) / 3)])),
);

/**
 * The copy's blur radius (texels) at `away` metres: none at the split or nearer, growing to `texels` at `softest`.
 * It eases in (squared), so the panorama's lower edge stays nearly as sharp as the live scene it meets.
 * @param {number} away
 * @param {{split: number, softest: number, texels: number}} blur
 */
export function blurRadius(away, { split, softest, texels }) {
  const t = Math.min(1, Math.max(0, (away - split) / (softest - split)));
  return texels * t * t;
}

/** Slice `i` looks along this yaw (radians from -z towards +x). */
const sliceYaw = (i) => i * SLICE.width;

/**
 * Where direction `v` (from the bake point) lies in the ring: its slice and the ring texture's uv, or null above or
 * below the band (the shader's `ring`).
 * @param {number[]} v
 * @returns {{slice: number, uv: number[]} | null}
 */
export function sliceLook(v) {
  const yaw = Math.atan2(v[0], -v[2]);
  const slice = (((Math.floor(yaw / SLICE.width + 0.5)) % BACKDROP_SLICES) + BACKDROP_SLICES) % BACKDROP_SLICES;
  const c = sliceYaw(slice);
  const ahead = v[0] * Math.sin(c) - v[2] * Math.cos(c);
  const x = (v[0] * Math.cos(c) + v[2] * Math.sin(c)) / ahead / TAN_X;
  const y = v[1] / ahead / TAN_Y;
  if (Math.abs(y) > 1) return null;
  return { slice, uv: [(slice + (x + 1) / 2) / BACKDROP_SLICES, (y + 1) / 2] };
}

/** A slice's near plane that keeps everything beyond the overlap strip before `split` metres, its corners included. */
export const sliceNear = (split) => ((split * OVERLAP) / Math.hypot(TAN_X, TAN_Y, 1)) * 0.98;

/**
 * The ring texture's size for a screen drawing `focal` pixels a radian (as sharp as the screen), within `maxSize`.
 * @param {number} focal
 * @param {number} maxSize
 */
export function ringSize(focal, maxSize) {
  const sliceWidth = Math.min(Math.round(2 * TAN_X * focal), Math.floor(maxSize / BACKDROP_SLICES));
  return { width: sliceWidth * BACKDROP_SLICES, height: Math.round((sliceWidth * TAN_Y) / TAN_X) };
}

/**
 * What the panorama does this frame.
 * @param {{shownAt: number[]|null, pending: {at: number[], next: number}|null, fade: {mix: number}|null}} state
 * @param {number[]} eye the camera
 * @param {number} dt seconds since the last frame
 * @param {{step: number, jump: number, fadeS: number}} plan
 * @returns {{action: "bakeAll"} | {action: "none"} | {action: "start", at: number[]} | {action: "bakeSlice", slice: number, last: boolean} | {action: "fade", mix: number} | {action: "swap"}}
 */
export function nextBackdropStep(state, eye, dt, plan) {
  const away = state.shownAt ? Math.hypot(eye[0] - state.shownAt[0], eye[1] - state.shownAt[1], eye[2] - state.shownAt[2]) : Infinity;
  if (away > plan.jump) return { action: "bakeAll" };
  if (state.fade) {
    const mix = state.fade.mix + dt / plan.fadeS;
    return mix >= 1 ? { action: "swap" } : { action: "fade", mix };
  }
  if (state.pending) return { action: "bakeSlice", slice: state.pending.next, last: state.pending.next === BACKDROP_SLICES - 1 };
  if (away > plan.step) return { action: "start", at: [...eye] };
  return { action: "none" };
}

const DISPLAY_VERTEX = "varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }"; // i18n-ok

const DISPLAY_FRAGMENT = `uniform sampler2D uShown, uNext; uniform vec3 uCam, uShownAt, uNextAt; uniform float uMix, uRadius; varying vec3 vD;
  const float SLICES = ${BACKDROP_SLICES.toFixed(1)}; const float WIDTH = ${SLICE.width.toFixed(8)};
  const float TAN_X = ${TAN_X.toFixed(8)}; const float TAN_Y = ${TAN_Y.toFixed(8)};
  vec3 toward(vec3 d, vec3 at){ vec3 o = uCam - at; float b = dot(o, d); float c = dot(o, o) - uRadius*uRadius; return o + (-b + sqrt(max(b*b - c, 0.0)))*d; }
  vec4 ring(sampler2D atlas, vec3 v){
    float i = mod(floor(atan(v.x, -v.z) / WIDTH + 0.5), SLICES);
    float c = i * WIDTH;
    float ahead = v.x*sin(c) - v.z*cos(c);
    vec2 p = vec2((v.x*cos(c) + v.z*sin(c)) / ahead / TAN_X, v.y / ahead / TAN_Y);
    if (abs(p.y) > 1.0) return vec4(0.0);
    return textureLod(atlas, vec2((i + (p.x + 1.0)*0.5) / SLICES, (p.y + 1.0)*0.5), 0.0);
  }
  void main(){ vec3 d = normalize(vD);
    vec4 a = ring(uShown, toward(d, uShownAt));
    if (uMix > 0.0) a = mix(a, ring(uNext, toward(d, uNextAt)), uMix);
    if (a.a < 0.004) discard;
    gl_FragColor = vec4(a.rgb / a.a, a.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  }`; // i18n-ok

const COPY_VERTEX = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"; // i18n-ok

/**
 * A baked slice into the ring, premultiplied: what lies nearer than the overlap strip (by distance from the bake
 * point) left empty, each pixel blurred over the taps by its distance (`blurRadius`); a tap on the sky or on what
 * the live scene draws counts as empty, so far ridges soften into the sky.
 */
const COPY_FRAGMENT = `uniform sampler2D uColor, uDepth; uniform float uNear, uFar, uKeep, uSplit, uSoftest, uTexels; uniform vec2 uTexel; varying vec2 vUv;
  float awayAt(vec2 uv){
    float z = texture2D(uDepth, uv).x;
    if (z >= 1.0) return -1.0;
    float viewZ = 2.0*uNear*uFar / (uFar + uNear - (z*2.0 - 1.0)*(uFar - uNear));
    return viewZ * length(vec3((uv.x*2.0 - 1.0)*${TAN_X.toFixed(8)}, (uv.y*2.0 - 1.0)*${TAN_Y.toFixed(8)}, 1.0));
  }
  vec4 tap(vec2 uv){ float away = awayAt(uv); return away < uKeep ? vec4(0.0) : vec4(texture2D(uColor, uv).rgb, 1.0); }
  void main(){
    float away = awayAt(vUv);
    vec4 sum = tap(vUv);
    float t = clamp((away - uSplit) / (uSoftest - uSplit), 0.0, 1.0);
    float r = uTexels * t * t;
    if (r > 0.25) {
      ${TAPS.map(([x, y]) => `sum += tap(vUv + vec2(${x.toFixed(4)}, ${y.toFixed(4)})*r*uTexel);`).join("\n      ")}
      sum /= ${(TAPS.length + 1).toFixed(1)};
    }
    gl_FragColor = sum;
  }`; // i18n-ok

/**
 * The backdrop on `renderer`, as sharp as a screen drawing `focal` pixels a radian.
 * @param {{renderer: THREE.WebGLRenderer, focal: number, split: number, radius: number, blur: number, step: number, jump: number, fadeS: number}} options
 */
export function createFarBackdrop({ renderer, focal, split, radius, blur, step, jump, fadeS }) {
  const size = ringSize(focal, Math.min(4096, renderer.capabilities?.maxTextureSize ?? 4096));
  const sliceWidth = size.width / BACKDROP_SLICES;
  const ringTarget = () => new THREE.WebGLRenderTarget(size.width, size.height, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const rings = [ringTarget(), ringTarget()];
  const side = new THREE.WebGLRenderTarget(sliceWidth, size.height, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(sliceWidth, size.height, THREE.FloatType) });
  const near = sliceNear(split);
  const eye = new THREE.PerspectiveCamera((SLICE.height * 180) / Math.PI, TAN_X / TAN_Y, near, 10000);
  const ahead = new THREE.Vector3();

  const copyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: side.texture },
      uDepth: { value: side.depthTexture },
      uNear: { value: near },
      uFar: { value: 10000 },
      uKeep: { value: split * OVERLAP },
      uSplit: { value: split },
      uSoftest: { value: BLUR.softest },
      uTexels: { value: blur },
      uTexel: { value: new THREE.Vector2(1 / sliceWidth, 1 / size.height) },
    },
    vertexShader: COPY_VERTEX,
    fragmentShader: COPY_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const copyScene = new THREE.Scene();
  const copyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMaterial);
  copyQuad.frustumCulled = false;
  copyScene.add(copyQuad);
  const copyCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    uShown: { value: rings[0].texture },
    uNext: { value: rings[1].texture },
    uCam: { value: new THREE.Vector3() },
    uShownAt: { value: new THREE.Vector3() },
    uNextAt: { value: new THREE.Vector3() },
    uMix: { value: 0 },
    uRadius: { value: radius },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: DISPLAY_VERTEX, fragmentShader: DISPLAY_FRAGMENT, side: THREE.BackSide, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), material);
  mesh.name = "backdrop";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.visible = false;

  let shown = 0;
  const state = { shownAt: null, pending: null, fade: null };
  const plan = { step, jump, fadeS };
  const clear = new THREE.Color();

  /** Draws slice `slice` of ring `index` from `at`, the scene beyond the split only. */
  const bakeSlice = (scene, index, slice, at, worldFar) => {
    const yaw = sliceYaw(slice);
    eye.position.fromArray(at);
    eye.lookAt(ahead.set(at[0] + Math.sin(yaw), at[1], at[2] - Math.cos(yaw)));
    eye.far = worldFar;
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    copyMaterial.uniforms.uFar.value = worldFar;
    renderer.setRenderTarget(side);
    renderer.clear(true, true, true);
    renderer.render(scene, eye);
    const ring = rings[index];
    ring.viewport.set(slice * sliceWidth, 0, sliceWidth, size.height);
    ring.scissor.set(slice * sliceWidth, 0, sliceWidth, size.height);
    ring.scissorTest = true;
    renderer.setRenderTarget(ring);
    renderer.render(copyScene, copyCamera);
    ring.scissorTest = false;
    ring.viewport.set(0, 0, size.width, size.height);
    ring.scissor.set(0, 0, size.width, size.height);
  };

  /** Runs `bake` with the scene as the panorama sees it: no sky, nothing that moves, no shadow pass, empty behind. */
  const asBaked = (scene, bake) => {
    const hidden = [];
    for (const child of scene.children) {
      if (!LEFT_OUT.has(child.name) || !child.visible) continue;
      child.visible = false;
      hidden.push(child);
    }
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.getClearColor(clear);
    const alpha = renderer.getClearAlpha();
    const target = renderer.getRenderTarget();
    renderer.setClearColor(0x000000, 0);
    try {
      bake();
    } finally {
      renderer.setClearColor(clear, alpha);
      renderer.shadowMap.autoUpdate = shadows;
      renderer.setRenderTarget(target);
      for (const child of hidden) child.visible = true;
    }
  };

  return {
    object: mesh,
    split,
    /** The ring texture's size in pixels. */
    size,
    /**
     * Keeps the panorama where the camera is (see `nextBackdropStep`) and places the backdrop for this frame's draw.
     * @param {THREE.Scene} scene
     * @param {THREE.Vector3} camera
     * @param {number} dt
     * @param {number} worldFar the lens' far plane: how far the panorama sees
     */
    update(scene, camera, dt, worldFar) {
      const at = camera.toArray();
      const next = nextBackdropStep(state, at, dt, plan);
      if (next.action === "bakeAll") {
        asBaked(scene, () => {
          for (let slice = 0; slice < BACKDROP_SLICES; slice += 1) bakeSlice(scene, shown, slice, at, worldFar);
        });
        Object.assign(state, { shownAt: at, pending: null, fade: null });
        uniforms.uShownAt.value.fromArray(at);
        uniforms.uMix.value = 0;
      } else if (next.action === "start") {
        state.pending = { at: next.at, next: 0 };
        uniforms.uNextAt.value.fromArray(next.at);
      } else if (next.action === "bakeSlice") {
        asBaked(scene, () => bakeSlice(scene, 1 - shown, next.slice, state.pending.at, worldFar));
        if (next.last) {
          state.pending = null;
          state.fade = { mix: 0 };
        } else state.pending.next += 1;
      } else if (next.action === "fade") {
        state.fade.mix = next.mix;
        uniforms.uMix.value = next.mix;
      } else if (next.action === "swap") {
        shown = 1 - shown;
        state.shownAt = uniforms.uNextAt.value.toArray();
        state.fade = null;
        uniforms.uShownAt.value.copy(uniforms.uNextAt.value);
        uniforms.uMix.value = 0;
      }
      uniforms.uShown.value = rings[shown].texture;
      uniforms.uNext.value = rings[1 - shown].texture;
      uniforms.uCam.value.copy(camera);
      mesh.position.copy(camera);
      mesh.updateMatrixWorld();
    },
    dispose() {
      for (const target of [...rings, side]) target.dispose();
      side.depthTexture.dispose();
      for (const resource of [copyMaterial, copyQuad.geometry, material, mesh.geometry]) resource.dispose();
      mesh.removeFromParent();
    },
  };
}
