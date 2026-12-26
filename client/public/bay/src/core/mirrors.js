// The mirror picture of a water surface, one per view (split screen has two). It stays valid for the next frames because the water looks it up
// through the camera it was taken with. So it is redrawn every `every` frames, or at once when the camera has turned or moved noticeably.
import * as THREE from '../../lib/three.module.min.js';
const _p = new THREE.Vector3(), _d = new THREE.Vector3();
export class Mirrors {
  constructor(samples) { this.samples = samples; this.list = []; this.now = null; }
  get(i) { let M = this.list[i]; if (!M) { const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.samples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType); M = this.list[i] = { rt, P: new THREE.Matrix4(), VP: new THREE.Matrix4(), has: 0, side: 0, fov: 0, age: 99, wait: i % 2, pos: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3() }; } return (this.now = M); }
  // Is a new picture needed now? side = above (1) or below (-1) the surface. The second view is one frame out of step with the first.
  due(M, camera, every, side, force) {
    camera.getWorldDirection(_d); _p.setFromMatrixPosition(camera.matrixWorld); const jump = M.side !== side || M.fov !== camera.projectionMatrix.elements[5] || M.pos.distanceToSquared(_p) > 0.09 || M.dir.dot(_d) < 0.99905;
    M.age++; if (!force && !jump && M.age < every + M.wait) return false; M.wait = jump ? M.wait : 0; M.age = 0; M.side = side; M.fov = camera.projectionMatrix.elements[5]; M.pos.copy(_p); M.dir.copy(_d); return true;
  }
  forget() { for (const M of this.list) M.side = 0; }
  dispose() { for (const M of this.list) { M.rt.depthTexture.dispose(); M.rt.dispose(); } this.list.length = 0; }
}
