// Sound of the bay, on the shared engine (audio-engine.js). Recipes: audio-bay-bank.js and audio-bay-tones.js, events: audio-bay-cues.js, music: audio-bay-music.js.
// Where a sound comes from is asked of the land (coast, beach, woods: island/hearing.js) and of its places (masts, roofs, springs: island/soundPlaces.js), which the
// world hands over as opts.land and opts.places; the game only adds what they cannot know:
//   state.sail { speed, fill, luff, heel }, surf, cave, piece, and if it likes bees [{ pos }] (flowering bushes); without them they are guessed.
import { makeNoise, clamp, lerp, smoothstep } from '../core/noise.js';
import { BAY_FEET, BAY_ZONES } from './audio-bay-tones.js';
import { BAY_CUES, BAY_CUE_SHOTS, BELLS } from './audio-bay-cues.js';
import { BAY_PIECES, BAY_PIECE_NAMES, BAY_MUSIC_LIST, PIECE_ALIAS, drive } from './audio-bay-music.js';
import { Knob, stereo } from './audio-space.js';
import { AudioEngine, Layer } from './audio-engine.js';

const LOOPS = [['sand', 'Small waves on sand'], ['rocks', 'Water between rocks'], ['surf', 'Surf in the inlet'], ['sea', 'The sea far off'], ['pines', 'Wind in the pines'], ['cicadas', 'Cicadas'], ['night', 'Night: crickets and scops owl'], ['swifts', 'Swifts'], ['gulls', 'Gulls'], ['sparrows', 'Sparrows'], ['bees', 'Bees'], ['masts', 'Halyards on masts'], ['ship', 'Wooden ship at the jetty'], ['buoys', 'Bell buoys'], ['birds', 'Birds in the wood'], ['trickle', 'Fountain and springs'], ['kestrel', 'Kestrel over the summit'], ['height', 'Wind on the heights'], ['pump', 'Wind pump'], ['ember', 'Charcoal stack'], ['colony', 'Gull colony'],
  ['hull', 'Water along the kayak'], ['sailing', 'Under sail'], ['luff', 'Sail in the wind'], ['hum', 'Hull hum'], ['under', 'Under water'], ['cave', 'The sea cave'], ...BAY_MUSIC_LIST];
const SHOTS = [['step:sand', 'Sand'], ['step:limestone', 'Limestone'], ['step:pine', 'Pine needles'], ['step:gravel', 'Gravel'], ['step:path', 'Path'], ['step:grass', 'Scrub'], ['step:stone', 'Stone'], ['step:timber', 'Wood'], ['step:metal', 'Metal'], ['step:water', 'Shallow water'],
  ['jump', 'Jump'], ['land', 'Land'], ['splashIn', 'Splash in'], ['splashOut', 'Climb out'], ['stroke', 'Swim stroke'], ['paddle', 'Paddle stroke'], ['drip', 'Paddle drip'], ['bump:rock', 'Boat on rock'], ['bump:dock', 'Boat on jetty'], ['enter', 'Enter boat'], ['leave', 'Leave boat'], ['tick', 'Interface tick'], ...BAY_CUE_SHOTS];
