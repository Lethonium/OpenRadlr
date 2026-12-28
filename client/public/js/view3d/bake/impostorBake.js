/**
 * The impostor atlas, baked on the device: every tree kind photographed from
 * grid × grid directions over the upper hemisphere (hemi-octahedral, see
 * `octahedral.js`) into two textures, its unlit colour and its surface
 * direction in the tree's own space, so the impostor layer lights the pictures
 * live like everything else (sun, time of day, cloud shadows, fog).
 *
 * Each picture is rendered into a small scratch target and copied into its
 * tile through a dilation pass: the colour of the nearest leaf is spread into
 * the transparent texels around it, so filtering and mipmaps blend a leaf with
 * its own colour, not with black (dark halos). Mipmaps are made once, at the
 * end. A step renders one direction of one kind (four small draws), so the
 * work spreads over frames within the caller's budget.
 */
import { cinematicPlants } from "../assets/nature/cinematic/kit.js";
import * as THREE from "../../three.js";
import { atlasLayout } from "./atlasLayout.js";
import { BakeUnavailable, createBakeCore, stepJob } from "./bakeCore.js";
import { viewDirections } from "./octahedral.js";

/** How far the dilation spreads a leaf's colour into the empty texels around it (px). */
const DILATE_PX = 4;

const NORMAL_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
out vec3 vNormal;
out vec2 vUv;
void main() {
  vNormal = mat3(modelMatrix) * normal;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const NORMAL_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D map;
uniform bool useMap;
uniform float alphaTest;
uniform bool faceCamera;
in vec3 vNormal;
in vec2 vUv;
out vec4 colour;
void main() {
  if (useMap && texture(map, vUv).a < alphaTest) discard;
  // A leaf seen from its back faces the camera as the 3D tree draws it (Three flips a two-sided face's normal).
  vec3 n = normalize(vNormal) * (faceCamera && !gl_FrontFacing ? -1.0 : 1.0);
  colour = vec4(n * 0.5 + 0.5, 1.0);
}
`;

const QUAD_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// The normal picture's alpha is the mask (1 where the tree is), for both copies.
const DILATE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D source;
uniform sampler2D mask;
uniform vec2 texel;
in vec2 vUv;
out vec4 colour;
const vec2 AROUND[8] = vec2[8](vec2(1, 0), vec2(-1, 0), vec2(0, 1), vec2(0, -1), vec2(1, 1), vec2(-1, 1), vec2(1, -1), vec2(-1, -1));
void main() {
  if (texture(mask, vUv).a > 0.5) {
    colour = vec4(texture(source, vUv).rgb, 1.0);
    return;
  }
  for (int r = 1; r <= ${DILATE_PX}; r++) {
    for (int i = 0; i < 8; i++) {
      vec2 at = vUv + AROUND[i] * float(r) * texel;
      if (texture(mask, at).a > 0.5) {
        colour = vec4(texture(source, at).rgb, 0.0);
        return;
      }
    }
  }
  colour = vec4(0.0);
}
`;

/** Least radius of a bare tree's branches in its pictures, metres: about half a texel of Low's, so twigs do not fall between them. */
const PICTURE_WOOD = 0.09;

/**
 * @typedef {object} ImpostorAtlas
 * @property {import("../../three.js").Texture} colour sRGB, alpha the tree's outline
 * @property {import("../../three.js").Texture} normal the surface direction in the tree's own space, as `n * 0.5 + 0.5`
 * @property {ReturnType<typeof atlasLayout> & {kinds: Map<string, {index: number, x: number, y: number, size: number, radius: number, center: number[], height: number}>}} layout
 *   per kind its block, the radius of the pictures (half their side, m), their centre over the tree's foot and the tree's height (m)
 */

/**
 * @param {{renderer: object, season: string, kinds: string[], grid: number, tile: number, atlasMax?: number, assets?: (kind: string) => {id: string, options?: object}, now?: () => number,
 *   budgetMs?: number, track?: <T>(resource: T) => T}} options `kinds` are the atlas entries' names; `assets` says which workbench asset (and
 *   options) each is, by default the asset of that id (animals bake `cow:1`, the second coat, from `cow`)
 * @returns {{step: (budgetMs?: number) => boolean, cancel: () => void, result: () => ImpostorAtlas | null, dispose: () => void}}
 *   `step` bakes on for `budgetMs` (the one given here by default)
 * @throws {BakeUnavailable} when the render targets cannot be made
 */
export function createImpostorBake({ renderer, season, kinds, grid, tile, atlasMax = 4096, assets = (kind) => ({ id: kind }), now = () => performance.now(), budgetMs = 4, track = (resource) => resource }) {
  // Within the device's texture size: a larger atlas would be made but never drawn into (empty woods).
  const max = Math.min(atlasMax, renderer.capabilities?.maxTextureSize ?? 4096);
  let layout;
  try {
    layout = atlasLayout(kinds, { grid, tile, max });
  } catch (error) {
    throw new BakeUnavailable(error);
  }
  const directions = viewDirections(grid);
  const core = createBakeCore({ season, track });
  const own = new Set();
  const mine = (resource) => {
    own.add(resource);
    return track(resource);
  };
  const free = (resource) => {
    own.delete(resource);
    resource.dispose();
  };

  const atlasTarget = (colorSpace) =>
    mine(new THREE.WebGLRenderTarget(layout.width, layout.height, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace }));
  const scratchTarget = (colorSpace) => mine(new THREE.WebGLRenderTarget(tile, tile, { generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace }));
  const atlas = { colour: atlasTarget(THREE.SRGBColorSpace), normal: atlasTarget(THREE.NoColorSpace) };
  const scratch = { colour: scratchTarget(THREE.SRGBColorSpace), normal: scratchTarget(THREE.NoColorSpace) };

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const quadScene = new THREE.Scene();
  const dilate = mine(
    new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: QUAD_VERTEX,
      fragmentShader: DILATE_FRAGMENT,
      uniforms: { source: { value: null }, mask: { value: scratch.normal.texture }, texel: { value: new THREE.Vector2(1 / tile, 1 / tile) } },
      depthTest: false,
      depthWrite: false,
    }),
  );
  const quad = new THREE.Mesh(mine(new THREE.PlaneGeometry(2, 2)), dilate);
  quad.frustumCulled = false;
  quadScene.add(quad);

  /** The renderer as the caller left it; put back after every step. */
  function saveRenderer() {
    return { target: renderer.getRenderTarget(), autoClear: renderer.autoClear, colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  }
  function restoreRenderer(saved) {
    renderer.setRenderTarget(saved.target);
    renderer.autoClear = saved.autoClear;
    renderer.setClearColor(saved.colour, saved.alpha);
  }

  // Making the targets now: a device that cannot is told before any work is done.
  const before = saveRenderer();
  try {
    // Three does not throw for a target the GPU cannot draw into; it would bake an empty atlas. Asked here instead.
    const gl = renderer.getContext?.();
    for (const target of [atlas.colour, atlas.normal, scratch.colour, scratch.normal]) {
      renderer.setRenderTarget(target);
      if (gl?.checkFramebufferStatus && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("render target incomplete"); // i18n-ok: developer error
    }
  } catch (error) {
    for (const resource of [...own]) free(resource);
    throw new BakeUnavailable(error);
  } finally {
    try {
      restoreRenderer(before);
    } catch {
      // the renderer is broken: the throw above says so
    }
  }
  // Mipmaps once at the end, not after each of the hundreds of pictures (the storage for them is made above).
  atlas.colour.texture.generateMipmaps = false;
  atlas.normal.texture.generateMipmaps = false;

  /** The kind on the stage: the asset and the two materials each of its meshes is drawn with. */
  let current = null;

  function stageKind(kind) {
    const asset = assets(kind);
    const staged = core.stage(asset.id, { ...asset.options, wood: PICTURE_WOOD });
    scene.add(staged.object);
    const meshes = [];
    staged.object.traverse((child) => {
      if (!child.isMesh) return;
      const original = child.material;
      const colour = mine(new THREE.MeshBasicMaterial({ map: original.map ?? null, color: original.color ?? 0xffffff, vertexColors: Boolean(original.vertexColors), alphaTest: original.alphaTest || 0, side: THREE.DoubleSide }));
      const normal = mine(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: NORMAL_VERTEX,
          fragmentShader: NORMAL_FRAGMENT,
          uniforms: { map: { value: original.map ?? null }, useMap: { value: Boolean(original.map) }, alphaTest: { value: original.alphaTest || 0.5 }, faceCamera: { value: cinematicPlants() } },
          side: THREE.DoubleSide,
        }),
      );
      meshes.push({ mesh: child, original, colour, normal });
    });
    const entry = layout.kinds.get(kind);
    entry.radius = staged.radius;
    entry.center = staged.center.toArray();
    // The one height both sides of the switch take the kind's switch distance from (quality.js switchDistance).
    entry.height = staged.box.max.y;
    current = { staged, meshes, entry };
  }

  function unstageKind() {
    if (!current) return;
    for (const { mesh, original, colour, normal } of current.meshes) {
      mesh.material = original;
      free(colour);
      free(normal);
    }
    current.staged.dispose();
    current = null;
  }

  function drawInto(target, pass) {
    for (const each of current.meshes) each.mesh.material = each[pass];
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
  }

  function copyInto(target, source, x, y) {
    dilate.uniforms.source.value = source.texture;
    target.viewport.set(x, y, tile, tile);
    target.scissor.set(x, y, tile, tile);
    target.scissorTest = true;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, camera);
  }

  function renderView(index) {
    core.frame(camera, current.staged, directions[index], { sphere: true });
    const x = current.entry.x + (index % grid) * tile;
    const y = current.entry.y + Math.floor(index / grid) * tile;
    renderer.setClearColor(0x000000, 0);
    drawInto(scratch.colour, "colour");
    drawInto(scratch.normal, "normal");
    copyInto(atlas.colour, scratch.colour, x, y);
    copyInto(atlas.normal, scratch.normal, x, y);
  }

  function makeMipmaps() {
    const empty = new THREE.Scene();
    for (const target of [atlas.colour, atlas.normal]) {
      target.texture.generateMipmaps = true;
      target.viewport.set(0, 0, layout.width, layout.height);
      target.scissorTest = false;
      renderer.setRenderTarget(target);
      // Three makes a target's mipmaps after each render into it: one empty render, nothing drawn.
      renderer.render(empty, camera);
    }
  }

  function* steps() {
    for (const kind of kinds) {
      yield () => stageKind(kind);
      for (let i = 0; i < directions.length; i += 1) yield () => renderView(i);
      yield unstageKind;
    }
    yield makeMipmaps;
  }

  const job = stepJob(steps(), { budgetMs, now });
  let done = false;

  function freeWork() {
    unstageKind();
    for (const resource of [dilate, quad.geometry, scratch.colour, scratch.normal]) if (own.has(resource)) free(resource);
  }

  function disposeAll() {
    job.cancel();
    freeWork();
    for (const resource of [...own]) free(resource);
    done = false;
  }

  const lost = () => Boolean(renderer.getContext?.()?.isContextLost?.());

  return {
    step(stepBudget = budgetMs) {
      if (done) return true;
      if (lost()) {
        disposeAll();
        throw new BakeUnavailable(new Error("WebGL context lost"));
      }
      const saved = saveRenderer();
      renderer.autoClear = false;
      try {
        done = job.step(stepBudget);
      } catch (error) {
        disposeAll();
        throw error;
      } finally {
        restoreRenderer(saved);
      }
      if (done) freeWork();
      return done;
    },
    cancel: disposeAll,
    result: () => (done ? { colour: atlas.colour.texture, normal: atlas.normal.texture, layout } : null),
    dispose: disposeAll,
  };
}
