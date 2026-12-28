// The lean way of drawing, for phones and headsets: the scene goes straight to the canvas (or the headset), once, with multisampling and without
// any picture in between. What the big pipeline does afterwards with whole pictures happens here inside every material:
//   grade: exposure, film curve and saturation at the end of each shader that draws to the canvas, also in shaders written by hand
//   sky light: nine harmonics instead of a prefiltered picture
//   sea: what lies under the water line loses its colours on the way to the eye, so the water surface itself needs no picture of the scene
// All this is added in one place, when a shader is handed to the graphics card (installLean). Shaders may ask #ifdef LEAN. Values that all of them
// share live in one uniform block (Globals), written once per frame.
import * as THREE from '../../lib/three.module.min.js';
import { seaFar } from '../island/air.js';
const N = 32; // vec4s in the block
export const BLOCK = `layout(std140) uniform LeanU { highp vec4 uLn[${N}]; };
#define LEAN_SEA_ON uLn[0].z
vec3 leanSH(vec3 n){return max(uLn[10].xyz+uLn[11].xyz*n.y+uLn[12].xyz*n.z+uLn[13].xyz*n.x+uLn[14].xyz*(n.x*n.y)+uLn[15].xyz*(n.y*n.z)+uLn[16].xyz*(3.*n.z*n.z-1.)+uLn[17].xyz*(n.x*n.z)+uLn[18].xyz*(n.x*n.x-n.y*n.y),vec3(0.));}`;
// 0 exposure, saturation, sea on, time | 1 loss along the view (rgb), night | 2 loss of the light on its way down (rgb), 1/mu | 3 shallow colour, clarity | 4 deep colour
// 5 light the water sends back | 6 colour of the distance seen from inside | 7 loss along the view from inside | 8 direction of the sun in the water, strength of the caustics
// 9 fog, density | 10-18 sky light | 19 sun direction, sun height | 20-27 hulls: x, z, axis; half length, half width | 28 free | 29 light in the air, density
const TAIL_COMMON = /* glsl */`
in highp vec3 vLW;
vec3 leanGrade(vec3 c){c*=uLn[0].x;vec3 v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);
 v=clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);v=max(mix(vec3(dot(v,vec3(.2126,.7152,.0722))),v,uLn[0].y),0.);
 return mix(v*12.92,1.055*pow(max(v,vec3(1e-5)),vec3(.41666))-.055,step(.0031308,v));}
bool leanDry(vec3 p){if(p.y<-.75)return false;for(int i=20;i<28;i+=2){vec4 h=uLn[i];vec2 s=uLn[i+1].xy;if(s.x<=0.)continue;vec2 d=p.xz-h.xy;float x=abs(dot(d,h.zw)),z=dot(d,vec2(-h.w,h.z))/s.x;if(abs(z)<1.&&x<s.y*.86*(1.-pow(abs(z),2.6)))return true;}return false;}
vec3 leanSea(vec3 c,vec3 r){if(uLn[0].z<.5)return c;float cy=cameraPosition.y,y=cy+r.y;
 if(cy>0.){if(y>=0.)return c;float l=max(length(r),1e-3),s=-r.y/l;if(leanDry(cameraPosition+r))return c;float dr=-y,path=dr/sqrt(1.-.5625*(1.-s*s));vec3 wc=mix(uLn[3].xyz,uLn[4].xyz,smoothstep(2.5,10.,dr));
  c*=exp(-uLn[2].xyz*dr*.95*uLn[2].w);c=c*exp(-uLn[1].xyz*path)+wc*uLn[5].xyz*(1.-exp(-(uLn[4].w>0.?uLn[1].xyz*1.15:vec3(.30,.10,.085)*uLn[3].w)*(path+dr*.8*uLn[2].w)));
  // where the surface fades out (LEAN_MAIN of the water) this is all there is of the sea: it ends in the haze, not at an edge
  float hz=uLn[9].w*l,q=${seaFar('l', 'uLn[9].w')};return q>1500.?mix(c,uLn[9].xyz,max(1.-exp(-hz*hz),smoothstep(1800.,3800.,q))*smoothstep(1500.,3300.,q)):c;}
 float t=length(r);if(y>0.)t*=cy/(cy-y);else c*=exp(-uLn[2].xyz*.6*-y);vec3 k=exp(-uLn[7].xyz*t);return c*k+uLn[6].xyz*(.42+.95*smoothstep(-.9,1.,r.y/max(length(r),1e-3)))*(1.-k);}
`;
const TAIL_MAIN = /* glsl */`
// Sunlight scattered in the air on the way to the eye (the big pipeline marches it through the shadow maps; here up to two thirds of it count as lit, less when the sun is low and hills stand in the way).
vec3 leanAir(vec3 r){float l=length(r),L=min(l,300.),m=dot(r,uLn[19].xyz)/max(l,1e-3),h=max(cameraPosition.y+r.y*min(1.,L/max(l,1e-3))*.5,0.);return uLn[29].xyz*((.00022+.00085*exp(-h*.1))*uLn[29].w*(1.-exp(-L*.0022))*454.*(.185/pow(1.3844-1.24*m,1.5)+.03)*mix(.22,.66,smoothstep(.05,.45,uLn[19].y)));}
void main(){leanInner();vec4 o=LEAN_OUT;
#ifdef LEAN_PLAIN
#elif defined(LEAN_ADD)
 vec3 c=leanGrade(max(o.rgb,0.)*o.a);LEAN_OUT=vec4(c,1.);
#elif defined(LEAN_PRE)
 float a=clamp(o.a,0.,1.);vec3 c=a>.004?leanGrade(max(o.rgb,0.)/a+(cameraPosition.y>0.?leanAir(vLW):vec3(0.)))*a:leanGrade(max(o.rgb,0.));LEAN_OUT=vec4(c,a);
#else
 vec3 c=max(o.rgb,0.);
#ifdef LEAN_LEAF
 c*=.73;
#endif
#ifndef LEAN_DRY
 c=leanSea(c,vLW);
#else
 if(cameraPosition.y<0.)c=leanSea(c,normalize(vLW)*1e5); // the sky as seen from inside the sea, in the gap where surface and bed end
#endif
 if(cameraPosition.y>0.)c+=leanAir(vLW);
 c=leanGrade(c)+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;LEAN_OUT=vec4(c,o.a);
#endif
}`;
const TAIL_VS = /* glsl */`
out highp vec3 vLW;
void main(){leanInner();float w=gl_Position.w;vec3 v=vec3((gl_Position.x+projectionMatrix[2][0]*w)/projectionMatrix[0][0],(gl_Position.y+projectionMatrix[2][1]*w)/projectionMatrix[1][1],-w);vLW=transpose(mat3(viewMatrix))*v;
 // things under water waver a little, as if seen through the moving surface
 float y=vLW.y+cameraPosition.y;if(uLn[0].z>.5&&cameraPosition.y>0.&&y<-.05&&projectionMatrix[3][3]<.5){vec2 q=vLW.xz+cameraPosition.xz;gl_Position.xy+=vec2(sin(q.x*1.7+q.y*1.1+uLn[0].w*1.9),.6*sin(q.y*2.1-q.x*.8+uLn[0].w*2.3))*min(-y,1.5)*.022*projectionMatrix[1][1];}}`;
