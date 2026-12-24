// What a transparent thing in the overlay pass (drawn after the water) needs to fade where it meets the opaque scene.
import * as THREE from '../../lib/three.module.min.js';
export const DEPTH = /* glsl */`uniform sampler2D tDepth;uniform vec2 uPx,uNF;float sceneZ(){float d=textureLod(tDepth,gl_FragCoord.xy*uPx,0.).x;return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}`;
const size = new THREE.Vector2();
export const depthUniforms = (ctx) => ({ tDepth: { value: ctx.pipeline.A.depthTexture }, uPx: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(.1, 4000) } });
// Reads the opaque depth of the current frame. Nothing is drawn while the camera is below the surface.
export function bindDepth(ctx, mesh) {
  const u = mesh.material.uniforms; mesh.frustumCulled = false; mesh.onBeforeRender = (r, s, cam) => { const t = r.getRenderTarget(), w = t ? t.width : r.getDrawingBufferSize(size).x, h = t ? t.height : size.y; u.tDepth.value = ctx.pipeline.A.depthTexture; u.uPx.value.set(1 / w, 1 / h); u.uNF.value.set(cam.near, cam.far); if (u.uH) u.uH.value = h / 2; mesh.material.uniformsNeedUpdate = true; }; return mesh;
}
export const blend = { transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
