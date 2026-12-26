// Small things captured people wear: a knitted scarf that is laid round the neck over the clothes, and glasses.
import * as THREE from '../../lib/three.module.min.js';
// Hats, scarves and packs for headsets and phones: one plain colour per part, taken from the same colours as the full materials. Winter parts carry their number in aPart.x, summer parts in aId.
export function leanCloth(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9 }), none = { value: new THREE.Color(0.5, 0.45, 0.4) }; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uHat: U.uHat, uPack: U.uPack, uBand: U.uBand ?? none, uTowel: U.uTowel ?? none });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPart;attribute float aId;uniform vec3 uHat,uPack,uTowel;varying vec3 vC;varying vec2 vS;').replace('#include <begin_vertex>', `#include <begin_vertex>
      int k=int((aId>.5?aId+20.:aPart.x)+.5);vC=k<8?uHat*.8:k==8?uPack*.9:k==9?uPack*.55:k==30?uHat*.85:k==31?uPack*.95:k==32?vec3(.18,.085,.038):k==33?mix(vec3(.62,.58,.51),uTowel,.5):uHat*.8;vS=vec2(k==30?aPart.y:0.,mix(.62,1.,clamp(aPart.z,0.,1.)));if(k==9||k==32)transformed+=normal*.008;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;varying vec2 vS;uniform vec3 uBand;').replace('#include <color_fragment>', 'diffuseColor.rgb=(vS.x>.099&&vS.x<.136?uBand:vC)*vS.y;'); }; m.customProgramCacheKey = () => 'larch-cloth-lean'; return m;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// Two turns round the neck and one end down the front. D.fit.on = distance to the clothes; the pattern is the knitted one of the hats (part 6).
