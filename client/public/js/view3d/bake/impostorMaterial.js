/**
 * The two sides of a tree's switch to its picture (ADR 0036). Across the
 * switch's band the 3D tree and its impostor cross-fade by dither: both use
 * the same screen pattern, the 3D tree draws a pixel where the pattern is at
 * or above the fade and the picture where it is below, so every pixel is drawn
 * by exactly one of them (no gap, no doubled tree), and nothing is blended.
 */
import * as THREE from "../../three.js";
import { OCTAHEDRAL_GLSL } from "./octahedral.js";
import { addHook } from "../assets/materials.js";

/** The picture's share at a distance (`impostorFade` in quality.js). */
const FADE_GLSL = /* glsl */ `
float impostorFade(float distance, float near, float band) {
  return clamp((distance - near) / (near * band), 0.0, 1.0);
}
`;

/** Interleaved gradient noise (Jimenez 2014): a screen pattern in [0, 1) with no visible structure. Fragment only. */
const NOISE_GLSL = /* glsl */ `
float impostorNoise() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
}
`;

const DITHER_VERTEX = /* glsl */ `#include <project_vertex>
#ifdef USE_INSTANCING
  vec3 impostorFoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 impostorFoot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
  vImpostorDistance = distance(impostorFoot.xz, cameraPosition.xz);`;

const DITHER_FRAGMENT = /* glsl */ `#include <clipping_planes_fragment>
  if (impostorNoise() < impostorFade(vImpostorDistance, impostorNear, impostorBand)) discard;`;

/**
 * The 3D side: a tree's near material fades out from `near` to `near · (1 + band)` (horizontal metres from the
 * camera to the tree's foot, as the plant chunks measure).
 * @param {import("../../three.js").Material} material
 * @param {{near: number, band: number}} switchAt
 * @returns {import("../../three.js").Material} the same material
 */
export function impostorDither(material, { near, band }) {
  const hook = (shader) => {
    shader.uniforms.impostorNear = { value: near };
    shader.uniforms.impostorBand = { value: band };
    shader.vertexShader = `varying float vImpostorDistance;\n${shader.vertexShader.replace("#include <project_vertex>", DITHER_VERTEX)}`; // i18n-ok: shader code
    shader.fragmentShader = `varying float vImpostorDistance;\nuniform float impostorNear;\nuniform float impostorBand;\n${FADE_GLSL}${NOISE_GLSL}\n${shader.fragmentShader.replace("#include <clipping_planes_fragment>", DITHER_FRAGMENT)}`; // i18n-ok: shader code
  };
  hook.key = "impostorDither";
  return addHook(material, hook);
}

/**
 * The picture side: a camera-facing quad per tree, drawn from the baked atlas (`bake/impostorBake.js`). In the vertex
 * stage it picks the views nearest the camera's direction in the tree's own frame (three blended, or the nearest one
 * when `blend` is off) and where the quad's corners fall on each view's picture; in the fragment stage it blends
 * their colour and surface direction and hands them to the standard lighting, so the pictures are lit by the sun,
 * the sky and the time of day like the 3D trees, and the world's cloud shadows and height fog apply on top.
 *
 * Instance attributes: `impostorFoot` (vec3, where the tree stands), `impostorYawScale` (vec2), `impostorKind`
 * (float, the kind's index in the atlas layout).
 * @param {{atlas: import("../bake/impostorBake.js").ImpostorAtlas, kinds: {block: number[], shape: number[], near: number}[],
 *   band: number, blend: boolean, reach?: number, facePosition?: boolean}} options `reach` the distance (m) past which nothing is drawn (default: none);
 *   `facePosition` turns each card towards the camera's place instead of the screen (pictures seen close up and off-centre); per kind (in layout order) its tile origin and size in uv
 *   (`block`: u0, v0, tile u, tile v), its picture centre and radius (`shape`: x, y, z over the foot, radius) and its switch
 * @returns {import("../../three.js").MeshStandardMaterial}
 */
export function impostorMaterial({ atlas, kinds, band, blend, reach = Infinity, facePosition = false }) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  const count = Math.max(1, kinds.length);
  const shared = {
    impostorColour: { value: atlas.colour },
    impostorNormal: { value: atlas.normal },
    impostorGrid: { value: atlas.layout.grid },
    impostorBand: { value: band },
    impostorReach: { value: Number.isFinite(reach) ? reach : 1e30 },
    impostorBlock: { value: kinds.map((kind) => new THREE.Vector4(...kind.block)) },
    impostorShape: { value: kinds.map((kind) => new THREE.Vector4(...kind.shape)) },
    impostorSwitch: { value: kinds.map((kind) => kind.near) },
  };
  material.userData.impostor = shared;
  const hook = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = `${impostorVertexHead(count, blend, facePosition)}\n${shader.vertexShader.replace("#include <begin_vertex>", IMPOSTOR_VERTEX)}`;
    shader.fragmentShader = `${IMPOSTOR_FRAGMENT_HEAD}\n${shader.fragmentShader
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n  if (impostorNoise() >= vImpostorFade) discard;")
      .replace("#include <map_fragment>", IMPOSTOR_MAP)
      .replace("#include <normal_fragment_begin>", IMPOSTOR_NORMAL)}`;
  };
  hook.key = `impostor${count}${blend ? "b" : ""}${facePosition ? "p" : ""}`;
  return addHook(material, hook);
}

