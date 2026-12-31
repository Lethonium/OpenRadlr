// The bay as a place: its ground, water, plants, buildings, boats and bicycles, the person who moves through it, and one picture per frame.
// It has no page of its own. Whoever uses it (js/bay/) gives it a canvas, the keys that are held, and says when to draw.
import * as THREE from '../lib/three.module.min.js';
import { createContext } from './core/context.js';
import { Player, Boat, Colliders } from './player.js';
import { Catamaran, Wind } from './worlds/bay/sail.js';
import { Bicycle } from './bike.js';
import { Lights } from './torch.js';
import { Pacer } from './core/pacer.js';
import { release } from './core/release.js';
import { getQuality } from './core/quality.js';
import { shares } from './core/shares.js';
import { AreaHost } from './island/areaHost.js';
import { AreaLoader } from './island/areaLoader.js';
import { buildFinished } from './island/buildArea.js';
import { airAt } from './island/air.js';
import { LAYOUTS } from './island/layouts.js';
import { Fade } from './island/fade.js';
import { FarForm } from './island/farForm.js';
import { FarThings, openCrowns } from './island/farThings.js';
import { areaAt, areaOf, wantedAreas } from './island/grid.js';
import { hearing } from './island/hearing.js';
import { openGround } from './island/openGround.js';
import { HURRY_MS, Slices } from './island/slices.js';
import { PLACES } from './island/soundPlaces.js';
import { BIKES } from './worlds/village/plan.js';
import { COVE_KAYAK, LANDING_BIKES } from './worlds/forest/plan.js';
import { HARBOUR_BIKES, HARBOUR_KAYAK } from './worlds/harbour/plan.js';
import { BIRD_KAYAK } from './worlds/islets/plan.js';
import { KAYAK, PORT_BIKES } from './worlds/port/plan.js';
import { buildPlain, plainSurface } from './worlds/plain/index.js';
import { buildLane } from './worlds/road/index.js';
import { rng } from './core/noise.js';
import BAY from './worlds/bay/index.js';

/** So many areas around the start are made while the bay is built. Each takes up to 150 MB until its turn; the others are made while these are put together. */
const AHEAD = 2;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const box = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3(), _dir = new THREE.Vector3();
/** Thrown out of build() when the world was given up while it was still loading. */
export const LEFT = 'left while loading';

export class World {
  /**
   * @param {{canvas: HTMLCanvasElement, size: () => [number, number], quality: string, figure?: object, muted?: boolean,
   *   start?: {x: number, z: number} | null, onStep?: (id: string, share: number) => void, onNotice?: (id: string) => void, due?: (ms: number) => boolean, limit?: () => number | null}} options
   *   size: the picture's size in CSS pixels; start: where goTo() will be asked to go first: the land there is made while the bay is built; figure: what the own person wears (see makePerson); onNotice: something the
   *   person should be told ('mast', 'openSea'); due, limit: which refreshes run() draws, and the frame rate they are held at
   */
  constructor(options) {
    this.o = options; this.def = BAY; this.canvas = options.canvas;
    this.time = 0; this.keys = {}; this.playing = false; this.running = false; this.left = false; this.built = false; this.outK = 1;
    this.parts = {}; this.boats = []; this.bikes = []; this.players = []; this.extraMovers = () => [];
  }

  // --- building --------------------------------------------------------------
  stay() { if (this.left) throw new Error(LEFT); }
  async rest(ms) { await tick(ms); this.stay(); }

  build() { return (this.ready ??= this.make().then(() => { this.built = true; if (!this.o.start) this.loader.calm(); })); }

