// The music engine; the pieces are in audio-bay-music.js.
// One rule for all: time is counted in bars, a new bar is written shortly before it sounds, and a change of piece happens on the next bar line,
// where the old piece fades while the new one begins.
import { clamp } from '../core/noise.js';
import { stereo } from './audio-space.js';

const LOOK = 0.6, NOTES = 26; // seconds of music written ahead (the engine makes the nodes of a note shortly before it sounds); struck notes that may ring at a time
export const near = (m, pcs, lo = 0, hi = 127) => { let b = null; for (let x = lo; x <= hi; x++) if (pcs.includes(x % 12) && (b === null || Math.abs(x - m) < Math.abs(b - m))) b = x; return b; };
// Melody: note:beats, "-" is a rest, bars apart by "|".
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const tune = (s) => s.split('|').map((bar) => { let b = 0; return bar.trim().split(/\s+/).map((x) => { const [n, d] = x.split(':'), o = { beat: b, len: +d, m: n === '-' ? 0 : NAMES[n[0]] + (n[1] === '#' ? 1 : 0) + 12 * (+n.at(-1) + 1) }; b += +d; return o; }).filter((o) => o.m); });

export class Music {
  constructor(engine, pieces) { this.e = engine; this.pieces = pieces; this.cur = null; this.old = []; this.log = []; this.k = {}; }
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
