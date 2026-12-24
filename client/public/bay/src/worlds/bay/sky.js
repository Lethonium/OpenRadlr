// Mediterranean sky of the bay: colours by sun elevation, a weather that follows the time of day, moonlit nights. Shader: sky-glsl.js, clouds: sky-bake.js.
import * as THREE from '../../../lib/three.module.min.js';
import { smoothstep, clamp } from '../../core/noise.js';
import { FRAG, CLOUD_SHADOW } from './sky-glsl.js';
import { bakeSky } from './sky-bake.js';
const C = (r, g, b) => new THREE.Vector3(r, g, b);
const MOON = [0.86, 0.47, -0.21]; // over the open sea, where the sun comes up
// hour, cumulus, altocumulus, cirrus, how far the altocumulus is drawn out into bands. Midday heaps, a broken field in the early afternoon, bands and streaks for the evening.
export const WEATHER = [[0, .24, 0, .12, 1], [4, .2, .08, .3, 1.4], [6.3, .4, .3, .5, 1.8], [8, .3, .1, .4, 1.6], [9.2, .2, 0, .2, 1], [10.5, .46, 0, .22, 1], [12.4, .72, .06, .12, 1], [14.4, .4, .64, 0, 1.1], [16, .55, .44, .3, 2.4], [17.6, .42, .36, .46, 2.6], [18.8, .38, .26, .4, 2], [21, .34, .05, .15, 1.2], [24, .24, 0, .12, 1]];
export const MOODS = { clear: [.08, 0, .1, 1], cumulus: [.8, 0, .08, 1], broken: [.35, .68, 0, 1.1], bands: [.55, .48, .3, 2.6], cirrus: [.12, 0, .8, 1] };
// Sunlight as the clouds see it: elevation, low clouds, high clouds (they keep it longer).
const LIT = [[-12, C(.060, .074, .108), C(.034, .043, .064)], [-8, C(.004, .005, .008), C(.006, .006, .010)], [-6.5, C(0, 0, 0), C(.05, .018, .034)], [-4, C(.10, .036, .046), C(.46, .13, .16)], [-1.5, C(.60, .21, .17), C(.76, .25, .16)], [1.5, C(1.25, .54, .26), C(.92, .44, .23)], [5, C(1.7, 1.1, .64), C(.98, .66, .41)], [13, C(1.85, 1.56, 1.2), C(1.06, .92, .74)], [40, C(1.95, 1.88, 1.76), C(1.14, 1.12, 1.07)], [90, C(1.95, 1.88, 1.76), C(1.14, 1.12, 1.07)]];
const _w = [0, 0, 0, 1];
export function weatherAt(h, out = _w) { let i = 0; while (i < WEATHER.length - 2 && WEATHER[i + 1][0] < h) i++; const a = WEATHER[i], b = WEATHER[i + 1], t = smoothstep(0, 1, clamp((h - a[0]) / (b[0] - a[0]))); for (let k = 0; k < 4; k++) out[k] = a[k + 1] + (b[k + 1] - a[k + 1]) * t; return out; }
const nearest = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 0]), 1, 1); t.needsUpdate = true; return t; };
export const SKY = {
  farHalf: 525, farAt: [80, 0], farRes: 1.22, fog: 0.00042, ground: [.20, .19, .14], moon: MOON, frag: FRAG,
  // Sunrise over the open sea (+X), noon 48 degrees high in the south (+Z), sunset over the hills (-X, a little north). The sun lingers near the horizon.
  sun(h, d) { const w = (h - 12) / 12 * Math.PI, k = Math.cos(w), y = k * (.72 + .28 * Math.abs(k)); return d.set(-Math.sin(w), y * .75 + .012, y * .80 - .13).normalize(); },
  exposure: (e) => 1.1 + 0.22 * (1 - smoothstep(6, 26, e)) + 0.55 * (1 - smoothstep(-4, 8, e)) + 1.15 * (1 - smoothstep(-12, -1, e)),
  envGain: (e) => 0.84 + 0.62 * (1 - smoothstep(0, 22, e)),
  keys: [
    { e: -14, zen: C(.0045, .0085, .026), hor: C(.017, .026, .052), glow: C(.004, .006, .014), sun: C(.20, .27, .42) },
    { e: -8, zen: C(.009, .020, .064), hor: C(.046, .062, .125), glow: C(.13, .060, .055), sun: C(.12, .16, .26) },
    { e: -4, zen: C(.020, .046, .130), hor: C(.115, .115, .190), glow: C(.46, .165, .075), sun: C(.10, .09, .13) },
    { e: 0, zen: C(.034, .086, .225), hor: C(.225, .215, .275), glow: C(.66, .245, .075), sun: C(1.15, .46, .19) },
    { e: 5, zen: C(.036, .118, .345), hor: C(.330, .355, .395), glow: C(.60, .325, .125), sun: C(3.0, 1.85, 1.0) },
    { e: 13, zen: C(.032, .152, .490), hor: C(.450, .560, .650), glow: C(.52, .39, .23), sun: C(4.4, 3.45, 2.45) },
    { e: 40, zen: C(.026, .182, .640), hor: C(.520, .740, .920), glow: C(.42, .42, .40), sun: C(5.6, 5.1, 4.5) },
    { e: 90, zen: C(.026, .182, .650), hor: C(.520, .750, .930), glow: C(.4, .4, .4), sun: C(5.8, 5.4, 4.9) }],
  // A fresh set for every sky: the textures belong to one renderer.
  get uniforms() { const n = nearest(); return { tNoise: { value: n }, tPuffA: { value: n }, tPuffB: { value: n }, uWx: { value: new THREE.Vector4(0, 0, 0, 1) }, uCDir: { value: C(0, 1, 0) }, uCLow: { value: C(0, 0, 0) }, uCHigh: { value: C(0, 0, 0) }, uMoon: { value: C(...MOON).normalize() }, uBelt: { value: C(0, 0, 0) }, uDusk: { value: new THREE.Vector2() }, uCloudSh: { value: new THREE.Vector4(3.2, 1.4, .6, 0) } }; },
  after(sky, e) {
    // Pale rock and sand throw warm light into the shade; without it every shadow is as blue as the sky.
    if (!sky.bounce) sky.scene.add((sky.bounce = new THREE.HemisphereLight('#ffe2bd', '#ffd3a0', 0))); sky.bounce.intensity = 0.62 * smoothstep(0, 24, e);
    const u = sky.cfg.uniforms; if (!sky.clouds) { const b = (sky.clouds = bakeSky(sky.renderer, sky.sun.shadow.mapSize.x >= 4096)); u.tNoise.value = b.noise; u.tPuffA.value = b.light; u.tPuffB.value = b.more; const end = sky.dispose; sky.dispose = function () { end.call(this); b.dispose(); }; }
    const w = sky.weather || weatherAt(sky.time); u.uWx.value.set(w[0], w[1], w[2], Math.max(1, w[3] || 1));
    let i = 0; while (i < LIT.length - 2 && LIT[i + 1][0] < e) i++; const a = LIT[i], b = LIT[i + 1], t = clamp((e - a[0]) / (b[0] - a[0])); u.uCLow.value.lerpVectors(a[1], b[1], t); u.uCHigh.value.lerpVectors(a[2], b[2], t);
    if (e > -7.2) { u.uCDir.value.copy(sky.sunDir); if (u.uCDir.value.y < .03) { u.uCDir.value.y = .03; u.uCDir.value.normalize(); } } else u.uCDir.value.copy(u.uMoon.value);
    const dusk = smoothstep(-13, -3, e) * (1 - smoothstep(4, 16, e)); u.uDusk.value.set(dusk, .10 + 1.20 * dusk); const p = smoothstep(-7, -2, e) * (1 - smoothstep(2, 9, e)); u.uBelt.value.set(.20 * p, .085 * p, .115 * p);
    u.uCloudSh.value.z = .80 - .42 * clamp(w[0] * .6 + w[1] * .7); u.uCloudSh.value.w = .42 * smoothstep(4, 16, e) * smoothstep(.1, .4, w[0] + w[1]);
  },
};
// Fixes the weather ('clear' | 'cumulus' | 'broken' | 'bands' | 'cirrus' | [cumulus, altocumulus, cirrus, bands]) or hands it back to the clock (null).
export function setWeather(sky, mood) { sky.weather = mood == null ? null : Array.isArray(mood) ? mood : MOODS[mood] || null; SKY.after(sky, sky.elevation); }
// Cloud shadows for lit materials: Object.assign(shader.uniforms, cloudShadow(ctx.sky).uniforms), put .glsl before main and multiply the direct sunlight by cloudLight(worldPos.xz).
export const cloudShadow = (sky) => ({ glsl: CLOUD_SHADOW, uniforms: { tCloudSh: sky.cfg.uniforms.tNoise, uCloudSh: sky.cfg.uniforms.uCloudSh, uCloudTime: sky.uniforms.uTime } });
