// Martian sky, sun/moon light, image-based lighting. setTime(hours 0..24).
import * as THREE from '../../lib/three.module.min.js';
import { FullScreenQuad } from '../../lib/addons/postprocessing/Pass.js';
import { clamp, lerp, smoothstep, GLSL_NOISE } from './noise.js'; import { Shadows } from './shadows.js';
// Two shadow cascades on one sun: light 0 = sharp box around the player, light 1 = whole crater, refreshed only when the sun moves.
// Only directional light 0 ever adds light; index 1 exists for its shadow map.
{
  const K = 'lights_fragment_begin', src = THREE.ShaderChunk[K], a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'), b = src.indexOf('#pragma unroll_loop_end', a), e = src.indexOf('#endif', b) + 6;
  const D = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  // Lamps that are off or out of reach are skipped per pixel: by day that is all of them.
  if (a > 0 && !src.includes('SUN_CASCADE')) THREE.ShaderChunk[K] = src.slice(0, a).replaceAll(D, `if ( directLight.visible ) { ${D} }`) + `#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) // SUN_CASCADE
  { DirectionalLight sunL = directionalLights[ 0 ]; getDirectionalLightInfo( sunL, directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
    if ( receiveShadow ) { vec3 c0 = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; vec2 q = abs( c0.xy - .5 ) * 2.; float k = smoothstep( .86, .97, max( q.x, q.y ) ), sh = 1.;
      DirectionalLightShadow s0 = directionalLightShadows[ 0 ], s1 = directionalLightShadows[ 1 ];
      if ( k < 1. ) sh = getShadow( directionalShadowMap[ 0 ], s0.shadowMapSize, s0.shadowIntensity, s0.shadowBias, s0.shadowRadius, vDirectionalShadowCoord[ 0 ] );
      if ( k > 0. ) sh = mix( sh, getShadow( directionalShadowMap[ 1 ], s1.shadowMapSize, s1.shadowIntensity, s1.shadowBias, s1.shadowRadius, vDirectionalShadowCoord[ 1 ] ), k );
      directLight.color *= sh; }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
#endif` + src.slice(e);
}
const C = (r, g, b) => new THREE.Vector3(r, g, b);
const KEYS = [ // sun elevation in degrees -> linear colours
  { e: -14, zen: C(.011, .014, .032), hor: C(.034, .034, .06), glow: C(.01, .012, .03), sun: C(.30, .40, .66) },
  { e: -5, zen: C(.024, .024, .055), hor: C(.10, .078, .10), glow: C(.10, .20, .42), sun: C(.09, .12, .22) },
  { e: 1, zen: C(.085, .062, .085), hor: C(.36, .20, .15), glow: C(.42, .66, 1.05), sun: C(1.1, .75, .55) },
  { e: 12, zen: C(.27, .23, .30), hor: C(.86, .57, .46), glow: C(.80, .74, .78), sun: C(4.1, 3.1, 2.3) },
  { e: 40, zen: C(.42, .38, .48), hor: C(1.10, .82, .73), glow: C(.6, .54, .52), sun: C(5.4, 4.85, 4.2) },
  { e: 90, zen: C(.46, .42, .52), hor: C(1.15, .87, .78), glow: C(.5, .47, .46), sun: C(5.7, 5.2, 4.6) },
];
const FRAG = /* glsl */`
uniform vec3 uZen,uHor,uGlow,uSunDir,uSunCol,uGround;uniform float uNight,uTime,uEnv;varying vec3 vDir;${GLSL_NOISE}
void main(){vec3 d=normalize(vDir);float up=max(d.y,0.);
 vec3 c=mix(uHor,uZen,pow(smoothstep(0.,.75,up),.55));
 float m=max(dot(d,uSunDir),0.);
 c+=uGlow*(.55*pow(m,6.)+.9*pow(m,48.)+2.5*pow(m,600.))*smoothstep(-.12,.05,d.y+.02);
 vec2 q=d.xz/(up+.22);float cl=fbm2(q*vec2(1.1,2.6)+uTime*.002);cl=smoothstep(.5,.85,cl)*smoothstep(.02,.3,up);
 c=mix(c,c*1.18+uSunCol*.02,cl*.6);
 if(uEnv<.5){c+=uSunCol*6.*smoothstep(.99994,.99998,m)*step(.02,1.-uNight);
  if(uNight>.01&&d.y>0.){vec3 s=floor(d*190.);float h=hash13(s);vec3 f=fract(d*190.)-.5;c+=uNight*step(.9965,h)*smoothstep(.45,.0,length(f))*vec3(.8,.85,1.)*(.3+1.6*hash13(s+4.))*(.8+.2*sin(uTime*2.+h*900.));}}
 c=mix(c,uGround,smoothstep(.0,-.12,d.y)*uEnv);
 gl_FragColor=vec4(c,1.);}`;