  async make() {
    const def = this.def, stages = [['modules'], ...def.steps, ['people'], ['warm']];
    const starts = shares(stages.map(([id]) => id)), stage = async (i) => { this.stay(); this.o.onStep?.(stages[i][0], starts[i]); await this.rest(30); };
    await stage(0);
    const names = Object.keys(def.modules), loaded = await Promise.all(names.map((n) => def.modules[n]()));
    const mods = (this.mods = Object.fromEntries(names.map((n, i) => [n, loaded[i]]))); this.stay();
    const { detail, veg } = getQuality(this.o.quality), loader = (this.loader = new AreaLoader({ detail, veg })), { start } = this.o; loader.helpers = 2;
    const opened = openGround(loader, { detail, veg }); if (start) for (const id of wantedAreas(start.x, start.z, 0, new Set()).filter((id) => id !== def.id).slice(0, AHEAD)) loader.ahead(id); // after the ground, which everything waits for
    const fields = await opened; loader.helpers = 1; this.stay();
    const ctx = (this.ctx = createContext(this.canvas, this.o.quality, def, fields)); ctx.rim = fields.rim;
    this.scene = ctx.scene; this.camera = ctx.camera; this.pipe = ctx.pipeline; this.hf = ctx.ground;
    this.audio = mods.audio.createAudio({ land: hearing(ctx.ground), places: PLACES }); this.audio.muted = !!this.o.muted;
    for (let i = 0; i < def.steps.length; i++) { await stage(i + 1); for (const part of def.steps[i]) await this.addPart(part); }
    await this.addLane(fields.lane);
    this.far = new FarForm(ctx, fields.distant); this.far.setNear(def.id, 1); this.scene.add(this.far.object); await this.rest(); this.farThings = new FarThings(ctx, openCrowns(fields.distant.crowns), LAYOUTS, this.parts.vegetation); this.scene.add(this.farThings.object); await this.rest();
    await stage(def.steps.length + 1);
    this.water = this.parts.water; this.col = new Colliders(Object.values(this.parts).flatMap((p) => p.colliders || []));
    this.areas = new AreaHost({
      loader, slices: (this.slices = new Slices()), ground: ctx.ground, colliders: this.col, sort: Colliders.sorted, keep: [def.id], build: (id, made) => (areaOf(id).finished ? buildFinished : buildPlain)(ctx, areaOf(id), made, this.parts),
      show: (id, on, part) => { if (on) { this.shown.set(id, part); part.setNear(0); this.scene.add(part.object); for (const b of this.bikes) if (!b.rider && areaAt(b.pos.x, b.pos.z)?.id === id) b.settleAgain(); } return this.fade.show(id, on).then(() => { if (!on && this.shown.get(id) === part) this.shown.delete(id); }); },
    });
    this.shown = new Map(); const own = fields.water; this.waterOf = (id) => (id === def.id ? own : this.shown.get(id)?.water) ?? null; this.fade = new Fade({ onChange: (id, near) => { this.far.setNear(id, near); this.farThings.setNear(id, near); this.shown.get(id)?.setNear(near); } });
    this.moorBoats(); this.bikes = [...def.bikes, ...BIKES, ...PORT_BIKES, ...LANDING_BIKES, ...HARBOUR_BIKES].map((b) => new Bicycle(this, b)); this.initDrops();
    const rig = await this.makePerson(this.o.figure);
    this.player = new Player(this, rig); this.player.cam = this.camera; this.players = [this.player]; this.hearBody(this.player); this.toSpawn();
    ctx.sky.refreshShadows(); this.lights = new Lights(this); this.movers();
    this.pacer = new Pacer(this.pipe, ctx.quality);
    this.pacer.smaller = () => { if (this.outK < 0.55) return false; this.outK *= 0.75; this.resize(); return true; };
    this.resize(); await stage(def.steps.length + 2); await this.warmUp((k) => this.o.onStep?.('warm', starts.at(-1) + (1 - starts.at(-1)) * k));
  }

  /** The walls beside the lane that comes over the ridge into the bay. */
  async addLane(made) {
    if (!made) return; const steps = buildLane(this.ctx, made); let step; while (!(step = steps.next()).done) await this.rest();
    this.parts.lane = { ...step.value, colliders: made.colliders }; this.scene.add(step.value.object);
  }
  async addPart(name) {
    const part = (this.parts[name] = await this.mods[name].createWorld(this.ctx, { parts: this.parts }));
    if (part.object) this.scene.add(part.object);
    if (part.overlay) this.ctx.overlay.add(part.overlay);
    await this.rest();
  }

  // The kayaks at the jetty, in the fishing port, at the pebble cove, in the harbour and on Bird Island, and the catamaran, ready to go.
  moorBoats() {
    const { createCanoe, createCatamaran } = this.mods.boats, { kayak, catamaran } = this.def.boats; this.wind = new Wind();
    const paddled = ({ color, x, z, yaw }) => Object.assign(new Boat(createCanoe(this.ctx, { color }), x, z, yaw), { board: 'takeKayak', leave: 'leaveKayak' });
    this.boats = [paddled(kayak), new Catamaran(createCatamaran(this.ctx), catamaran.x, catamaran.z, catamaran.yaw, this.wind), paddled(KAYAK), paddled(COVE_KAYAK), paddled(HARBOUR_KAYAK), paddled(BIRD_KAYAK)];
    for (const b of this.boats) this.scene.add(b.object);
    this.afloat();
  }
  /** Tells the water which hulls lie in it: the boats here, and `more` ({ object, halfLength, halfWidth }). */
  afloat(more = []) { this.water.setBoats?.([...this.boats, ...more].map((b) => ({ object: b.object, halfLength: b.halfLength, halfWidth: b.halfWidth, hulls: b.rig?.hulls, hullHalfWidth: b.rig?.hullHalfWidth }))); }

