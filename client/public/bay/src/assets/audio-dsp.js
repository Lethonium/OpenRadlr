// Offline DSP building blocks for the sound bank. Everything here is a plain function on Float32Arrays, or a generator that yields often:
// the worker (audio-worker-run.js) runs the generators through, the fallback in audio-store.js spreads them over short main-thread slices. No Web Audio in this file.
export const TAU = Math.PI * 2;
export const db = (x) => 10 ** (x / 20);
export const bump = (f, c, oct) => Math.exp(-0.5 * (Math.log2(f / c) / oct) ** 2);
export const R = (r, a, b) => a + (b - a) * r();
export const jit = (r, x, j) => x * (1 + j * (r() * 2 - 1));

// ---- Spectral synthesis: random-phase inverse FFT. The result is periodic, so noise beds loop without a seam. ----
const tables = new Map();
function* twiddles(N) {
  let t = tables.get(N); if (t) return t;
  const c = new Float64Array(N / 2), s = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) { c[i] = Math.cos(TAU * i / N); s[i] = Math.sin(TAU * i / N); if ((i & 16383) === 16383) yield; }
  tables.set(N, (t = [c, s])); return t;
}
export const freeTables = () => tables.clear();
export function* fft(re, im) { // in place, radix 2, unnormalised, e^{+i}
  const N = re.length, [C, S] = yield* twiddles(N);
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } if ((i & 8191) === 0) yield; }
  let ops = 0;
  for (let len = 2; len <= N; len <<= 1) {
    const h = len >> 1, st = N / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0, w = 0; k < h; k++, w += st) {
        const a = i + k, b = a + h, xr = re[b] * C[w] - im[b] * S[w], xi = re[b] * S[w] + im[b] * C[w];
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        if (++ops === 8192) { ops = 0; yield; }
      }
    }
  }
}
// Two independent real signals (left, right) with magnitude spectrum mag(f), each scaled to RMS 1.
export function* spectral(N, sr, mag, r) {
  const re = new Float32Array(N), im = new Float32Array(N), df = sr / N;
  for (let k = 1; k < N; k++) {
    const m = mag((k <= N / 2 ? k : N - k) * df);
    if (m > 1e-7) { const p = TAU * r(), a = m * Math.sqrt(-2 * Math.log(1 - r() + 1e-12)); re[k] = a * Math.cos(p); im[k] = a * Math.sin(p); }
    if ((k & 4095) === 0) yield;
  }
  yield* fft(re, im);
  for (const x of [re, im]) { let e = 0; for (let i = 0; i < N; i++) { e += x[i] * x[i]; if ((i & 65535) === 65535) yield; } const g = 1 / Math.sqrt(e / N); for (let i = 0; i < N; i++) { x[i] *= g; if ((i & 65535) === 65535) yield; } }
  return [re, im];
}
// Periodic slow modulator with unit variance, evaluated at control rate and interpolated by the caller through at(i).
export function periodicMod(N, sr, lo, hi, count, r) {
  const step = 128, n = N / step, v = new Float32Array(n + 1), T = N / sr;
  for (let j = 0; j < count; j++) { const c = Math.max(1, Math.round((lo * (hi / lo) ** r()) * T)), p = TAU * r(); for (let i = 0; i < n; i++) v[i] += Math.sin(TAU * c * i / n + p); }
  const g = Math.sqrt(2 / count); for (let i = 0; i < n; i++) v[i] *= g; v[n] = v[0];
  return (i) => { const k = i >> 7, f = (i & 127) / 128; return v[k] + (v[k + 1] - v[k]) * f; };
}

