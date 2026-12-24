// The sea of the bay. Passes: wave tiles + caustic mesh + ripples and trails -> planar reflection (or the view through the surface when
// submerged) -> [opaque scene, by the pipeline] -> one full-screen water pass that intersects the ray with the waves themselves.
import * as THREE from '../../../lib/three.module.min.js';
import { FullScreenQuad } from '../../../lib/addons/postprocessing/Pass.js';
import { Mirrors } from '../../core/mirrors.js'; import { rng, clamp, lerp, smoothstep } from '../../core/noise.js';
import { N_WAVES, MAX_BODIES, MAX_DROPS, MAX_STAMPS, VS_QUAD, FS_TILE, FS_NOISE, VS_CAUSTIC, FS_CAUSTIC, FS_SIM, FS_DERIVE, FS_TRAIL, FS_BLUR, VS_MOTES, FS_MOTES } from './water-sim-glsl.js';
import { MAX_HOLES, VS_WATER, FS_WATER, LEVELS, LEAN_HEIGHT, LEAN_MAIN } from './water-glsl.js'; import { leanSurface, Probe } from '../../core/lean-water.js';
import { SWELL, LAP_T, seaMap, seaSight, lapHeight, caveMask } from './water-maps.js';

const TILE_A = 33.7, TILE_B = 5.3, RIP = 51.2, TRAIL = 288, STEP = 1 / 60, WAVE_SPEED = 1.1, G = 9.81, SIGMA = 7.4e-5, TAU = Math.PI * 2;
const omega = (k) => Math.sqrt(G * k + SIGMA * k * k * k);
const quad = (fragmentShader, uniforms, extra = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS_QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra }));
const v4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());

// Random waves with whole wave numbers, so the patch tiles. rms = slope, fall = how fast slope drops towards short waves, wide = spread of directions.
function waveSet(seed, size, lo, hi, rms, dir, fall, wide) {
  const r = rng(seed), out = []; let e = 0, hh = 0;
  for (let i = 0; i < N_WAVES; i++) {
    const m = lo * Math.pow(hi / lo, (i + r()) / N_WAVES), a = dir + (r() + r() + r() - 1.5) * wide, x = Math.round(Math.cos(a) * m), z = Math.round(Math.sin(a) * m), n = Math.hypot(x, z) || 1, k = TAU * n / size, s = (0.6 + 0.8 * r()) * Math.pow(n / lo, -fall);
    out.push({ x: x || (z ? 0 : 1), z, w: omega(k), p: r() * TAU, amp: s / k }); e += s * s / 2; hh += (s / k) ** 2 / 2;
  }
  const f = rms / Math.sqrt(e); for (const w of out) w.amp *= f; return { waves: out, high: Math.sqrt(hh) * f };
}

