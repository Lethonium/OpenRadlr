// Gets the sound bank into AudioBuffers without disturbing the picture. A worker computes the samples; here they are only copied, at most 1 MB per frame.
// If no worker can be made, the same recipes run on this thread, one short slice per frame. A finished bank is kept: world and workbench share it.
// Every world has its own bank. Asking for another world's bank drops every one that nobody uses any more, so only one stays in memory.
const COPY = 262144; // samples per frame, 1 MB
const frame = () => new Promise((r) => (typeof document === 'undefined' || document.hidden ? setTimeout(r, 16) : requestAnimationFrame(r)));

const FILES = {
  bay: [() => new URL('./audio-bay-worker.js', import.meta.url).href, () => import('./audio-bay-jobs.js')],
};
const stores = new Map(); // world -> Store

class Store {
  constructor(sliceMs, world) {
    this.world = world;
    this.bank = {}; this.users = new Set(); this.queue = []; this.total = 0; this.count = 0; this.dead = false; this.mode = ''; this.sliceMs = sliceMs;
    this.buildMs = this.maxSlice = this.workerMs = 0; this.got = new Set(); this.ready = new Promise((r) => (this._ok = r)); this._start();
  }
  get progress() { return this.full ? 1 : this.total ? Math.min(0.999, this.count / this.total) : 0; }
  _spent(t0) { const d = performance.now() - t0; this.buildMs += d; if (d > this.maxSlice) this.maxSlice = d; }

  // ---- worker: from its own file, else through a blob (some frames only allow those; import() there asks script-src, a plain import would ask worker-src) ----
  async _start() {
    const url = FILES[this.world][0]();
    for (const mode of ['worker', 'blob']) {
      if (typeof Worker !== 'function' || this.dead) break; const t0 = performance.now(); let w, blob = '';
      try { if (mode === 'blob') blob = URL.createObjectURL(new Blob([`import(${JSON.stringify(url)}).catch((e) => setTimeout(() => { throw e; }));`], { type: 'text/javascript' })); w = blob ? new Worker(blob) : new Worker(url, { type: 'module' }); } catch { if (blob) URL.revokeObjectURL(blob); continue; }
      this._spent(t0); this.worker = w; const ok = await this._listen(w); w.terminate(); this.worker = null; if (blob) URL.revokeObjectURL(blob); if (ok) { this.mode = mode; return; }
    }
    if (!this.dead) { this.mode = 'sliced'; await this._slices(); }
  }
  _listen(w) { // resolves true when everything has arrived, false when the worker cannot do it; what it sent until then is kept
    return new Promise((done) => {
      const quit = (this._quit = (ok) => { clearInterval(timer); w.onmessage = w.onerror = w.onmessageerror = null; done(ok); }); let quiet = 0; const timer = setInterval(() => { if (++quiet > 5) quit(false); }, 2500); // counts ticks, not seconds: a page that is busy loading is no reason to give up
      w.onerror = (e) => { e.preventDefault?.(); quit(false); }; w.onmessageerror = () => quit(false);
      w.onmessage = ({ data: d }) => { quiet = 0; if (d.total) this.total = d.total; else if (d.done) { this.workerMs = d.ms; this.last = true; quit(true); this._pump(); } else this._take(d.key, d.i, d); };
    });
  }
  _take(key, i, T) { const id = key + '#' + i; if (this.got.has(id)) return; this.got.add(id); this.queue.push({ key, i, sr: T.sr, n: T.n, ch: T.ch, c: 0, at: 0, buf: null }); this._pump(); }

  // ---- copying ----
  async _pump() {
    if (this.pumping) return; this.pumping = true;
    while (!this.dead && this.queue.length) { await frame(); if (this.dead) break; const t0 = performance.now(); this._copy(COPY); this._spent(t0); }
    this.pumping = false; if (this.last && !this.dead && !this.queue.length) this._finish();
  }
  _copy(left) {
    while (left > 0 && this.queue.length) {
      const q = this.queue[0]; q.buf ??= new AudioBuffer({ length: q.n, numberOfChannels: q.ch.length, sampleRate: q.sr });
      const k = Math.min(left, q.n - q.at); q.buf.copyToChannel(q.ch[q.c].subarray(q.at, q.at + k), q.c, q.at); left -= k; q.at += k; if (q.at < q.n) continue;
      q.ch[q.c] = null; q.at = 0; if (++q.c < q.ch.length) continue;
      this.queue.shift(); (this.bank[q.key] ??= [])[q.i] = q.buf; this.count++; if (q.key.startsWith('impulse')) for (const u of this.users) u._space?.();
    }
  }
  _finish() { if (this.full) return; this.full = true; this.got.clear(); this._ok(); }

  // ---- fallback: the recipes on this thread ----
  async _slices() {
    const [{ jobs }, { freeTables }] = await Promise.all([FILES[this.world][1](), import('./audio-dsp.js')]), list = jobs(); this.total = list.length; await frame(); let t0 = performance.now();
    for (const j of list) {
      if (this.got.has(j.key + '#' + j.i)) continue; const it = j.run(); let s;
      while (!(s = it.next()).done) if (performance.now() - t0 > this.sliceMs) { this._spent(t0); await frame(); if (this.dead) return; t0 = performance.now(); }
      this._take(j.key, j.i, s.value);
    }
    this._spent(t0); freeTables(); this.last = true; this._pump();
  }
  // A finished store stays as long as it is the only one; one that nobody waits for any more stops.
  leave(user) { this.users.delete(user); if (this.users.size || (this.full && stores.size < 2)) return; this.drop(); }
  drop() { this.dead = true; this._quit?.(false); this.queue.length = 0; for (const k of Object.keys(this.bank)) delete this.bank[k]; this._ok(); if (stores.get(this.world) === this) stores.delete(this.world); }
}
export function openStore(user, sliceMs, world = 'bay') {
  for (const s of [...stores.values()]) if (s.world !== world && !s.users.size) s.drop();
  let s = stores.get(world); if (!s) stores.set(world, (s = new Store(sliceMs, world))); s.users.add(user); return s;
}
/** Drops every bank that nobody uses. */
export function forgetSounds() { for (const s of [...stores.values()]) if (!s.users.size) s.drop(); }
export const storeWorlds = () => [...stores.keys()]; // for tests: which banks are in memory
