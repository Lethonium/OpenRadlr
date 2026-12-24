// The music engine, and the four pieces of the crater; the bay has its own in audio-bay-music.js. The crater's share one key family (D major and its relatives).
// One rule for all: time is counted in bars, a new bar is written shortly before it sounds, and a change of piece happens on the next bar line,
// where the old piece fades while the new one begins.
//   autumn    the original generative pad with single piano notes
//   winter    open fifths, few notes, much silence
//   home      warm evening: low felt piano, slow, inviting
//   festival  midwinter waltz: a written melody (original), felt piano, bowed tones, small bells
import { clamp, lerp } from '../core/noise.js';
import { stereo } from './audio-space.js';

const LOOK = 0.6, NOTES = 26; // seconds of music written ahead (the engine makes the nodes of a note shortly before it sounds); struck notes that may ring at a time
const CHORDS = [[38, 50, 57, 61, 64, 66], [35, 47, 54, 57, 61, 64], [43, 50, 54, 59, 62, 69], [40, 52, 55, 59, 62, 66], [45, 52, 57, 59, 64, 69], [42, 49, 54, 57, 61, 64]];
const SCALE = [57, 59, 61, 62, 64, 66, 69, 71, 73, 74, 76, 78, 81, 83, 86];
const OPEN = [[35, 47, 54, 61], [38, 50, 57, 64], [43, 50, 57, 66], [40, 47, 54, 62], [42, 49, 57, 64]];
export const near = (m, pcs, lo = 0, hi = 127) => { let b = null; for (let x = lo; x <= hi; x++) if (pcs.includes(x % 12) && (b === null || Math.abs(x - m) < Math.abs(b - m))) b = x; return b; };

// ---------- midwinter waltz ----------
// chord: [bass, pitch classes]. Melody: note:beats, "-" is a rest. Three beats to the bar.
const H = { D: [38, [2, 6, 9]], 'D/F#': [42, [2, 6, 9]], 'F#m': [42, [6, 9, 1]], G: [43, [7, 11, 2]], Em: [40, [4, 7, 11]], Bm: [47, [11, 2, 6]], A: [45, [9, 1, 4]], Asus: [45, [9, 2, 4]] };
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const tune = (s) => s.split('|').map((bar) => { let b = 0; return bar.trim().split(/\s+/).map((x) => { const [n, d] = x.split(':'), o = { beat: b, len: +d, m: n === '-' ? 0 : NAMES[n[0]] + (n[1] === '#' ? 1 : 0) + 12 * (+n.at(-1) + 1) }; b += +d; return o; }).filter((o) => o.m); });
const SONG = {
  intro: { ch: 'D G D/F# Asus', mel: tune('-:3|-:3|-:3|-:3') },
  A: { ch: 'D F#m G D/F# Em Bm Asus A', mel: tune('-:1 A4:1 E5:1|F#5:2 C#5:1|D5:1.5 B4:0.5 G4:1|A4:3|-:1 B4:1 G5:1|F#5:1.5 E5:0.5 B4:1|D5:2 C#5:1|E5:3') },
  A2: { ch: 'D F#m G Em G A D D', mel: tune('-:1 A4:1 E5:1|F#5:2 A5:1|G5:1.5 F#5:0.5 D5:1|E5:1.5 D5:0.5 B4:1|-:1 G4:1 D5:1|C#5:1.5 D5:0.5 E5:1|D5:3|-:3') },
  B: { ch: 'Bm F#m G D Em D/F# G A', mel: tune('B5:2 A5:1|F#5:1 C#5:1 E5:1|D5:1 E5:1 G5:1|F#5:3|G5:1.5 F#5:0.5 E5:1|D5:1 A4:1 D5:1|B4:2 D5:1|C#5:1 E5:1 A5:1') },
};
// [section, melody instrument, fullness]
const FORM = [['intro', '', 0], ['A', 'felt', 0.3], ['A2', 'felt', 0.55], ['B', 'felt', 0.8], ['A2', 'felt', 1], ['intro', '', 0.4], ['A', 'bow', 0.5], ['A2', 'felt', 0.7], ['B', 'bow', 0.9], ['A2', 'felt', 1]], AGAIN = 5;
const BEAT = 0.8;

// ---------- at home ----------
const EVENINGS = [[[43, [7, 11, 2, 6]], [42, [2, 6, 9]], [40, [4, 7, 11, 2]], [45, [9, 2, 4]]], [[38, [2, 6, 9, 4]], [35, [11, 2, 6, 9]], [43, [7, 11, 2, 6]], [45, [9, 1, 4]]], [[35, [11, 2, 6]], [43, [7, 11, 2]], [38, [2, 6, 9]], [40, [4, 7, 11, 6]]]];
const RHYTHMS = [[[1, 1], [2, 2]], [[0.5, 1.5], [2, 0.5], [2.5, 1.5]], [[1.5, 2.5]], [[1, 0.5], [1.5, 0.5], [2, 2]], [[0, 3]], [[0.5, 0.5], [1, 1], [2, 1], [3, 1]]];

