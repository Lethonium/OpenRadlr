// Captured movement: standing, walking and running are blended by speed on one common step cycle, so that both feet always agree. Files: src/avatars/clips-*.
// Everything is in the space of the figure: metres, facing -Z, feet on y = 0. Rotations of a clip are local to the parent bone, the hip is absolute.
import * as THREE from '../../lib/three.module.min.js';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, wrap1 = (x) => x - Math.floor(x);
export const NB = 52, sets = {}; // bones that clips move
export async function loadClips(sex) {
  return (sets[sex] ??= (async () => {
    const at = (e) => new URL(`../avatars/clips-${sex}.${e}`, import.meta.url), [meta, bin] = await Promise.all([fetch(at('json')).then((r) => { if (!r.ok) throw new Error('clips ' + r.status); return r.json(); }), fetch(at('bin')).then((r) => { if (!r.ok) throw new Error('clips ' + r.status); return r.arrayBuffer(); })]), D = new Uint16Array(bin), out = {};
    for (const id in meta.clips) { const c = meta.clips[id]; let o = c.at; const P = new Float32Array(c.n * 3), Q = [], fix = new Set(c.fixed); for (let i = 0; i < P.length; i++) { const v = D[o++]; P[i] = (v > 32767 ? v - 65536 : v) / 1e4; }
      for (let b = 0; b < NB; b++) { const n = fix.has(b) ? 1 : c.n, q = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const a = D[o++], e = D[o++], f = D[o++], m = (a >> 15) | ((e >> 15) << 1), r = [a & 32767, e & 32767, f].map((v) => (v / 32767 - 0.5) * 2 * Math.SQRT1_2), w = Math.sqrt(Math.max(0, 1 - r[0] * r[0] - r[1] * r[1] - r[2] * r[2])); let k = 0; for (let j = 0; j < 4; j++) q[i * 4 + j] = j === m ? w : r[k++]; } Q.push(q); } out[id] = { ...c, id, P, Q }; }
    return out;
  })().catch((e) => { delete sets[sex]; throw e; }));
}
// A pose under construction: weighted sum of clips.
export class Mix {
  constructor() { this.q = new Float32Array(NB * 4); this.p = new Float32Array(3); this.w = 0; }
  clear() { this.q.fill(0); this.p.fill(0); this.w = 0; return this; }
  // u: 0..1 through the clip; only: bones to touch (default all)
  add(c, u, w) {
    if (w < 1e-4) return this; const n = c.n, x = wrap1(u) * n, i = Math.min(n - 1, Math.floor(x)), j = (i + 1) % n, f = x - i, g = 1 - f, O = this.q, P = c.P, p = this.p; for (let k = 0; k < 3; k++) p[k] += w * (P[i * 3 + k] * g + P[j * 3 + k] * f); this.w += w;
    for (let b = 0, o = 0; b < NB; b++, o += 4) { const Q = c.Q[b]; let a = 0, e = 0; if (Q.length > 4) { a = i * 4; e = j * 4; } const s = Q[a] * Q[e] + Q[a + 1] * Q[e + 1] + Q[a + 2] * Q[e + 2] + Q[a + 3] * Q[e + 3] < 0 ? -f : f, X = Q[a] * g + Q[e] * s, Y = Q[a + 1] * g + Q[e + 1] * s, Z = Q[a + 2] * g + Q[e + 2] * s, W = Q[a + 3] * g + Q[e + 3] * s, t = O[o] * X + O[o + 1] * Y + O[o + 2] * Z + O[o + 3] * W < 0 ? -w : w; O[o] += X * t; O[o + 1] += Y * t; O[o + 2] += Z * t; O[o + 3] += W * t; }
    return this;
  }
  done() { const O = this.q, i = 1 / (this.w || 1); for (let k = 0; k < 3; k++) this.p[k] *= i; for (let o = 0; o < NB * 4; o += 4) { const l = 1 / (Math.hypot(O[o], O[o + 1], O[o + 2], O[o + 3]) || 1); O[o] *= l; O[o + 1] *= l; O[o + 2] *= l; O[o + 3] *= l; } return this; }
}
const LADDER = ['slow', 'walk', 'fast', 'jog', 'run', 'sprint'];
export class Gait {
  constructor(clips, seed = 0) {
    this.c = clips; this.steps = LADDER.map((k) => clips[k]).filter(Boolean); this.phase = 0; this.v = 0; this.w = new Float32Array(this.steps.length); this.still = 1; this.stride = 1; this.idle = clips.idle1; this.it = (seed * 7.3) % clips.idle1.dur; this.size = 1; /* length of the legs against those of the actor */ this.order = ['idle1', 'look2', 'idle2', 'idle3', 'look1'].filter((k) => clips[k]); this.oi = 0; this.r = 1 + Math.floor(seed * 97); this.mix = new Mix(); this.rest = 0; if (seed) this.idle = clips[this.order[(this.r >> 1) % this.order.length]];
  }
  rand() { this.r = (this.r * 16807 + 11) % 2147483647; return this.r / 2147483647; }
  // Where a clip is at a phase of the common cycle: 0 = the right foot arrives, 0.5 = the left foot arrives.
  warp(c, ph) { const R = c.strike.R, d = wrap1(c.strike.L - R); return ph < 0.5 ? R + ph * 2 * d : R + d + (ph - 0.5) * 2 * (1 - d); }
  // Is a foot (s = 1 right, -1 left) on the ground at this phase? 0..1 through its time on the ground, -1 in the air.
  stance(s) { if (this.still > 0.62) return 0.5; const k = s > 0 ? 'R' : 'L', q = wrap1(this.phase - (s > 0 ? 0 : 0.5)); let on = 0, len = 0, t = 0; this.steps.forEach((c, i) => { const w = this.w[i]; if (w) { on += w * c.stance[k][0]; len += w * c.stance[k][1]; t += w; } }); if (!t) return 0.5; on /= t; len /= t; const u = q - on; return u >= 0 && u <= len ? u / len : u + 1 <= len ? (u + 1) / len : -1; }
  // Leaving the spot begins with a step of the right foot, or of the left one when it stands behind.
  begin(left) { this.phase = left ? 0.30 : 0.80; }
  update(dt, v, emit) {
    v /= this.size;
    const S = this.steps, W = this.w, was = this.v; this.v = v; W.fill(0); const v0 = S[0].speed; let still = 0; if (v <= v0) { still = 1 - smooth(0.02, 0.78, v / v0); W[0] = 1; } else { let i = 0; while (i < S.length - 2 && v > S[i + 1].speed) i++; const f = clamp((v - S[i].speed) / (S[i + 1].speed - S[i].speed)); W[i] = 1 - f; W[i + 1] = f; } void was;
    this.still += (still - this.still) * (1 - Math.exp(-dt * (still > this.still ? 9 : 14))); if (dt === 0) this.still = still; let L = 0; for (let i = 0; i < S.length; i++) L += W[i] * S[i].speed * S[i].dur; L *= v <= v0 ? Math.max(0.45, 1 - still) : 1; this.stride = L;
    if (v > 0.02) { const p0 = this.phase; this.phase += v * dt / L; if (emit) { const a = p0 - 0.05, b = this.phase - 0.05; if (Math.floor(b) > Math.floor(a)) emit(1); if (Math.floor(b + 0.5) > Math.floor(a + 0.5)) emit(-1); } if (this.phase > 1e4) this.phase -= 1e4; }
    // standing: one captured clip after the other; all of them begin and end in the same stance
    if (this.still > 0.02) { this.it += dt; this.rest = this.still > 0.9 ? this.rest + dt : 0; if (this.it >= this.idle.dur) { this.it = 0; if (this.rest < 5) this.idle = this.c.idle1; else { const o = this.order, k = this.idle.id; let n = k; while (n === k && o.length > 1) n = o[Math.floor(this.rand() * o.length)]; this.idle = this.c[n]; } } } else { this.it = 0; this.idle = this.c[this.rand() < 0.5 ? 'idle1' : 'idle2'] ?? this.c.idle1; this.rest = 0; }
  }
  sample() { const M = this.mix.clear(), g = 1 - this.still, ph = wrap1(this.phase); for (let i = 0; i < this.steps.length; i++) if (this.w[i] && g > 1e-3) M.add(this.steps[i], this.warp(this.steps[i], ph), this.w[i] * g); if (this.still > 1e-3) M.add(this.idle, this.it / this.idle.dur, this.still); return M.done(); }
}
void THREE;
