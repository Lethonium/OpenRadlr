/**
 * GLSL snippets of the material hooks (grain, cloud shadows, height fog).
 * They live with the assets because assets and scene layers use them; the
 * post chain's shaders are in `engine/shaderChunks.js`.
 */

/** Value noise for the drifting cloud shadows. */
export const CLOUD_GLSL = `
  float csH(vec2 p){ p = fract(p*vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x*p.y); }
  float csN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(csH(i), csH(i+vec2(1,0)), f.x), mix(csH(i+vec2(0,1)), csH(i+vec2(1,1)), f.x), f.y); }
  float cloudShade(vec2 wp, float t, float k){ if (k <= 0.001) return 1.0; vec2 q = wp*0.0022 + vec2(t*0.006, t*0.0035);
    float n = csN(q)*0.55 + csN(q*2.1 + 5.0)*0.3 + csN(q*4.3 + 9.0)*0.15; return 1.0 - k*smoothstep(0.48, 0.66, n); }
`;

/** Bump from the grain's screen-space derivatives. */
export const GRAIN_BUMP_GLSL = `
  vec3 gBump(vec3 sp, vec3 sn, vec2 dH){ vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx); float det = dot(sx, r1); vec3 g = sign(det)*(dH.x*r1 + dH.y*r2); return normalize(abs(det)*sn - g); }
`;

/** Vertex: world position and normal for the tri-planar grain. */
export const GRAIN_VERTEX = `#include <project_vertex>
  vec4 gW = vec4(transformed, 1.0); vec3 gN = objectNormal;
  #ifdef USE_INSTANCING
    gW = instanceMatrix * gW; gN = mat3(instanceMatrix) * gN;
  #endif
  gW = modelMatrix * gW; vGW = gW.xyz; vGN = normalize(mat3(modelMatrix) * gN);`;

/** Vertex: world xz for the cloud shadows. */
export const CLOUD_VERTEX = `#include <project_vertex>
  { vec4 cw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    cw = instanceMatrix * cw;
  #endif
  vCSW = (modelMatrix * cw).xz; }`;

/** Vertex: world xz for the land-use paint. */
export const LAND_PAINT_VERTEX = `#include <project_vertex>
  { vec4 pw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    pw = instanceMatrix * pw;
  #endif
  vLPW = (modelMatrix * pw).xz; }`;

/** Fragment: the land-use paint replaces the vertex colour where a parcel is, inside its box. */
export const LAND_PAINT_FRAGMENT = `#include <color_fragment>
  { vec2 lq = (vLPW - uLPBox.xy) / uLPBox.zw;
    vec4 lp = texture2D(uLP, lq);
    float la = lp.a * step(0.0, min(lq.x, lq.y)) * step(max(lq.x, lq.y), 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, lp.rgb, la); }`;

/** Vertex: world position for the height fog. */
export const HEIGHT_FOG_VERTEX = `#include <project_vertex>
  { vec4 hw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    hw = instanceMatrix * hw;
  #endif
  vHFW = (modelMatrix * hw).xyz; }`;

/** Fragment: Three's exp2 fog, thinner above `uHFBase` metres. */
export const HEIGHT_FOG_FRAGMENT = `#ifdef USE_FOG
  float hfThin = exp(-max(vHFW.y - uHFBase, 0.0) * uHFFall);
  float haze = fogDensity * vFogDepth;
  float hfFactor = (1.0 - exp(-haze * haze)) * mix(0.2, 1.0, hfThin);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(hfFactor, 0.0, 1.0));
#endif`;

/** Wind: sways a vertex by its height, phased by where the instance stands. */
export const WIND_VERTEX = (amplitude) => `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  #else
    vec3 ip = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
  #endif
  float ph = ip.x * 0.05 + ip.z * 0.07;
  float sway = (sin(uTime * 1.7 + ph) * 0.6 + sin(uTime * 3.1 + ph * 1.7) * 0.4) * uWind * ${amplitude.toFixed(4)} * max(position.y, 0.0);
  transformed.x += sway; transformed.z += sway * 0.6;`;

/** Light passing through thin leaves when looking toward the sun. */
export const TRANSLUCENT_FRAGMENT = (amount) => `#include <emissivemap_fragment>
  { float bl = pow(max(dot(normalize(-vViewPosition), uSunDirV), 0.0), 4.0); totalEmissiveRadiance += diffuseColor.rgb * uSunCol * bl * ${amount.toFixed(3)}; }`;

/** GLSL: the ground's baked shade under the trees kept at world `xz`, 1 outside its box (scene/groundShade.js). */
export const GROUND_SHADE_GLSL = `uniform sampler2D uGS; uniform vec4 uGSBox;
  float groundShade(vec2 xz){ vec2 q = (xz - uGSBox.xy) / uGSBox.zw;
    return (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) ? 1.0 : texture2D(uGS, q).r; }`; // i18n-ok
