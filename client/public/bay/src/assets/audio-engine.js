// The sound engine that all worlds share: buses, limiter, reverb, the listener, loops that rest when silent, one-shots, notes and triggers.
// A world adds a `kit` (names, recordings, cues, music) and extends the class: _init() before the bank is asked for, _layers() builds its own loops, tick() plays them.
// audio.js is the crater, audio-bay.js the bay. Cost: update() runs every frame and only looks at the listener about 18 times a second; everything else
// happens in tick(), 11 times a second, and touches a value only when it changed.
// kit = { world, loops, shots, surfaces, alias, ground, stepWet, cues, zones, pieces, rooms: [impulse, impulse], roomGain }
import { rng, clamp, lerp } from '../core/noise.js';
import { SR } from './audio-bank.js';
import { Music } from './audio-music.js';
import { openStore } from './audio-store.js';
import { Ear, Spot, stereo } from './audio-space.js';

const AHEAD = 0.3, VOICES = 36, SOFT = 14, NEAR = 3; // seconds before a sound starts that its nodes are made; one-shots at a time; of these, surroundings; of these, with HRTF

// A looping buffer that starts when it becomes audible and stops when it is silent, so idle loops cost nothing.
export class Layer {
  constructor(e, key, dest, { offset = 0 } = {}) { this.e = e; this.key = key; this.offset = offset; this.g = e.ctx.createGain(); this.g.gain.value = 0; this.g.connect(dest); this.v = 0; }
  set(v, t, tau = 0.35, rate = 1) {
    const buf = this.e.bank[this.key]?.[0]; if (!buf) return;
    if (v > 9e-4 && !this.src) { const s = (this.src = this.e.ctx.createBufferSource()); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(this.g); s.start(t, (this.offset + 0.37 * this.e.r()) % 1 * buf.duration); this.rate = rate; }
    if (!this.src) return;
    if (v <= 6e-4) { this.g.gain.setTargetAtTime(0, t, tau); this.src.stop(t + tau * 9); this.src = null; this.v = 0; return; }
    if (Math.abs(v - this.v) > 0.008 * (v + this.v)) { this.g.gain.setTargetAtTime(v, t, tau); this.v = v; }
    if (Math.abs(rate - this.rate) > 0.006) { this.src.playbackRate.setTargetAtTime(rate, t, tau); this.rate = rate; }
  }
}

export class AudioEngine {
  constructor(kit, { context = null, music = 1, volume = 0.85, sliceMs = 2, bank = null } = {}) {
    this.kit = kit;
    this.r = rng(4242); this.last = {}; this.on = new Set(); this.vol = { master: volume, music, ambience: 1, effects: 1 }; this.muted = false; this.voices = 0; this.near = 0; this.due = []; this.spots = [];
    this.state = null; this.bench = { wind: 0.55, speed: 1.6, underwater: false }; this.next = {}; this.under = false; this.clock = null; this.dead = false; this.running = false; this._heard = -1; this._found = [];
    this._init();
    this.store = bank ? null : openStore(this, sliceMs, kit.world); this.bank = bank || this.store.bank; this.ready = bank ? Promise.resolve() : this.store.ready; // `bank` shares another instance's recordings
    if (context) { this.given = true; this._graph(context); }
  }
  _init() {} _layers() {} tick() {}
  // null until resume() has run once: the context is only created from a click, so a locked page logs nothing.
  get analyser() { return this.an || null; }
  now() { return this.clock ?? this.ctx.currentTime; }
  get progress() { return this.store ? this.store.progress : 1; }
  get mode() { return this.store?.mode || ''; } get buildMs() { return this.store?.buildMs || 0; } get maxSlice() { return this.store?.maxSlice || 0; } get workerMs() { return this.store?.workerMs || 0; } // main-thread time of the bank in total and per frame, time of the worker

