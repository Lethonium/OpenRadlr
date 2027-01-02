// Everything the sky shader reads is made here once, on the graphics card, when the sky starts:
//  noise   512 x 512, tileable: r = soft fbm, g = billows, b = stretched fibres (cirrus), a = fine grain
//  puffs   a strip of cumulus seen from the side, ray-marched once with the light arriving from six directions. The sky shader mixes the six
//          by the position of the sun, so the clouds are lit correctly all day for two texture reads.
import * as THREE from '../../../lib/three.module.min.js';
import { FullScreenQuad } from '../../../lib/addons/postprocessing/Pass.js';
import { rng } from '../../core/noise.js';
const VS = 'out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const HASH = /* glsl */`
vec3 h3(ivec3 p){uvec3 v=uvec3(p)*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return vec3(v&0xffffffu)/16777215.;}
ivec3 wrap(ivec3 p,ivec3 n){return ((p%n)+n)%n;}`;
const NOISE = /* glsl */`in vec2 vUv;layout(location=0) out vec4 o;${HASH}
float vn(vec2 u,ivec2 n,int s){vec2 p=u*vec2(n),f=fract(p);ivec2 i=ivec2(floor(p));f=f*f*f*(f*(f*6.-15.)+10.);ivec3 N=ivec3(n,4096);
 return mix(mix(h3(wrap(ivec3(i,s),N)).x,h3(wrap(ivec3(i+ivec2(1,0),s),N)).x,f.x),mix(h3(wrap(ivec3(i+ivec2(0,1),s),N)).x,h3(wrap(ivec3(i+ivec2(1,1),s),N)).x,f.x),f.y);}