// What another world may change: keys (colours by sun elevation), frag (sky shader), uniforms (extra), sun(hour, out), farHalf (half size of the wide shadow),
// fog (density), exposure(elevation), ground (colour factor), envGain(elevation), moon (direction of the light at night)
export const MARS = {
  keys: KEYS, frag: FRAG, farHalf: 245, fog: 0.00085, ground: [.30, .17, .12], moon: [0.35, 0.8, 0.45],
  // Sunrise +X, noon tilted to +Z, sunset -X.
  sun(h, d) { const w = (h - 12) / 24 * Math.PI * 2, y = Math.cos(w); return d.set(-Math.sin(w), y * 0.84, y * 0.40 + 0.16).normalize(); },
  // The eye adapts: exposure rises as the sun goes down.
  exposure: (e) => 1.1 + 0.35 * (1 - smoothstep(8, 28, e)) + 0.75 * (1 - smoothstep(-2, 10, e)) + 0.9 * (1 - smoothstep(-10, 0, e)), envGain: (e) => 1.15 + 0.55 * (1 - smoothstep(0, 22, e)),
};
export class Sky {
  constructor(renderer, scene, quality, config = {}) {
    const cfg = (this.cfg = { ...MARS, ...config });
    this.renderer = renderer; this.scene = scene; this.lean = !!quality.lean;
    this.sunDir = new THREE.Vector3(); this.sunColor = new THREE.Color(); this.fogColor = new THREE.Color(); this.night = 0; this.time = 16;
    // Shared uniforms: assets bind these objects by reference in custom shaders.
    this.uniforms = { uZen: { value: C(0, 0, 0) }, uHor: { value: C(0, 0, 0) }, uGlow: { value: C(0, 0, 0) }, uSunDir: { value: this.sunDir }, uSunCol: { value: C(0, 0, 0) }, uGround: { value: C(.13, .08, .06) }, uNight: { value: 0 }, uTime: { value: 0 } };
    // The sky is always around the camera (mat3), however far that goes; vDir is a place in the world, the shader takes the camera off again. It stands behind everything (z = w). In the water mirror the slanted near plane has to cut off what is below the surface; from high up that would be the sky just above the horizon too, so that part is put behind everything there as well.
    const mat = (env) => new THREE.ShaderMaterial({ defines: { LEAN_DRY: 1 }, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { ...this.uniforms, ...(cfg.uniforms || {}), uEnv: { value: env } }, vertexShader: 'varying vec3 vDir;uniform float uEnv;void main(){vDir=position+cameraPosition;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);if(uEnv<.5){if(projectionMatrix[0][2]==0.&&projectionMatrix[1][2]==0.)p.z=p.w;else if(position.y>-1.&&vDir.y<20.)p.z=p.w*.9999;}gl_Position=p;}', fragmentShader: cfg.frag });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(2800, 48, 32), mat(0)); this.mesh.renderOrder = 1000; /* after all solid things: only sky that is seen is computed */ this.mesh.frustumCulled = false; this.mesh.name = 'sky'; if (this.lean) this.picture(mat(0));
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat(1)));
    this.pmrem = this.lean ? null : new THREE.PMREMGenerator(renderer);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = quality.shadow > 0; const s = this.sun.shadow;
    s.mapSize.setScalar(quality.shadow || 512); s.radius = quality.shadowTaps === 1 ? 0.5 : 2.2; s.bias = -0.0004; s.normalBias = 0.05; this.setShadowExtent(quality.shadowExtent || 120);
    this.far = new THREE.DirectionalLight(0x000000, 1); this.far.castShadow = this.sun.castShadow; const f = this.far.shadow; f.mapSize.setScalar(this.farSize(quality.shadow)); f.radius = 1.6; f.bias = -0.0008; f.normalBias = 0.25; f.autoUpdate = false;
    { const c = f.camera; c.left = c.bottom = -cfg.farHalf; c.right = c.top = cfg.farHalf; c.near = 1; c.far = Math.max(800, cfg.farHalf * 3); c.updateProjectionMatrix(); }
    this.fill = new THREE.HemisphereLight(0xffffff, 0x000000, 0);
    this.scene.fog = new THREE.FogExp2(0xffffff, cfg.fog);
    this.scene.add(this.mesh, this.sun, this.sun.target, this.far, this.far.target, this.fill); this.window = { pos: new THREE.Vector3(), aim: new THREE.Vector3() }; this._shDir = new THREE.Vector3(); this.tick = 0; this.shadows = new Shadows(this, quality); this.bakeEnvironment(); this.setTime(14.3); this.blendEnvironment(); this.refreshShadows();
  }
  // Lean: the sky is painted into a panorama, a strip per frame, and the screen only looks it up. Clouds drift slowly enough for that. Height is stretched
  // towards the horizon, where most is to be seen; the sun itself is drawn sharp on top.
  picture(m) {
    const W = 2560, H = 896, n = 40, rt = (this.pano = new THREE.WebGLRenderTarget(W, H, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping })), g = new THREE.PlaneGeometry(2, 2, 96, 40), s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), q = new THREE.Mesh(g, m), r = this.renderer; let at = 0;
    m.side = THREE.DoubleSide; m.depthTest = false; m.vertexShader = 'varying vec3 vDir;void main(){float a=position.x*3.14159265,t=position.y*.5+.5;t=t*t*1.64-.07;vDir=vec3(cos(a)*cos(t),sin(t),sin(a)*cos(t))*50.;gl_Position=vec4(position.xy,0.,1.);}'; q.frustumCulled = false; s.add(q);
    this.paint = (all) => { const k = r.getRenderTarget(), ac = r.autoClear, moved = Math.abs(this.time - (this.painted ?? 99)) > 0.12; r.autoClear = false; rt.scissorTest = true; if (all || moved) { this.painted = this.time; rt.scissor.set(0, 0, W, H); } else { rt.scissor.set(at * W / n, 0, W / n, H); if (++at >= n) { at = 0; this.painted = this.time; } } r.setRenderTarget(rt); r.render(s, cam); r.setRenderTarget(k); r.autoClear = ac; };
    this.mesh.material.dispose(); this.mesh.material = new THREE.ShaderMaterial({ defines: { LEAN_DRY: 1 }, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { ...this.uniforms, tSky: { value: rt.texture } }, vertexShader: 'varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);p.z=p.w;gl_Position=p;}',
      fragmentShader: 'varying vec3 vDir;uniform sampler2D tSky;uniform vec3 uSunDir,uSunCol;uniform float uNight;void main(){vec3 d=normalize(vDir);float t=asin(clamp(d.y,-1.,1.)),a=atan(d.z,d.x)*.15915494+.5;gl_FragColor=vec4(textureLod(tSky,vec2(a,sqrt(max((t+.07)/1.64,0.))),0.).rgb+uSunCol*6.*smoothstep(.99990,.99997,dot(d,uSunDir))*(1.-uNight)*step(-.012,uSunDir.y),1.);}' });
    this.panoFree = () => { rt.dispose(); g.dispose(); m.dispose(); this.mesh.material.dispose(); };
  }
  setShadowExtent(e) { this.extent = e; const c = this.sun.shadow.camera; c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = 700; c.updateProjectionMatrix(); }
  setTime(h) {
    this.time = ((h % 24) + 24) % 24; const F = this.cfg, KEYS = F.keys, d = F.sun(this.time, this.sunDir);
    const e = Math.asin(d.y) * 57.2958; let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].e < e) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = clamp((e - A.e) / (B.e - A.e)), u = this.uniforms;
    u.uZen.value.lerpVectors(A.zen, B.zen, t); u.uHor.value.lerpVectors(A.hor, B.hor, t); u.uGlow.value.lerpVectors(A.glow, B.glow, t); u.uSunCol.value.lerpVectors(A.sun, B.sun, t);
    this.night = u.uNight.value = 1 - smoothstep(-9, 4, e); this.elevation = e;
    this.exposure = F.exposure(e);
    this.lightDir = e > -4 ? d.clone() : new THREE.Vector3(...F.moon).normalize(); // a moon stands in at night
    if (this.lightDir.y < 0.06) { this.lightDir.y = 0.06; this.lightDir.normalize(); }
    const s = u.uSunCol.value; this.sunColor.setRGB(s.x, s.y, s.z); this.sun.color.copy(this.sunColor); this.sun.intensity = 1;
    u.uGround.value.copy(C(...F.ground)).multiply(u.uHor.value).addScaledVector(s, 0.018);
    const f = u.uHor.value, z = u.uZen.value; this.fogColor.setRGB(lerp(z.x, f.x, .6), lerp(z.y, f.y, .6), lerp(z.z, f.z, .6)); this.scene.fog.color.copy(this.fogColor);
    this.scene.environmentIntensity = F.envGain(e); F.after?.(this, e);
    this.dirty = true; this.refreshShadows(false);
  }
  // The world-wide shadow map (shadows.js). force: draw it whole in the next frame. Otherwise it is renewed bit by bit once the sun has moved about 0.2 degrees.
  refreshShadows(force = true) { const S = this.shadows; if (force) { S.wantAll = true; S.wantFar = false; } else if (!(this._shDir.dot(this.lightDir) > 0.999994)) S.wantFar = true; }
  farSize(n) { return Math.round(Math.min(4096, n || 512) * (this.cfg.farRes || 1) / 8) * 8; } // a wider map gets more points, so it stays as sharp
  aim(l) { l.position.copy(this.lightDir).multiplyScalar(Math.max(400, this.cfg.farHalf * 1.4)); const [x, z] = this.cfg.farAt || [0, 0]; l.target.position.set(x, 20, z); l.position.add(l.target.position); l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
  // Shadow settings can change while the world runs: size and reach of the near map, how often its cached part is renewed, softness.
  setQuality(q) { const s = this.sun.shadow, n = q.shadow || 512, S = this.shadows; S.every = q.shadowEvery || 4; s.radius = q.shadowTaps === 1 ? 0.5 : 2.2; if (s.mapSize.x === n && this.extent === q.shadowExtent) return; s.mapSize.setScalar(n); this.far.shadow.mapSize.setScalar(this.farSize(n)); this.setShadowExtent(q.shadowExtent || 120); S.resize(); }
  // Image-based light for the whole day is prefiltered once; while time passes two entries are mixed into one fixed texture.
  // (Handing Three.js a new environment texture makes it re-check every material's program, which is a visible hitch.)
  bakeEnvironment() {
    const H = [0, 5]; for (let h = 5.4; h < 8; h += 0.3) H.push(h); for (let h = 8; h < 16.2; h += 1) H.push(h); for (let h = 16.3; h < 19.4; h += 0.3) H.push(h); H.push(20, 24.001); if (this.lean) return this.bakeHarmonics(H);
    this.envs = H.map((h) => { this.setTime(h); return { h, rt: this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: 128 }) }; }); const t = this.envs[0].rt; const e = (this.env = new THREE.WebGLRenderTarget(t.width, t.height, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false })); e.texture.mapping = THREE.CubeUVReflectionMapping; e.texture.name = 'environment';
    this.mixQ = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { a: { value: null }, b: { value: null }, t: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 v;uniform sampler2D a,b;uniform float t;void main(){gl_FragColor=mix(texture2D(a,v),texture2D(b,v),t);}' })); this.scene.environment = e.texture;
  }
  // Lean: the sky light of every hour as nine harmonics (see lean.js), measured from the same sky.
  bakeHarmonics(H) {
    const r = this.renderer, W = 64, h = 32, rt = new THREE.WebGLRenderTarget(W, h, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), px = new Float32Array(W * h * 4), keep = r.getRenderTarget(), g = new THREE.PlaneGeometry(2, 2, W, h), m = this.envScene.children[0].material.clone(); m.uniforms = this.envScene.children[0].material.uniforms; m.side = THREE.DoubleSide; m.depthTest = false;
    m.vertexShader = 'varying vec3 vDir;void main(){float a=position.x*3.14159265,t=position.y*1.57079633;vDir=vec3(cos(a)*cos(t),sin(t),sin(a)*cos(t))*50.;gl_Position=vec4(position.xy,0.,1.);}'; const s = new THREE.Scene(), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), q = new THREE.Mesh(g, m); q.frustumCulled = false; s.add(q);
    this.envs = H.map((hour) => { this.setTime(hour); r.setRenderTarget(rt); r.render(s, c); r.readRenderTargetPixels(rt, 0, 0, W, h, px); return { h: hour, sh: harmonics(px, W, h) }; }); r.setRenderTarget(keep); rt.dispose(); g.dispose(); m.dispose(); this.sh = new Float32Array(27);
  }
  fillLean(P) { const g = this.scene.environmentIntensity, s = this.sh; for (let i = 0; i < 9; i++) P.set(10 + i, s[i * 3] * g, s[i * 3 + 1] * g, s[i * 3 + 2] * g); }
  blendEnvironment() {
    if (this.lean) { const E = this.envs, h = this.time; let i = 0; while (i < E.length - 2 && E[i + 1].h < h) i++; const t = clamp((h - E[i].h) / (E[i + 1].h - E[i].h)), a = E[i].sh, b = E[i + 1].sh; for (let k = 0; k < 27; k++) this.sh[k] = a[k] + (b[k] - a[k]) * t; this._envT = h; this.dirty = false; return; }
    const E = this.envs, h = this.time; let i = 0; while (i < E.length - 2 && E[i + 1].h < h) i++; const u = this.mixQ.material.uniforms, r = this.renderer, rt = r.getRenderTarget(); u.a.value = E[i].rt.texture; u.b.value = E[i + 1].rt.texture; u.t.value = clamp((h - E[i].h) / (E[i + 1].h - E[i].h)); r.setRenderTarget(this.env); this.mixQ.render(r); r.setRenderTarget(rt); this._envT = h; this.dirty = false;
  }
  update(time, focus) {
    this.uniforms.uTime.value = time; this.tick++; if (this.dirty && Math.abs(this.time - this._envT) > 0.001) this.blendEnvironment();
    // Shadow box follows the focus, snapped to texels so edges do not crawl. shadows.js decides when it really moves there.
    const L = this.lightDir, w = this.window, t = w.aim, texel = 2 * this.extent / this.sun.shadow.mapSize.x;
    const right = _a.set(L.z, 0, -L.x).normalize(), up = _b.crossVectors(L, right); const px = Math.round(focus.dot(right) / texel) * texel, py = Math.round(focus.dot(up) / texel) * texel, pz = focus.dot(L);
    t.set(0, 0, 0).addScaledVector(right, px).addScaledVector(up, py).addScaledVector(L, pz); w.pos.copy(t).addScaledVector(L, 350);
  }
  dispose() { if (!this.lean) { this.pmrem.dispose(); this.env.dispose(); for (const e of this.envs) e.rt.dispose(); this.mixQ.material.dispose(); } this.panoFree?.(); this.shadows.dispose(); }
}
// Light falling on a surface from all sides, as a polynomial of its direction (order 2, already weighted for a matte surface). Rows of the picture run from below to above.
function harmonics(px, W, H) {
  const L = Array.from({ length: 9 }, () => [0, 0, 0]); for (let j = 0; j < H; j++) { const t = ((j + 0.5) / H - 0.5) * Math.PI, y = Math.sin(t), c = Math.cos(t), w = c * (Math.PI / H) * (2 * Math.PI / W); for (let i = 0; i < W; i++) { const a = ((i + 0.5) / W * 2 - 1) * Math.PI, x = Math.cos(a) * c, z = Math.sin(a) * c, o = (j * W + i) * 4, B = [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y]; for (let k = 0; k < 9; k++) for (let n = 0; n < 3; n++) L[k][n] += Math.min(px[o + n], 30) * B[k] * w; } }
  const N = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274], A = [Math.PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398], out = new Float32Array(27); for (let k = 0; k < 9; k++) for (let n = 0; n < 3; n++) out[k * 3 + n] = L[k][n] * N[k] * N[k] * A[k]; return out;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
