// The wheel of the farm's wind pump: iron vanes in a ring that turn with the wind, faster in its gusts. One mesh.
import * as THREE from '../../../lib/three.module.min.js';
import { HUB } from './farm.js';
import { WINDPUMP } from './places.js';

const FAR = 420, VANES = 18, R = WINDPUMP.wheel / 2, STEEL = [0.56, 0.55, 0.5], RUST = [0.32, 0.2, 0.13];
function wheel() {
  const p = [], c = [], i = [], quad = (A, B, C, D, col) => { const n = p.length / 3; p.push(...A, ...B, ...C, ...D); for (let k = 0; k < 4; k++) c.push(...col); i.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const at = (r, a, z) => [Math.cos(a) * r, Math.sin(a) * r, z];
  for (let v = 0; v < VANES; v++) { const a = (v / VANES) * 6.2832, w = 0.125, col = STEEL.map((s) => s * (0.86 + 0.28 * ((v * 7) % 5) / 5)); quad(at(R * 0.38, a - w * 0.8, -0.05), at(R, a - w, -0.09), at(R, a + w, 0.09), at(R * 0.38, a + w * 0.8, 0.05), col); }
  for (const r of [R * 0.42, R * 0.84]) for (let k = 0; k < 36; k++) { const a = (k / 36) * 6.2832, b = ((k + 1) / 36) * 6.2832; quad(at(r - 0.018, a, 0.03), at(r + 0.018, a, 0.03), at(r + 0.018, b, 0.03), at(r - 0.018, b, 0.03), RUST); quad(at(r, a, 0.012), at(r, a, 0.05), at(r, b, 0.05), at(r, b, 0.012), RUST); }
  for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.2832, d = 0.018 / R; quad(at(0.05, a - 0.3, 0.05), at(R * 0.86, a - d, 0.05), at(R * 0.86, a + d, 0.05), at(0.05, a + 0.3, 0.05), RUST); }
  for (const z of [-0.12, 0.12]) for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.2832, b = ((k + 1) / 10) * 6.2832; quad([0, 0, z], at(0.13, a, z), at(0.13, b, z), [0, 0, z], RUST); if (z > 0) quad(at(0.13, a, -z), at(0.13, a, z), at(0.13, b, z), at(0.13, b, -z), RUST); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(i); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
/** @param {object} ctx core/context.js */
export function farmLife(ctx) {
  const object = new THREE.Group(), g = wheel(), m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), mesh = new THREE.Mesh(g, m); object.name = 'farm-life'; mesh.name = 'farm-wheel';
  object.position.set(HUB.x, HUB.y, HUB.z); object.rotation.y = HUB.yaw; mesh.castShadow = mesh.receiveShadow = true; mesh.layers.set(1); object.add(mesh);
  return {
    object,
    update(dt) { const { x, z } = ctx.camera.position; object.visible = Math.hypot(x - HUB.x, z - HUB.z) < FAR; if (object.visible) mesh.rotation.z = (mesh.rotation.z + dt * (0.55 + 1.1 * ctx.uniforms.uGust.value)) % 6.2832; },
    dispose() { object.removeFromParent(); g.dispose(); m.dispose(); },
  };
}