const impostorVertexHead = (count, blend, facePosition = false) => /* glsl */ `
${blend ? "#define IMPOSTOR_BLEND" : ""} // i18n-ok: shader code
${facePosition ? "#define IMPOSTOR_FACE_POSITION" : ""} // i18n-ok: shader code
attribute vec3 impostorFoot;
attribute vec2 impostorYawScale;
attribute float impostorKind;
uniform float impostorGrid;
uniform float impostorBand;
uniform float impostorReach;
uniform vec4 impostorBlock[${count}];
uniform vec4 impostorShape[${count}];
uniform float impostorSwitch[${count}];
varying vec4 vImpostorUv0;
varying vec4 vImpostorUv1;
varying vec4 vImpostorUv2;
varying vec3 vImpostorWeights;
varying vec2 vImpostorTile;
varying float vImpostorYaw;
varying float vImpostorFade;
${OCTAHEDRAL_GLSL}
${FADE_GLSL}
vec3 impostorTurn(vec3 v, float yaw) {
  float c = cos(yaw), s = sin(yaw);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}
// Where a point of the quad (relative to the picture's centre, in the tree's frame) falls on the picture taken from
// cell c: the bake's camera looked along -d with world y up, so its right is y × d and its up d × right.
vec4 impostorTileUv(vec2 c, vec3 p, float radius, vec4 block) {
  c = clamp(c, 0.0, impostorGrid - 1.0);
  vec3 d = hemiOctDecode((c + 0.5) / impostorGrid);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), d));
  vec3 up = cross(d, right);
  vec2 local = vec2(dot(p, right), dot(p, up)) / (2.0 * radius) + 0.5;
  return vec4(block.xy + c * block.zw, local);
}
`;

const IMPOSTOR_VERTEX = /* glsl */ `
  int impostorIndex = int(impostorKind + 0.5);
  vec4 impostorBlockOf = impostorBlock[impostorIndex];
  vec4 impostorShapeOf = impostorShape[impostorIndex];
  float impostorYaw = impostorYawScale.x;
  float impostorRadius = impostorShapeOf.w * impostorYawScale.y;
  vec3 impostorCentre = impostorFoot + impostorTurn(impostorShapeOf.xyz, impostorYaw) * impostorYawScale.y;
  // Facing the camera in screen space (also when looking straight down from the drone).
  vec3 impostorRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 impostorUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
#ifdef IMPOSTOR_FACE_POSITION
  // Turned towards the camera's place in the bake's own frame (its right is y × d): a picture seen close up near
  // the screen's edge then holds the whole crown (a screen-facing card cuts it). Not from straight above.
  vec3 impostorToEye = normalize(cameraPosition - impostorFoot - impostorTurn(impostorShapeOf.xyz, impostorYaw) * impostorYawScale.y);
  if (abs(impostorToEye.y) < 0.98) {
    impostorRight = normalize(cross(vec3(0.0, 1.0, 0.0), impostorToEye));
    impostorUp = cross(impostorToEye, impostorRight);
  }
#endif
  vec3 impostorCorner = (impostorRight * position.x + impostorUp * position.y) * impostorRadius;
  vec3 transformed = impostorCentre + impostorCorner;
  // Past the reach the quad collapses to a point: nothing is drawn.
  if (distance(impostorFoot.xz, cameraPosition.xz) > impostorReach) transformed = impostorCentre;
  // The camera's direction and the corner in the tree's own frame (the bake's).
  vec3 impostorView = impostorTurn(normalize(cameraPosition - impostorCentre), -impostorYaw);
  vec3 impostorLocal = impostorTurn(impostorCorner, -impostorYaw);
  vec2 impostorG = hemiOctEncode(impostorView) * impostorGrid - 0.5;
#ifdef IMPOSTOR_BLEND
  vec2 impostorB = floor(impostorG);
  vec2 impostorF = impostorG - impostorB;
  vec2 impostorC0 = impostorB;
  vec3 impostorW = vec3(1.0 - impostorF.x - impostorF.y, impostorF.x, impostorF.y);
  if (impostorF.x + impostorF.y >= 1.0) {
    impostorC0 = impostorB + 1.0;
    impostorW = vec3(impostorF.x + impostorF.y - 1.0, 1.0 - impostorF.y, 1.0 - impostorF.x);
  }
  vImpostorUv0 = impostorTileUv(impostorC0, impostorLocal, impostorRadius, impostorBlockOf);
  vImpostorUv1 = impostorTileUv(impostorB + vec2(1.0, 0.0), impostorLocal, impostorRadius, impostorBlockOf);
  vImpostorUv2 = impostorTileUv(impostorB + vec2(0.0, 1.0), impostorLocal, impostorRadius, impostorBlockOf);
  vImpostorWeights = impostorW;
#else
  vImpostorUv0 = impostorTileUv(floor(impostorG + 0.5), impostorLocal, impostorRadius, impostorBlockOf);
  vImpostorUv1 = vImpostorUv0;
  vImpostorUv2 = vImpostorUv0;
  vImpostorWeights = vec3(1.0, 0.0, 0.0);
#endif
  vImpostorTile = impostorBlockOf.zw;
  vImpostorYaw = impostorYaw;
  vImpostorFade = impostorFade(distance(impostorFoot.xz, cameraPosition.xz), impostorSwitch[impostorIndex], impostorBand);
  // Inside its switch the picture is not drawn at all: collapsed, it costs no fragments.
  if (vImpostorFade <= 0.0) transformed = impostorCentre;
`;

