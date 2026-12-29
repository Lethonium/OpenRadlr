// Even frame pacing and resolution control.
// Pacing: a 120 Hz display is fed exactly every second refresh (60 fps) unless the player asks for more. A steady 60 looks calmer than a
// rate that wanders between 70 and 110. The simulation step is snapped to whole refreshes so motion does not wobble with timer noise.
const RATES = [60, 75, 90, 100, 120, 144, 165, 240], snap = (hz) => RATES.reduce((b, r) => (Math.abs(r - hz) < Math.abs(b - hz) ? r : b)), LADDER = [0.42, 0.46, 0.5, 0.55, 0.6, 0.66, 0.72, 0.78, 0.85];
// The browser's timer on Apple's Metal counts waiting as work, and the card slows itself down until a frame just fits: 60 fps with "22 ms" is normal there.
// Such a timer is `loose`: it neither forbids nor demands anything, and the resolution is raised by careful trial instead.
export class Pacer {
  constructor(pipeline, quality, { fps = 0, adapt = true } = {}) {
    Object.assign(this, { P: pipeline, q: quality, want: fps, adapt, hz: 60, div: 1, count: 0, last: 0, raws: [], drawn: 0, missed: 0, acc: 0, fps: 0, hold: 0, ups: 0, warm: 90, t: 0, calm: 0, hot: 0, fails: 0, limit: null, loose: !!pipeline.loose }); this.limits();
  }
  limits() { const q = this.q; this.max = Math.max(q.scale, Math.min(0.85, q.scale + 0.12)); this.ease = 0; }
  setRate(fps) { this.want = fps; this.divide(); }
  // The rider's own limit (30, 60, 120 or null for none), which their loop keeps (js/view/frameCap.js): every frame it lets through is drawn, with the
  // measured time as its step, as the gaps need not be even (60 on 75 Hz: one refresh or two).
  limitTo(fps) { if (fps === this.limit) return; this.limit = fps; this.divide(); }
  // Whether a frame that took d seconds was missed: under a limit only one later than the refresh its turn may fall on.
  late(d, n) { return this.limit ? d * this.hz > Math.max(1, Math.ceil(this.hz / this.limit - 0.05)) + 0.6 : n > this.div; }
  divide() { const hz = this.hz, goal = this.want || 60; this.div = Math.max(1, Math.round(hz / goal)); if (!this.want && hz / this.div < 57) this.div = Math.max(1, this.div - 1); this.period = this.limit ? Math.max(1 / this.limit, 1 / hz) : this.div / hz; }
  reset() { this.last = 0; this.count = 0; this.acc = this.drawn = this.missed = 0; this.warm = 90; }
  // Called every display refresh. Returns the time step to draw with, or 0 to sit this refresh out.
  step(now) {
    const raw = (now - this.last) / 1000; if (!this.last) { this.last = this.prev = now; this.divide(); return 0; } this.last = now;
    if (raw > 0.002 && raw < 0.1) { this.raws.push(raw); if (this.raws.length >= 60) { const s = this.raws.sort((a, b) => a - b), hz = snap(1 / s[12]); if (hz !== this.hz) { this.seen = this.cand === hz ? this.seen + 1 : 1; this.cand = hz; if (this.seen >= (hz > this.hz ? 2 : 8)) { this.hz = hz; this.divide(); } } else this.seen = 0; this.raws = []; } }
    if (this.limit ? now <= this.prev : now - this.prev < (this.period - 0.5 / this.hz) * 1000) return 0;
    const d = (now - this.prev) / 1000, n = Math.max(1, Math.round(d * this.hz)), dt = d >= 0.25 ? 0.1 : this.limit ? d : n / this.hz; this.prev = now; this.t += dt;
    if (d < 0.5) { this.acc += d; this.drawn++; if (this.late(d, n)) this.missed++; } this.P.timed = this.adapt && this.drawn % 5 === 0; if (this.acc > 2) this.judge(); return Math.min(dt, 0.1);
  }
  judge() {
    this.fps = this.drawn / this.acc; const miss = this.missed / this.drawn, B = this.period * 1000; let ms = this.P.gpuMs || 0; this.miss = miss; this.acc = this.drawn = this.missed = 0; if (this.warm > 0) { this.warm -= 60; return; }
    if (ms > B && miss < 0.02) this.loose = true; if (this.loose) ms = 0; this.calm = miss < 0.01 ? this.calm + 1 : 0; this.hot = ms > B * 0.9 ? this.hot + 1 : 0; if (!this.adapt || !this.P.taa || this.t < this.hold) return;
    if (this.ease && this.t > this.ease) { const f = this.fails; this.limits(); this.fails = f; }
    const s = this.P.scale, i = LADDER.findIndex((x) => x >= s - 0.005), lo = this.q.minScale, at = i < 0 ? LADDER.length - 1 : i;
    if (this.hot > 1 || (miss > 0.08 && (!ms || ms > B * 0.55))) { const to = LADDER[Math.max(0, at - (miss > 0.4 ? 2 : 1))]; this.hot = this.calm = 0; if (!(to >= lo - 0.005 && to < s - 0.005)) { if (miss > 0.12 && this.smaller?.()) this.hold = this.t + 6; } else { this.P.setScale(to); if (this.up) { this.max = to; this.ease = this.t + 90 * 2 ** Math.min(4, this.fails++); this.up = false; } this.hold = this.t + 5; } }
    else if (miss < 0.02 && at < LADDER.length - 1) { const to = LADDER[at + 1]; if (to <= this.max + 0.005 && (ms ? ms * (to * to) / (s * s) < B * 0.62 : s < this.q.scale - 0.005 || this.calm >= 8)) { this.P.setScale(to); this.up = true; this.calm = 0; this.hold = this.t + 12; } else this.up = false; }
  }
}