export async function createWorld(ctx, opts = {}) {
  const { quality, sky, uniforms: U, layout: L } = ctx, R = ctx.renderer, lean = !!quality.lean, tier = lean ? 0 : quality.water ?? 2, map = await seaMap(ctx);
  await new Promise((r) => setTimeout(r)); const sight = seaSight(ctx), wdir = new THREE.Vector2(U.uWind.value.x, U.uWind.value.z).normalize(), wa = Math.atan2(wdir.y, wdir.x);
  const hf = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false }, mip = { ...hf, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(R.capabilities.getMaxAnisotropy(), quality.aniso * 2, 12) }, RT = (n, o) => new THREE.WebGLRenderTarget(n, n, o);
  // wave tiles
  const tiles = [{ ...waveSet(5, TILE_A, 6, 70, 0.150, wa, -0.02, 1.05), size: TILE_A, res: 256, chop: 1.5 }, { ...waveSet(9, TILE_B, 4, 84, 0.170, wa + 0.2, 0.12, 1.3), size: TILE_B, res: tier ? 512 : 256, chop: 0 }];
  for (const t of tiles) { t.rt = RT(t.res, mip); t.u = v4(N_WAVES); }
  const tileQ = quad(FS_TILE, { uW: { value: tiles[0].u }, uSize: { value: 1 }, uChop: { value: 0 }, uInv: { value: 1 } }), tu = tileQ.material.uniforms;
  // foam and cloud noise, drawn once
  const noiseRT = RT(512, { ...mip, anisotropy: 1 }), rt0 = R.getRenderTarget(), noiseQ = quad(FS_NOISE, {}); R.setRenderTarget(noiseRT); noiseQ.render(R); R.setRenderTarget(rt0); noiseQ.material.dispose(); noiseQ.dispose();
  // caustics
  const cRes = tier ? 512 : 256, causticRT = RT(cRes, { ...mip, anisotropy: 1 }), cn = tier ? 128 : 96, cg = new THREE.PlaneGeometry(1.3, 1.3, cn, cn).translate(0.5, 0.5, 0);
  const cm = new THREE.Mesh(cg, new THREE.ShaderMaterial({ vertexShader: VS_CAUSTIC, fragmentShader: FS_CAUSTIC, uniforms: { tB: { value: tiles[1].rt.texture }, uFocus: { value: 0.105 }, uRes: { value: cRes } }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  cm.frustumCulled = false; const cScene = new THREE.Scene(), cCam = new THREE.Camera(); cScene.add(cm);
  // ripple window around the player, and the long trails
  const N = tier ? 512 : 256, simOpt = { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, lin = { ...hf, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  let S0 = RT(N, simOpt), S1 = RT(N, simOpt), T0 = RT(384, lin), T1 = RT(384, lin); const ripRT = RT(N, { ...mip, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 4 }), glowRT = RT(N / 2, lin);
  const hfTex = { value: ctx.heightfield.texture }, half = { value: ctx.heightfield.half };
  const simQ = quad(FS_SIM, { tS: { value: null }, tHF: hfTex, uShift: { value: new THREE.Vector2() }, uCentre: { value: new THREE.Vector2() }, uSize: { value: RIP }, uRes: { value: N }, uC: { value: (WAVE_SPEED * STEP * N / RIP) ** 2 }, uHalf: half, uNB: { value: 0 }, uND: { value: 0 }, uB0: { value: v4(MAX_BODIES) }, uB1: { value: v4(MAX_BODIES) }, uBS: { value: v4(MAX_BODIES) }, uD: { value: v4(MAX_DROPS) } }), su = simQ.material.uniforms;
  const derQ = quad(FS_DERIVE, { tS: { value: null }, uRes: { value: N }, uSize: { value: RIP } }), glowQ = quad(FS_DERIVE, { tS: { value: null }, uRes: { value: N }, uSize: { value: RIP } }, { defines: { GLOW: 1 } });
  const trailQ = quad(FS_TRAIL, { tS: { value: null }, uShift: { value: new THREE.Vector2() }, uCentre: { value: new THREE.Vector2() }, uSize: { value: TRAIL }, uDt: { value: 0 }, uPx: { value: 1 / 384 }, uN: { value: 0 }, uA: { value: v4(MAX_STAMPS) }, uB: { value: v4(MAX_STAMPS) } }), qu = trailQ.material.uniforms;
  // reflection: broken up by the waves anyway, so it can be small
  const mirrors = new Mirrors(0); let reflRT = mirrors.get(0).rt;
  const rCam = new THREE.PerspectiveCamera(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q4 = new THREE.Vector4(), size = new THREE.Vector2(), a = new THREE.Vector3(), b = new THREE.Vector3(), eye = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), off = new THREE.Vector3(), crop = new THREE.Matrix4();
  // Long waves come in from the east. 0.5 m of height at full strength, see layout.swell.
  const swell = SWELL.map(([len, share, d], i) => { const k = TAU / len, r = Math.PI + d; return { x: Math.cos(r) * k, z: Math.sin(r) * k, a: share, w: omega(k), p: i * 1.9 }; });
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; const val = (v) => ({ value: v }), M4 = () => val(new THREE.Matrix4()), V3 = (...p) => val(new THREE.Vector3(...p));
  const u = {
    tColor: val(null), tDepth: val(null), tRefl: val(null), tReflD: val(null), tA: val(tiles[0].rt.texture), tB: val(tiles[1].rt.texture), tC: val(causticRT.texture), tR: val(ripRT.texture), tHF: hfTex, tS0: val(null), tS1: val(null), tG: val(glowRT.texture), tM: val(map.texture), tN: val(noiseRT.texture), tT: val(T0.texture),
    uCamW: M4(), uVP: M4(), uVPr: M4(), uPr: M4(), uM0: M4(), uM1: M4(), uTan: val(new THREE.Vector2()), uJ: val(new THREE.Vector2()), uCam: V3(), uL: V3(), uLCol: U.uSunCol, uHor: U.uHor, uZen: U.uZen, uGlow: sky.uniforms.uGlow, uNight: U.uNight, uFog: val(sky.fogColor),
    uDeep: V3(0.004, 0.054, 0.176), uTurq: V3(0.010, 0.190, 0.190), uUw: V3(), uRip: V3(0, 0, RIP), uTr: V3(0, 0, TRAIL), uSw: val(v4(swell.length)), uHole: val(v4(MAX_HOLES)), uHoleS: val(Array.from({ length: MAX_HOLES }, () => new THREE.Vector2(1, 1))), uNH: val(0), uNF: val(new THREE.Vector2()), uPx: val(new THREE.Vector2()), uWdir: val(wdir), uTile: val(new THREE.Vector2(TILE_A, TILE_B)),
    uMouth: val(new THREE.Vector2(...L.CAVE.mouth)), uCave: val(new THREE.Vector4(L.CAVE.x, L.CAVE.z, L.CAVE.r, 0)), uT: val(0), uLap: val(0), uWindK: val(1), uClar: val(1), uFogD: val(0), uShadow: val(0), uHasR: val(0), uHalf: half, uFoam: val(1), uTan2: val(0), uTop: val(0.5), uHA: val(tiles[0].high), uCap: val(0), uBio: val(0.6), uBioN: val(0), uSea: val(0),
    uLampP: val(new THREE.Vector4()), uLampD: V3(0, 0, -1), uPl: val(new THREE.Vector4()),
  };
  const waterQ = new FullScreenQuad(new THREE.ShaderMaterial({ defines: { ...LEVELS[tier] }, vertexShader: VS_WATER, fragmentShader: FS_WATER, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  const surface = lean ? leanSurface({ glsl: FS_WATER, cut: '// What is not water: a wet film', main: LEAN_MAIN, height: LEAN_HEIGHT, defines: { ...LEVELS[quality.water ?? 1], SPREAD: '1.' }, uniforms: { ...u, uLand: val(new THREE.Vector4(.115, .135, .045, 5)) } }) : null; if (surface) surface.material.defines.WQ = quality.water ?? 1;
  let probe = null;
  // light shafts under water: half-res march, then a depth-aware 4x4 blur
  const sh0 = new THREE.WebGLRenderTarget(4, 4, { ...hf, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), sh1 = new THREE.WebGLRenderTarget(4, 4, lin); u.tShaft = val(sh1.texture);
  const shaftQ = new FullScreenQuad(new THREE.ShaderMaterial({ defines: { SHAFTS: 1, ...LEVELS[tier] }, vertexShader: VS_WATER, fragmentShader: FS_WATER, uniforms: { ...u, tShaft: val(white) }, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending })), blurQ = quad(FS_BLUR, { tI: val(sh0.texture), uPx: val(new THREE.Vector2()) });
  // floating particles, and plankton that lights up where the water is stirred
  const mr = rng(77), cloud = (n, box, defines) => { const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n * 3; i++) p[i] = mr() * box; for (let i = 0; i < n; i++) s[i] = mr(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1)); const m = new THREE.ShaderMaterial({ defines, vertexShader: VS_MOTES, fragmentShader: FS_MOTES, uniforms: mu, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), o = new THREE.Points(g, m), sc = new THREE.Scene(); o.frustumCulled = false; sc.add(o); sc.free = () => { g.dispose(); m.dispose(); }; return sc; };
  const mu = { uCam: u.uCam, uT: u.uT, uH: val(1), tDepth: u.tDepth, uPx: u.uPx, uNF: u.uNF, uCol: V3(), uLampP: u.uLampP, uLampD: u.uLampD, uRip: u.uRip, uPl: u.uPl, uBioN: u.uBioN, uCave: u.uCave, tG: u.tG }, motes = cloud(Math.round(900 * quality.detail), 10, {}), plank = cloud(Math.round(3600 * quality.detail), 6, { GLOW: 1 });

  ctx.mirror = { camera: rCam, crop: null };
  // Single meshes that would be specks in the mirror (or lie on the sea bed) are left out of it.
  const hidden = []; let singles = [], recount = 0; const specks = (scene) => {
    if (--recount < 0) { recount = 300; singles.length = 0; scene.traverse((o) => { if (!o.isMesh || o.isBatchedMesh || o.isInstancedMesh || !(o.layers.mask & 1) || !o.geometry.attributes.position) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if ((o.boundingSphere || g.boundingSphere).radius < 6) singles.push(o); }); }
    for (const o of singles) { if (!o.visible) continue; const s = o.boundingSphere || o.geometry.boundingSphere, r = s.radius * o.matrixWorld.getMaxScaleOnAxis(); a.copy(s.center).applyMatrix4(o.matrixWorld); if (a.y + r < -0.3 || r < 0.008 * a.distanceTo(eye)) { o.visible = false; hidden.push(o); } } };

  const st = { wind: 1, time: 0, acc: 0, cx: 0, cz: 0, tx: 0, tz: 0, tt: 0, dt: 0, last: new THREE.Vector3(), drip: 0, stroke: 0, glow: 0.6, level: 0, beat: 0, tiled: -1 }, rand = rng(31);
  // Fixed pools: nothing is allocated while playing.
  const drops = new Float32Array(96 * 4), stamps = new Float32Array(48 * 8), bodies = Array.from({ length: 16 }, () => ({ key: null, hull: 0, seen: false, fresh: true, x: 0, z: 0, ax: 1, az: 0, px: 0, pz: 0, pax: 1, paz: 0, L: 1, W: 1, amp: 0, foam: 0, v: 0, t: 0 })), live = []; let nd = 0, ns = 0, boats = [];
  const phases = () => { for (let i = 0; i < swell.length; i++) { const s = swell[i]; u.uSw.value[i].set(s.x, s.z, s.a * (0.6 + 0.4 * Math.min(1.6, st.wind)), (s.w * st.time + s.p) % TAU); } u.uLap.value = (st.time / LAP_T) % 1024; }; phases();
  { const t = R.getRenderTarget(), c = R.getClearColor(new THREE.Color()), al = R.getClearAlpha(); R.setClearColor(0, 0); for (const x of [S0, S1, T0, T1, ripRT, glowRT]) { R.setRenderTarget(x); R.clear(); } R.setClearColor(c, al); R.setRenderTarget(t); }

  const push = (x, z, r, s) => { if (nd < 96) { const o = nd++ * 4; drops[o] = x; drops[o + 1] = z; drops[o + 2] = r; drops[o + 3] = s; } }, add = (x, z, strength = 0.5, radius = 0.25) => push(x, z, Math.max(radius, RIP / N * 1.3), strength * 0.09);
  const stamp = (ax, az, bx, bz, width, foam, glow, slick) => { if (ns < 48) { const o = ns++ * 8; stamps[o] = ax; stamps[o + 1] = az; stamps[o + 2] = bx; stamps[o + 3] = bz; stamps[o + 4] = Math.max(0.55, width); stamps[o + 5] = foam; stamps[o + 6] = glow; stamps[o + 7] = slick; } };
  // A floating or swimming body leaves water behind it and pushes water in front; both are the change of its footprint.
  function track(key, hull, x, z, ax, az, len, wid, amp, foam) {
    let o = null, free = null; for (const q of bodies) { if (q.key === key && q.hull === hull) { o = q; break; } if (!q.key && !free) free = q; } if (!o) { if (!free) return null; o = free; o.key = key; o.hull = hull; o.fresh = true; }
    if (o.fresh || Math.hypot(x - o.x, z - o.z) > 4) { o.px = x; o.pz = z; o.pax = ax; o.paz = az; o.v = 0; o.fresh = false; } o.x = x; o.z = z; o.ax = ax; o.az = az; o.L = len; o.W = wid; o.amp = amp; o.foam = foam; o.seen = true; return o;
  }
  function trackHull(obj, h, len, wid, offset) {
    const m = obj.matrixWorld.elements, l = Math.hypot(m[0], m[2]) || 1, X = m[0] / l, Z = m[2] / l, x = m[12] + X * offset, z = m[14] + Z * offset; if (Math.hypot(x - st.last.x, z - st.last.z) > 150) return;
    const o = track(obj, h, x, z, X, Z, len, wid, Math.min(0.3, 0.42 / (1 + wid)), 0); if (!o) return; const v = o.v; o.foam = clamp((v - 0.5) * 0.09, 0, 0.3); if (v < 0.4) return;
    const dx = x - o.px, dz = z - o.pz, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d, k = smoothstep(0.8, 5, v); o.t -= st.dt;
    if (o.t < 0) { o.t = 0.05; const s = rand() < 0.5 ? -1 : 1, back = len * (0.92 + 0.25 * rand()), bow = len * (0.8 + 0.12 * rand()); // broken water behind the stern, curls beside the bow
      add(x - fx * back + X * (rand() - 0.5) * wid * 1.6, z - fz * back + Z * (rand() - 0.5) * wid * 1.6, (rand() - 0.3) * Math.min(1.2, v * 0.4) * 0.5, 0.13 + 0.14 * rand());
      if (v > 1.4) add(x + fx * bow + X * s * wid * 0.5, z + fz * bow + Z * s * wid * 0.5, 0.25 + 0.8 * k, 0.16 + 0.12 * k); }
    stamp(x - fx * len * 0.85 - dx, z - fz * len * 0.85 - dz, x - fx * len * 0.85, z - fz * len * 0.85, Math.max(0.7, wid * (1.1 + 0.5 * k)), 0.16 + 0.68 * k, Math.min(1, 0.3 + v * 0.18), 0.95);
  }
  function simulate(dt, env) {
    st.dt = dt; for (const o of bodies) o.seen = false; const pl = env?.player, P = pl?.pos;
    let fx = st.last.x, fz = st.last.z; if (api.focus) { fx = api.focus.x; fz = api.focus.z; } else if (P) { fx = P.x; fz = P.z; }
    for (const x of boats) { x.object.updateWorldMatrix(true, false); const H = x.hulls; if (H) for (let i = 0; i < H.length; i++) trackHull(x.object, i, x.halfLength * 0.97, x.halfWidth, H[i]); else trackHull(x.object, 0, x.halfLength * 0.97, x.halfWidth, 0); }
    if (env?.boats) for (const x of env.boats) { if (!x.object) continue; let known = false; for (const y of boats) if (y.object === x.object) known = true; if (!known) { x.object.updateWorldMatrix(true, false); trackHull(x.object, 0, x.halfLength || 2.5, x.halfWidth || 0.42, 0); } }
    if (P) {
      const vx = pl.vel?.x || 0, vz = pl.vel?.z || 0, sp = Math.hypot(vx, vz), md = pl.mode, swim = md === 'swim' || md === 'tread', calm = Math.exp(Math.min(0, P.y + 0.25) * 1.8); u.uPl.value.set(P.x, Math.min(P.y, 0), P.z, swim ? 1 : 0);
      if (swim) {
        const f = sp > 0.1 ? Math.atan2(vx, vz) : 0, c = Math.cos(f), s = Math.sin(f); track('player', 0, P.x, P.z, c, -s, md === 'swim' ? 0.75 : 0.34, 0.3, 0.12 * calm, 0.32 * calm); if (sp > 0.3 && P.y > -1.2) stamp(P.x - vx * dt, P.z - vz * dt, P.x, P.z, 0.55, 0, 0.42 * calm, 0.3);
        st.stroke += dt; if (st.stroke > (md === 'swim' ? 0.62 : 0.9)) { st.stroke = 0; const q = rand() < 0.5 ? -1 : 1; if (P.y > -0.9) add(P.x + c * 0.45 * q + (sp ? vx / sp : 0) * 0.5, P.z - s * 0.45 * q + (sp ? vz / sp : 0) * 0.5, md === 'swim' ? 0.45 : 0.18, 0.28); }
      } else if (md !== 'paddle' && P.y < 0.02 && P.y > -1.7) track('player', 0, P.x, P.z, 1, 0, 0.24, 0.24, 0.07, 0.3);
      if (md === 'paddle' && sp > 0.25) { st.drip -= dt; if (st.drip < 0) { st.drip = 0.1 + rand() * 0.45; const s = rand() < 0.5 ? -1 : 1, nx = vz / sp, nz = -vx / sp, o = 0.75 + rand() * 0.35, l = rand() * 1.2; add(P.x + nx * s * o + vx / sp * l, P.z + nz * s * o + vz / sp * l, 0.09 + 0.1 * rand(), 0.13); } }
    }
    if (env?.others) for (let i = 0; i < env.others.length; i++) { const q = env.others[i]; if (q.y < 0.02 && q.y > -1.7) track('other', i, q.x, q.z, 1, 0, 0.36, 0.3, 0.1, 0.3); }
    for (const o of bodies) if (o.key && !o.seen) o.key = null;
    const rt = R.getRenderTarget(), ac = R.autoClear; let drawn = false;
    // ripple window follows the player, else the camera
    st.acc = Math.min(st.acc + dt, STEP * 4); const n = Math.floor(st.acc / STEP + 1e-4);
    if (n) { st.acc -= n * STEP; drawn = true; R.autoClear = false; const texel = RIP / N, nx = Math.round(fx / texel) * texel, nz = Math.round(fz / texel) * texel; live.length = 0;
      for (const o of bodies) { if (!o.key) continue; o.v = o.v * 0.8 + 0.2 * Math.hypot(o.x - o.px, o.z - o.pz) / (n * STEP); if (live.length < MAX_BODIES && Math.abs(o.x - nx) < RIP / 2 + o.L && Math.abs(o.z - nz) < RIP / 2 + o.L) live.push(o); } su.uNB.value = live.length;
      for (let i = 0; i < n; i++) {
        su.uShift.value.set(i ? 0 : (nx - st.cx) / RIP, i ? 0 : (nz - st.cz) / RIP); su.uCentre.value.set(nx, nz);
        for (let j = 0; j < live.length; j++) { const o = live[j], f = i / n, g = (i + 1) / n; su.uB0.value[j].set(lerp(o.px, o.x, f), lerp(o.pz, o.z, f), lerp(o.pax, o.ax, f), lerp(o.paz, o.az, f)); su.uB1.value[j].set(lerp(o.px, o.x, g), lerp(o.pz, o.z, g), lerp(o.pax, o.ax, g), lerp(o.paz, o.az, g)); su.uBS.value[j].set(o.L, o.W, o.amp, o.foam); }
        const q = i ? 0 : Math.min(MAX_DROPS, nd); su.uND.value = q; for (let j = 0; j < q; j++) su.uD.value[j].fromArray(drops, j * 4); if (q) { drops.copyWithin(0, q * 4, nd * 4); nd -= q; }
        su.tS.value = S0.texture; R.setRenderTarget(S1); simQ.render(R); const t = S0; S0 = S1; S1 = t; }
      for (const o of bodies) { o.px = o.x; o.pz = o.z; o.pax = o.ax; o.paz = o.az; }
      st.cx = nx; st.cz = nz; u.uRip.value.set(nx, nz, RIP); derQ.material.uniforms.tS.value = S0.texture; R.setRenderTarget(ripRT); derQ.render(R); if (Math.max(u.uBioN.value, u.uCave.value.w) > 0.02) { glowQ.material.uniforms.tS.value = S0.texture; R.setRenderTarget(glowRT); glowQ.render(R); } }
    st.tt += dt; if (st.tt > 0.045 || ns > 8) { const c = TRAIL / 384, x = Math.round(fx / c) * c, z = Math.round(fz / c) * c, q = Math.min(ns, MAX_STAMPS); drawn = true; R.autoClear = false; qu.tS.value = T0.texture; qu.uShift.value.set((x - st.tx) / TRAIL, (z - st.tz) / TRAIL); qu.uCentre.value.set(x, z); qu.uDt.value = st.tt; qu.uN.value = q;
      for (let i = 0; i < q; i++) { qu.uA.value[i].fromArray(stamps, i * 8); qu.uB.value[i].fromArray(stamps, i * 8 + 4); } stamps.copyWithin(0, q * 8, ns * 8); ns -= q; R.setRenderTarget(T1); trailQ.render(R); const t = T0; T0 = T1; T1 = t; u.tT.value = T0.texture; u.uTr.value.set(x, z, TRAIL); st.tx = x; st.tz = z; st.tt = 0; }
    if (drawn) { R.setRenderTarget(rt); R.autoClear = ac; }
  }
  let odd = 0; function drawTiles(r, deep, full) { // full: this frame also draws the mirror, so the caustics wait for the next one
    odd ^= 1; for (const t of tiles) { if (lean && st.drawn && t === tiles[odd]) continue; const W = t.waves; for (let i = 0; i < W.length; i++) { const w = W[i]; t.u[i].set(w.x, w.z, (w.w * st.time + w.p) % TAU, w.amp); } tu.uW.value = t.u; tu.uSize.value = t.size; tu.uChop.value = t.chop; tu.uInv.value = 1 / t.high; r.setRenderTarget(t.rt); tileQ.render(r); } st.drawn = true; if (lean) return;
    if (deep || ++st.beat >= (full ? 3 : 2)) { st.beat = 0; r.setRenderTarget(causticRT); r.clear(); r.render(cScene, cCam); } // seen through the surface, every other frame is enough
  }
  // Reflection.  Above water: mirrored camera clipped at the surface. Below: a wide camera just above the surface feeds Snell's window.
  function drawMirror(r, scene, camera) {
    reflRT = mirrors.now.rt;
    // The size is independent of the internal resolution, which changes with the load.
    if (ctx.pipeline?.part) size.set(ctx.pipeline.W, ctx.pipeline.H); else r.getDrawingBufferSize(size); const rs = quality.reflect * (ctx.pipeline?.taa ? 0.6 : 1), w = Math.max(8, Math.round(size.x * rs)), h = Math.max(8, Math.round(size.y * rs)); if (reflRT.width !== w || reflRT.height !== h) reflRT.setSize(w, h);
    const e = camera.matrixWorld.elements; a.setFromMatrixPosition(camera.matrixWorld); b.set(-e[8], -e[9], -e[10]); rCam.layers.set(0); const lv = st.level * (1 - smoothstep(1, 3, Math.abs(a.y))), above = a.y >= lv; // the mirror plane rides on the swell while the eye is close to it
    if (above) {
      rCam.position.set(a.x, 2 * lv - a.y, a.z); rCam.up.set(e[4], -e[5], e[6]); rCam.lookAt(a.x + b.x, 2 * lv - a.y - b.y, a.z + b.z); rCam.updateMatrixWorld(); rCam.matrixWorldInverse.copy(rCam.matrixWorld).invert();
      const p = rCam.projectionMatrix.copy(camera.projectionMatrix), m = p.elements; m[0] *= 0.88; m[5] *= 0.88; m[8] = m[9] = 0; // no temporal jitter in the mirror
      plane.setFromNormalAndCoplanarPoint(up, off.set(0, lv - 0.02, 0)).applyMatrix4(rCam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      q4.set((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]); clip.multiplyScalar(2 / clip.dot(q4)); m[2] = clip.x; m[6] = clip.y; m[10] = clip.z + 1; m[14] = clip.w; u.uHasR.value = 1;
    } else {
      const f = Math.hypot(b.x, b.z) || 1e-3, pitch = clamp(0.62 + 0.75 * Math.max(0, Math.asin(clamp(b.y, -1, 1))), 0.5, 1.5), y = Math.max(0.06, st.level + 0.05); rCam.position.set(a.x, y, a.z); rCam.up.set(0, 1, 0); rCam.lookAt(a.x + b.x / f * Math.cos(pitch), y + Math.sin(pitch), a.z + b.z / f * Math.cos(pitch));
      rCam.fov = 128; rCam.aspect = Math.max(1, camera.aspect * 0.8); rCam.near = 0.1; rCam.far = 4000; rCam.updateProjectionMatrix(); rCam.updateMatrixWorld(); rCam.matrixWorldInverse.copy(rCam.matrixWorld).invert(); u.uHasR.value = -1;
    }
    rCam.projectionMatrixInverse.copy(rCam.projectionMatrix).invert(); u.uPr.value.copy(rCam.projectionMatrix); u.uVPr.value.multiplyMatrices(rCam.projectionMatrix, rCam.matrixWorldInverse);
    const sh = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate, au = rCam.matrixWorldAutoUpdate; rCam.matrixWorldAutoUpdate = false; if (!sky.sun.castShadow || sky.sun.shadow.map) { r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; }
    const M = ctx.mirror, B = sight.box; M.crop = null; if (above && a.y > 0.3) { const x0 = Math.max(-1, -B[2] * 0.88 - 0.2), x1 = Math.min(1, -B[0] * 0.88 + 0.2), y0 = Math.max(-1, B[1] * 0.88 - 0.45), y1 = Math.min(1, B[3] * 0.88 + 0.45), c = (M.crop = crop.identity()).elements; c[0] = 2 / (x1 - x0); c[12] = -(x1 + x0) / (x1 - x0); c[5] = 2 / (y1 - y0); c[13] = -(y1 + y0) / (y1 - y0); }
    eye.copy(a); specks(scene); const i = r.info.render, c0 = i.calls, t0 = i.triangles; r.setRenderTarget(reflRT); r.render(scene, rCam); mirrors.now.has = u.uHasR.value; mirrors.now.P.copy(rCam.projectionMatrix); mirrors.now.VP.copy(u.uVPr.value); api.mirrorCost.calls = i.calls - c0; api.mirrorCost.tris = i.triangles - t0; for (const o of hidden) o.visible = true; hidden.length = 0;
    r.shadowMap.autoUpdate = sh; r.shadowMap.needsUpdate = need; rCam.matrixWorldAutoUpdate = au;
  }

  // Values of the moment that do not depend on the way of drawing. C = the eye.
  function values(C) {
    const gust = U.uGust.value, night = U.uNight.value; u.uL.value.copy(sky.lightDir); u.uWindK.value = st.wind * (0.5 + 0.8 * gust); u.uCap.value = smoothstep(0.55, 0.95, gust * Math.min(1.3, st.wind)); u.uBio.value = st.glow; u.uSea.value = (st.sea || 0) * smoothstep(0.3, 0.9, night); u.uBioN.value = st.glow * smoothstep(0.15, 0.85, night); u.uCave.value.w = st.glow * (0.55 + 0.45 * night);
    { const d = smoothstep(3, 16, -ctx.heightfield.heightAt(C.x, C.z)); u.uUw.value.set(lerp(0.014, 0.005, d), lerp(0.235, 0.125, d), lerp(0.265, 0.27, d)); }
    const s0 = sky.sun.shadow, s1 = sky.far.shadow, on = !!(sky.sun.castShadow && s0.map && s1.map); u.uShadow.value = on ? 1 : 0; u.tS0.value = s0.map.texture; u.tS1.value = s1.map.texture; u.uM0.value.copy(s0.matrix); u.uM1.value.copy(s1.matrix);
    let n = 0; for (const o of boats) { const H = o.hulls, k = H ? H.length : 1, m = o.object.matrixWorld.elements; if (Math.hypot(m[12] - C.x, m[14] - C.z) > 140) continue; o.object.updateWorldMatrix(true, false); const l = Math.hypot(m[0], m[2]) || 1, X = m[0] / l, Z = m[2] / l; for (let i = 0; i < k && n < MAX_HOLES; i++, n++) { const f = H ? H[i] : 0; u.uHole.value[n].set(m[12] + X * f, m[14] + Z * f, X, Z); u.uHoleS.value[n].set(o.halfLength, o.halfWidth); } } u.uNH.value = n;
  }
  const api = {
    object: surface,
    skipped: false, // why the last frame has no mirror pass: 'view' = no sea in the picture (nothing is drawn at all), 'room' = indoors and none through the windows
    focus: null, // optional {x,z}: centre of the ripple window instead of the player or camera
    mirrorCost: { calls: 0, tris: 0 }, map,
    prepare(r, scene, camera, force = false) {
      const rt = r.getRenderTarget(), ac = r.autoClear; r.autoClear = true; st.last.setFromMatrixPosition(camera.matrixWorld); const { x, y, z } = st.last; map.at(x, z); u.uTop.value = map.amp * 0.95 + tiles[0].high * 2.9 * map.chop * 1.4 + 0.18; st.level = map.d > -2 ? api.heightAt(x, z) : 0; const deep = y < u.uTop.value;
      api.skipped = deep ? false : !sight.test(camera, ctx.view || 0) ? 'view' : opts.parts?.buildings?.lakeInView?.(camera) === false ? 'room' : false; if (deep) { const B = sight.box; B[0] = B[1] = -1; B[2] = B[3] = 1; }
      if (lean) { api.skipped = api.skipped === 'view' ? 'view' : 'room'; u.uPx.value.set(1 / ctx.pipeline.W, 1 / ctx.pipeline.H); surface.visible = api.skipped !== 'view'; if (surface.visible) { drawTiles(r, deep); u.uFogD.value = scene.fog?.density || 0; values(u.uCam.value.copy(st.last)); u.tT.value = T0.texture; surface.follow(x, z); if (y > 0 && quality.probe) (probe ??= new Probe(ctx, surface, 240, quality.probe)).step(r, scene, st.last, quality.probeEvery, () => { eye.copy(st.last); specks(scene); }, () => { for (const o of hidden) o.visible = true; hidden.length = 0; }); } r.setRenderTarget(rt); r.autoClear = ac; return; }
      if (api.skipped !== 'view') { const M = mirrors.get(ctx.view || 0), on = quality.reflect > 0 && !api.skipped, due = on && mirrors.due(M, camera, quality.mirrorEvery || 1, st.last.y >= st.level * (1 - smoothstep(1, 3, Math.abs(st.last.y))) ? 1 : -1, force); if (!on) { M.side = 0; if (!api.skipped) M.has = 0; } if (st.tiled !== ctx.tick || !ctx.tick) { st.tiled = ctx.tick; drawTiles(r, deep, due && quality.mirrorEvery > 1); } if (due) drawMirror(r, scene, camera); } r.setRenderTarget(rt); r.autoClear = ac; u.uFogD.value = scene.fog?.density || 0;
    },
    render(r, camera, { color, depth, target, width, height }) {
      if (api.skipped === 'view') return; const M = mirrors.get(ctx.view || 0); reflRT = M.rt; u.tRefl.value = reflRT.texture; u.tReflD.value = reflRT.depthTexture; u.uHasR.value = M.has; u.uPr.value.copy(M.P); u.uVPr.value.copy(M.VP);
      const rt = r.getRenderTarget(), pe = camera.projectionMatrix.elements, C = u.uCam.value; u.tColor.value = color; u.tDepth.value = depth; u.uPx.value.set(1 / width, 1 / height); u.uNF.value.set(camera.near, camera.far);
      u.uCamW.value.copy(camera.matrixWorld); u.uTan.value.set(1 / pe[0], 1 / pe[5]); u.uJ.value.set(pe[8], pe[9]); u.uTan2.value = 4 / (pe[5] * reflRT.height); u.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); C.setFromMatrixPosition(camera.matrixWorld);
      values(C);
      if (C.y < u.uTop.value) { const w = Math.max(4, width >> 1), h = Math.max(4, height >> 1); if (sh0.width !== w || sh0.height !== h) { sh0.setSize(w, h); sh1.setSize(w, h); } blurQ.material.uniforms.uPx.value.set(1 / w, 1 / h); if (C.y < st.level + 0.25) { r.setRenderTarget(sh0); shaftQ.render(r); r.setRenderTarget(sh1); blurQ.render(r); } }
      r.setRenderTarget(target); waterQ.render(r);
      if (C.y < st.level) { const S = U.uSunCol.value, Z = U.uZen.value, f = Math.exp(C.y * 0.07) * 0.09; mu.uCol.value.set(S.x * 0.5 + Z.x, S.y * 0.9 + Z.y, S.z * 0.95 + Z.z).multiplyScalar(f); mu.uH.value = height * pe[5]; r.render(motes, camera); if (Math.max(u.uBioN.value, u.uCave.value.w * caveMask(L, C.x, C.z)) > 0.05) r.render(plank, camera); }
      r.setRenderTarget(rt);
    },
    update(dt, time, env) { if (dt <= 0 && st.time === time) return; const xr = R.xr.enabled; R.xr.enabled = false; try { api.advance(dt, time, env); } finally { R.xr.enabled = xr; } },
    advance(dt, time, env) { st.time = time; u.uT.value = time % 3600; phases(); if (dt > 0) simulate(Math.min(dt, 0.1), env); },
    // Height of the swell and the lap on the shore at a place, in metres. The short chop (a few cm) is left out.
    heightAt(x, z) { map.at(x, z); const d = map.d, A = map.amp; if (d < -8) return 0; let h = 0; const W = u.uSw.value; for (let i = 0; i < W.length; i++) { const s = W[i]; h += s.z * Math.sin(s.x * x + s.y * z - s.w); } h *= A; return d < 13 ? h + lapHeight(x, z, d, A, -ctx.heightfield.heightAt(x, z), st.time) : h; },
    addRipple: add,
    // [{ object, halfLength, halfWidth, hulls? }]. hulls = sideways offsets of the hulls in metres, hullHalfWidth (or else halfWidth) is then that of ONE hull. object.userData.hulls works too.
    setBoats(l) { boats = (l || []).map((o) => ({ object: o.object, halfLength: o.halfLength, halfWidth: o.hullHalfWidth ?? o.object.userData.hullHalfWidth ?? o.halfWidth, hulls: o.hulls || o.object.userData.hulls || null })); },
    // A strip of broken, smoothed water behind something that moves along (dirX, dirZ). strength 0..1, width in metres. Call it while the thing moves.
    wake(x, z, dirX, dirZ, strength = 0.5, width = 1) { const l = Math.hypot(dirX, dirZ) || 1, X = dirX / l, Z = dirZ / l; stamp(x - X * width, z - Z * width, x, z, width * 0.6, strength, strength * 0.9, 0.9); for (const s of [-1, 1]) add(x - Z * s * width * 0.5, z + X * s * width * 0.5, strength * 0.4, 0.14 + width * 0.05); },
    // Wakes the glow without moving the water.
    stir(x, z, strength = 0.5) { push(x, z, -0.45, Math.min(1, strength)); stamp(x, z, x, z, 0.8, 0, Math.min(1, strength * 0.7), 0); },
    // Diver's lamp, world space: pos and dir are {x,y,z}; power is optional (1 = normal).
    setLamp({ on = false, pos, dir, power = 1 } = {}) { const p = u.uLampP.value; p.w = on ? power : 0; if (pos) { p.x = pos.x; p.y = pos.y; p.z = pos.z; } if (dir) u.uLampD.value.copy(dir).normalize(); },
    setParam(k, v) { if (k === 'clarity') u.uClar.value = Math.max(0.1, v); else if (k === 'wind') { st.wind = v; phases(); } else if (k === 'tint') { const c = new THREE.Color(v); u.uTurq.value.set(c.r, c.g, c.b); } else if (k === 'foam') u.uFoam.value = v; else if (k === 'glow') st.glow = clamp(+v); else if (k === 'sea') st.sea = clamp(+v); },
    debug() { const rd = (t, n) => { const h = t.texture.type === THREE.HalfFloatType, A = new (h ? Uint16Array : Float32Array)(n * n * 4); R.readRenderTargetPixels(t, 0, 0, n, n, A); return h ? Float32Array.from(A, THREE.DataUtils.fromHalfFloat) : A; }; return { trail: () => rd(T0, 384), sim: () => rd(S0, N), tileA: () => rd(tiles[0].rt, tiles[0].res), tileB: () => rd(tiles[1].rt, tiles[1].res), caustic: () => rd(causticRT, cRes), noise: () => rd(noiseRT, 512), bodies: () => bodies.filter((o) => o.key).map((o) => [o.x, o.z, o.v]) }; },
    // Lean: what the shaders of everything under water need to know (order of the values: lean.js).
    fillLean(P) { const S = U.uSunCol.value, H = U.uHor.value, Z = U.uZen.value, L = sky.lightDir, k = u.uClar.value, y = Math.max(L.y, 0.05), am = [0.45 * H.x + 0.55 * Z.x, 0.45 * H.y + 0.55 * Z.y, 0.45 * H.z + 0.55 * Z.z], sc = [S.x, S.y, S.z].map((v, i) => v * y * 0.13 + am[i] * 0.75), mu = Math.sqrt(1 - 0.5653 * (1 - L.y * L.y)), w = u.uUw.value, T = u.uTurq.value, D = u.uDeep.value, dn = Math.max(-st.last.y, 0) * 0.8, n = U.uNight.value;
      P.set(1, 0.36 / k, 0.07 / k, 0.052 / k, n); P.set(2, 0.33 / k, 0.052 / k, 0.038 / k, 1 / mu); P.set(3, T.x, T.y, T.z, 1 / k); P.set(4, D.x, D.y, D.z, 0); P.set(5, ...sc, 0); P.set(6, w.x * sc[0] * Math.exp(-0.17 * dn) + 0.0025 * n, w.y * sc[1] * Math.exp(-0.034 * dn) + 0.014 * n, w.z * sc[2] * Math.exp(-0.027 * dn) + 0.036 * n, 0); P.set(7, 0.215 / k, 0.098 / k, 0.088 / k, 0);
      for (let i = 0; i < 4; i++) { const on = i < u.uNH.value, h = u.uHole.value[i], q = u.uHoleS.value[i]; P.set(20 + i * 2, h.x, h.y, h.z, h.w); P.set(21 + i * 2, on ? q.x : 0, q.y, 0, 0); } },
    // Reflections and water detail may change at any time; the size of the wave tiles follows when the world is loaded again.
    setQuality(q) { mirrors.forget(); if (surface) { surface.material.defines.WQ = q.water; surface.material.needsUpdate = true; return; } for (const m of [waterQ.material, shaftQ.material]) if (m.defines.WQ !== LEVELS[q.water].WQ) { Object.assign(m.defines, LEVELS[q.water]); m.needsUpdate = true; } },
    get probe() { return probe; },
    dispose() { probe?.dispose(); surface?.geometry.dispose(); surface?.material.dispose(); mirrors.dispose(); for (const t of [...tiles.map((t) => t.rt), noiseRT, causticRT, S0, S1, T0, T1, ripRT, sh0, sh1, glowRT]) t.dispose(); map.texture.dispose(); for (const q of [tileQ, simQ, derQ, trailQ, waterQ, shaftQ, blurQ, glowQ]) { q.material.dispose(); q.dispose(); } cg.dispose(); cm.material.dispose(); motes.free(); plank.free(); white.dispose(); },
  };
  for (const k of ['clarity', 'wind', 'tint', 'foam', 'glow']) if (opts[k] != null) api.setParam(k, opts[k]);
  return api;
}