const MAIN = /void\s+main\s*\(\s*(void)?\s*\)/g, HEAD = 'uniform mat4 viewMatrix;';
export function leanShader(src, frag) {
  if (!src.startsWith('#version 300 es') || !src.includes(HEAD)) return src; // raw shaders only bake pictures
  const canvas = /vec4 linearToOutputTexel\( vec4 value \) \{\s*return sRGBTransferOETF/.test(src); src = src.replace('#version 300 es', '#version 300 es\n#define LEAN 1');
  if (!frag) return src.replace(MAIN, 'void leanInner()') + '\n' + BLOCK + TAIL_VS;
  src = src.replace(HEAD, `${HEAD}\n${BLOCK}`); if (!canvas) return src;
  return src.replace(MAIN, 'void leanInner()').replace(/return sRGBTransferOETF\([^;]*;/, (m) => `\n#ifdef LEAN_PLAIN\n${m}\n#else\nreturn value;\n#endif\n`) + `\n#define LEAN_OUT ${/out highp vec4 pc_fragColor/.test(src) ? 'pc_fragColor' : 'gl_FragColor'}\n` + TAIL_COMMON + TAIL_MAIN;
}
{ // Parts of three.js that every lit material shares. Without LEAN they stay as they are.
  const C = THREE.ShaderChunk, put = (k, a, b) => { if (C[k].includes('LEAN')) return; if (!C[k].includes(a)) throw new Error('lean: ' + k); C[k] = C[k].replace(a, b); };
  put('lights_fragment_end', '#if defined( RE_IndirectDiffuse )', `#if defined( LEAN ) && defined( STANDARD ) && defined( RE_IndirectSpecular )
	iblIrradiance += leanSH( inverseTransformDirection( geometryNormal, viewMatrix ) );
	radiance += leanSH( inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix ) ) * RECIPROCAL_PI;
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += leanSH( inverseTransformDirection( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ) ) * RECIPROCAL_PI;
	#endif
#endif
#if defined( RE_IndirectDiffuse )`);
  // three.js encodes the fog colour for the display when it draws to the canvas; here all light stays linear until the grade
  put('fog_fragment', 'gl_FragColor.rgb, fogColor,', 'gl_FragColor.rgb, /* LEAN */ leanFog,'); C.fog_pars_fragment.includes('LEAN') || (C.fog_pars_fragment = C.fog_pars_fragment.replace('uniform vec3 fogColor;', 'uniform vec3 fogColor;\n\t#ifdef LEAN\n\t\t#define leanFog uLn[9].xyz\n\t#else\n\t\t#define leanFog fogColor\n\t#endif'));
  // matte things: the highlight is so wide that a share of the light replaces it
  put('lights_physical_pars_fragment', 'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', `#ifdef LEAN
	if ( material.roughness > .74 ) reflectedLight.directSpecular += irradiance * material.specularColor * .11; else
	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );`);
}
export function installLean(renderer) { const gl = renderer.getContext(), up = gl.shaderSource.bind(gl); gl.shaderSource = (s, src) => up(s, leanShader(src, gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER)); }

const _v = new THREE.Vector3(), _c = new THREE.Color();
export class LeanPipeline {
  constructor(renderer, quality) {
    this.r = renderer; this.q = quality; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = quality.shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
    this.settings = { exposure: 0.92, bloom: 0, bloomThreshold: 1.6, ao: 0, rays: 0, shafts: 0, dust: 0, vignette: 0, saturation: 1.06, sharpen: 0, farBlur: 0 }; Object.assign(this, { lean: true, taa: false, scale: quality.scale || 1, frameN: 0, movers: [], gpuMs: 0, loose: true, timed: false, part: null, at: [2, 2, 1], W: 2, H: 2, iW: 2, iH: 2, reset: true, hands: false, jitter: [0, 0], stats: { calls: 0, tris: 0 }, lamps: [], seen: new WeakSet(), slimmed: new WeakSet(), age: 0 });
    const far = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); far.needsUpdate = true; this.A = { depthTexture: far }; // particles ask for the depth of the scene: here the depth test does that, and this says "nothing near"
    this.g = new Float32Array(N * 4); const gl = renderer.getContext(); this.ubo = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferData(gl.UNIFORM_BUFFER, this.g.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
  }
  set(i, x = 0, y = 0, z = 0, w) { const g = this.g; i *= 4; g[i] = x; g[i + 1] = y; g[i + 2] = z; if (w !== undefined) g[i + 3] = w; }
  setAir({ density = 1 } = {}) { this.air = density; } setMovers(l) { this.movers = l; }
  setSize(w, h, dpr = 1) { this.at = [w, h, dpr]; const k = dpr * this.scale; this.W = this.iW = Math.max(2, Math.round(w * k)); this.H = this.iH = Math.max(2, Math.round(h * k)); if (this.r.xr.isPresenting) return; this.r.setPixelRatio(k); this.r.setSize(w, h, false); }
  setScale(s) { if (Math.abs(s - this.scale) < 0.01) return; this.scale = s; this.setSize(...this.at); }
  // Phones and headsets have little memory: what the graphics card has got is not kept a second time. Left alone are small things, everything that
  // changes, skinned bodies (their shapes are used again for the next person) and what is marked with geometry.userData.keep or texture.userData.keep.
  slim(o) {
    if (o.renderOrder >= 8900) return;
    const g = o.geometry; if (g && !o.isSkinnedMesh && !g.userData.keep && !this.seen.has(g)) { this.seen.add(g); if (!o.isBatchedMesh && !g.boundingSphere && g.attributes.position && !g.attributes.position.isInterleavedBufferAttribute) g.computeBoundingSphere(); for (const a of [g.index, ...Object.values(g.attributes)]) if (a?.array?.byteLength > 4e4 && a.usage === THREE.StaticDrawUsage && !a.isInstancedBufferAttribute && !a.isInterleavedBufferAttribute) { const f = a.onUploadCallback; a.onUploadCallback = function () { f.call(this); this.array = new this.array.constructor(0); }; } }
    for (const m of [].concat(o.material || [])) { if (this.slimmed.has(m)) continue; this.slimmed.add(m); const T = new Set(); for (const k in m) if (m[k]?.isTexture) T.add(m[k]); for (const u of Object.values({ ...m.uniforms, ...m.userData.uniforms })) if (u?.value?.isTexture) T.add(u.value); for (const t of T) this.slimTexture(t); }
  }
  slimTexture(t) { const i = t.image; if (this.seen.has(t) || t.userData.keep || t.isRenderTargetTexture || !i) return; this.seen.add(t); const size = i.data?.byteLength || (i.width || 0) * (i.height || 0) * 4, canvas = typeof HTMLCanvasElement !== 'undefined' && i instanceof HTMLCanvasElement; if (size < 2e5 || !(canvas || i.data) || t.type === THREE.FloatType || (canvas && (this.frameN || size < 4e6))) return; /* small drawings and later ones may change: boards, pages, panels */ const f = t.onUpdate; t.onUpdate = (x) => { f?.(x); t.source = new THREE.Source({ width: i.width, height: i.height, depth: i.depth, data: null }); /* others may still use the same picture */ }; }
  // Materials that arrive in the scene are fitted once: how they mix with the picture behind decides how they are graded.
  adopt(root, over) {
    root.traverse((o) => { if (o.isPointLight || o.isSpotLight) { if (!this.lamps.includes(o) && !o.userData.lean) { this.lamps.push(o); o.layers.disableAll(); } return; } if (!o.material || this.seen.has(o)) return; this.seen.add(o); this.slim(o);
      for (const m of [].concat(o.material)) { if (this.seen.has(m)) continue; this.seen.add(m); if (over) { m.depthTest = true; m.depthWrite = false; } const D = o.renderOrder >= 8900 ? 'LEAN_PLAIN' : m.blending === THREE.AdditiveBlending || (m.blending === THREE.CustomBlending && m.blendDst === THREE.OneFactor) ? 'LEAN_ADD' : m.blending === THREE.CustomBlending && m.blendSrc === THREE.OneFactor ? 'LEAN_PRE' : ''; const leaf = !D && (m.alphaTest > 0 || m.alphaToCoverage); if (D || leaf) { m.defines = { ...m.defines, [D || 'LEAN_LEAF']: 1 }; m.needsUpdate = true; } } });
  }
  // Real lamps cost every pixel of every lit thing. A fixed number of stand-ins takes over the ones that matter most here.
  lights(scene, eye) {
    const n = this.q.lamps ?? 2; if (!this.stand) { this.stand = Array.from({ length: n }, () => { const l = new THREE.PointLight(0xffffff, 0, 10, 2); l.userData.lean = true; scene.add(l); return l; }); this.spot = new THREE.SpotLight(0xffffff, 0, 40, 0.5, 0.8, 1); this.spot.userData.lean = true; scene.add(this.spot, this.spot.target); }
    const best = (this.best ??= []); best.length = 0; let sp = null; for (const l of this.lamps) { if (!(l.intensity > 0) || !l.visible) continue; let on = true, top = l; for (let p = l.parent; p; p = p.parent) { if (!p.visible) { on = false; break; } top = p; } if (!on || top !== scene) continue; if (l.isSpotLight) { if (!sp || l.intensity > sp.intensity) sp = l; continue; } const d = _v.setFromMatrixPosition(l.matrixWorld).distanceTo(eye); l._w = l.intensity / (4 + d * d) * (l.distance && d > l.distance + 60 ? 0.05 : 1); best.push(l); }
    best.sort((a, b) => b._w - a._w); this.stand.forEach((s, i) => { const l = best[i]; if (!l) { s.intensity = 0; return; } s.color.copy(l.color); s.intensity = l.intensity; s.distance = l.distance; s.decay = l.decay; s.position.setFromMatrixPosition(l.matrixWorld); });
    const s = this.spot; if (sp) { s.color.copy(sp.color); s.intensity = sp.intensity; s.distance = sp.distance; s.angle = sp.angle; s.penumbra = sp.penumbra; s.decay = sp.decay; s.position.setFromMatrixPosition(sp.matrixWorld); s.target.position.setFromMatrixPosition(sp.target.matrixWorld); } else s.intensity = 0;
  }
  // Everything that has to happen before the picture: waves, shadow maps, shared values.
  before({ scene, camera, overlay, water, sky, time = 0 }) {
    const r = this.r, s = this.settings, gl = r.getContext(), xr = r.xr.enabled; r.xr.enabled = false; r.info.reset(); camera.layers.enable(1); camera.updateMatrixWorld(); this.adopt(scene, false); if (overlay) this.adopt(overlay, true); scene.updateMatrixWorld(); this.lights(scene, _v.setFromMatrixPosition(camera.matrixWorld).clone()); scene.updateMatrixWorld();
    const ac = r.autoClear; r.autoClear = true; this.sky = sky; if (sky) { sky.shadows.key = this; sky.shadows.ahead(scene, camera); } sky?.paint?.(this.reset);
    this.set(0, s.exposure * 1.25 * (sky?.exposure ?? 1) * (sky?.indoor ?? 1), s.saturation, water ? 1 : 0, time % 3600); if (sky) { sky.fillLean(this); { const f = scene.fog?.color; if (f) this.set(9, f.r, f.g, f.b, scene.fog.density || 0); } this.set(19, sky.lightDir.x, sky.lightDir.y, sky.lightDir.z, sky.night); const S = sky.sunColor; this.set(29, S.r, S.g, S.b, this.air ?? 1); } water?.fillLean?.(this, camera);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.g); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo); if (water) water.prepare(r, scene, camera); r.autoClear = ac; r.xr.enabled = xr; this.frameN++;
  }
  draw({ scene, camera, overlay }) { const r = this.r, ac = r.autoClear; r.autoClear = true; scene.matrixWorldAutoUpdate = false; r.render(scene, camera); scene.matrixWorldAutoUpdate = true; this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles }; if (overlay?.children.length) { r.autoClear = false; r.render(overlay, camera); } r.autoClear = ac; }
  render(o) { this.before(o); this.r.setRenderTarget(null); this.draw(o); this.reset = false; }
  // One picture for each eye, into the target of the headset. Called with renderer.xr off; the camera holds the pose of the head and a view that covers both eyes.
  renderXR(o) { const r = this.r; this.before(o); r.setRenderTarget(o.target ?? null); this.eyes = true; r.xr.enabled = true; try { this.draw(o); } finally { r.xr.enabled = false; this.eyes = false; } this.reset = false; }
  // The regulator of the headset, called every frame with the time since the last one. The resolution is fixed during a session, so other things give way
  // when frames come late: distance of fine detail, how often shadows are renewed, and last the sharpness at the edge of the view.
  xrPace(raw) {
    const X = (this.pace ??= { t: 0, n: 0, late: 0, best: 1 / 72, calm: 0, level: 0, hold: 3, lod: this.q.lod, every: this.q.shadowEvery }); if (!(raw > 0) || raw > 0.25) return; X.best = Math.min(X.best * 1.0002, Math.max(raw, 1 / 125)); X.t += raw; X.n++; if (raw > X.best * 1.45) X.late++; if (X.t < 1.5) return;
    const share = X.late / X.n; this.miss = share; this.fps = X.n / X.t; X.hold -= X.t; X.t = X.n = X.late = 0; X.calm = share < 0.01 ? X.calm + 1 : 0; let to = X.level; if (X.hold <= 0) { if (share > 0.06) to = Math.min(5, X.level + (share > 0.3 ? 2 : 1)); else if (X.calm > 14) to = Math.max(0, X.level - 1); } if (to === X.level) return;
    X.hold = to > X.level ? 2 : 20; X.calm = 0; X.level = to; this.strain(to);
  }
  strain(k) { const X = this.pace, q = this.q; q.lod = X.lod * [1, 0.85, 0.7, 0.6, 0.5, 0.45][k]; q.shadowEvery = X.every * (k > 1 ? 2 : 1); this.sky && (this.sky.shadows.every = q.shadowEvery); this.r.xr.setFoveation(Math.max(q.foveation ?? 0.5, [0, 0, 0, 0.7, 0.9, 1][k])); }
  timer() { return null; }
  dispose() { this.r.getContext().deleteBuffer(this.ubo); this.A.depthTexture.dispose(); for (const l of [...(this.stand || []), this.spot].filter(Boolean)) { l.removeFromParent(); l.dispose(); } }
}
void _c;
