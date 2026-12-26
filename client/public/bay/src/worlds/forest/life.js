// The smoke over the charcoal burners' clearing: soft puffs that rise, widen, lean with the wind and thin out, moved by the graphics card alone.
import * as THREE from '../../../lib/three.module.min.js';
import { rng } from '../../core/noise.js';
import { SMOKE } from './burners.js';

const PUFFS = 26, FAR = 420;
const MOVE = /* glsl */`float age=fract(aSeed.x+uTime*.045*(.8+.4*aSeed.y)),rise=9.5*pow(age,.8)*(.8+.4*aSeed.z);vec3 mid=vec3((aSeed.y-.5)*1.3,rise,(aSeed.w-.5)*1.3)+vec3(uWind.x,0.,uWind.z)*(rise*rise*.055)*(.7+.6*uGust)+vec3(sin(uTime*.5+aSeed.w*30.),0.,cos(uTime*.43+aSeed.z*30.))*.25*rise*.2;
float size=mix(.42,2.7,pow(age,.75));vSoft=vec3(position.xy,aSeed.w*20.+uTime*.12);vFade=smoothstep(0.,.1,age)*pow(1.-age,1.6);vec4 mvPosition=modelViewMatrix*vec4(mid,1.);mvPosition.xy+=position.xy*size;`;
/** @param {object} ctx core/context.js */
export function forestLife(ctx) {
  const object = new THREE.Group(), r = rng(515), g = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(PUFFS * 4), U = ctx.uniforms; for (let i = 0; i < seeds.length; i++) seeds[i] = i % 4 ? r() : (i / 4 + r() * .6) / PUFFS; object.name = 'forest-life';
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4)); g.instanceCount = PUFFS;
  const m = new THREE.MeshLambertMaterial({ color: '#c9c6c0', transparent: true, depthWrite: false }); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: U.uTime, uWind: U.uWind, uGust: U.uGust }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSeed;varying vec3 vSoft;varying float vFade;uniform float uTime,uGust;uniform vec3 uWind;').replace('#include <project_vertex>', `${MOVE}gl_Position=projectionMatrix*mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSoft;varying float vFade;float sh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float sn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x),f.y);}`).replace('#include <color_fragment>', 'float cloud=.6*sn(vSoft.xy*1.9+vSoft.z)+.4*sn(vSoft.xy*4.3-vSoft.z);diffuseColor.a*=.34*vFade*smoothstep(1.,.1,length(vSoft.xy)+.55*(cloud-.5))*smoothstep(.15,.75,cloud);if(diffuseColor.a<.004)discard;'); }; m.customProgramCacheKey = () => 'forest-smoke';
  const smoke = new THREE.Mesh(g, m); smoke.position.set(SMOKE.x, SMOKE.y, SMOKE.z); smoke.frustumCulled = false; smoke.renderOrder = 3; smoke.name = 'forest-smoke'; object.add(smoke);
  return { object, update() { const p = ctx.camera.position; smoke.visible = Math.hypot(p.x - SMOKE.x, p.z - SMOKE.z) < FAR; }, dispose() { object.removeFromParent(); g.dispose(); m.dispose(); } };
}
