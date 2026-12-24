// The water surface for the lean way of drawing (lean.js): a net of rings around the viewer that reaches to the horizon and rides on the waves.
// It shares the wave tiles, ripples, trails and maps with the full version (water.js of each world), but needs no picture of the scene: the bed and
// everything below the surface are tinted in their own shaders (leanSea), the surface only adds what it mirrors, sparkles and foams.
import * as THREE from '../../lib/three.module.min.js';
export function leanSurface({ glsl, cut, main, uniforms, defines, height }) {
  const R = 92, S = 80, p = [], I = []; p.push(0, 0, 0); for (let i = 0; i < R; i++) { const r = 0.25 * Math.pow(1.113, i) + i * 0.05; for (let j = 0; j < S; j++) { const a = ((j + (i & 1) * 0.5) / S) * Math.PI * 2; p.push(Math.sin(a) * r, 0, Math.cos(a) * r); } }
  const at = (i, j) => 1 + i * S + (j % S); for (let j = 0; j < S; j++) I.push(0, at(0, j), at(0, j + 1)); for (let i = 0; i + 1 < R; i++) for (let j = 0; j < S; j++) { const k = i & 1, a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1); if (k) I.push(a, d, b, a, c, d); else I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); const u = { ...uniforms, tProbe: { value: null }, uProbe: { value: new THREE.Vector4() }, uMid: { value: new THREE.Vector2() } }, i = glsl.indexOf(cut); if (i < 0) throw new Error('lean water: ' + cut);
  const lib = glsl.slice(0, i).replace('varying vec2 vUv; varying vec3 vRay;', '').replace(/vec3 dFdxRay,dFdyRay;/, '').replace(/uniform vec3 uCam,/, 'uniform vec3 ').replace(/\buCam\b/g, 'cameraPosition');
  const m = new THREE.ShaderMaterial({ name: 'lean-water', defines: { ...defines, LEAN_PRE: 1 }, uniforms: u, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec4 vP;uniform vec2 uMid;${lib}\n${height}\nvoid main(){vec3 p=position;p.xz+=uMid;float r=length(position.xz);vP=vec4(p.x,leanHeight(p.xz,r),p.z,r);gl_Position=projectionMatrix*viewMatrix*vec4(vP.xyz,1.);}`,
    fragmentShader: `varying vec4 vP;${lib}\n${SKY}\n${main}` });
  const o = new THREE.Mesh(g, m); o.name = 'water'; o.frustumCulled = false; o.renderOrder = 50; o.matrixAutoUpdate = false; o.userData.near = true; o.follow = (x, z) => u.uMid.value.set(Math.round(x), Math.round(z)); return o;
}
// What the surface mirrors. The probe holds the finished picture of the surroundings, so its film curve is taken back; before it is complete, the sky and
// the land as a dark band wherever the ground rises above the mirrored ray (uLand = colour of the land, metres of trees on top).
const SKY = /* glsl */`uniform vec4 uLand,uProbe;uniform samplerCube tProbe;
vec3 mirrored(vec3 P,vec3 r,float blur){
 if(uProbe.w>.5){vec3 q=P-vec3(uProbe.x,0.,uProbe.y);float b=dot(q.xz,r.xz),e=uProbe.z*uProbe.z-dot(q.xz,q.xz),h=max(dot(r.xz,r.xz),1e-4),L=e>0.?(-b+sqrt(b*b+h*e))/h:uProbe.z;
  vec3 y=textureLod(tProbe,q+r*min(L,4000.)-vec3(0.,.6,0.),clamp(blur*9.,0.,4.)).rgb;y=mix(y/12.92,pow((y+.055)/1.055,vec3(2.4)),step(.04045,y));y=min(y,vec3(.93));vec3 A=1.-.983729*y,B=.432951*y-.0245786;return (B+sqrt(B*B+4.*A*(.00009+.238081*y)))/(2.*A)/uLn[0].x;}
 vec3 c=skyCol(r);float k=0.,h=length(r.xz);vec2 d=r.xz/max(h,1e-3);float s=r.y/max(h,1e-3);for(int i=0;i<5;i++){float X=5.*exp2(float(i)*1.35);float g=bedAt(P.xz+d*X);if(g>.3)k=max(k,smoothstep(-.02-blur,.05+blur,(g+uLand.w*smoothstep(.5,5.,g))/X-s)*smoothstep(260.,120.,X*.6));}
 return mix(c,uLand.rgb*(uLCol*max(uL.y,0.)*.22+ambient()*.8),k*.88);}`;
// The surroundings of the viewer as a small cube, renewed one side at a time (the side below is never needed). Drawn with the coarse shapes of the mirror pass and the
// same finished shaders as the picture itself, so no material has to be prepared a second time. reach = about how far the shore is, for the shift between eye and water.
export class Probe {
  constructor(ctx, surface, reach, size) {
    Object.assign(this, { ctx, surface, side: 0, wait: 0, n: 0, calls: 0, tris: 0 }); const t = (this.rt = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })); t.isXRRenderTarget = true; t.texture.colorSpace = THREE.SRGBColorSpace;
    this.cube = new THREE.CubeCamera(0.3, 4000, t); this.cube.coordinateSystem = THREE.WebGLCoordinateSystem; this.cube.updateCoordinateSystem(); this.cams = this.cube.children; surface.material.uniforms.tProbe.value = t.texture; this.u = surface.material.uniforms.uProbe.value; this.u.z = reach; ctx.mirror = { camera: this.cams[0], crop: null }; this.order = [0, 1, 4, 5, 2]; this.at = new THREE.Vector3(1e9, 0, 0);
  }
  // every = frames between two sides
  step(r, scene, eye, every, before, after) {
    const jump = this.at.distanceToSquared(eye) > 900 || this.ctx.pipeline.reset; if (jump) { this.side = 0; this.n = 0; this.wait = 0; this.u.w = 0; } if (this.wait-- > 0) return; this.wait = this.n < 5 ? 0 : every; if (this.side === 0) this.at.copy(eye); const cam = this.cams[this.order[this.side]], info = r.info.render, c0 = info.calls, t0 = info.triangles, ac = r.autoClear;
    this.cube.position.set(this.at.x, 0.6, this.at.z); this.cube.updateMatrixWorld(true); this.ctx.mirror.camera = cam; this.surface.visible = false; before?.(); r.autoClear = true; r.setRenderTarget(this.rt, this.order[this.side]); const g = this.rt.texture.generateMipmaps; this.rt.texture.generateMipmaps = this.side === 4 || this.n < 5; const mw = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false; r.render(scene, cam); scene.matrixWorldAutoUpdate = mw; this.rt.texture.generateMipmaps = g; r.autoClear = ac; after?.(); this.surface.visible = true;
    this.calls = info.calls - c0; this.tris = info.triangles - t0; if (++this.side > 4) { this.side = 0; this.u.x = this.at.x; this.u.y = this.at.z; } if (++this.n === 5) { this.u.w = 1; }
  }
  dispose() { this.rt.dispose(); }
}
