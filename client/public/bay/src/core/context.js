import * as THREE from '../../lib/three.module.min.js';
import { Heightfield } from './heightfield.js'; import { Sky } from './sky.js'; import { Pipeline } from './pipeline.js'; import { LeanPipeline, installLean } from './lean.js'; import { getQuality } from './quality.js';
import { installMipBias } from './mipbias.js'; import { drawMethod } from '../assets/lod.js';
import * as noise from './noise.js';
const grounds = new Map(); // heavy to bake, so shared between the world and the workbench
// def = a world definition (src/worlds/*). Without one: the crater.
export function createContext(canvas, qualityName = 'high', def = {}) {
  const quality = getQuality(qualityName, null);
  // A headset wants to be asked for at once: a later request may take the graphics card away for a moment, and everything on it.
  const context = quality.lean && navigator.xr ? canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false, xrCompatible: true }) || undefined : undefined;
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: quality.lean, depth: quality.lean, powerPreference: 'high-performance' });
  if (quality.lean) { drawMethod(renderer, (/OculusBrowser|Quest \d|Pico/i.test(navigator.userAgent) ? 'mixed' : 'multi')); }
  if (quality.lean) installLean(renderer); if (quality.taa) installMipBias(renderer, Math.log2(quality.scale) - 0.15);
  const scene = new THREE.Scene(), overlay = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.12, 4000);
  const pipeline = new (quality.lean ? LeanPipeline : Pipeline)(renderer, quality), sky = new Sky(renderer, scene, quality, def.sky); if (def.air) pipeline.setAir(def.air); const place = def.layout, ground = () => { if (!grounds.has(place)) { grounds.clear(); grounds.set(place, new Heightfield(def.ground)); } return grounds.get(place); };
  // Shared uniforms, bind by reference: material.uniforms.uTime = ctx.uniforms.uTime
  const uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(0.8, 0, 0.35) }, uGust: { value: 0.5 }, uNight: sky.uniforms.uNight, uSunDir: sky.uniforms.uSunDir, uSunCol: sky.uniforms.uSunCol, uHor: sky.uniforms.uHor, uZen: sky.uniforms.uZen };
  return { THREE, renderer, scene, overlay, camera, pipeline, sky, quality, uniforms, def, layout: place, noise, get heightfield() { return ground(); } };
}