float wo(vec2 u,int n,int s){vec2 p=u*float(n);ivec2 i=ivec2(floor(p));float d=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 c=i+ivec2(x,y);vec2 q=vec2(c)+h3(wrap(ivec3(c,s),ivec3(n,n,4096))).xy-p;d=min(d,dot(q,q));}return 1.-min(sqrt(d),1.);}
float fb(vec2 u,int n,int oct,int s){float a=.5,t=0.,k=0.;for(int i=0;i<oct;i++){t+=a*vn(u,ivec2(n),s+i);k+=a;a*=.52;n*=2;}return t/k;}
void main(){vec2 u=vUv;float r=clamp((fb(u,4,7,1)-.5)*1.75+.5,0.,1.);
 vec2 w=vec2(fb(u,5,4,21),fb(u,5,4,31))-.5;vec2 uw=u+w*.035;float g=wo(uw,9,41)*.55+wo(uw,19,42)*.28+wo(uw,41,43)*.17;g=clamp((g-.52)*1.9+.5,0.,1.);
 vec2 uf=u+vec2(w.y*.03,w.x*.045+.016*(fb(u,11,3,51)-.5));float b=vn(uf,ivec2(3,13),61)*.42+vn(uf,ivec2(5,31),62)*.30+vn(uf,ivec2(9,71),63)*.18+vn(uf,ivec2(17,149),64)*.10;b=clamp((b-.5)*1.9+.5,0.,1.);
 o=vec4(r,g,b,clamp((fb(u,24,4,71)-.5)*1.8+.5,0.,1.));}`;
const NOISE3 = /* glsl */`in vec2 vUv;uniform float uZ;layout(location=0) out vec4 o;${HASH}
float wo(vec3 u,int n,int s){vec3 p=u*float(n);ivec3 i=ivec3(floor(p));float d=9.;for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec3 c=i+ivec3(x,y,z);vec3 q=vec3(c)+h3(wrap(c,ivec3(n))+s*64)-p;d=min(d,dot(q,q));}return 1.-min(sqrt(d),1.);}
void main(){vec3 u=vec3(vUv,uZ);float a=wo(u,3,1),b=wo(u,6,2),c=wo(u,12,3);o=vec4(a*.52+b*.3+c*.18,b*.6+c*.4,0.,1.);}`;
// x right, y up, z away from the viewer. A = light from right, left, top + cover, B = from below, front, back + how deep inside the cloud. Light is stored times cover.
const MARCH = /* glsl */`precision highp sampler3D;in vec2 vUv;uniform sampler3D tV,tL,tM,tN;uniform float uSteps;layout(location=0) out vec4 oA;layout(location=1) out vec4 oB;
const vec3 BOX=vec3(8.,1.,.8);
float nz(vec3 p){vec3 q=p*vec3(1.5,1.65,1.6)+.37;q.x=p.x*1.5;return texture(tN,q).r*.72+texture(tN,q*3.).g*.28;}
void main(){vec3 wb=(texture(tN,vec3(vUv.x*12.,vUv.y*1.7,.3)).rgr-vec3(.45,.4,.45))*vec3(.10,.07,0.)+(texture(tN,vec3(vUv.x*40.,vUv.y*5.,.8)).grg-.4)*vec3(.035,.03,0.);vec3 la=vec3(0.),lb=vec3(0.);float T=1.,core=0.,dz=BOX.z/uSteps,j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 for(float i=0.;i<uSteps;i++){vec3 p=vec3(vUv.x*BOX.x,vUv.y*BOX.y,(i+j)*dz),q=(p+wb)/BOX;float f=texture(tV,q).r;core=max(core,f);if(f<.12)continue;
  float n=nz(p),k=1.02-.30*smoothstep(.45,.0,p.y),e=f*1.22-(1.-n)*k-.03;if(e<=-.13)continue;
  float s=clamp(e*6.5,0.,1.)*44.+1.5*smoothstep(-.13,.05,e);float a=1.-exp(-s*dz);vec3 g=vec3(nz(p+vec3(.012,0,0)),nz(p+vec3(0,.012,0)),nz(p+vec3(0,0,.012)))-n;
  vec3 gf=vec3(texture(tV,q+vec3(.03,0,0)/BOX).r,texture(tV,q+vec3(0,.03,0)/BOX).r,texture(tV,q+vec3(0,0,.03)/BOX).r)-f;vec3 N=-(g*1.6+gf);N/=length(N)+.02;
  float cr=mix(.66,1.12,smoothstep(.30,.70,n));vec3 L=texture(tL,q).rgb,M=texture(tM,q).rgb;
  la+=T*a*cr*L*(.72+.28*vec3(N.x,-N.x,N.y));lb+=T*a*cr*M*(.72+.28*vec3(-N.y,-N.z,N.z));T*=1.-a;if(T<.015){T=0.;break;}}
 oA=vec4(la,1.-T);oB=vec4(lb,core);}`;
// The rough shape: heaps of balls on a flat base, and how much light reaches every cell from each side.
function volume() {
  const X = 320, Y = 44, Z = 32, n = X * Y * Z, c = 0.025, f = new Float32Array(n), r = rng(4711);
  const ball = (x, y, z, R, base) => { const a = Math.floor((x - R) / c), b = Math.ceil((x + R) / c), y0 = Math.max(0, Math.floor((y - R) / c)), y1 = Math.min(Y - 1, Math.ceil((y + R) / c)), z0 = Math.max(0, Math.floor((z - R) / c)), z1 = Math.min(Z - 1, Math.ceil((z + R) / c));
    for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) { const dy = (j + .5) * c - y, dz = (k + .5) * c - z, q = dy * dy + dz * dz; if (q > R * R) continue; for (let i = a; i <= b; i++) { const dx = (i + .5) * c - x, g = 1 - (q + dx * dx) / (R * R); if (g > 0) { const o = ((i % X) + X) % X + X * (j + Y * k); f[o] = 1 - (1 - f[o]) * (1 - g * 0.92 * Math.min(1, Math.max(0, ((j + .5) * c - base) / .06))); } } } };
  // x, half width, height, base of each heap
  const H = [[.62, .50, .84, .03], [1.42, .13, .12, .16], [1.86, .27, .36, .07], [2.42, .09, .09, .30], [2.98, .56, .60, .03], [3.70, .12, .11, .20], [3.98, .16, .22, .04], [4.72, .42, .90, .04], [5.36, .20, .26, .10], [5.80, .08, .08, .34], [6.38, .50, .46, .02], [7.02, .20, .30, .13], [7.50, .11, .10, .05]];
  for (const [x, w, h, b0] of H) { const m = Math.round(12 + 34 * w * (0.5 + h)), lean = r.range(-.1, .22), tower = r.range(-.2, .2) * w; for (let i = 0; i < 5; i++) { const v = i / 5; ball(x + lean * v * h + tower * v + r.range(-.12, .12) * w, b0 + .1 * h + v * (h - b0) * .62, .4, Math.min(.34, (.16 + .42 * w) * (1 - .35 * v) * Math.min(1, h / w * 1.1)), b0); }
    for (let i = 0; i < m; i++) { const v = Math.pow(r(), 1.15), y = b0 + .02 + v * (h - b0) * .84, k = 1 - .60 * v, a = r.range(-1, 1); const R = (.075 + .13 * r()) * (.55 + .85 * w) * (1 - .3 * v) + .02; ball(x + lean * v * h + tower * v + a * Math.abs(a) ** .3 * w * k, y, .4 + r.range(-1, 1) * .26 * k * Math.min(1, w * 2.4), Math.min(R, .25), b0); } }
  for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) { const e = Math.min(1, Math.max(0, (j - .6) / 1.2)), g = Math.min(1, (Y - 1 - j) / 4) * Math.min(1, Math.min(k, Z - 1 - k) / 2); for (let i = 0; i < X; i++) f[i + X * (j + Y * k)] *= e * g; }
  const V = new Uint8Array(n), s = new Float32Array(n); for (let i = 0; i < n; i++) { V[i] = f[i] * 255; s[i] = Math.exp(-Math.min(1, Math.max(0, f[i] - .36) * 2.6) * .30); }
  const L = new Uint8Array(n * 4), M = new Uint8Array(n * 4), D = [X, Y, Z], S = [1, X, X * Y];
  const sweep = (ax, back, out, ch) => { // light walks through slice after slice and spreads a little sideways on the way
    const A = (ax + 1) % 3, B = (ax + 2) % 3, na = D[A], nb = D[B], sa = S[A], sb = S[B], sx = S[ax], N = D[ax], pre = ax === 0 ? 50 : 0; let t = new Float32Array(na * nb).fill(1), u = new Float32Array(na * nb);
    for (let q = -pre; q < N; q++) { const i = ((back ? N - 1 - q : q) + N) % N; for (let b = 0; b < nb; b++) { const b0 = b > 0 ? -na : 0, b1 = b < nb - 1 ? na : 0; for (let a = 0; a < na; a++) { const o = a + na * b, c = i * sx + a * sa + b * sb, v = t[o] * .56 + (t[a > 0 ? o - 1 : o] + t[a < na - 1 ? o + 1 : o] + t[o + b0] + t[o + b1]) * .11; u[o] = v * s[c]; if (q >= 0) out[c * 4 + ch] = 255 * Math.min(1, .5 * (v + u[o]) * .84 + .16 * Math.sqrt(v)); } } [t, u] = [u, t]; } };
  sweep(0, true, L, 0); sweep(0, false, L, 1); sweep(1, true, L, 2); sweep(1, false, M, 0); sweep(2, false, M, 1); sweep(2, true, M, 2);
  const tex = (d, format) => { const t = new THREE.Data3DTexture(d, X, Y, Z); Object.assign(t, { format, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, unpackAlignment: 1, needsUpdate: true }); return t; };
  return [tex(V, THREE.RedFormat), tex(L, THREE.RGBAFormat), tex(M, THREE.RGBAFormat)];
}
export function bakeSky(renderer, big) {
  const t0 = performance.now(), keep = renderer.getRenderTarget(), ac = renderer.autoClear, xr = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
  const pass = (fragmentShader, uniforms = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending })), done = (q) => { q.material.dispose(); q.dispose(); };
  const mip = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping };
  const noise = new THREE.WebGLRenderTarget(512, 512, { ...mip, wrapT: THREE.RepeatWrapping, anisotropy: 4 }), a = pass(NOISE); renderer.setRenderTarget(noise); a.render(renderer); done(a);
  const n3 = new THREE.WebGL3DRenderTarget(48, 48, 48, { depthBuffer: false }); Object.assign(n3.texture, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping });
  const b = pass(NOISE3, { uZ: { value: 0 } }); for (let z = 0; z < 48; z++) { b.material.uniforms.uZ.value = (z + .5) / 48; renderer.setRenderTarget(n3, z); b.render(renderer); } done(b);
  const v = volume(), t1 = performance.now(), puffs = new THREE.WebGLRenderTarget(big ? 4096 : 2048, big ? 512 : 256, { ...mip, count: 2, anisotropy: 2 }), m = pass(MARCH, { tV: { value: v[0] }, tL: { value: v[1] }, tM: { value: v[2] }, tN: { value: n3.texture }, uSteps: { value: big ? 56 : 40 } });
  renderer.setRenderTarget(puffs); m.render(renderer); done(m); for (const t of v) t.dispose(); n3.dispose();
  renderer.setRenderTarget(keep); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = xr;
  return { noise: noise.texture, light: puffs.textures[0], more: puffs.textures[1], ms: [Math.round(t1 - t0), Math.round(performance.now() - t1)], dispose() { noise.dispose(); puffs.dispose(); } };
}