  /** A figure in the scene: { avatar: 'm' | 'f', jacket, hat: colour or false, backpack }. */
  async makePerson(figure = {}) {
    const rig = await this.mods.character.createCharacter(this.ctx, { avatar: 'm', hat: false, backpack: false, ...figure, outfit: 'summer' });
    this.scene.add(rig.object); return rig;
  }
  makeBoat(kind, color) { const m = this.mods.boats; return kind === 'sail' ? m.createCatamaran(this.ctx) : m.createCanoe(this.ctx, { color }); }

  // Everything that will be met is drawn once behind the loading screen, so no shader or texture has to be prepared later.
  /** @param {(share: number) => void} onShare how much of it is done, 0 ... 1: it is the longest step */
  async warmUp(onShare = () => {}) {
    const c = this.ctx, r = c.renderer, P = this.pipe, cam = this.camera, seen = new Set(), textures = new Set();
    const put = (v) => { if (v?.isTexture && v.image && !v.isRenderTargetTexture && !v.isDataArrayTexture) textures.add(v); };
    this.scene.traverse((o) => { for (const m of [].concat(o.material || [])) { if (seen.has(m)) continue; seen.add(m); for (const v of Object.values(m)) put(v); for (const u of Object.values(m.uniforms || {})) put(u?.value); } });
    let n = 0; for (const t of textures) { try { r.initTexture(t); } catch { /* uploaded on first use */ } if (++n % 6 === 0) { onShare(.25 * n / textures.size); await this.rest(); } }
    if (P.lean) P.adopt(this.scene, false);
    r.setRenderTarget(P.lean ? null : P.A);
    try { await Promise.race([r.compileAsync(this.scene, cam), tick(12000)]); } catch (e) { console.warn('warm-up', e.message); }
    this.stay(); r.setRenderTarget(null);
    const hidden = []; this.scene.traverse((o) => { if (!o.visible && !o.isLight && (o.isMesh || o.isPoints || o.isGroup)) hidden.push(o); });
    this.free = true; const views = this.def.warmViews;
    for (const [i, [from, to]] of views.entries()) {
      onShare(.5 + .5 * i / views.length);
      cam.position.set(...from); cam.lookAt(...to); this.frame(1 / 60);
      if (i === 0) { for (const o of hidden) o.visible = true; P.render({ scene: this.scene, camera: cam, overlay: c.overlay, water: this.water, sky: c.sky, time: 0 }); for (const o of hidden) o.visible = false; }
      await this.rest();
    }
    this.free = false; this.player.camReady = false; P.reset = true;
  }

