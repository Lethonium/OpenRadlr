// Light a person carries: a hand torch, the diver's lamp, and the dynamo lamp of a bicycle. Shared by all worlds. Two real lights serve every view: the own one and the friend's.
import * as THREE from '../lib/three.module.min.js';
import { Kit } from './bike-model.js'; import { clamp, lerp, smoothstep } from './core/noise.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const LAMP = { torch: { power: 17, reach: 46, angle: 0.40, soft: 0.9, back: 0, len: 11, color: 0xffe6c0 }, bike: { power: 13, reach: 44, angle: 0.52, soft: 0.85, back: 0, len: 9, color: 0xfff0d2 }, head: { power: 7.5, reach: 38, angle: 0.52, soft: 0.8, back: 1.1, len: 0, color: 0xffe2b8 } };
const coneShader = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide, fog: false,
  vertexShader: 'varying float k;varying vec3 n,v;void main(){k=-position.z;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
  fragmentShader: 'varying float k;varying vec3 n,v;uniform float uK;uniform vec3 uC;void main(){float e=pow(abs(dot(n,v)),2.2),f=clamp(k,0.,1.);gl_FragColor=vec4(uC*e*uK*(.22*exp(-f*7.)+.045*(1.-f)*(1.-f))*smoothstep(0.,.02,f),1.);}' };