export const PIECES = {
  autumn: { bar: 3.2, level: 1, need: ['pad', 'piano'], write(M, P, at, n) {
    const { e } = M, r = e.r;
    if (n === (P.turn ?? 0)) { const bars = r() < 0.5 ? 3 : 4, hold = bars * 3.2 + 5; P.turn = n + bars; let c; do c = r.pick(CHORDS); while (c === P.chord); P.chord = c;
      c.forEach((m, i) => M.hold(P, 'pad', m, at, hold - 3, { a: 3.5 + 2.5 * r(), rel: 8, gain: [0.3, 0.26, 0.2, 0.15, 0.13, 0.1][i] * (0.8 + 0.4 * r()), bus: P.lp, wet: 0 })); P.lp.frequency.setTargetAtTime(750 + 700 * r(), at, 4); }
    P.note ??= at + 2 + 4 * r();
    while (P.note < at + 3.2) { // a phrase of one to four notes, mostly from the chord, moving in small steps
      let t = Math.max(at, P.note), i = r() * SCALE.length | 0; const k = r.pick([1, 1, 2, 3, 3, 4]);
      for (let j = 0; j < k; j++) { let m = SCALE[i]; if (r() < 0.6) m = SCALE.reduce((b, x) => (P.chord.some((c) => (c - x) % 12 === 0) && Math.abs(x - m) < Math.abs(b - m) ? x : b), 200); const vel = 0.35 + 0.5 * r() * (1 - 0.12 * j); M.key(P, 'piano', m, t, vel * 0.4, 700 + 3200 * vel); if (r() < 0.16) M.key(P, 'piano', m - 12, t + 0.02, vel * 0.24, 700 + 1900 * vel); t += r.pick([0.55, 0.8, 1.1, 1.6]) * (0.94 + 0.12 * r()); i = clamp(i + r.pick([-3, -2, -1, 1, 1, 2, 4]), 0, SCALE.length - 1); }
      P.note += lerp(3.5, 10, r());
    }
    return 3.2;
  } },
  winter: { bar: 4.2, level: 1.05, need: ['pad', 'piano', 'bell'], write(M, P, at, n) {
    const { e } = M, r = e.r, d = 4.2;
    if (n % 4 === 0) { let c; do c = r.pick(OPEN); while (c === P.chord); P.chord = c; c.forEach((m, i) => M.hold(P, 'pad', m, at, d * 4 - 2, { a: 5, rel: 7, gain: [0.3, 0.27, 0.19, 0.1][i] * (0.8 + 0.4 * r()), bus: P.lp, wet: 0 })); P.lp.frequency.setTargetAtTime(620 + 380 * r(), at, 4); }
    if (n % 4 === 1 || (n % 4 === 3 && r() < 0.45)) { // one or two far notes, the second one lower
      const pcs = P.chord.map((m) => m % 12), t = at + d * r.pick([0, 0.25, 0.5]), m = near(74 + 9 * r(), pcs, 66, 86); M.key(P, 'piano', m, t, 0.24, 1700, 0.7); if (r() < 0.5) M.key(P, 'piano', near(m - 5, pcs, 57, m - 1), t + d * 0.25, 0.18, 1300, 0.7); else if (r() < 0.5) M.key(P, 'bell', near(m + 12, pcs, 81, 96), t + d * 0.5, 0.045, 4200, 0.9);
    }
    return d;
  } },
  home: { bar: 4.2, level: 1.1, need: ['felt', 'bow', 'bell'], write(M, P, at, n) {
    const { e } = M, r = e.r, b = 1.05 * (n % 4 === 3 ? 1.03 : 1), k = n % 4; if (k === 0) { let q; do q = r.pick(EVENINGS); while (q === P.q); P.q = q; P.rest = n > 0 && r() < 0.25; }
    const [bass, pcs] = P.q[k], h = () => 0.014 * r(), fifth = near(bass + 7, pcs, bass + 3, bass + 9), ten = near(bass + 15, pcs, bass + 11, 60), top = near(bass + 20, pcs, ten + 2, 66);
    M.key(P, 'felt', bass, at + h(), 0.42, 900); M.key(P, 'felt', fifth, at + b + h(), 0.22, 900); M.key(P, 'felt', ten, at + 1.5 * b + h(), 0.25, 1000); if (r() < 0.7) M.key(P, 'felt', top, at + 2.5 * b + h(), 0.19, 1000);
    M.hold(P, 'bow', bass + 12, at, 4 * b, { a: 1.6, rel: 1.8, gain: 0.07, lp: 650 });
    if (!P.rest && (k !== 3 || r() < 0.4)) { let m = P.last ?? 66; for (const [s, len] of r.pick(RHYTHMS)) { const strong = s === (s | 0) || len > 1; m = strong ? near(m + r.pick([-3, -2, 2, 3, 4]), pcs, 61, 76) : near(m + r.pick([-2, 2]), [2, 4, 6, 7, 9, 11, 1], 61, 76); M.key(P, 'felt', m, at + s * b + 0.012 + h(), 0.4 + 0.12 * r(), 1500 + 500 * r(), 0.4); } P.last = m; }
    return 4 * b;
  } },
  festival: { bar: 3 * BEAT, level: 1.15, need: ['felt', 'bow', 'bell'], write(M, P, at) {
    P.f ??= { s: 0, b: 0 }; const { e } = M, r = e.r, F = P.f, [name, lead, full0] = FORM[F.s], S = SONG[name], bars = S.mel.length, last = F.b === bars - 1, joy = clamp(M.k.festival ?? 1), full = full0 * (0.35 + 0.65 * joy), b = BEAT * (last ? 1.05 : 1) * (0.994 + 0.012 * r()), h = () => 0.013 * r();
    const [bass, pcs] = H[S.ch.split(' ')[F.b]], mel = S.mel[F.b], low = bass > 44 && full > 0.5 ? bass - 12 : bass, x = near(57, pcs, 52, 62), y = near(x + 5, pcs, x + 2, 69), z = near(y + 4, pcs, y + 2, 73);
    M.key(P, 'felt', low, at + h(), 0.36 + 0.08 * full, 1000); // left hand: one deep note, then two light steps, or a rolling figure in the middle part
    if (name === 'B') [near(low + 7, pcs, low + 4, low + 10), x, y, z, y].forEach((m, i) => M.key(P, 'felt', m, at + (i + 1) * b / 2 + h(), 0.17 + 0.03 * (i & 1), 1300)); else for (const q of [1, 2]) { M.key(P, 'felt', q === 1 ? x : y, at + q * b + h(), 0.19, 1300); M.key(P, 'felt', q === 1 ? y : z, at + q * b + 0.012 + h(), 0.16, 1300); }
    for (const o of mel) { const t = at + o.beat * b + 0.01 + h(), g = 0.5 + 0.1 * full + (o.beat ? 0 : 0.05);
      if (lead === 'bow') { M.hold(P, 'bow', o.m - 12, t - 0.06, o.len * b, { a: 0.22, rel: 0.55, gain: 0.3, lp: 2300, wet: 0.35 }); if (o.beat === 0) M.key(P, 'felt', o.m, t, 0.2, 1700, 0.4); }
      else if (lead) { M.key(P, 'felt', o.m, t, g, 1900 + 900 * full, 0.4); if (full > 0.75 && o.len >= 1) M.key(P, 'felt', o.m - (pcs.includes((o.m + 8) % 12) ? 4 : pcs.includes((o.m + 9) % 12) ? 3 : 12), t + 0.008, 0.2, 1500); if (full > 0.62 && o.beat !== 1.5 && r() < 0.75) M.key(P, 'bell', o.m + 12, t + 0.004, 0.085 * joy, 6500, 0.6); } }
    // bowed tones walk to the nearest note of the next chord
    if (full > 0.12) { P.v = (P.v || [54, 62, 69]).map((m, i) => near(m, pcs, [50, 57, 64][i], [59, 66, 73][i])); P.v.forEach((m, i) => M.hold(P, 'bow', m, at - 0.05, 3 * b, { a: 0.75, rel: 1, gain: (0.06 + 0.12 * full) * [1, 0.8, 0.6][i], lp: 1100 + 900 * full, pan: [-0.35, 0.3, 0.05][i], wet: 0.35 })); M.hold(P, 'bow', low + 12 > 52 ? low : low + 12, at - 0.05, 3 * b, { a: 0.6, rel: 0.9, gain: 0.05 + 0.11 * full, lp: 700 }); }
    if (joy > 0.3 && ((!mel.length && r() < 0.8) || (last && mel.length))) { let m = near(88 + 6 * r(), pcs, 81, 98); for (let i = 0, t = at + (last ? 1 : 0) * b; i < 3; i++) { M.key(P, 'bell', m, t + h(), (0.13 - 0.025 * i) * joy, 6500, 0.7); m = near(m - 4, pcs, 74, m - 1); t += b / 2; } }
    if (++F.b === bars) { F.b = 0; if (++F.s === FORM.length) F.s = AGAIN; }
    return 3 * b;
  } },
};
export const PIECE_NAMES = Object.keys(PIECES);
export const MUSIC_LIST = [['music', 'Music: autumn'], ['music:winter', 'Music: winter'], ['music:home', 'Music: evening at home'], ['music:festival', 'Music: midwinter']];

