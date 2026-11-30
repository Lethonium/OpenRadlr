/**
 * The far landscape as a panorama (a trial, `?off=panorama` on the bench): everything beyond `split` metres (far
 * hills, far woods' pictures, far towns and roads, the far sea) is baked into a cube map around the camera and drawn
 * as one backdrop behind the live scene, which the ride lens then clips at the split. The live frame draws far
 * less; the panorama is rebaked when the camera has moved `step` metres, one side a frame, into a second cube that
 * fades in over the first, so no frame carries a whole bake. A jump (a new start) bakes all sides at once.
 *
 * Each side is drawn into a small target with depth, then copied into the cube without what lies nearer than the
 * split (by true distance, not by the side's flat near plane): the live scene draws everything nearer, so nothing
 * shows twice. The lookup aims at where the camera's ray meets a sphere of `radius` round the bake point, which
 * keeps the far hills in place as the camera moves away from it. Sampled a mip level or so down, the panorama is
 * soft, as the depth of field makes the far hills on the higher levels.
 */
import * as THREE from "../../three.js";

/** The cube's sides baked (Three's order +x, -x, +y, -y, +z, -z): all but the top, which only ever shows sky. */
export const BACKDROP_FACES = Object.freeze([0, 1, 3, 4, 5]);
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

/** A cube side's near plane that keeps everything beyond `split` metres: its corners look 54.7° off its axis. */
export const faceNear = (split) => (split / Math.sqrt(3)) * 0.98;

/**
 * What the panorama does this frame.
 * @param {{shownAt: number[]|null, pending: {at: number[], next: number}|null, fade: {mix: number}|null}} state
 * @param {number[]} eye the camera
 * @param {number} dt seconds since the last frame
 * @param {{step: number, jump: number, fadeS: number}} plan
 * @returns {{action: "bakeAll"} | {action: "none"} | {action: "start", at: number[]} | {action: "bakeFace", face: number, last: boolean} | {action: "fade", mix: number} | {action: "swap"}}
 */
export function nextBackdropStep(state, eye, dt, plan) {
  const away = state.shownAt ? Math.hypot(eye[0] - state.shownAt[0], eye[1] - state.shownAt[1], eye[2] - state.shownAt[2]) : Infinity;
  if (away > plan.jump) return { action: "bakeAll" };
  if (state.fade) {
    const mix = state.fade.mix + dt / plan.fadeS;
    return mix >= 1 ? { action: "swap" } : { action: "fade", mix };
  }
  if (state.pending) return { action: "bakeFace", face: BACKDROP_FACES[state.pending.next], last: state.pending.next === BACKDROP_FACES.length - 1 };
  if (away > plan.step) return { action: "start", at: [...eye] };
  return { action: "none" };
}

const DISPLAY_VERTEX = "varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }"; // i18n-ok

const DISPLAY_FRAGMENT = `uniform samplerCube uShown, uNext; uniform vec3 uCam, uShownAt, uNextAt; uniform float uMix, uRadius, uBlur; varying vec3 vD;
  vec3 toward(vec3 d, vec3 at){ vec3 o = uCam - at; float b = dot(o, d); float c = dot(o, o) - uRadius*uRadius; return o + (-b + sqrt(max(b*b - c, 0.0)))*d; }
  void main(){ vec3 d = normalize(vD);
    vec4 a = textureCube(uShown, toward(d, uShownAt), uBlur);
    if (uMix > 0.0) a = mix(a, textureCube(uNext, toward(d, uNextAt), uBlur), uMix);
    if (a.a < 0.004) discard;
    gl_FragColor = vec4(a.rgb / a.a, a.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  }`; // i18n-ok

const COPY_VERTEX = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"; // i18n-ok