export function torchModel(ctx) { // lens at +Z, the thumb's side of the hand
  const k = new Kit(1), BODY = ['#2c3a34', 0.42, 0.55], RIM = ['#c0a468', 0.32, 0.85]; k.cyl([0, 0, -0.085], [0, 0, 0.055], 0.0155, BODY, 0.0155, 18); for (let i = 0; i < 7; i++) k.cyl([0, 0, -0.060 + i * 0.013], [0, 0, -0.055 + i * 0.013], 0.0168, BODY, 0.0168, 18); k.cyl([0, 0, -0.092], [0, 0, -0.082], 0.0145, RIM, 0.0165, 18); k.cyl([0, 0, 0.052], [0, 0, 0.088], 0.0160, BODY, 0.0265, 22); k.cyl([0, 0, 0.088], [0, 0, 0.104], 0.0280, RIM, 0.0280, 22); k.cyl([0, 0, 0.1035], [0, 0, 0.1048], 0.0245, ['#fff2d6', 0.12, 0, 1], 0.0245, 22); k.box(0.009, 0.006, 0.020, [0, 0.0175, 0.030], ['#a83a24', 0.5, 0]);
  const lit = { value: 0 }, m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); m.onBeforeCompile = (s) => { s.uniforms.uLit = lit; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aM;varying vec3 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=aM;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;uniform float uLit;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vColor*vM.z*uLit*14.;'); }; m.customProgramCacheKey = () => 'torch'; void ctx;
  const inner = new THREE.Mesh(k.done(), m), g = new THREE.Group(); inner.castShadow = inner.receiveShadow = true; g.add(inner); inner.rotation.x = 0; g.name = 'torch'; g.userData.grip = 'stick'; g.userData.gripShift = -0.02; g.lens = new THREE.Object3D(); g.lens.position.z = 0.105; inner.add(g.lens); g.inner = inner; g.lit = lit; return g;
}
export class Lights {
  constructor(W) {
    this.W = W; this.L = [0, 1].map(() => { const L = new THREE.SpotLight(0xffe2b8, 0, 40, 0.5, 0.8, 1); W.scene.add(L, L.target); return L; }); W.headLamp = this.L[0];
    this.cones = [0, 1].map(() => { const g = new THREE.CylinderGeometry(1, 0.03, 1, 26, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...coneShader, uniforms: { uK: { value: 0 }, uC: { value: new THREE.Color(0xffdfae) } } })); m.layers.set(1); m.frustumCulled = false; m.visible = false; W.scene.add(m); return m; });
    this.beams = new Map();
  }
  // What a person shines with at this moment: torch in the hand, lamp of the bicycle, or the diver's lamp.
  want(P) { const dark = this.W.ctx.sky.night; if (P.trans && P.trans.kind === 'climb') return null; if (P.bike) return (P.bike.light ?? dark > 0.3) && P.bike.k > 0.5 ? 'bike' : null; if (P.under) return P.lampOn || dark > 0.5 ? 'head' : null; if (!P.lampOn) return null; return P.swim || P.boat || P.held ? 'head' : 'torch'; }
  toggle(P) { const W = this.W; if (P.bike) { const on = P.bike.light ?? W.ctx.sky.night > 0.3; P.bike.light = !on; } else P.lampOn = !P.lampOn; W.sound('uiClose'); }
  // Once per frame and person: brings the torch into the hand and works out where the beam starts and goes.
  person(P, dt) {
    let B = this.beams.get(P); if (!B) this.beams.set(P, (B = { k: 0, kind: 'head', pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), yaw: 0, pitch: 0 })); const w = this.want(P); if (w) B.kind = w; B.k += ((w ? 1 : 0) - B.k) * (1 - Math.exp(-14 * dt)); if (B.k < 0.004) B.k = 0;
    const hand = P.lampOn && !P.bike && !P.held && !P.boat, busy = P.trans; if (hand && !busy && !P.rig.held) P.rig.setHeld?.((P.torch ??= torchModel(this.W.ctx))); const mine = P.torch && P.rig.held === P.torch; if (mine && !hand && P.torchK < 0.05) P.rig.setHeld(null);
    P.torchK = (P.torchK || 0) + ((hand && mine && !busy ? 1 : 0) - (P.torchK || 0)) * (1 - Math.exp(-9 * dt)); const off = clamp(wrap(P.camYaw - P.yaw), -1.15, 1.15), tilt = clamp(P.camPitch, -0.9, 0.75); B.yaw += (off - B.yaw) * (1 - Math.exp(-12 * dt)); B.pitch += (tilt - B.pitch) * (1 - Math.exp(-12 * dt));
    if (hand && !busy && P.mode === 'stand' && !P.rig.vr) { const over = wrap(P.camYaw - P.yaw); if (Math.abs(over) > 1.05) P.yaw += (over - Math.sign(over) * 1.05) * (1 - Math.exp(-5 * dt)); } // whoever looks behind with a torch turns round
    P.rig.setState?.({ torch: P.torchK > 0.002 ? { k: P.torchK, yaw: B.yaw, pitch: B.pitch } : null }); if (P.torch) P.torch.lit.value = B.kind === 'torch' ? B.k : 0;
    if (P.bike) P.bike.model.lit.value = w === 'bike' ? clamp(0.25 + P.speed / 3) : 0;
  }
  aim(P, B, cam) { // start and direction for the view through `cam`
    if (P.rig.vr && B.kind === 'torch' && P.rig.vrBeam(B.pos, B.dir)) return; if (P.rig.vr && B.kind === 'head' && P.rig.vrGaze(B.pos, B.dir)) return; const own = !P.rig.vr && P.wasFp && cam && P.cam === cam; if (B.kind === 'bike' && P.bike) { const m = P.bike.model; m.object.updateWorldMatrix(true, true); m.lens.getWorldPosition(B.pos); B.dir.set(0, -0.10, -1).applyQuaternion(m.lens.getWorldQuaternion(_q)).normalize(); return; }
    if (own || B.kind === 'head') { if (own) { B.pos.copy(cam.position); cam.getWorldDirection(B.dir); if (B.kind === 'torch') B.pos.add(_p.set(0.17, -0.17, -0.82).applyQuaternion(cam.quaternion)); return; } P.rig.head.getWorldPosition(B.pos); _e.set(P.camPitch, P.camYaw, 0); B.dir.set(0, 0, -1).applyEuler(_e); return; }
    if (P.torch?.parent) { P.torch.lens.getWorldPosition(B.pos); if (B.pos.distanceToSquared(P.pos) > 9) B.pos.copy(P.pos).setY(P.pos.y + 1.05); } _e.set(P.camPitch * 0.9 - 0.03, P.yaw + B.yaw, 0); B.dir.set(0, 0, -1).applyEuler(_e);
  }
  // For one view: the viewer's own light first, then the friend's.
  view(P, cam) {
    const W = this.W, near = W.players.length > 1 ? [P, ...W.players.filter((Q) => Q !== P)] : [P], night = W.ctx.sky.night; let wet = null;
    for (let i = 0; i < 2; i++) { const Q = near[i], L = this.L[i], C = this.cones[i], B = Q && this.beams.get(Q); if (!B || B.k === 0) { L.intensity = 0; C.visible = false; continue; } this.aim(Q, B, cam); const S = LAMP[B.kind], g = Q.bike ? clamp(0.35 + Q.speed / 3.5) : 1; if (i === 0) wet = B;
      L.color.set(S.color); L.intensity = Q.under ? 0 : S.power * B.k * g * lerp(0.5, 1, smoothstep(0, 0.4, night)); L.distance = S.reach; L.angle = S.angle; L.penumbra = S.soft; L.position.copy(B.pos).addScaledVector(B.dir, -S.back); L.target.position.copy(B.pos).addScaledVector(B.dir, 6); L.target.updateMatrixWorld();
      const show = S.len && !Q.under && night > 0.12 && !(Q.wasFp && Q.cam === cam) && !Q.rig.vr; C.visible = !!show; if (show) { C.position.copy(B.pos); C.lookAt(_p.copy(B.pos).sub(B.dir)); const r = Math.tan(S.angle * 0.72) * S.len; C.scale.set(r, r, S.len); C.material.uniforms.uK.value = B.k * g * smoothstep(0.12, 0.6, night); } }
    const D = wet && wet.k > 0.3; W.water?.setLamp?.({ on: !!D, pos: D ? wet.pos : cam.position, dir: D ? wet.dir : cam.getWorldDirection(_d) });
  }
  forget(P) { this.beams.delete(P); if (P.torch) P.rig.setHeld?.(null); P.torch = null; }
}
const _q = new THREE.Quaternion();