export class Music {
  constructor(engine, pieces = PIECES) { this.e = engine; this.pieces = pieces; this.cur = null; this.old = []; this.log = []; this.k = {}; }
  get name() { return this.cur?.name || ''; }
  ready(name) { const b = this.e.bank, Z = this.e.kit.zones, full = (k) => b[k]?.filter(Boolean).length === Z[k].length; return this.pieces[name].need.every(full); }
  // want: piece name or ''. k: { festival } sets how full the waltz gets.
  tick(t, want, k = {}) {
    this.k = k; this.old = this.old.filter((o) => { if (t < o.end) return true; o.bus.disconnect(); o.lp.disconnect(); return false; });
    if (!want) { if (this.cur) { this._leave(this.cur, t, 0.9); this.cur = null; } return; }
    if (want !== this.name && !this.ready(want)) { if (!this.cur) return; want = this.name; }
    if (!this.cur) this._enter(want, t + 0.08, '');
    for (let i = 0; i < 6 && this.cur.at < t + LOOK; i++) {
      const P = this.cur, at = (P.at = Math.max(P.at, t + 0.02)); if (want !== P.name) { this._leave(P, at, this.pieces[P.name].bar * 0.55); this._enter(want, at, P.name); continue; }
      P.voices = P.voices.filter((v) => v.end > t); P.at += this.pieces[P.name].write(this, P, at, P.n++);
    }
  }
  _enter(name, at, from) {
    const c = this.e.ctx, bus = c.createGain(), lp = c.createBiquadFilter(), L = this.pieces[name].level; lp.type = 'lowpass'; try { lp.frequency.automationRate = 'k-rate'; } catch { /* not known here */ } lp.frequency.value = 950; lp.Q.value = 0.4; stereo(lp, bus); lp.connect(bus); bus.connect(this.e.musicGate);
    bus.gain.value = 0; bus.gain.setValueAtTime(L * (from ? 0.35 : 0.8), at); bus.gain.linearRampToValueAtTime(L, at + this.pieces[name].bar * 0.8);
    this.log.push({ piece: name, from, at, bars: from ? this.old.at(-1).n : 0 }); this.cur = { name, bus, lp, at, n: 0, voices: [] }; if (this.log.length > 50) this.log.shift();
  }
  _leave(P, at, tau) { const g = P.bus.gain; g.cancelAndHoldAtTime ? g.cancelAndHoldAtTime(at) : g.cancelScheduledValues(at); g.setTargetAtTime(0, at, tau); P.end = at + tau * 8; for (const v of P.voices) if (v.end > P.end) { v.stop = P.end; try { v.src?.stop(P.end); } catch { /* already over */ } } this.old.push(P); }
  // Queues a note. When too many struck notes ring, the oldest is damped: by then it is about 25 dB below its start.
  _note(P, inst, midi, t, end, struck, o) {
    const v = { src: null, g: null, end, stop: 0, struck }; P.voices.push(v); if (struck) { P.ring ??= []; P.ring.push(v); }
    this.e.at(t, () => {
      if (v.stop && t >= v.stop) return; const n = this.e.tone(inst, midi, o); if (!n) return; v.src = n.src; v.g = n.g; if (v.stop) v.src.stop(v.stop); if (!struck) return;
      while (P.ring.length && P.ring[0].end <= t) P.ring.shift(); let k = 0; for (const x of P.ring) if (x.src) k++; if (k > NOTES) { const x = P.ring.shift(); if (x.src && x !== v) { x.g.gain.setTargetAtTime(0, t, 0.15); try { x.src.stop(t + 1); } catch { /* already over */ } } }
    });
  }
  key(P, inst, midi, t, gain, lp, wet = 0.35, pan = inst === 'felt' ? clamp((midi - 60) / 70, -0.3, 0.3) : 0) { this._note(P, inst, midi, t, t + 6, true, { t, gain, lp, wet, bus: P.bus, send: this.e.musicWet, pan }); }
  hold(P, inst, midi, t, dur, { bus = P.bus, wet = 0.25, ...o }) { t = Math.max(0, t); this._note(P, inst, midi, t, t + dur + (o.rel || 1) + 0.1, false, { t, dur, wet, bus, send: this.e.musicWet, ...o }); }
}
