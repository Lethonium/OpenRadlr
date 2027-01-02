// A few pine needles in the air: a box of them wraps around the camera and drifts on the wind, all of it in the vertex shader.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, smoothstep } from '../../core/noise.js';
import { TRANSMIT } from './vegetation-pines.js';
export class DriftingNeedles {
  constructor(ctx, trees, hf) {
    const n = (this.n = Math.ceil(110 * ctx.quality.veg)), g = new THREE.InstancedBufferGeometry(), r = rng(99), s = new Float32Array(n * 4), U = ctx.uniforms; for (let i = 0; i < s.length; i++) s[i] = r(); this.hf = hf;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = 0; this.u = { uEye: { value: new THREE.Vector3() }, uGround: { value: 0 } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }); m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uTime: U.uTime, uGust: U.uGust, uWind: U.uWind, ...this.u });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;varying vec3 vT;uniform float uTime,uGust,uGround;uniform vec3 uWind,uEye;').replace('#include <beginnormal_vertex>', /* glsl */`vec3 B=vec3(20.,9.,20.);vec3 c=aS.xyz*B+vec3(uWind.x*(.5+uGust),-.45-.4*aS.w,uWind.z*(.5+uGust))*uTime;c.xz+=vec2(sin(uTime*1.1+aS.w*40.),cos(uTime*.9+aS.x*40.))*.3;vec3 b0=uEye-B*.5+vec3(0.,1.5,0.);c=b0+mod(c-b0,B);
        float dc=distance(c,uEye),t1=uTime*(1.5+3.*aS.y)+aS.z*50.,vis=step(uGround,c.y)*smoothstep(10.,7.5,dc)*smoothstep(.4,.9,dc),wd=max(.0012,dc*.0012),ln=.075*(1.+dc*.06);vec3 ax=normalize(vec3(sin(t1),cos(t1*.7)*.8,cos(t1))),sd=normalize(cross(ax,uEye-c));vec3 objectNormal=normalize(uEye-c+vec3(0.,.6,0.));vT=mix(vec3(.30,.17,.07),vec3(.34,.36,.10),step(.55,aS.w));`).replace('#include <begin_vertex>', 'vec3 transformed=c+(sd*position.x*wd*(1.-.5*position.y)+ax*(position.y-.5)*ln)*vis;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;').replace('#include <color_fragment>', 'diffuseColor.rgb*=vT;').replace('#include <lights_fragment_begin>', `float vTrans=1.;\n#include <lights_fragment_begin>\n${TRANSMIT}`); }; m.customProgramCacheKey = () => 'bay-air';
    this.object = new THREE.Mesh(g, m); this.object.frustumCulled = false; this.object.layers.set(1); this.object.receiveShadow = true; this.object.name = 'bay-air'; this.object.visible = false;
  }
  update(p, near) { this.u.uEye.value.copy(p); this.u.uGround.value = Math.max(0.05, this.hf.heightAt(p.x, p.z) - 3); const k = Math.round(this.n * smoothstep(0.02, 0.5, near)); this.object.geometry.instanceCount = k; this.object.visible = k > 0 && p.y > 0; }
  dispose() { this.object.geometry.dispose(); this.object.material.dispose(); }
}