  // Giving a convolver its impulse blocks this thread for some milliseconds: one at a time, in a task of its own.
  _space() {
    if (!this.conv || this._sp) return; const [A, B] = this.kit.rooms, [c, key] = !this.conv.buffer && this.bank[A]?.[0] ? [this.conv, A] : !this.convSnow.buffer && this.bank[B]?.[0] ? [this.convSnow, B] : []; if (!c || c.dry) return;
    const give = () => { this._sp = null; if (this.dead) return; try { c.buffer = this.bank[key][0]; } catch { c.dry = true; } this._space(); }; // dry: the device forces another sample rate
    if (this.given) give(); else this._sp = setTimeout(give, 150);
  }

  _graph(ctx) {
    this.ctx = ctx; const G = (v = 1, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; for (const k of ['frequency', 'Q', 'gain', 'detune']) try { b[k].automationRate = 'k-rate'; } catch { /* not known here */ } if (to) b.connect(to); return b; }; // k-rate: one set of coefficients per block instead of one per sample
    this.ear = new Ear(ctx); this.tints = new Map();
    // master: rumble filter, limiter, soft ceiling (never above 0.88, that is -1.1 dBFS), volume, analyser
    this.out = G(0); this.an = ctx.createAnalyser(); this.an.fftSize = 4096; this.an.smoothingTimeConstant = 0.72; this.an.minDecibels = -105; this.an.maxDecibels = -25; this.out.connect(this.an); this.an.connect(ctx.destination);
    const shaper = ctx.createWaveShaper(), n = 4097, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x), k = 0.7, m = 0.88; c[i] = Math.sign(x) * (a < k ? a : k + (m - k) * Math.tanh((a - k) / (m - k))); } shaper.curve = c; shaper.connect(this.out);
    const post = G(0.25 * 0.62, shaper), lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.18; lim.connect(post); // 0.62 undoes the node's built-in make-up gain
    this.pre = F('highpass', 28, 0.6, lim);
    // two paths with their own under-water filter: the world around, and the player's own sounds
    this.veil = F('lowpass', 20000, 0.5, this.pre); this.veilG = G(1, this.veil); // everything but the interface passes here: fainting closes it for a moment
    const muffle = (f) => { const g = G(1, this.veilG), b = F('lowpass', 20000, 0.5, g), a = F('lowpass', 20000, 0.7, b); return { in: a, a, b, g, f }; };
    this.world = muffle(380); this.self = muffle(1300);
    this.amb = G(1, this.world.in); this.fx = G(1, this.self.in); this.below = G(1, this.veilG); this.hearth = G(1, this.world.in); this.ui = G(1, this.pre);
    this.conv = ctx.createConvolver(); this.convSnow = ctx.createConvolver(); this.wet = G(1); this.wetOpen = G(1, this.conv); this.wetSnow = G(0, this.convSnow); this.rooms = [{ g: this.wetOpen, on: false, cut: 0 }, { g: this.wetSnow, on: false, cut: 0 }]; this._room(0, 1, 0); this.conv.connect(G(this.kit.roomGain[0], this.world.in)); this.convSnow.connect(G(this.kit.roomGain[1], this.world.in));
    this.musicBus = G(0, this.veilG); this.musicGate = G(0, this.musicBus); this.music = new Music(this, this.kit.pieces); this.musicWet = G(0.5, this.wet); this.musicGate.connect(this.musicWet);
    stereo(this.out, lim, this.pre, this.veil, this.veilG, this.world.a, this.world.b, this.world.g, this.self.a, this.self.b, this.self.g, this.amb, this.fx, this.below, this.hearth, this.ui, this.wet, this.wetOpen, this.wetSnow, this.musicBus, this.musicGate, this.musicWet);
    this._layers(G, F);
    this.pos = [0, 1.7, 0]; this._volumes(0); this._space();
  }
  // The HRTF set of the browser lifts 125 to 500 Hz by about 5 dB and dulls the treble; sounds with the simple panner pass through the same colour, one pair of filters per bus.
  _tint(bus) {
    let f = this.tints.get(bus); if (f) return f; const c = this.ctx, b = c.createBiquadFilter(); f = c.createBiquadFilter(); f.type = 'peaking'; f.frequency.value = 220; f.Q.value = 0.5; f.gain.value = 6;
    b.type = 'highshelf'; b.frequency.value = 7000; b.gain.value = -3; f.connect(b); b.connect(bus); stereo(f, b); this.tints.set(bus, f); return f;
  }
  _spot(to, o) { const s = new Spot(this.ctx, this.ear, o.hrtf ? to : this._tint(to), o); this.spots.push(s); return s; }
  // One place for all the pieces of an event. `share` is the event's own list of places; HRTF goes to what is near or asks for it, as long as few others have it.
  _place(share, pos, { ref, rolloff, bus, hrtf }) {
    let s = share?.find((x) => x.ref === ref && x.roll === rolloff && x.bus === bus && x.uses > 0); if (!s) { const E = this.ear, near = hrtf !== false && this.near < NEAR && (hrtf || (pos[0] - E.x) ** 2 + (pos[1] - E.y) ** 2 + (pos[2] - E.z) ** 2 < 900); s = this._spot(bus, { pos, ref, rolloff, hrtf: near }); s.bus = bus; s.share = share; if (s.hrtf) this.near++; share?.push(s); }
    s.uses++; return s;
  }
  _leave(s) { if (--s.uses > 0) return; s.off(); if (s.hrtf) this.near--; this.spots.splice(this.spots.indexOf(s), 1); if (s.share) s.share.splice(s.share.indexOf(s), 1); }
  // A room that is not heard is not fed, so its convolver rests.
  _room(i, v, t) { const R = this.rooms[i]; if (v && !R.on) { this.wet.connect(R.g); R.on = true; } R.cut = v ? 0 : t + 5; if (t) R.g.gain.setTargetAtTime(v, t, 0.8); else R.g.gain.value = v; }
  _volumes(tau = 0.05) { if (!this.ctx) return; const t = this.now(), v = this.vol, set = (p, x) => (tau ? p.setTargetAtTime(x, t, tau) : (p.value = x)); set(this.out.gain, this.muted ? 0 : v.master ** 2); set(this.musicBus.gain, v.music * 0.42); set(this.musicWet.gain, 0.2 * v.music); set(this.amb.gain, v.ambience); set(this.fx.gain, v.effects); set(this.hearth.gain, v.effects); }

  // ---- public interface ----
  async resume() {
    if (this.dead) return; const token = (this.token = (this.token || 0) + 1);
    if (!this.ctx) { const AC = globalThis.AudioContext || globalThis.webkitAudioContext; let c; try { c = new AC({ sampleRate: SR, latencyHint: 'balanced' }); } catch { c = new AC(); } this._graph(c); }
    this._volumes(); this.running = true; this.timer ??= setInterval(() => this.ctx.state === 'running' && this.tick(this.now()), 90);
    try { await this.ctx.resume(); } catch { /* closed meanwhile */ } if (token === this.token && this.running) this.tick(this.now());
  }
  async suspend() { if (!this.ctx || !this.running) return; this.running = false; const token = (this.token = (this.token || 0) + 1); this.out.gain.setTargetAtTime(0, this.now(), 0.015); clearInterval(this.timer); this.timer = null; await new Promise((r) => setTimeout(r, 90)); if (token === this.token && !this.dead) await this.ctx.suspend().catch(() => {}); }
  setVolume(v, channel = 'master') { this.vol[channel] = clamp(v); if (this.running || channel !== 'master') this._volumes(); }
  setMuted(b) { this.muted = !!b; if (this.running) this._volumes(); }
  list() { return [...this.kit.loops.map(([name, label]) => ({ name, kind: 'loop', label })), ...this.kit.shots.map(([name, label]) => ({ name, kind: 'shot', label }))]; }
  preview(name, on = true) { if (this.kit.loops.some((l) => l[0] === name)) { on ? this.on.add(name) : this.on.delete(name); if (this.running) this.tick(this.now()); } else if (on) this.trigger(name); }
  dispose() { this.dead = true; this.running = false; clearInterval(this.timer); this.timer = null; clearTimeout(this._sp); this.due.length = 0; this.store?.leave(this); if (this.ctx?.close && this.ctx.state !== 'closed') this.ctx.close().catch(() => {}); }

  update(dt, state) {
    this.state = state || null; if (!this.ctx) return; const t = this.now(), u = !!(state ? state.underwater : this.bench.underwater);
    if (t - this._heard > 0.055 || t < this._heard || this._heard < 0) {
      this._heard = t; const s = state ? state.listener : null;
      if (s && s.pos && this.ear.set(s.pos, s.forward, s.up)) { const L = this.spots, P = this.pos; P[0] = this.ear.x; P[1] = this.ear.y; P[2] = this.ear.z; for (let i = 0; i < L.length; i++) L[i].turn(t); }
    }
    if (u !== this.under) this._dive(u, t);
  }
  _dive(u, t) {
    this.under = u; const tau = u ? 0.05 : 0.11;
    for (const m of [this.world, this.self]) { const c = u ? 1200 * Math.log2(m.f / 20000) : 0; for (const b of [m.a, m.b]) b.detune.setTargetAtTime(c, t, tau); } // detune is in cents, so the sweep is even in pitch
    this.world.g.gain.setTargetAtTime(u ? 0.45 : 1, t, tau); this.self.g.gain.setTargetAtTime(u ? 0.8 : 1, t, tau); this._gate = null;
  }

  // Fainting: the world loses its treble and half its level, stays soft for `hold` seconds and comes back slowly.
  _veil(t, hold) { for (const [p, away, back] of [[this.veil.detune, -6300, 0], [this.veilG.gain, 0.5, 1]]) { p.cancelScheduledValues(t); p.setTargetAtTime(away, t, 0.4); p.setTargetAtTime(back, t + hold, 1); } }

  // ---- one-shots ----
  // Runs `go` shortly before t, so the nodes of a long event are not all made in the frame that asked for it.
  at(t, go) { if (t < this.now() + 0.2) return void go(); const q = this.due; let i = q.length; while (i > 0 && q[i - 1].t > t) i--; q.splice(i, 0, { t, go }); }
  _events(t) { const q = this.due; let n = 0; while (n < q.length && q[n].t < t + AHEAD && (n < 8 || q[n].t < t + 0.12)) q[n++].go(); if (n) q.splice(0, n); }
  _pick(key) { const b = this.bank[key]?.filter(Boolean); if (!b?.length) return null; const l = (this.last[key] ??= []), free = b.filter((x) => !l.includes(x)), x = this.r.pick(free.length ? free : b); l.push(x); if (l.length > Math.min(2, b.length - 1)) l.shift(); return x; }
  // Plays one buffer once: pitch and level jitter, optional low-pass, position or simple pan, reverb send.
  play(key, { t = this.now(), gain = 1, rate = 1, jitter = 0.06, lp = 0, pan = 0, pos = null, ref = 2, rolloff = 1, wet = 0.1, bus = this.fx, hrtf, share = null, soft = bus === this.amb } = {}) {
    if (this.voices >= (soft ? SOFT : VOICES)) return null; const buf = this._pick(key); if (!buf) return null; const c = this.ctx, r = this.r, src = c.createBufferSource(), g = c.createGain(); src.buffer = buf; src.playbackRate.value = rate * 2 ** (jitter * (r() * 2 - 1)); let f = null, w = null, p = null, s = null;
    if (lp) { f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.4; src.connect(f); f.connect(g); } else src.connect(g);
    const mid = pan && Math.abs(pan) <= 0.02 && buf.numberOfChannels === 1 ? Math.SQRT1_2 : 1; g.gain.value = mid * gain * 10 ** ((r() * 3 - 1.5) / 20 * Math.min(1, jitter * 16));
    if (wet) { w = c.createGain(); w.gain.value = wet / mid; g.connect(w); w.connect(this.wet); }
    if (pos) { s = this._place(share, pos, { ref, rolloff, bus, hrtf }); g.connect(s.in); } else if (Math.abs(pan) > 0.02 && c.createStereoPanner) { p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(bus); } else g.connect(bus); // almost in the middle: no panner, its 3 dB are in `mid`
    this.voices++; src.onended = () => { this.voices--; src.disconnect(); f?.disconnect(); g.disconnect(); w?.disconnect(); p?.disconnect(); if (s) this._leave(s); }; src.start(Math.max(0, t)); return src;
  }
  // One note of an instrument (kit.zones). With `dur` the recording loops and gets an envelope (a, rel); without it the note rings out. Returns { src, g }.
  tone(inst, midi, { t = this.now(), gain = 1, dur = 0, a = 0.5, rel = 1, lp = 0, pan = 0, pos = null, ref = 4, rolloff = 1, wet = 0.2, bus = this.fx, send = this.wet, share = null, hrtf } = {}) {
    const Z = this.kit.zones[inst]; if (!Z) return null; const i = Z.reduce((b, x, j) => (Math.abs(x - midi) < Math.abs(Z[b] - midi) ? j : b), 0), buf = this.bank[inst]?.[i]; if (!buf) return null; const c = this.ctx, r = this.r, s = c.createBufferSource(), g = c.createGain(), nodes = [s, g];
    s.buffer = buf; s.playbackRate.value = 2 ** ((midi - Z[i] + 0.05 * (r() - 0.5)) / 12); let o = s; if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.3; s.connect(f); nodes.push(f); o = f; } o.connect(g); o = g; t = Math.max(0, t);
    if (dur) { const e = Math.max(t + a, t + dur); s.loop = true; g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + a); g.gain.setValueAtTime(gain, e); g.gain.linearRampToValueAtTime(0, e + rel); s.start(t, r() * buf.duration); s.stop(e + rel + 0.05); } else { g.gain.value = gain; s.start(t); }
    if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w); w.connect(send); nodes.push(w); }
    let place = null; if (pos) { place = this._place(share, pos, { ref, rolloff, bus, hrtf }); g.connect(place.in); } else if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); nodes.push(p); o = p; }
    if (!place) o.connect(bus); s.onended = () => { for (const n of nodes) n.disconnect(); if (place) this._leave(place); }; return { src: s, g };
  }
  // opts: surface, kind, run, side ('left' | 'right' | -1 | 1), strength 0..1, pos {x,y,z} for a sound away from the listener, delay s
  trigger(name, opts = {}) {
    if (!this.ctx || (!this.running && this.clock === null)) return; let [n, v] = name.split(':'); const r = this.r, t = this.now() + 0.005 + (opts.delay || 0), k = opts.strength ?? 1;
    const p = opts.pos ? { pos: Array.isArray(opts.pos) ? opts.pos : [opts.pos.x, opts.pos.y, opts.pos.z], ref: 4, share: [], hrtf: true } : { pan: (opts.side === 'left' || opts.side === -1 ? -1 : opts.side ? 1 : 0) * 0.16 + (r() - 0.5) * 0.06 };
    const P = (key, o) => { const at = t + (o.at || 0); this.at(at, () => this.play(key, { soft: false, ...p, ...o, t: at, gain: (o.gain ?? 1) * (0.25 + 0.75 * k) })); };
    if (n === 'step' || n === 'land') {
      const K = this.kit; let s = v || opts.surface || K.ground; s = K.alias[s] || s; if (!K.surfaces.includes(s)) s = K.ground; const run = !!opts.run, wet = K.stepWet[s] ?? 0.06;
      if (n === 'land') { P('thump', { gain: 0.6, wet: 0.1 }); P(s + '.heel', { gain: 0.75, wet, rate: 0.9 }); P(s + '.heel', { gain: 0.6, wet, at: 0.018 + 0.02 * r() }); P(s + '.toe', { gain: 0.7, wet, at: 0.05 + 0.03 * r() }); if (s === 'water') P('stroke', { gain: 0.6, wet: 0.1 }); return; }
      const g = run ? 0.6 : 0.47, soft = run ? 0 : 5200 + 5000 * r();
      P(s + '.heel', { gain: g, wet, jitter: 0.11, lp: soft, rate: run ? 1.04 : 0.98 }); P(s + '.toe', { gain: g * (run ? 1.15 : 0.95), wet, jitter: 0.13, at: run ? 0.035 + 0.03 * r() : 0.085 + 0.06 * r() }); return;
    }
    if (this.kit.cues[n]) { const tone = (inst, m, o = {}) => { const at = t + (o.at || 0); this.at(at, () => this.tone(inst, m, { ...p, ...o, t: at, gain: (o.gain ?? 1) * (0.25 + 0.75 * k) })); }; this.kit.cues[n]({ P, tone, r, v: v || opts.kind, e: this, t, k, opts }); return; }
    if (n === 'jump') return void P('leap', { gain: 0.6 });
    if (n === 'splashIn' || n === 'splash') { P('splashIn', { gain: 0.95, wet: 0.35, rate: 1.12 - 0.14 * k }); return; }
    if (n === 'splashOut') return void P('splashOut', { gain: 0.6, wet: 0.2 });
    if (n === 'stroke') return void P('stroke', { gain: 0.5, wet: 0.09, jitter: 0.12 });
    if (n === 'paddle') { P('catch', { gain: 0.72, wet: 0.1, jitter: 0.13 }); P('drip', { gain: 0.6, wet: 0.1, at: 0.85 + 0.35 * r(), jitter: 0.12 }); return; }
    if (n === 'drip') return void P('drip', { gain: 0.65, wet: 0.12, jitter: 0.12 });
    if (n === 'bump') { const s = this.kit.alias[v || opts.surface] || v || opts.surface; P(s === 'timber' || s === 'dock' ? 'bumpDock' : 'bumpRock', { gain: 0.85, wet: 0.2, jitter: 0.1 }); if (k > 0.3) P('catch', { gain: 0.25, at: 0.12 }); return; }
    if (n === 'enter' || n === 'leave') { const c = n === 'enter' ? 3 : 2; for (let i = 0, at = 0; i < c; i++) { P('knock', { gain: (n === 'enter' ? 0.8 : 0.65) * (1 - 0.2 * i), wet: 0.12, at, jitter: 0.14 }); at += 0.16 + 0.24 * r(); } P('stroke', { gain: 0.26, at: 0.2 + 0.2 * r(), wet: 0.08 }); if (n === 'leave') P('timber.heel', { gain: 0.35, at: 0.62 }); return; }
    if (n === 'tick') return void this.play('tick', { t, gain: 0.45, jitter: 0.02, wet: 0, bus: this.ui });
  }

  // ---- loops and sparse events. Runs about 11 times a second; every event is placed at an exact context time. ----
  _due(key, t, lo, hi, first = hi * 0.4) { const n = this.next; if (n[key] === undefined || n[key] < t - 1) { n[key] = t + 0.05 + first * this.r(); return false; } if (n[key] > t + 0.1) return false; this._at = Math.max(t, n[key]); n[key] = this._at + lerp(lo, hi, this.r()); return true; }
  _has(n, auto) { return Math.max(this.on.has(n) ? 1 : 0, this.state ? auto : 0); }
}
