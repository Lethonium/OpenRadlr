// Where a sound comes from. The distance is a plain gain that glides, the direction is either an HRTF panner (in front, behind, above: for what is near)
// or a stereo panner (for the rest, a tenth of the work). Nothing here uses automation on the AudioListener or on a PannerNode: that makes the browser
// compute every panner sample by sample.
const HALF_PI = Math.PI / 2;
// A bus always carries two channels: when a mono input came or went, the filters behind it would start anew, with a click.
export const stereo = (...nodes) => { for (const n of nodes) { n.channelCount = 2; n.channelCountMode = 'explicit'; } return nodes[0]; };
// The listener as plain numbers: position, forward and right.
export class Ear {
  constructor(ctx) { const L = (this.L = ctx.listener); this.P = L.positionX ? [L.positionX, L.positionY, L.positionZ, L.forwardX, L.forwardY, L.forwardZ, L.upX, L.upY, L.upZ] : null; this.x = 0; this.y = 1.7; this.z = 0; this.fx = 0; this.fy = 0; this.fz = -1; this.rx = 1; this.ry = 0; this.rz = 0; this.sent = new Float32Array(9).fill(1e9); this.v = new Float32Array(9); this.set(this, null, null); }
  // true when it moved or turned enough to matter (2 cm, half a degree)
  set(p, f, u) {
    const v = this.v; v[0] = p.x; v[1] = p.y; v[2] = p.z; v[3] = f ? f.x : 0; v[4] = f ? f.y : 0; v[5] = f ? f.z : -1; v[6] = u ? u.x : 0; v[7] = u ? u.y : 1; v[8] = u ? u.z : 0;
    let far = false; for (let i = 0; i < 9; i++) if (Math.abs(v[i] - this.sent[i]) > (i < 3 ? 0.02 : 0.008)) { far = true; break; } if (!far) return false;
    this.x = v[0]; this.y = v[1]; this.z = v[2]; this.fx = v[3]; this.fy = v[4]; this.fz = v[5]; const rx = v[4] * v[8] - v[5] * v[7], ry = v[5] * v[6] - v[3] * v[8], rz = v[3] * v[7] - v[4] * v[6], n = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1; this.rx = rx / n; this.ry = ry / n; this.rz = rz / n;
    if (this.P) { for (let i = 0; i < 9; i++) if (Math.abs(v[i] - this.sent[i]) > 1e-4) this.P[i].value = v[i]; } else { this.L.setPosition(v[0], v[1], v[2]); this.L.setOrientation(v[3], v[4], v[5], v[6], v[7], v[8]); }
    this.sent.set(v);
    return true;
  }
}
export class Spot {
  // pos: [x, y, z] in the world, or with `rel` an offset that travels with the listener
  constructor(ctx, ear, to, { pos = null, ref = 1, rolloff = 1, hrtf = false, rel = false } = {}) {
    this.ear = ear; this.ref = ref; this.roll = rolloff; this.rel = rel; this.in = ctx.createGain(); this.hrtf = hrtf || !ctx.createStereoPanner; this.x = this.y = this.z = 0; this.g = -1; this.a = 9; this.uses = 0;
    if (this.hrtf) { const p = (this.p = ctx.createPanner()); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.rolloffFactor = 0; } else { this.p = ctx.createStereoPanner(); } // its pan stays a-rate, so it glides without steps while the head turns
    this.in.connect(this.p); this.p.connect(to); if (pos) this.move(pos);
  }
  move(q) { this.x = q[0]; this.y = q[1]; this.z = q[2]; if (this.hrtf && !this.rel) { const p = this.p; if (p.positionX) { p.positionX.value = q[0]; p.positionY.value = q[1]; p.positionZ.value = q[2]; } else p.setPosition(q[0], q[1], q[2]); } this.g = -1; this.a = 9; this.turn(0); }
  // follows the listener; t = 0 sets the values at once
  turn(t) {
    const E = this.ear, dx = this.rel ? this.x : this.x - E.x, dy = this.rel ? this.y : this.y - E.y, dz = this.rel ? this.z : this.z - E.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3; let g = this.roll ? this.ref / (this.ref + this.roll * (Math.max(d, this.ref) - this.ref)) : 1;
    if (!this.hrtf) {
      const s = (dx * E.rx + dy * E.ry + dz * E.rz) / d, c = (dx * E.fx + dy * E.fy + dz * E.fz) / d, wide = Math.min(1, Math.sqrt(s * s + c * c)), a = Math.asin(Math.max(-1, Math.min(1, s / (wide || 1)))) / HALF_PI * wide;
      g *= c < 0 ? 1.14 + 0.28 * c : 1.14; // a head hears less from behind; the HRTF set does the same
      if (Math.abs(a - this.a) > 0.012) { if (t) this.p.pan.setTargetAtTime(a, t, 0.045); else this.p.pan.value = a; this.a = a; }
    }
    if (Math.abs(g - this.g) > 0.012 * g) { if (t) this.in.gain.setTargetAtTime(g, t, 0.05); else this.in.gain.value = g; this.g = g; }
  }
  off() { this.in.disconnect(); this.p.disconnect(); }
}
// An AudioParam that is only touched when its value changed enough: `eps` relative for frequencies and levels, absolute with abs.
export class Knob {
  constructor(param, eps = 0.02, abs = false) { this.p = param; this.eps = eps; this.abs = abs; this.v = 1e9; try { param.automationRate = 'k-rate'; } catch { /* fixed or not known here */ } }
  to(v, t, tau) { if (Math.abs(v - this.v) <= this.eps * (this.abs ? 1 : Math.abs(v))) return; this.v = v; this.p.setTargetAtTime(v, t, tau); }
}