  // --- the person --------------------------------------------------------------
  toSpawn() { const s = this.def.spawn; this.player.place(s.x, s.z, s.yaw, s.y); }
  /** Puts the person anywhere on the island. Settles when the land around that place is built. onShare hears how much of it is, 0 ... 1. */
  async goTo({ x, z, yaw = 0 }, onShare = () => {}) {
    const { slices, loader } = this, { budgetMs } = slices; slices.budgetMs = HURRY_MS; try { await this.reach({ x, z, yaw }, onShare); } finally { slices.budgetMs = budgetMs; loader.calm(); }
  }
  async reach({ x, z, yaw }, onShare) {
    const put = () => this.player.place(x, z, yaw); let there = false; put(); this.areaIn = 0; this.tendAreas(0);
    this.areas.settled(areaAt(x, z).id).then(() => (there = true)); while (!(there && this.areas.complete(x, z))) { this.tendAreas(1); onShare(this.areas.share(x, z)); await this.rest(); } put(); // the second time on its near ground
  }
  /** Back to the jetty, with the kayak at its mooring: the way out for somebody who is stuck. */
  backToJetty() { this.toSpawn(); const k = this.def.boats.kayak, b = this.boats[0]; b.pos.set(k.x, 0, k.z); b.yaw = k.yaw; b.vel.set(0, 0, 0); b.yawVel = b.roll = b.pitch = 0; b.pose(1, this); }
  interact(second = false) { const a = this.player.action(); (second ? a?.second : a)?.run(); }
  toggleView() { const P = this.player; P.fp = !(P.fp || P.dist < 1); if (!P.fp) P.dist = Math.max(P.dist, 3.2); }
  // Steps and strokes reported by the person's body.
  hearBody(P) {
    P.rig.onEvent = (e, d = {}) => {
      if (e === 'clap') this.sound('clap', { pos: P.pos });
      else if (e === 'step') this.sound('step', { pos: P.pos, surface: P.surface, run: P.mode === 'run', side: d.side });
      else if (e === 'stroke') { if (!P.under) { this.sound('stroke', { pos: P.pos }); this.ripple(P.pos.x - Math.sin(P.yaw) * 0.7, P.pos.z - Math.cos(P.yaw) * 0.7, 0.5, 0.35); } }
      else if (e === 'paddle' && P.boat) this.paddleFx(P.boat, d.side ?? P.side);
    };
  }
  // Everything that moves by itself is drawn sharp by the temporal upscaling: tell it where those things are.
  movers() {
    const P = this.player, body = { half: box(0.55, 1.1, 0.55), centre: box(0, 1.02, 0) }, hull = (b) => ({ object: b.object, half: box(b.halfWidth + 0.08, 0.5, b.halfLength + 0.08), centre: box(0, 0.22, 0) }), own = this.boats.filter((b) => b === P.boat); this.ownBoat = P.boat;
    // Only the first few count (pipeline.js, BODIES): boats that lie at their moorings come last.
    this.pipe.setMovers([...(P.rig.parts || []).map((m) => ({ ...m, self: true })), { object: P.rig.object, ...body, self: true }, ...own.map(hull), ...this.extraMovers(), ...this.boats.filter((b) => b !== P.boat).map(hull)]);
  }