// ---- Tracks: one or two channels; `wrap` makes events run around the loop point. ----
export class Track {
  constructor(sr, sec, { stereo = false, wrap = false, n } = {}) { this.sr = sr; this.n = n || Math.round(sr * sec); this.wrap = wrap; this.ch = [new Float32Array(this.n)]; if (stereo) this.ch.push(new Float32Array(this.n)); }
  *flush() { const q = this.q; this.q = null; for (const [at, len, pan, f] of q) for (let i = 0; i < len; i += 2048) { write(this, at, len, pan, f, i, Math.min(len, i + 2048)); yield; } } // set q = [] to collect events and render them here, one per step
  pan(p) { if (this.ch.length < 2) return [1, 0]; const a = (p + 1) * Math.PI / 4; return [Math.cos(a) * 1.414, Math.sin(a) * 1.414]; }
}
export function write(T, at, len, pan, sample, from = 0, to = len) {
  if (T.q) return void T.q.push([at, len, pan, sample]);
  const [gl, gr] = T.pan(pan), L = T.ch[0], R = T.ch[1], n = T.n; let i0 = Math.round(at * T.sr);
  for (let i = from; i < to; i++) { let k = i0 + i; if (T.wrap) { k %= n; if (k < 0) k += n; } else if (k >= n) return; else if (k < 0) { sample(i); continue; } const v = sample(i); L[k] += v * gl; if (R) R[k] += v * gr; }
}
// Damped sine that rises in pitch: an air bubble closing under the surface (Minnaert frequency, van den Doel damping).
export function bubble(T, at, radius, amp, { xi = 0.05, pan = 0, ring = 1 } = {}) {
  const sr = T.sr, f0 = 3.26 / radius, d = (0.13 / radius + 0.0072 * radius ** -1.5) / ring, sig = xi * d;
  if (f0 > sr * 0.42) return;
  const len = Math.min(0.6, 7 / d) * sr | 0, k = Math.exp(-d / sr), up = Math.max(8, 0.35 / f0 * sr); let e = amp, ph = 0;
  write(T, at, len, pan, (i) => { ph += TAU * Math.min(f0 * (1 + sig * i / sr), sr * 0.45) / sr; e *= k; return Math.sin(ph) * e * (i < up ? i / up : 1); });
}
// Exponentially decaying partials struck together: wood, stone, metal. modes = [[freq, decaySeconds, amp], ...]
export function strike(T, at, modes, amp, { pan = 0, soft = 0.0008 } = {}) {
  const sr = T.sr;
  for (const [f, tau, a] of modes) {
    if (f > sr * 0.45) continue;
    const w = TAU * f / sr, rr = Math.exp(-1 / (tau * sr)), c = 2 * rr * Math.cos(w), r2 = rr * rr, len = Math.min(T.n, 7 * tau * sr | 0), up = Math.max(4, soft * sr);
    let y1 = 0, y2 = -Math.sin(w) / rr * a * amp;
    write(T, at, len, pan, (i) => { const y = c * y1 - r2 * y2; y2 = y1; y1 = y; return i < up ? y * i / up : y; });
  }
}
// Filtered noise with a raised-cosine attack and an exponential tail; the filter glides from f0 to f1; `rough` adds irregular flutter.
export function hiss(T, at, dur, r, { type = 'bp', f0 = 1000, f1 = f0, q = 0.7, a = 0.01, decay = dur / 4, amp = 1, rough = 0, rate = 40, pan = 0 } = {}) {
  const sr = T.sr, len = dur * sr | 0, at0 = Math.max(16, a * sr), rel = Math.min(len * 0.3, 0.05 * sr), k = 1 / q; let s1 = 0, s2 = 0, g = 0, a1 = 0, a2 = 0, a3 = 0, m = 0, mt = 0, next = 0;
  write(T, at, len, pan, (i) => {
    if ((i & 31) === 0) { const f = f0 * (f1 / f0) ** (i / len); g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    if (rough && i >= next) { mt = r() ** 2 * 2.2; next = i + sr / rate * (0.4 + 1.2 * r()); } m += (mt - m) * Math.min(1, rate * 5 / sr);
    const x = r() * 2 - 1, v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    const y = type === 'bp' ? v1 * k : type === 'lp' ? v2 : x - k * v1 - v2;
    let e = i < at0 ? 0.5 - 0.5 * Math.cos(Math.PI * i / at0) : Math.exp(-(i - at0) / (decay * sr)); if (i > len - rel) e *= (len - i) / rel;
    return y * e * amp * (rough ? 1 - rough + rough * m : 1);
  });
}
// A cloud of tiny impacts (stones, dry needles, spray). `when` maps a random number to a position 0..1 in the cloud.
export function grains(T, at, dur, count, r, { fLo = 1500, fHi = 6000, tLo = 0.001, tHi = 0.004, amp = 1, when = (u) => u ** 1.8, pan = 0, spread = 0 } = {}) {
  for (let i = 0; i < count; i++) {
    const f = fLo * (fHi / fLo) ** r(), tau = tLo + (tHi - tLo) * r(), g = amp * (0.12 + 0.88 * r() ** 3), u = when(r());
    strike(T, at + dur * u, [[f, tau, 1], [f * (1.5 + 0.9 * r()), tau * 0.6, 0.6]], g * (1 - 0.5 * u), { pan: pan + spread * (r() * 2 - 1), soft: 0.00025 });
  }
}
// Pitch-contour tone for bird syllables: points = [[u, freq], ...] in relative time.
export function whistle(T, at, dur, pts, { amp = 1, h2 = 0.06, h3 = 0.015, vib = 0, vibRate = 28, am = 0, amRate = 30, shape = 0.25, pan = 0 } = {}) {
  const sr = T.sr, len = dur * sr | 0; let ph = 0, s = 0;
  write(T, at, len, pan, (i) => {
    const u = i / len; while (s < pts.length - 2 && u > pts[s + 1][0]) s++;
    const [u0, fa] = pts[s], [u1, fb] = pts[s + 1] || pts[s]; let x = u1 > u0 ? Math.min(1, (u - u0) / (u1 - u0)) : 0; x = x * x * (3 - 2 * x);
    const f = fa * (fb / fa) ** x * (1 + vib * Math.sin(TAU * vibRate * i / sr)); ph += TAU * f / sr;
    const e = Math.min(1, u / shape, (1 - u) / (1 - shape) * 1.6), env = Math.sin(Math.max(0, e) * Math.PI / 2) ** 2;
    return amp * env * (1 - am * (0.5 + 0.5 * Math.sin(TAU * amRate * i / sr))) * (Math.sin(ph) + h2 * Math.sin(2 * ph) + h3 * Math.sin(3 * ph));
  });
}
// Scale so the loudest 40 ms window has the wanted RMS, but never above `peak`. Also fades the very end of one-shots.
export function* level(T, rms, peak = 0.9) {
  const w = Math.max(1, T.sr * 0.04 | 0); let best = 0, pk = 0;
  for (const c of T.ch) { let e = 0; for (let i = 0; i < c.length; i++) { e += c[i] * c[i]; if (i % w === w - 1) { best = Math.max(best, e); e = 0; } const a = Math.abs(c[i]); if (a > pk) pk = a; if ((i & 16383) === 16383) yield; } best = Math.max(best, e); }
  const g = Math.min(rms / Math.sqrt(best / w || 1), peak / (pk || 1)), f = T.wrap ? 0 : Math.min(T.n >> 2, T.sr * 0.012 | 0);
  for (const c of T.ch) { if (g !== 1) for (let i = 0; i < c.length; i++) { c[i] *= g; if ((i & 16383) === 16383) yield; } for (let i = 0; i < f; i++) c[c.length - 1 - i] *= i / f; }
  return T;
}

// ---- Fitting: a recording keeps only what can be heard, so the bank stays small. ----
// The player reads a buffer of a lower rate with straight lines between samples: that dulls the treble by sinc^2 and mirrors it above the old limit.
// lift(f, sr) is the opposite curve, so a recording made for such a rate sounds as bright as it should.
export const lift = (f, sr) => { const x = Math.min(0.45, f / sr) * Math.PI; return x < 1e-6 ? 1 : (x / Math.sin(x)) ** 2; };
const firs = new Map();
function halfband(sr) { // low-pass at the new limit with the lift built in, 127 taps, for a rate of sr / 2
  let h = firs.get(sr); if (h) return h; const M = 63, out = sr / 2, K = 512; h = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) { let v = 0; for (let k = 0; k < K; k++) { const f = (k + 0.5) / K * out, u = f / out, g = u > 0.5 ? 0 : lift(f, out) * (u < 0.44 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (u - 0.44) / 0.06)); v += g * Math.cos(TAU * f * i / sr); } h[i] = v / K * (0.54 + 0.46 * Math.cos(Math.PI * i / (M + 1))); }
  firs.set(sr, h); return h;
}
export function* half(T) { // halves the sample rate; a loop is filtered around its seam
  const h = halfband(T.sr), n = T.n >> 1, N = n * 2, M = h.length - 1, ch = [];
  for (const x of T.ch) { const y = new Float32Array(n); for (let i = 0; i < n; i++) { const c = i * 2; let v = x[c] * h[0]; if (c >= M && c + M < N) for (let k = 1; k <= M; k++) v += (x[c - k] + x[c + k]) * h[k]; else for (let k = 1; k <= M; k++) { let a = c - k, b = c + k; if (T.wrap) { a = (a + N) % N; b %= N; } v += ((a >= 0 ? x[a] : 0) + (b < N ? x[b] : 0)) * h[k]; } y[i] = v; if ((i & 1023) === 1023) yield; } ch.push(y); }
  T.ch = ch; T.n = n; T.sr /= 2; return T;
}
// Cuts the silence behind a one-shot: everything after the last 10 ms that reach `floor` of the loudest 10 ms, then a short fade.
export function* trim(T, floor = 0.001) {
  if (T.wrap) return T; const w = Math.max(1, T.sr * 0.01 | 0), E = []; let top = 0;
  for (let a = 0; a < T.n; a += w) { let e = 0; for (const c of T.ch) for (let i = a, b = Math.min(T.n, a + w); i < b; i++) e += c[i] * c[i]; E.push(e); top = Math.max(top, e); if ((E.length & 31) === 0) yield; }
  let k = E.length - 1; while (k > 0 && E[k] < top * floor * floor) k--; const n = Math.min(T.n, (k + 2) * w), f = Math.min(n >> 2, T.sr * 0.012 | 0); if (n === T.n) return T;
  T.ch = T.ch.map((c) => { const y = c.slice(0, n); for (let i = 0; i < f; i++) y[n - 1 - i] *= i / f; return y; }); T.n = n; return T;
}
export function limit(T, top = 0.94) { let p = 0; for (const c of T.ch) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > p) p = a; } if (p > top) for (const c of T.ch) for (let i = 0; i < c.length; i++) c[i] *= top / p; return T; }
