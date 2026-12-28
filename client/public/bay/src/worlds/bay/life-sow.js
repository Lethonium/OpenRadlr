// How the life of the sea bed is put together: what lies flat on the ground, and stones with what grows on them. Makes lists only; life-bed.js draws them.
import * as THREE from '../../../lib/three.module.min.js';
import { stoneAt } from './life-geo2.js';
export const SHAPES = [['stone', 0], ['stone', 1], ['den'], ['perch'], ['urchin', 0], ['urchin', 1], ['star', 0], ['star', 1], ['pen'], ['padina'], ['bush', 0], ['bush', 1], ['sponge', 0], ['sponge', 1], ['anemone'], ['shell', 0], ['shell', 1], ['fan', 0], ['fan', 1], ['cups'], ['jelly']];
export const ID = Object.fromEntries(SHAPES.map(([n, v], i) => [n + (v ?? ''), i]));
const _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _y = new THREE.Quaternion(), _e = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0);
export class Sower {
  /** @param {{heightAt: Function, normalAt: Function}} ground */
  constructor(ground) { this.ground = ground; this.items = []; this.rocks = []; }
  // tilt: 1 = square to the surface (nx, ny, nz), 0 = upright
  add(name, x, y, z, s, yaw, nx = 0, ny = 1, nz = 0, tilt = 1, tint = 1) { _n.set(nx * tilt, ny * tilt + 1 - tilt, nz * tilt).normalize(); _q.setFromUnitVectors(UP, _n).multiply(_y.setFromAxisAngle(UP, yaw)); _e.setFromQuaternion(_q, 'YXZ'); this.items.push([ID[name], x, y, z, s, _e.y, _e.x, _e.z, tint]); }
  // On the ground as it slopes there.
  flat(r, name, x, z, s, tilt = 1, up = 0) { this.ground.normalAt(x, z, _n, 0.8); const a = _n.x, b = _n.y, c = _n.z; this.add(name, x, this.ground.heightAt(x, z) + up, z, s, r() * 6.28, a, b, c, tilt, r.range(0.8, 1.2)); }
  // A stone, `sink` of its size deep in the ground. Returns on(name, size, el, az, tilt), which puts something on its surface in a direction.
  stone(r, x, z, s, sink = 0.2) {
    const v = r() < 0.5 ? 0 : 1, y = this.ground.heightAt(x, z) - s * sink, yaw = r() * 6.28, c = Math.cos(yaw), sn = Math.sin(yaw); this.add('stone' + v, x, y, z, s, yaw, 0, 1, 0, 0, r.range(0.8, 1.15)); this.rocks.push([x, y + s * 0.8, z, s]);
    return (name, size, el, az, tilt) => { const ce = Math.cos(el), dx = Math.cos(az) * ce, dy = Math.sin(el), dz = Math.sin(az) * ce, p = stoneAt(v, dx, dy, dz), nx = dx / 1.05, ny = dy / 0.66, nz = dz / 0.86, l = Math.hypot(nx, ny, nz); this.add(name, x + (p[0] * c + p[2] * sn) * s, y + p[1] * s - size * 0.03, z + (-p[0] * sn + p[2] * c) * s, size, r() * 6.28, (nx * c + nz * sn) / l, ny / l, (-nx * sn + nz * c) / l, tilt, r.range(0.8, 1.2)); };
  }
  // A stone with what grows on it. shade 0..1: how much of it turns away from the light.
  reef(r, x, z, s, shade = 0.4) {
    const deep = -(this.ground.heightAt(x, z) - s * 0.2), on = this.stone(r, x, z, s);
    const k = s / 0.6; for (let i = 0; i < 5 * k; i++) { const q = r(); on(q < 0.42 ? 'bush0' : q < 0.62 ? 'bush1' : 'padina', r.range(0.22, 0.46) * Math.min(1.1, 0.6 + s * 0.6), r.range(0.35, 1.5), r() * 6.28, 0.55); }
    for (let i = 0; i < 2.2 * k; i++) if (r() < 0.7) on(r() < 0.7 ? 'urchin0' : 'urchin1', r.range(0.045, 0.07), r.range(0.1, 1.2), r() * 6.28, 1); for (let i = 0; i < 2 * k; i++) if (r() < shade) on(r() < 0.6 ? 'sponge0' : 'sponge1', r.range(0.1, 0.22), r.range(-0.1, 0.5), -1.5708 + r.range(-1.1, 1.1), 0.9); if (r() < 0.22 && deep < 9) on('anemone', r.range(0.15, 0.24), r.range(0.5, 1.4), r() * 6.28, 0.8); if (r() < 0.16) on(r() < 0.5 ? 'star0' : 'star1', r.range(0.06, 0.1), r.range(0.5, 1.3), r() * 6.28, 1);
  }
}