const ALIAS = { wood: 'timber', deck: 'timber', dock: 'timber', planks: 'timber', boat: 'timber', shallow: 'water', needles: 'pine', wall: 'rock', stone: 'rock', tiles: 'rock', concrete: 'rock', rock: 'limestone', karst: 'limestone', cliff: 'limestone', scree: 'gravel', pebbles: 'gravel', pebble: 'gravel', shingle: 'gravel', soil: 'path', dirt: 'path', earth: 'path', scrub: 'grass', heath: 'grass', herbs: 'grass', iron: 'metal', ladder: 'metal', grate: 'metal' };
const KIT = { world: 'bay', loops: LOOPS, shots: SHOTS, surfaces: [...BAY_FEET, 'gravel', 'path', 'grass', 'rock', 'timber', 'water'], alias: ALIAS, ground: 'limestone', stepWet: { timber: 0.08, rock: 0.1, limestone: 0.09, metal: 0.12, sand: 0.02, pine: 0.03 }, cues: BAY_CUES, zones: BAY_ZONES, pieces: BAY_PIECES, rooms: ['impulseOpen', 'impulseCave'], roomGain: [0.8, 1.15] };
const N = makeNoise(83);
const hash = (i, j) => { let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const HOLD = { cave: 1.5, dive: 4, sail: 5, morning: 5, evening: 8 }; // seconds a situation has to last before the music follows

// A mono loop played twice from different places in it, left and right: wide for half the memory. The second runs a little slower, so the two never fall into step.
class Wide {
  constructor(e, key, dest) { const c = e.ctx, m = c.createChannelMerger(2), side = (i) => { const g = c.createGain(); g.connect(m, 0, i); return new Layer(e, key, g, { offset: 0.5 * i }); }; this.a = side(0); this.b = side(1); m.connect(dest); }
  set(v, t, tau, rate = 1) { this.a.set(v, t, tau, rate); this.b.set(v, t, tau, rate * 0.985); }
}

export class BayAudio extends AudioEngine {
  /** @param {{land?: ReturnType<typeof import('../island/hearing.js').hearing>, places?: readonly import('../island/soundPlaces.js').SoundPlace[]}} opts without them only list() and preview() work */
  constructor({ land = null, places = [], ...opts } = {}) {
    super(KIT, opts); this.land = land; this.cat = { ...(places.find((p) => p.id === 'catamaran') ?? { x: 1e9, y: 8, z: 1e9 }) }; this.places = places.map((p) => (p.id === 'catamaran' ? this.cat : p));
    const count = {}; this.order = new Map(this.places.map((p) => [p, (count[p.kind] = (count[p.kind] ?? -1) + 1)])); // its number among those of its kind
  }
  _init() { this.bench = { wind: 0.55, speed: 5.8, underwater: false }; this.geo = { at: -9, x: 1e9, z: 1e9, c: 30, sx: 0, sz: 0, sand: 0, pebble: 0, wood: 0, grass: 0 }; this.mood = ''; this.about = { x: 1e9, z: 1e9, by: {} }; this.fill = 0; this.inCave = false; }

  _layers(G, F) {
    const amb = this.amb, L = (k, to, o) => new Layer(this, k, to, o), wide = (k, to) => new Wide(this, k, to);
    // wind in the pines: three groups of crowns around the listener, each hears the same gust a little later
    this.trees = [[-0.9, 0.5, -0.6], [0.95, 0.45, -0.2], [-0.1, 0.6, 1]].map((d, i) => { const p = this._spot(amb, { pos: d, rolloff: 0, rel: true }), sum = G(1, p.in); sum.connect(G(0.06, this.wet)); const bp = F('bandpass', 420, 0.5, sum), hs = F('highshelf', 5200, 0.4, sum); return { f: new Knob(bp.frequency), hs: new Knob(hs.gain, 0.15, true), low: L('sough0', bp, { offset: i * 0.31 }), high: L('pine' + (i & 1), hs, { offset: i * 0.43 }) }; });
    this.hullLp = F('lowpass', 2500, 0.5, this.fx); this.rushLp = F('lowpass', 2500, 0.4, this.fx); this.windBp = F('bandpass', 420, 0.7, this.fx); this.heightBp = F('bandpass', 380, 1.1, amb); stereo(this.hullLp, this.rushLp, this.heightBp); this.heightF = new Knob(this.heightBp.frequency); this.hullF = new Knob(this.hullLp.frequency); this.rushF = new Knob(this.rushLp.frequency); this.windF = new Knob(this.windBp.frequency);
    const luff = this._spot(this.fx, { pos: [0.35, 0.8, -0.6], rolloff: 0, rel: true });
    this.L = { lap: L('lapBed', amb), sea: wide('seaBed', amb), surf: wide('surfBed', amb), choir: wide('cicadaBed', amb), night: wide('nightBed', amb), under: L('under', this.below), shrimp: wide('shrimpBed', this.below), cave: wide('caveBed', amb), hull: L('hull', this.hullLp), rush: wide('rush', this.rushLp), sail: L('sough0', this.windBp), luff: L('luffBed', luff.in), hum: L('humBed', this.fx), height: wide('sough0', this.heightBp) };
    const brook = this._spot(amb, { ref: 2.2, rolloff: 1.2, hrtf: true }); this.brook = { id: '', spot: brook }; this.L.trickle = L('trickle', brook.in);
    this.singers = ['cicada0', 'cicada1', 'cicada0'].map((k, i) => { const s = this._spot(amb, { ref: 5, rolloff: 1.1 }); return { id: '', spot: s, x: 0, y: 0, z: 0, bed: L(k, s.in, { offset: i * 0.37 }), quiet: 0, turn: 0, on: false, rate: 1, v: 0 }; });
    const bee = this._spot(amb, { ref: 1.2, rolloff: 1.5, hrtf: true }); this.bee = { id: '', spot: bee, bed: L('beeBed', bee.in), x: 0, y: 0, z: 0, free: 0 };
    this.caveAmb = G(0.4); this.caveFx = G(0.5); amb.connect(this.caveAmb); this.fx.connect(this.caveFx); stereo(this.caveAmb, this.caveFx); // in the cave everything answers; connected to the room only there
  }

  // Where the listener stands: distance to the water (land > 0), the nearest piece of shore and what it is made of. Looked up again after 1.5 m.
  _look(t) {
    const g = this.geo, [x, , z] = this.pos; if ((x - g.x) ** 2 + (z - g.z) ** 2 < 2.25 || t - g.at < 0.15) return g; g.at = t; g.x = x; g.z = z; return this.land.look(x, z, g);
  }
  // The places of a kind that reach the listener, the nearest first. Looked up again after 4 m.
  _near(kind) {
    const A = this.about, [x, , z] = this.pos;
    if ((x - A.x) ** 2 + (z - A.z) ** 2 > 16) { A.x = x; A.z = z; A.by = {}; const far = (p) => Math.hypot(p.x - x, p.z - z); for (const p of this.places.filter((q) => far(q) < q.reach).sort((a, b) => far(a) - far(b))) (A.by[p.kind] ??= []).push(p); }
    return A.by[kind] ?? NONE;
  }
  // A point of the waterline, some metres left or right of the nearest one. Without a game: anywhere around.
  _edge(spread) { const r = this.r, g = this.geo, [x, y, z] = this.pos; if (!this.state) { const a = r() * 6.283, d = 2.5 + 4 * r(); return [x + Math.sin(a) * d, y - 1.6, z + Math.cos(a) * d]; } const o = (r() + r() - 1) * spread; return [g.sx - g.nz * o, 0, g.sz + g.nx * o]; }
  _off(p) { return Math.hypot(p.x - this.pos[0], p.y - this.pos[1], p.z - this.pos[2]); }
  _far(p) { return Math.hypot(p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]); }
  _around(d0, d1, y0, y1) { const r = this.r, a = r() * 6.283, d = lerp(d0, d1, r()); return [this.pos[0] + Math.sin(a) * d, this.pos[1] + lerp(y0, y1, r()), this.pos[2] + Math.cos(a) * d]; }

  // ---- loops and sparse events, about 11 times a second ----
  tick(t) {
    const s = this.state, B = this.bench, r = this.r, L = this.L, on = this.on, amb = this.amb, U = this.under, hour = s?.hour ?? 13, g = s ? this._look(t) : this.geo, wind = clamp(s ? s.wind ?? 0.4 : B.wind, 0, 1.5);
    const day = smoothstep(5.4, 7, hour) * (1 - smoothstep(18.4, 19.6, hour)), night = smoothstep(19, 20.4, hour) + 1 - smoothstep(4, 5.4, hour), warm = smoothstep(8.6, 10.6, hour) * (1 - smoothstep(17.2, 18.8, hour)), eve = smoothstep(17, 18, hour) * (1 - smoothstep(20, 20.8, hour)) + 0.4 * smoothstep(6, 6.8, hour) * (1 - smoothstep(8, 9, hour));
    const cave = this._has('cave', clamp(s?.cave || 0)), out = 1 - 0.88 * (s ? cave : 0), surf = clamp(s?.surf ?? 0.12), trees = clamp(s?.trees ?? 0.5), shore = Math.abs(g.c), near = 1 / (1 + (shore / 9) ** 1.7);
    this._rooms(cave, t);
    // wind
    const pines = this._has('pines', (0.1 + 0.9 * Math.max(trees, 0.5 * g.wood)) * out), breeze = this._has('pines', (0.75 + 0.35 * smoothstep(45, 115, this.pos[1])) * out);
    for (let i = 0; i < this.trees.length; i++) { const w = this.trees[i], x = t - i * 1.9, q = clamp(0.45 + 0.85 * N.fbm(x * 0.055, 3.1, 2) + 0.2 * N.n2(x * 0.3, i * 7 + 1.5)), v = wind * (0.2 + 1.1 * q * q); w.low.set(breeze * (0.03 + 0.26 * v ** 1.25), t, 0.8); w.high.set(pines * (0.035 + 0.36 * v ** 1.2), t, 0.9); w.f.to(230 + 420 * v, t, 0.6); w.hs.to(-8 + 8 * Math.min(1, v), t, 0.6); }
    // the sea far off, and at the feet: sand breathes, rocks slap and gurgle, the inlet roars
    L.sea.set(this._has('sea', (0.4 + 0.6 * surf) / (1 + (Math.max(0, g.c) / 80) ** 1.3) * out) * 0.24, t, 0.9);
    const sand = this._has('sand', near * g.sand * out), stone = this._has('rocks', near * (1 - g.sand) * out), swell = 0.65 + 0.5 * surf + 0.2 * wind;
    if (sand > 0.035 && this._due('wash', t, 2.5, 4.4, 1.5)) this.play('wash', { t: this._at, gain: 0.5 * Math.min(1, sand * 1.4) * swell, jitter: 0.16, pos: this._edge(8), ref: 4, rolloff: 0.8, wet: 0.02, bus: amb });
    L.lap.set(stone * 0.15 * swell, t, 0.5); if (stone > 0.035) {
      if (this._due('slap', t, 0.6 / swell, 2.6 / swell, 1)) this.play('slap', { t: this._at, gain: 0.4 * Math.min(1, stone * 1.5) * swell * (0.35 + 0.65 * r()), jitter: 0.2, pos: this._edge(9), ref: 3, rolloff: 0.9, wet: 0.05, bus: amb });
      if (this._due('suck', t, 3.2, 8.5, 4)) this.play('suck', { t: this._at, gain: 0.34 * Math.min(1, stone * 1.5) * swell, jitter: 0.2, pos: this._edge(6), ref: 2.6, rolloff: 1, wet: 0.05, bus: amb });
      if (this._due('wave', t, 0.8, 2.8 - 1.4 * g.pebble, 1)) this.play('wave', { t: this._at, gain: (0.16 + 0.2 * g.pebble) * Math.min(1, stone * 1.5), jitter: 0.22, pos: this._edge(9), ref: 3, rolloff: 0.9, wet: 0.03, bus: amb });
    }
    const roar = this._has('surf', smoothstep(0.3, 0.9, surf) / (1 + (shore / 50) ** 1.6) * out); L.surf.set(roar * 0.31, t, 0.9); if (roar > 0.05) {
      if (this._due('breaker', t, 3.8, 9.5, 3)) this.play('breaker', { t: this._at, gain: 0.4 * roar * (0.5 + 0.5 * r()), jitter: 0.16, pos: this._edge(34), ref: 11, rolloff: 0.8, wet: 0.16, bus: amb });
      if (this._due('boom', t, 7, 19, 6)) this.play('cliffBoom', { t: this._at, gain: 0.55 * roar, jitter: 0.2, pos: this._edge(22), ref: 11, rolloff: 0.7, wet: 0.2, bus: amb });
    }
    this._life(t, s, { day, night, warm, eve, out, trees, wind, g });
    this._harbour(t, s, wind, surf, out);
    this._places(t, s, { day, eve, out, wind, g });
    this._boat(t, s, wind, surf);
    // under water
    const deep = this._has('under', U ? 1 : 0); L.under.set(deep * 0.3, t, U ? 0.12 : 0.18); L.shrimp.set(deep * (s ? 0.18 + 0.82 * g.grass : 1) * 0.95, t, U ? 0.3 : 0.12);
    if (deep > 0) { if (this._due('breathe', t, 4, 7, 1.5)) this.play('breatheOut', { t: this._at, gain: 0.42, jitter: 0.16, pan: r() * 0.6 - 0.3, wet: 0, bus: this.below }); if (this._due('deepBell', t, 15, 40, 14)) { const at = this._at, m = BELLS[r() * 3 | 0]; this.at(at, () => this.tone('buoy', m, { t: at, gain: 0.13, lp: 650, wet: 0.3, bus: this.below, pan: r() * 1.2 - 0.6 })); } }
    // the cave: breathing swell, drops that fall into their own echo
    L.cave.set(cave * 0.36, t, 1); if (cave > 0.1 && this._due('drop', t, 0.5, 3.4, 1)) this.play('caveDrop', { t: this._at, gain: 0.5 * cave * (0.3 + 0.7 * r()), jitter: 0.001, pos: this._around(2.5, 11, -1, 3), ref: 5, rolloff: 0.7, wet: 0.6, bus: amb });
    this._musicTick(t, s); this._events(t);
  }

  // Animals. Each has its hours and its places.
  _life(t, s, { day, night, warm, eve, out, trees, wind, g }) {
    const r = this.r, amb = this.amb, L = this.L, land = s ? smoothstep(-130, -10, g.c) : 1;
    // cicadas: a far choir, and single ones in the nearest pines that stop when somebody comes
    const hot = this._has('cicadas', warm * out * land), wood = s ? Math.max(trees, g.wood) : 1; L.choir.set(hot * (0.04 + 0.17 * wood) * (1 - 0.25 * Math.min(1, wind)), t, 1.2);
    if (!(this._cic > t)) { this._cic = t + 0.5; this._seek(hot > 0.03, s); } for (const q of this.singers) this._sing(q, hot, t);
    // night
    const dark = this._has('night', night * out * (0.25 + 0.75 * land)); L.night.set(dark * 0.2, t, 1.5); if (dark > 0.1) for (let i = 0; i < 2; i++) { // two owls, each on its own pitch, one note every few seconds; now and then one of them rests
      const k = i ? 'owl2' : 'owl1'; if (!this._due(k, t, 2.7 + 0.3 * i, 3.3 + 0.4 * i, 4 + 6 * i)) continue; const o = (this[k] ??= { left: 6 + r() * 14 | 0, pos: null }); if (!o.pos || o.left-- <= 0 || (s && this._far(o.pos) > 190)) { const old = o.pos; o.pos = s ? this._wood(45, 130) : this._around(20, 60, 5, 12); o.left = 14 + r() * 26 | 0; if (old || i) { this.next[k] = t + 6 + 24 * r(); continue; } }
      this.play('scops', { t: this._at, gain: (i ? 0.2 : 0.28) * dark, rate: i ? 1.075 : 0.985, jitter: 0.003, pos: o.pos, ref: 26, rolloff: 0.7, lp: 3200, wet: 0.35, bus: amb });
    }
    // swifts race past, gulls talk to each other, sparrows quarrel under the roof
    const [tower] = this._near('swifts'), race = this._has('swifts', Math.max(eve * land, tower ? 0.75 * day * smoothstep(tower.reach, 40, this._off(tower)) : 0) * out); if (race > 0.1 && this._due('swift', t, 4, 15, 5)) this.play('swift', { t: this._at, gain: 0.2 * race * (0.35 + 0.65 * r()), jitter: 0.08, lp: 5500 + 4500 * r(), wet: 0.12, bus: amb });
    const gull = this._has('gulls', (0.1 + 0.9 * day) * out / (1 + (Math.max(0, g.c) / 140) ** 2)); if (gull > 0.05 && this._due('gull', t, s ? 7 : 3, s ? 34 : 8, 8)) {
      const p = this._around(35, 130, 8, 40), n = r() < 0.3 ? 2 : 1, d = this._far(p); for (let i = 0, at = this._at; i < n; i++) { const u = r(), k = u < 0.4 ? 'gullMew' : u < 0.67 ? 'gullSoft' : u < 0.92 ? 'gullKek' : 'gullLong'; this.play(k, { t: at, gain: (k === 'gullSoft' ? 0.34 : 0.28) * gull, rate: 0.96 + 0.08 * i, jitter: 0.07, pos: i ? this._around(35, 130, 8, 40) : p, ref: 28, rolloff: 0.8, lp: clamp(11000 * Math.exp(-d / 150), 2200, 9000), wet: 0.3, bus: amb }); at += 1.1 + 1.6 * r(); }
    }
    const [home] = this._near('roof'), chat = this._has('sparrows', home ? day * out : 0); if (chat > 0.1 && this._due('sparrow', t, 0.9, 5.5, 3)) this.play('sparrow', { t: this._at, gain: 0.32 * chat * (0.4 + 0.6 * r()), jitter: 0.09, pos: home ? [home.x + (r() - 0.5) * home.w, home.y + 2 * r(), home.z + (r() - 0.5) * home.l] : this._around(5, 14, 2, 5), ref: 9, rolloff: 0.9, lp: 11000, wet: 0.08, bus: amb });
    // bees at the nearest flowering bush
    const q = this.bee, busy = this._has('bees', smoothstep(8, 9.5, hourOf(s)) * (1 - smoothstep(17.8, 19, hourOf(s))) * out); if (!(this._beeT > t)) { this._beeT = t + 0.4; this._flowers(q, busy > 0.05, s, t); } q.bed.set(q.id ? busy * 0.34 : 0, t, 0.5, 0.97 + 0.05 * N.n2(t * 0.2, 4));
  }
  // The places of the other islands: birds in the wood, running water, the summit, the farm's pump, the charcoal stack, the gulls' rocks.
  _places(t, s, { day, eve, out, wind, g }) {
    const r = this.r, amb = this.amb, L = this.L, spot = (p, spread = 0) => [p.x + (r() - 0.5) * spread, p.y, p.z + (r() - 0.5) * spread], dull = (d, far) => clamp(12000 * Math.exp(-d / far), 1800, 11000);
    const song = this._has('birds', smoothstep(0.15, 0.6, g.birds ?? 0) * Math.max(day * (1 - 0.35 * smoothstep(11, 14, s?.hour ?? 9)), 0.8 * eve) * out);
    if (song > 0.1 && this._due('bird', t, 1.6 / song, 8 / song, 3)) { const u = r(), key = u < 0.36 ? 'chaffinch' : u < 0.66 ? 'tit' : u < 0.92 ? 'blackbird' : 'woodpecker', p = s ? this._wood(12, 60) : this._around(8, 25, 4, 9), d = this._far(p); this.play(key, { t: this._at, gain: 0.34 * song * (0.5 + 0.5 * r()), jitter: 0.04, pos: p, ref: 13, rolloff: 0.9, lp: dull(d, 60), wet: 0.18, bus: amb }); }
    const [well] = this._near('water'), run = this._has('trickle', well ? out * well.much : 0), B = this.brook; if (well && B.id !== well.id) { B.id = well.id; B.spot.move([well.x, well.y, well.z]); } else if (!s && run && B.id !== 'bench') { B.id = 'bench'; B.spot.move([2, 0.6, -2]); }
    L.trickle.set(run * 0.4, t, 0.6, 0.82 + 0.3 * (1 - (well?.much ?? 1)));
    const high = this._has('height', smoothstep(130, 270, this.pos[1]) * out), gust = clamp(0.5 + 0.8 * N.fbm(t * 0.07, 9.7, 2)); L.height.set(high * (0.08 + 0.42 * wind * gust), t, 1); if (high) this.heightF.to(260 + 420 * wind * gust, t, 0.9);
    const [hover] = this._near('kestrel'), hunt = this._has('kestrel', hover ? Math.max(day, 0.5 * eve) * out : 0); if (hunt > 0.1 && this._due('kestrel', t, 9, 34, 10)) { const p = s ? spot(hover, 90) : this._around(20, 50, 15, 30); this.play('kestrel', { t: this._at, gain: 0.3 * hunt * (0.6 + 0.4 * r()), jitter: 0.03, pos: p, ref: 26, rolloff: 0.8, lp: dull(this._far(p), 170), wet: 0.3, bus: amb }); }
    const [mill] = this._near('windpump'), work = this._has('pump', mill ? out : 0), turn = 6.28 / (0.55 + 1.1 * wind); // one stroke for each turn of the wheel (worlds/beach/farmLife.js)
    if (work > 0.1 && this._due('pump', t, turn * 0.97, turn * 1.03, turn)) { const p = s ? [mill.x, mill.y - 3, mill.z] : this._around(5, 9, 1, 3); this.play('pump', { t: this._at, gain: 0.4 * work, jitter: 0.05, pos: p, ref: 6, rolloff: 1, lp: dull(this._far(p), 60), wet: 0.06, bus: amb }); }
    const [stack] = this._near('burner'), glow = this._has('ember', stack ? out : 0); if (glow > 0.1 && this._due('ember', t, 0.8, 4.6, 2)) this.play('ember', { t: this._at, gain: 0.34 * glow * (0.35 + 0.65 * r()), jitter: 0.16, pos: s ? spot(stack, 3) : this._around(2, 4, -1, 0), ref: 3, rolloff: 1.1, wet: 0.03, bus: amb });
    const [rocks] = this._near('colony'), crowd = this._has('colony', rocks ? (0.12 + 0.88 * Math.max(day, eve)) * out : 0); if (crowd > 0.05 && this._due('seated', t, 0.25 / crowd, 1.5 / crowd, 1)) {
      const at = rocks?.spots[r() * rocks.spots.length | 0], p = s ? [at[0], rocks.y - 2, at[1]] : this._around(18, 45, -4, 6), d = this._far(p), u = r(); this.play(u < 0.34 ? 'gullKek' : u < 0.72 ? 'gullSoft' : u < 0.95 ? 'gullMew' : 'gullLong', { t: this._at, gain: 0.3 * (0.35 + 0.65 * r()), jitter: 0.1, pos: p, ref: 16, rolloff: 1, lp: dull(d, 110), wet: 0.14, bus: amb });
    }
  }
  // Pines stand in cells of 15 m; a hash says in which of them a cicada lives. The three nearest get a voice.
  _seek(active, s) {
    const S = this.singers, C = 15; if (!active) { for (const q of S) q.id = ''; return; } if (!s) { S.forEach((q, i) => { if (!q.id) { q.id = 'bench' + i; q.x = [-9, 12, 3][i]; q.y = 6; q.z = [-7, -4, 13][i]; q.spot.move([q.x, q.y, q.z]); } }); return; }
    const [x, y, z] = this.pos, ci = Math.floor(x / C), cj = Math.floor(z / C), F = (this._cand ??= Array.from({ length: 6 }, () => ({ id: '', d: 0, x: 0, z: 0 }))); let n = 0;
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) { const h = hash(i, j); if (h > 0.34) continue; const px = (i + 0.2 + 1.76 * h) * C, pz = (j + 0.2 + 0.6 * hash(j, i + 99)) * C, d = Math.hypot(px - x, pz - z); if (d > 36 || this.land.shore(px, pz) < 7 || this.land.wood(px, pz) < 0.4) continue; if (n < F.length) { const f = F[n++]; f.id = i + ':' + j; f.d = d; f.x = px; f.z = pz; } }
    for (const q of S) { if (!q.id) continue; let keep = false; for (let i = 0; i < n; i++) if (F[i].id === q.id) { keep = true; F[i].d = 1e9; } if (!keep) q.id = ''; }
    for (const q of S) { if (q.id || q.free > this.now()) continue; let b = -1; for (let i = 0; i < n; i++) if (F[i].d < 1e9 && (b < 0 || F[i].d < F[b].d)) b = i; if (b < 0) break; q.id = F[b].id; q.x = F[b].x; q.z = F[b].z; q.y = y + 4; q.spot.move([q.x, q.y, q.z]); F[b].d = 1e9; q.on = false; q.turn = this.now() + 3 * this.r(); q.rate = 0.95 + 0.1 * this.r(); }
  }
  _sing(q, hot, t) {
    const r = this.r; if (!q.id) { if (q.v) { q.v = 0; q.bed.set(0, t, 0.3); q.free = t + 3; } return; } const d = Math.hypot(q.x - this.pos[0], q.z - this.pos[2]); if (this.state && d < 7.5) q.quiet = t + 7 + 6 * r(); const shy = t < q.quiet; // somebody is under the tree
    if (t > q.turn) { q.on = !q.on; q.turn = t + (q.on ? 9 + 20 * r() : 3 + 8 * r()); } const v = q.on && !shy ? 0.34 * hot : 0; if (v !== q.v) { q.bed.set(v, t, v ? 1.1 : shy ? 0.05 : 0.5, q.rate); q.v = v; }
  }
  _flowers(q, active, s, t) {
    if (!active) { if (q.id) q.free = t + 3; q.id = ''; return; } if (!s) { if (!q.id) { q.id = 'bench'; q.spot.move([1.2, 0.8, -1.4]); } return; } const [x, y, z] = this.pos; let b = 11, bx = 0, by = y - 1, bz = 0, id = '';
    if (s.bees) { for (const o of s.bees) { const d = Math.hypot(o.pos.x - x, o.pos.z - z); if (d < b) { b = d; bx = o.pos.x; by = o.pos.y + 0.6; bz = o.pos.z; id = bx.toFixed(1) + bz.toFixed(1); } } } else { const C = 10, ci = Math.floor(x / C), cj = Math.floor(z / C); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const h = hash(i + 700, j - 300); if (h > 0.2) continue; const px = (i + 0.1 + 4 * h) * C, pz = (j + 0.1 + 0.8 * hash(j, i)) * C, d = Math.hypot(px - x, pz - z); if (d < b && this.land.shore(px, pz) > 6 && this.land.sandy(px, pz) < 0.2) { b = d; bx = px; bz = pz; id = i + ',' + j; } } }
    if (id === q.id) return; if (q.id) { q.id = ''; q.free = t + 3; return; } if (id && !(q.free > t)) { q.id = id; q.spot.move([bx, by, bz]); }
  }
  _wood(d0, d1) { let p = null; for (let i = 0; i < 8; i++) { p = this._around(d0, d1, 4, 9); if (this.land.shore(p[0], p[2]) > 8 && this.land.wood(p[0], p[2]) > 0.3) break; } return p; } // a pine somewhere on land

  // Masts, the old ship at the jetty, bell buoys.
  _harbour(t, s, wind, surf, out) {
    const r = this.r, amb = this.amb, M = this._near('mast'); if (s?.sail && s.inBoat) { this.cat.x = this.pos[0]; this.cat.z = this.pos[2]; } // the catamaran stays where one leaves her
    const ring = this._has('masts', out); if (ring > 0.1 && this._due('mast', t, 0.12, 2.3 - 1.3 * Math.min(1, wind), 1)) { const mast = s ? M[r() * Math.max(3, M.length) | 0] : null, i = mast ? this.order.get(mast) % 4 : r() * 3 | 0, p = mast ? [mast.x, mast.y, mast.z] : this._around(8, 22, 5, 9), d = mast ? this._far(p) : 10; if ((mast || !s) && !(s?.inBoat && s.sail && mast === this.cat)) this.play('halyard', { t: this._at, gain: 0.62 * ring * (0.25 + 0.75 * Math.min(1, wind)) * (0.3 + 0.7 * r()), rate: 0.9 + 0.11 * i, jitter: 0.04, pos: p, ref: 9, rolloff: 0.9, lp: clamp(12000 * Math.exp(-d / 70), 2500, 10000), wet: 0.06, bus: amb }); }
    const [moored] = this._near('ship'), ship = this._has('ship', moored ? out : 0); if (ship > 0.1) { const at = (dx) => (s && moored ? [moored.x + dx * (r() - 0.5), moored.y, moored.z + dx * (r() - 0.5)] : this._around(3, 7, -1, 0)), o = { ref: 4, rolloff: 0.9, bus: amb, wet: 0.05 };
      if (this._due('creak', t, 2.4, 8.5, 3)) this.play('shipCreak', { ...o, t: this._at, gain: 0.34 * ship * (0.4 + 0.6 * r()), jitter: 0.2, pos: at(7) }); if (this._due('fender', t, 3.5, 10, 4)) this.play('fender', { ...o, t: this._at, gain: 0.3 * ship * (0.4 + 0.6 * r()), jitter: 0.2, pos: at(5) }); if (this._due('plank', t, 1.6, 5.5, 2)) this.play('slap', { ...o, t: this._at, gain: 0.22 * ship, rate: 0.9, jitter: 0.2, pos: at(8) }); }
    const toll = this._has('buoys', out); if (toll > 0.1) for (const buoy of s ? this._near('buoy') : BENCH_BUOYS) { const i = this.order.get(buoy) ?? 0, f = 1 / (0.45 + 0.4 * wind + 0.6 * surf); if (!this._due(buoy.id, t, 4 * f, 15 * f, 12 * f)) continue; const p = s ? [buoy.x, buoy.y, buoy.z] : this._around(15, 40, -1, 0), d = this._far(p); let at = this._at; for (let k = 0, n = 1 + r() * 2.4 | 0; k < n; k++) { const v = at, a = (0.2 + 0.3 * r()) * toll * (1 - 0.3 * k); this.at(v, () => this.tone('buoy', BELLS[i], { t: v, gain: a, lp: clamp(7000 * Math.exp(-d / 120), 900, 6000), wet: 0.25, bus: amb, pos: p, ref: 13, rolloff: 0.85, hrtf: false })); at += 0.7 + 0.9 * r(); } }
  }

  // The boat one sits in. With state.sail it is the catamaran, else the kayak, which sounds like the canoe of the crater.
  _boat(t, s, wind, surf) {
    const r = this.r, L = this.L, on = this.on, fx = this.fx, show = on.has('sailing') && !s, S = s ? s.sail : show ? BENCH_SAIL : null, sail = !!S && (show || s.inBoat || Math.abs(S.speed) > 0.3), sp = Math.abs(sail ? S.speed ?? s?.speed ?? 0 : s ? s.speed || 0 : 1.6), boat = s ? !!s.inBoat && !sail : on.has('hull'), swim = s && !boat && !sail && /swim|tread/.test(s.mode || '');
    const hv = boat ? 0.05 + 0.95 * clamp(sp / 2.6) ** 0.9 : sail ? (0.1 + 0.55 * clamp(sp / 2)) * (1 - 0.7 * smoothstep(2.5, 5.5, sp)) : swim ? 0.04 + 0.2 * clamp(sp / 1.3) : 0; L.hull.set(hv * 0.42, t, 0.3, 0.86 + 0.2 * clamp(sp / 2.6)); this.hullF.to(900 + 5200 * clamp(sp / 2.6), t, 0.3);
    const fill = sail ? clamp(S.fill || 0) : 0, fast = sail ? clamp(sp / 7, 0, 1.2) : 0; L.rush.set(0.42 * fast ** 1.35, t, 0.4, 0.84 + 0.3 * fast); if (fast) this.rushF.to(700 + 6300 * fast ** 1.2, t, 0.4);
    L.sail.set(fill * (0.1 + 0.3 * wind) * (0.8 + 0.4 * fast), t, 0.5, 1.05); if (fill) this.windF.to(300 + 260 * wind + 200 * fast, t, 0.5);
    const flap = Math.max(on.has('luff') && !s ? 0.8 : 0, sail ? clamp(S.luff || 0) : 0); L.luff.set(flap ** 0.8 * (0.25 + 0.45 * Math.min(1, wind)), t, 0.2, 0.82 + 0.35 * Math.min(1, wind));
    const hum = Math.max(on.has('hum') && !s ? 0.7 : 0, sail ? smoothstep(4.9, 6.8, sp) : 0); L.hum.set(hum * 0.23, t, 0.6, clamp(0.62 + 0.07 * (hum && !sail ? 6 : sp), 0.8, 1.3));
    if (!sail) return;
    if (sp > 1.4 && this._due('bow', t, lerp(2.4, 0.55, fast), lerp(6, 1.9, fast), 1)) { const a = r() < 0.5 ? -1 : 1, v = (0.12 + 0.36 * fast) * (0.6 + 0.6 * surf) * (0.4 + 0.6 * r()); this.play('bowSlap', { t: this._at, gain: v, rate: 1.05 - 0.12 * fast, jitter: 0.16, pan: a * (0.3 + 0.3 * r()), wet: 0.02 }); if (sp > 3.8 && r() < 0.45) this.play('deckSpray', { t: this._at + 0.25 + 0.2 * r(), gain: v * 0.8, jitter: 0.16, pan: a * 0.4, wet: 0.02 }); }
    const df = Math.abs(fill - this.fill); if (df > 0.1) { this.fill = fill; if (this._block === undefined || t - this._block > 0.7) { this._block = t; this.play('block', { t, gain: 0.3, jitter: 0.12, pan: 0.2 * (r() - 0.5), wet: 0.02 }); if (df > 0.22 || r() < 0.3) this.play('winch', { t: t + 0.12, gain: 0.26, jitter: 0.1, pan: 0.3, wet: 0.02 }); } } // the sheet runs through the blocks
    const load = clamp(Math.abs(S.heel || 0) * 9) * 0.6 + 0.4 * fast; if (sp > 0.8 && this._due('rig', t, 2.6, 9, 3)) this.play(r() < 0.55 ? 'block' : 'shipCreak', { t: this._at, gain: 0.07 + 0.17 * load * r(), rate: 1.25, jitter: 0.2, pan: r() - 0.5, wet: 0.02 });
  }

  // Outside: the open bay. Inside the cave: the wet hall; then the sounds around and one's own go into it as well.
  _rooms(cave, t) {
    if (Math.abs(cave - (this._cave ?? 0)) > 0.01) { this._cave = cave; this._room(0, cave > 0.985 ? 0 : Math.cos(cave * Math.PI / 2), t); this._room(1, cave < 0.015 ? 0 : Math.sin(cave * Math.PI / 2), t); }
    for (const R of this.rooms) if (R.cut && t > R.cut) { R.cut = 0; R.on = false; try { this.wet.disconnect(R.g); } catch { /* was off already */ } } const on = this.rooms[1].on; if (on !== this.inCave) { this.inCave = on; for (const n of [this.caveAmb, this.caveFx]) on ? n.connect(this.wetSnow) : n.disconnect(); }
  }

  // Which piece the moment asks for. The game may name one (state.piece); else the situation decides, once it has lasted a few seconds.
  _musicTick(t, s) {
    const M = this.music, B = this.on, force = BAY_PIECE_NAMES.find((n) => B.has('music:' + n)), named = s?.piece ? PIECE_ALIAS[s.piece] || s.piece : '', sp = Math.abs(s?.sail?.speed || 0); let want = '';
    if (s) { const now = (s.cave || 0) > (this.mood === 'cave' ? 0.25 : 0.4) ? 'cave' : this.under ? 'dive' : s.sail && s.inBoat && sp > (this.mood === 'sail' ? 0.7 : 1.4) ? 'sail' : (s.hour ?? 13) > 17.4 || (s.hour ?? 13) < 5.2 ? 'evening' : 'morning'; if (!this.mood) this.mood = now; else if (now === this.mood) this._maybe = now; else if (this._maybe !== now) { this._maybe = now; this._since = t; } else if (t - this._since > HOLD[now]) this.mood = now; want = named && BAY_PIECES[named] ? named : this.mood; } // a piece the engine does not know is ignored
    if (force) want = force; if (this.vol.music <= 0.001) want = ''; const g = want ? (this.under && want !== 'dive' && want !== 'finale' ? 0.5 : 1) : 0; if (g !== this._gate) { this.musicGate.gain.setTargetAtTime(g, t, want ? 0.8 : 0.4); this._gate = g; }
    this._k ??= { drive: 0, menu: false }; this._k.drive = s?.sail ? drive(sp) : 0.8; this._k.menu = !s || s.piece === 'menu' || s.piece === 'home' || force === 'morning'; M.tick(t, want, this._k);
  }
}
const NONE = [], BENCH_BUOYS = [{ id: 'bell' }], BENCH_SAIL = { speed: 5.8, fill: 0.9, luff: 0, heel: 0.05 }, hourOf = (s) => s?.hour ?? 13;