  // --- water and sound -----------------------------------------------------------
  initDrops() {
    const N = 400, g = new THREE.BufferGeometry(); this.drops = { n: 0, N, p: new Float32Array(N * 3), v: new Float32Array(N * 3), a: new Float32Array(N).fill(9), r: rng(5) };
    g.setAttribute('position', new THREE.BufferAttribute(this.drops.p, 3)); g.setAttribute('age', new THREE.BufferAttribute(this.drops.a, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uHor: this.ctx.uniforms.uHor, uSunCol: this.ctx.uniforms.uSunCol, uH: { value: 800 } },
      vertexShader: 'attribute float age;uniform float uH;varying float vA;void main(){vA=age;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=age<1.?projectionMatrix*p:vec4(2.,2.,2.,1.);gl_PointSize=clamp(uH*.022*(1.-.5*age)/-p.z,1.,14.);}',
      fragmentShader: 'varying float vA;uniform vec3 uHor,uSunCol;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;gl_FragColor=vec4(uHor*.9+uSunCol*.12,(1.-vA)*.65*smoothstep(.5,.2,r));}' });
    this.dropMesh = new THREE.Points(g, m); this.dropMesh.frustumCulled = false; this.ctx.overlay.add(this.dropMesh);
  }
  emit(x, y, z, n, up, out) {
    const D = this.drops;
    for (let i = 0; i < n; i++) { const k = (D.n = (D.n + 1) % D.N), a = D.r() * 6.283, s = out * (0.3 + D.r()); D.p.set([x + Math.cos(a) * 0.1, y, z + Math.sin(a) * 0.1], k * 3); D.v.set([Math.cos(a) * s, up * (0.4 + D.r()), Math.sin(a) * s], k * 3); D.a[k] = 0; }
  }
  stepDrops(dt) {
    const D = this.drops, at = this.dropMesh.geometry.attributes; let on = false;
    for (let i = 0; i < D.N; i++) {
      if (D.a[i] >= 1) continue;
      on = true; D.a[i] += dt * 1.3; D.v[i * 3 + 1] -= 9 * dt; for (let j = 0; j < 3; j++) D.p[i * 3 + j] += D.v[i * 3 + j] * dt;
      if (D.p[i * 3 + 1] < 0) { D.a[i] = 9; if (i % 9 === 0) this.ripple(D.p[i * 3], D.p[i * 3 + 2], 0.06, 0.12); }
    }
    at.position.needsUpdate = at.age.needsUpdate = on || this.dropMesh.visible; this.dropMesh.visible = on;
  }
  splash(x, z, k) { this.emit(x, 0.05, z, Math.round(70 * k), 3.2 * k, 1.7); }
  paddleFx(b, side) { const s = side === 'left' || side < 0 ? -1 : 1, p = _v.set(s * (b.halfWidth + 0.45), 0, b.rig.seats.stern.z - 0.55).applyMatrix4(b.object.matrixWorld); this.ripple(p.x, p.z, 0.55, 0.28); this.emit(p.x, 0.03, p.z, 7, 1.1, 0.6); this.sound('paddle', { pos: p.clone(), strength: 1, side: s }); }
  ripple(x, z, s, r) { this.water?.addRipple?.(x, z, s, r); }
  waterAt(x, z) { return this.water?.heightAt?.(x, z) || 0; }
  /** Every place to sit that is there now. */
  * seats() { yield* this.parts.buildings?.seats ?? []; for (const part of this.shown?.values() ?? []) yield* part.seats ?? []; }
  surfaceAt(x, z) { return areaAt(x, z)?.id === this.def.id ? this.parts.terrain?.surfaceAt?.(x, z) || 'gravel' : LAYOUTS[areaAt(x, z)?.id]?.paved?.(x, z) ? 'path' : LAYOUTS[areaAt(x, z)?.id]?.sandy(x, z, this.hf.heightAt(x, z)) > 0.5 ? 'sand' : plainSurface(this.hf, x, z); }
  sound(name, opts) { this.audio?.trigger(name, opts); }
  notice(id) { this.o.onNotice?.(id); }
  /** Browsers allow sound only after a click or a key press: call this from one. */
  /** Whether the browser lets the sound through. */
  get audible() { return this.audio?.ctx?.state === 'running'; }
  hush() { this.audio?.suspend(); }
  wake() { this.heard = true; Promise.resolve(this.audio?.resume()).catch(() => {}); }
  /** @param {{muted: boolean, level: number}} volume level: 0-1 */
  setVolume({ muted, level }) { const A = this.audio; if (!A || (A.muted === muted && this.level === level)) return; A.muted = muted; this.level = level; A.setVolume(level); }

  // --- one frame -------------------------------------------------------------------
  simulate(dt) {
    const P = this.player, w = this.wind; this.time += dt; this.onStep?.(dt); P.step(dt, this.playing ? this.keys : {}); if (P.boat !== this.ownBoat) this.movers();
    w.step(dt, this.ctx.sky.time); this.ctx.uniforms.uWind.value.set(-w.x, 0, -w.z).multiplyScalar(0.14);
    for (const b of this.bikes) if (!b.rider) b.show(dt);
    for (const b of this.boats) if (!b.rider) { b.step(dt, 0, 0, this); b.pose(dt, this); }
    this.lights.person(P, dt); P.pose(dt); this.stepDrops(dt); this.stepDoors(dt);
  }
  stepDoors(dt) {
    for (const d of this.parts.buildings?.doors || []) {
      if (d.want == null) continue;
      const to = d.want ? 1 : 0; if (d.open === to) { d.want = null; continue; }
      d.open = to > d.open ? Math.min(to, d.open + dt * 1.6) : Math.max(to, d.open - dt * 1.6); d.set(d.open * d.open * (3 - 2 * d.open));
    }
  }
  frame(dt) {
    const u = this.ctx.uniforms; for (let left = dt; left > 1e-4;) { const d = Math.min(left, 1 / 30); this.simulate(d); left -= d; }
    u.uTime.value = this.time; u.uGust.value = 0.45 + 0.3 * Math.sin(this.time * 0.11) + 0.2 * Math.sin(this.time * 0.37 + 1);
    this.onFrame?.(dt); this.ctx.tick = (this.ctx.tick || 0) + 1; this.draw(dt); this.hear(dt);
  }
  // Areas come and go around the person. Not before everything is ready: the start waits for the bay alone.
  tendAreas(dt) {
    this.far.update(dt); this.farThings.update(dt); if (!this.built) return; const P = this.player, at = this.free ? this.camera.position : P.pos;
    if ((this.areaIn = (this.areaIn ?? 0) - dt) <= 0) { this.areaIn = 0.25; this.areas.update(at.x, at.z, -P.yaw); }
    this.areas.run(); this.fade.step(dt); for (const part of this.shown.values()) part.update(dt); this.ctx.sea.update(dt, at.x, at.z, this.waterOf);
  }
  draw(dt) {
    const c = this.ctx, P = this.player, cam = this.camera, at = cam.position; if (!this.free) P.camera(cam, dt);
    const env = (this.env ??= { player: { pos: P.pos, vel: P.vel, mode: '' }, boats: this.boats, underwater: false, others: null }); env.player.mode = P.mode; env.underwater = at.y < 0;
    this.tendAreas(dt); for (const p of Object.values(this.parts)) p.update?.(dt, this.time, env);
    this.lights.view(P, cam); c.scene.fog.density = airAt(at.y, c.sky.cfg.fog);
    // indoors and under water the eye gets used to the dark
    const inside = this.parts.buildings?.inside?.(at.x, at.z, at.y) ? 1 : 0; P.indoor = (P.indoor || 0) + (inside - (P.indoor || 0)) * (1 - Math.exp(-2.5 * dt)); P.deep = (P.deep || 0) + ((at.y < -0.05 ? 1 : 0) - (P.deep || 0)) * (1 - Math.exp(-3 * dt));
    c.sky.indoor = (1 + 0.7 * P.indoor * (1 - c.sky.night)) * (1 + 0.9 * P.deep); if (this.audio && Math.abs(P.indoor - (this.quiet ?? 0)) > 0.02) { this.quiet = P.indoor; this.audio.setVolume(1 - 0.6 * P.indoor, 'ambience'); }
    const focus = _v.copy(this.free ? at : P.pos).addScaledVector(cam.getWorldDirection(_dir).setY(0), c.quality.shadowExtent * 0.55);
    this.pipe.hands = !!P.wasFp; this.pipe.settings.dust = P.indoor; c.sky.update(this.time, focus); this.dropMesh.material.uniforms.uH.value = this.pipe.H;
    this.pipe.render({ scene: this.scene, camera: cam, overlay: c.overlay, water: this.water, sky: c.sky, time: this.time });
  }
  hear(dt) {
    if (!this.audio || !this.heard) return; const P = this.player, cam = this.camera, { x, z } = cam.position; cam.getWorldDirection(_dir);
    this.audio.update(dt, { listener: { pos: cam.position, forward: _dir, up: cam.up }, mode: P.mode, speed: Math.abs(P.speed || 0), underwater: P.under, trees: this.parts.vegetation?.treesNear?.(x, z, 25) ?? 0.3, wind: this.ctx.uniforms.uGust.value, hour: this.ctx.sky.time, inBoat: !!P.boat });
  }
  setHour(h) { this.ctx.sky.setTime(h); this.pipe.reset = true; }

  resize() {
    const [w, h] = this.o.size(); if (!w || !h || !this.pipe) return; const q = this.ctx.quality, cam = this.camera;
    this.pipe.setSize(w, h, Math.min(devicePixelRatio || 1, q.dpr, Math.sqrt(q.maxPx * this.outK / (w * h)))); this.pipe.reset = true;
    cam.aspect = w / h; cam.zoom = cam.aspect < 1 ? Math.max(0.6, cam.aspect ** 0.6) : 1; /* a phone held upright would see only a slit */ cam.updateProjectionMatrix();
  }

  // --- running by itself (a walk; a ride draws the frames it wants) --------------------
  run() {
    if (this.running) return; this.running = true; this.pacer.reset(); if (this.heard) this.audio?.resume();
    const loop = (t) => { if (!this.running) return; this.next = requestAnimationFrame(loop); if (this.o.due && !this.o.due(t)) return; this.pacer.limitTo(this.o.limit?.() ?? null); const dt = this.pacer.step(t); if (dt) this.frame(dt); }; this.next = requestAnimationFrame(loop);
  }
  pause() { this.running = false; if (this.next) cancelAnimationFrame(this.next); this.next = 0; this.hush(); }

  /** Gives everything back; a world that is still loading stops at its next step first. */
  async quit() {
    this.left = true; if (!this.built) await this.ready?.catch(() => {}); this.pause(); (this.areas ?? this.loader)?.dispose(); for (const b of this.bikes) b.sound?.dispose(); this.audio?.dispose?.(); this.pipe?.dispose();
    if (!this.ctx) return; for (const p of Object.values(this.parts)) p.dispose?.(); this.far?.dispose(); this.farThings?.dispose(); this.ctx.sea.dispose(); this.ctx.sky.dispose(); release(); this.ctx.renderer.dispose(); this.ctx.renderer.forceContextLoss();
  }
}