/** A baked side into the cube: what lies nearer than the split (by distance from the bake point) left empty. */
const COPY_FRAGMENT = `uniform sampler2D uColor, uDepth; uniform float uNear, uFar, uSplit; varying vec2 vUv;
  void main(){
    float z = texture2D(uDepth, vUv).x;
    if (z >= 1.0) { gl_FragColor = vec4(0.0); return; }
    float viewZ = 2.0*uNear*uFar / (uFar + uNear - (z*2.0 - 1.0)*(uFar - uNear));
    float away = viewZ * length(vec3(vUv*2.0 - 1.0, 1.0));
    gl_FragColor = away < uSplit ? vec4(0.0) : vec4(texture2D(uColor, vUv).rgb, 1.0);
  }`; // i18n-ok

/**
 * The backdrop on `renderer`.
 * @param {{renderer: THREE.WebGLRenderer, split: number, radius: number, size: number, blur: number, step: number, jump: number, fadeS: number}} options
 */
export function createFarBackdrop({ renderer, split, radius, size, blur, step, jump, fadeS }) {
  const cube = () =>
    new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const cubes = [cube(), cube()];
  const side = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(size, size, THREE.FloatType) });
  const eyes = new THREE.CubeCamera(faceNear(split), 10000, cubes[0]);
  eyes.coordinateSystem = renderer.coordinateSystem;
  eyes.updateCoordinateSystem();

  const copyMaterial = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: side.texture }, uDepth: { value: side.depthTexture }, uNear: { value: faceNear(split) }, uFar: { value: 10000 }, uSplit: { value: split } },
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
    uShown: { value: cubes[0].texture },
    uNext: { value: cubes[1].texture },
    uCam: { value: new THREE.Vector3() },
    uShownAt: { value: new THREE.Vector3() },
    uNextAt: { value: new THREE.Vector3() },
    uMix: { value: 0 },
    uRadius: { value: radius },
    uBlur: { value: blur },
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

  /** Draws side `face` of cube `index` from `at`, the scene beyond the split only. */
  const bakeFace = (scene, index, face, at, worldFar) => {
    eyes.position.fromArray(at);
    eyes.updateMatrixWorld(true);
    const camera = eyes.children[face];
    camera.far = worldFar;
    camera.updateProjectionMatrix();
    copyMaterial.uniforms.uFar.value = worldFar;
    renderer.setRenderTarget(side);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    renderer.setRenderTarget(cubes[index], face);
    renderer.render(copyScene, copyCamera);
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
    /**
     * Keeps the panorama where the camera is (see `nextBackdropStep`) and places the backdrop for this frame's draw.
     * @param {THREE.Scene} scene
     * @param {THREE.Vector3} eye
     * @param {number} dt
     * @param {number} worldFar the lens' far plane: how far the panorama sees
     */
    update(scene, eye, dt, worldFar) {
      const at = eye.toArray();
      const next = nextBackdropStep(state, at, dt, plan);
      if (next.action === "bakeAll") {
        asBaked(scene, () => {
          for (const face of BACKDROP_FACES) bakeFace(scene, shown, face, at, worldFar);
        });
        Object.assign(state, { shownAt: at, pending: null, fade: null });
        uniforms.uShownAt.value.fromArray(at);
        uniforms.uMix.value = 0;
      } else if (next.action === "start") {
        state.pending = { at: next.at, next: 0 };
        uniforms.uNextAt.value.fromArray(next.at);
      } else if (next.action === "bakeFace") {
        asBaked(scene, () => bakeFace(scene, 1 - shown, next.face, state.pending.at, worldFar));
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
      uniforms.uShown.value = cubes[shown].texture;
      uniforms.uNext.value = cubes[1 - shown].texture;
      uniforms.uCam.value.copy(eye);
      mesh.position.copy(eye);
      mesh.updateMatrixWorld();
    },
    dispose() {
      for (const target of [...cubes, side]) target.dispose();
      side.depthTexture.dispose();
      for (const resource of [copyMaterial, copyQuad.geometry, material, mesh.geometry]) resource.dispose();
      mesh.removeFromParent();
    },
  };
}