const IMPOSTOR_FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D impostorColour;
uniform sampler2D impostorNormal;
varying vec4 vImpostorUv0;
varying vec4 vImpostorUv1;
varying vec4 vImpostorUv2;
varying vec3 vImpostorWeights;
varying vec2 vImpostorTile;
varying float vImpostorYaw;
varying float vImpostorFade;
${NOISE_GLSL}
vec3 impostorAlbedo = vec3(0.0);
vec3 impostorDirection = vec3(0.0, 1.0, 0.0);
// One view's colour and surface direction (alpha its outline); nothing outside its picture (the quad is wider). Sampled
// with gradients taken in the caller (no implicit derivatives here), so the mip level is right at a picture's edge.
void impostorTake(vec4 uv, float weight, vec2 dx, vec2 dy, inout vec4 colour, inout vec4 direction) {
  vec2 at = uv.xy + clamp(uv.zw, 0.0, 1.0) * vImpostorTile;
  vec4 n = textureGrad(impostorNormal, at, dx, dy);
  vec3 c = textureGrad(impostorColour, at, dx, dy).rgb;
  float inside = step(0.0, min(uv.z, uv.w)) * step(max(uv.z, uv.w), 1.0);
  float a = n.a * weight * inside;
  colour += vec4(c * a, a);
  direction += vec4((n.rgb * 2.0 - 1.0) * a, a);
}
`;

const IMPOSTOR_MAP = /* glsl */ `
  {
    vec4 colour = vec4(0.0);
    vec4 direction = vec4(0.0);
    // One set of gradients for the three views (their pictures share a scale).
    vec2 impostorDx = dFdx(vImpostorUv0.zw) * vImpostorTile;
    vec2 impostorDy = dFdy(vImpostorUv0.zw) * vImpostorTile;
    impostorTake(vImpostorUv0, vImpostorWeights.x, impostorDx, impostorDy, colour, direction);
    impostorTake(vImpostorUv1, vImpostorWeights.y, impostorDx, impostorDy, colour, direction);
    impostorTake(vImpostorUv2, vImpostorWeights.z, impostorDx, impostorDy, colour, direction);
    // Mipmaps average a crown's outline with the empty texels around it, so a far tree's alpha sinks under the cut
    // and the tree thins out; the outline is boosted by the mip level it is read at (Golus, "anti-aliased alpha test").
    vec2 impostorTexels = vec2(textureSize(impostorNormal, 0));
    float impostorLod = max(0.0, 0.5 * log2(max(dot(impostorDx * impostorTexels, impostorDx * impostorTexels), dot(impostorDy * impostorTexels, impostorDy * impostorTexels))));
    if (colour.a * (1.0 + impostorLod * 0.25) < 0.5 || colour.a <= 0.0) discard;
    impostorAlbedo = colour.rgb / colour.a;
    float c = cos(vImpostorYaw), s = sin(vImpostorYaw);
    vec3 d = direction.xyz / direction.a;
    impostorDirection = vec3(c * d.x + s * d.z, d.y, -s * d.x + c * d.z);
    diffuseColor.rgb *= impostorAlbedo;
  }
`;

const IMPOSTOR_NORMAL = /* glsl */ `
  float faceDirection = 1.0;
  vec3 normal = normalize((viewMatrix * vec4(impostorDirection, 0.0)).xyz);
  vec3 nonPerturbedNormal = normal;
`;
