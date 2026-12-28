// Draws many animals of many shapes with one call. All shapes and their simpler versions share one geometry; a multi-draw list picks one per animal.
// The renderer's BatchedMesh only lends its draw path: its matrix texture carries 4 x 4 numbers per animal that the shader turns into a pose:
//   I0 = place, size   I1 = yaw, pitch, roll, phase   I2 = swing, bend, skin layer, tint   I3 = pose a, pose b, colour change, glow
import * as THREE from '../../../lib/three.module.min.js';
import { passOf, NEAR } from '../../assets/lod.js';
const PL = new Float64Array(24), _m = new THREE.Matrix4();
export const SEA = 0, AIR = 1, BED = 2;
// Planes of the camera of this view; call once per update.
export function aim(ctx) { const c = ctx.camera; c.updateMatrixWorld(); _m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); const e = _m.elements; for (let k = 0; k < 6; k++) { const a = k >> 1, s = k & 1 ? 1 : -1, x = e[3] + s * e[a], y = e[7] + s * e[4 + a], z = e[11] + s * e[8 + a], w = e[15] + s * e[12 + a], l = 1 / (Math.hypot(x, y, z) || 1); PL[k * 4] = x * l; PL[k * 4 + 1] = y * l; PL[k * 4 + 2] = z * l; PL[k * 4 + 3] = w * l; } }
export function seen(x, y, z, r) { for (let k = 0; k < 24; k += 4) if (PL[k] * x + PL[k + 1] * y + PL[k + 2] * z + PL[k + 3] < -r) return false; return true; }

export const POSE = /* glsl */`
mat3 turn(vec3 a){float cy=cos(a.x),sy=sin(a.x),cp=cos(a.y),sp=sin(a.y),cr=cos(a.z),sr=sin(a.z);
 return mat3(cy,0.,-sy,0.,1.,0.,sy,0.,cy)*mat3(1.,0.,0.,0.,cp,sp,0.,-sp,cp)*mat3(cr,sr,0.,-sr,cr,0.,0.,0.,1.);}
void rot2(inout vec2 p,inout vec2 n,float a){float c=cos(a),s=sin(a);mat2 m=mat2(c,s,-s,c);p=m*p;n=m*n;}
void pose(inout vec3 p,inout vec3 n,vec4 A,vec4 I1,vec4 I2,vec4 I3){int k=int(A.x+.5);float ph=I1.w;
#if HERD==0
 if(k<=1){float z=p.z+.5,a=I2.x*(.018-.05*z+.17*z*z),q=ph-5.6*z,b=max(z-.25,0.);p.x+=a*sin(q)+I2.y*b*b;float g=I2.x*(-.05+.34*z)*sin(q)-a*5.6*cos(q)+2.*I2.y*b;n=normalize(vec3(n.x,n.y,n.z-g*n.x));
  if(k==1){float w=A.y;p.x+=w*(.03+.035*sin(ph*.61));p.y+=abs(w)*.03*sin(ph*.61+1.2);}}
 else if(k==2){float w=abs(A.y),a=(.55*sin(ph-w*1.1)+.12)*w*sign(A.y);vec2 q=vec2(p.x-sign(A.y)*.2,p.y);rot2(q,n.xy,a);p.xy=vec2(q.x+sign(A.y)*.2,q.y);p.z+=w*.10*cos(ph-w);}
 else if(k==3){p.y+=.03*sin(ph*.5+A.y*3.)*abs(A.y);p.x+=.04*sin(ph*.5)*abs(A.y);}
 else if(k==4){float w=A.y;p.x+=w*.035*sin(ph+p.z*9.);p.z+=w*.035*cos(ph*.8+p.x*9.);p.y+=w*.02*(1.+sin(ph*.7+p.x*14.));}
 else if(k==5){p+=n*A.y*.016*sin(ph*1.4);}
#elif HERD==1
 if(k==6){float s=sign(p.x),r=abs(p.x)-.05,W=A.y,f=I2.x,a=I3.x+f*sin(ph),b=W>1.5?0.:-.10-abs(I3.x)*.4+f*(.75*sin(ph-1.15)-.18);float r1=min(r,W),r2=max(r-W,0.);vec2 d=vec2(cos(a),sin(a)),e=vec2(cos(a+b),sin(a+b));float t=p.y;p.x=s*(.05+d.x*r1+e.x*r2)-s*t*(r2>0.?e.y:d.y);p.y=(r2>0.?e.x:d.x)*t+d.y*r1+e.y*r2;vec2 m=vec2(n.x*s,n.y),g=r2>0.?e:d;n.xy=vec2(s*(m.x*g.x-m.y*g.y),m.x*g.y+m.y*g.x);
  float fo=I3.y;p.x*=mix(1.,.16,fo);p.z+=r*fo*.42;p.y+=.03*fo;}
 else if(k==7){float q=ph+A.y;p.z+=I2.x*sin(q)*smoothstep(.02,.3,abs(p.x));p.y+=I2.x*.6*max(0.,cos(q))*smoothstep(.05,.2,abs(p.x));}
 else if(k==8){p.y+=.012*sin(ph+abs(A.y)*2.)*abs(A.y);p.z+=.01*sin(ph*2.3+A.y*4.)*abs(A.y);}
 else if(k==9){float a=.42*sin(ph*37.+p.z*20.)*A.y;p.y+=a*.35;}
 else if(k==10){float z=p.z+.36;p.x+=I2.y*z*z+I2.x*sin(ph-z*9.)*max(z,0.)*.9;}
#else
 if(k==5){float h=dot(I0w.xz,vec2(1.7,2.3)),c=sin(uTime*1.9+h-A.w*2.2),d=uTime*.21+h;p.xz*=1.-A.y*.17*c;p.y+=A.y*.07*c+.5*sin(d)-.03*c;p.xz+=.7*vec2(sin(d*.83),cos(d*.67));}
 if(k==4){float w=A.y;vec2 s=vec2(sin(uTime*1.25-dot(I0w.xz,vec2(.32,.11))),sin(uTime*.83+I0w.z*.7+p.x*3.));p.xz+=w*(uSwell*s.x+vec2(.05,.05)*s.y);p.y-=w*.12*s.x*s.x;}
#endif
}`;
const VS = /* glsl */`attribute vec4 aA;varying vec3 vUvL,vWp;varying vec4 vK;varying float vTint;uniform float uTime;uniform vec2 uSwell;
#if HERD==2
attribute vec3 aC;varying vec3 vC,vOp;vec4 I0w;
#endif
${POSE}`;
const FETCH = /* glsl */`mat4 D=getBatchingMatrix(getIndirectIndex(gl_DrawID)),batchingMatrix=mat4(1.);vec4 I0=D[0],I1=D[1],I2=D[2],I3=D[3];vec3 P=position,NN=normal;
#if HERD==2
 I0w=I0;vC=aC;vOp=position*2.7*max(1.,I0.w)+I0.xyz;
#endif
 pose(P,NN,aA,I1,I2,I3);{mat3 R=turn(I1.xyz);P=R*(P*I0.w)+I0.xyz;NN=R*NN;}vUvL=vec3(uv,I2.z);vWp=P;vK=vec4(aA.z,I3.z,I3.w,I0.w);vTint=I2.w;`;
// Light under water comes from above; the sides of fish are mirrors. What they mirror is worked out here: bright surface, blue haze, dim bed.
const FS = /* glsl */`varying vec3 vUvL,vWp;varying vec4 vK;varying float vTint;uniform vec3 uHor,uZen,uSunDir,uSunCol;uniform float uTime,uNight,uFr;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
#if HERD==2
varying vec3 vC,vOp;
float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
#else
uniform mediump sampler2DArray tSkin;
#endif
`;
const COLOUR = /* glsl */`float mirror=0.,scale=1.;
#if HERD==2
 float wq=length(fwidth(vOp)),nn=.5,hh=.5;if(wq<.5){nn=n3(vOp*7.);hh=wq<.09?n3(vOp*31.):.5;}diffuseColor.rgb=vC*vTint*(.55+.55*nn+.38*hh);
#else
 vec4 sk=texture(tSkin,vUvL);sk.rgb*=sk.rgb;diffuseColor.rgb=sk.rgb*vTint;
 #if HERD==0
  mirror=sk.a;{vec2 c=vUvL.xy*vec2(64.,40.);float w=max(fwidth(c.x),fwidth(c.y));if(w<.7&&vUvL.z<6.5&&mirror>.3){c.x+=.5*mod(floor(c.y),2.);vec2 f=fract(c)-.5;float rim=smoothstep(.62,.30,length(f*vec2(1.,1.15)-vec2(.12,0.)));scale=mix(mix(.5,h2(floor(c)),rim),.5,smoothstep(.25,.7,w));}else scale=.5;}
  if(vUvL.z>7.5){float l=dot(diffuseColor.rgb,vec3(.4,.4,.2));diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.34,.052,.026),vec3(.62,.34,.24),smoothstep(.06,.26,l)),vK.y);}
 #else
  {float q=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFr*5.588238,vec2(.06711056,.00583715))));if(sk.a<.9&&sk.a<=q)discard;}
 #endif
#endif
`;
const NORM = /* glsl */`vec3 normal=normalize(vNormal);if(dot(normal,vViewPosition)<0.)normal=-normal;
#if HERD==2
 if(wq<.2){vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1),mh=nn*.6+hh*.25;normal=normalize(abs(dt)*normal-sign(dt)*.022*min(vK.w,1.)*(dFdx(mh)*r1+dFdy(mh)*r2)+1e-12*normal);}
#elif HERD==0
 normal=normalize(normal+(scale-.5)*vec3(.07,.10,.0));
#endif
`;
const AMB = /* glsl */`{vec3 wn=inverseTransformDirection(normal,viewMatrix);
#if HERD==1
 irradiance+=PI*mix(uHor*.30+uSunCol*max(uSunDir.y,0.)*.055,uZen*.75+uHor*.35,wn.y*.5+.5)*vK.x;
#else
 irradiance+=PI*(uHor*.45+uZen*.55)*(.55+.45*wn.y)*vK.x+PI*uSunCol*max(uSunDir.y,0.)*.05*vK.x;
#endif
}`;
const SHINE = /* glsl */`
#if HERD==0
 {vec3 wn=inverseTransformDirection(normal,viewMatrix),wv=normalize(cameraPosition-vWp),r=reflect(-wv,wn);vec3 E=uHor*.45+uZen*.55+uSunCol*max(uSunDir.y,.0)*.16;
  vec3 e=E*mix(vec3(.10,.24,.24),vec3(.16,.44,.50),smoothstep(-.7,.2,r.y));e=mix(e,E*vec3(.95,1.25,1.2),smoothstep(.45,.85,r.y+.12*sin(vWp.x*7.+uTime*1.3)*sin(vWp.z*6.-uTime*1.1)));
  vec3 L=normalize(vec3(uSunDir.x*.75,max(uSunDir.y,.35),uSunDir.z*.75));float g=pow(max(dot(r,L),0.),22.);e+=uSunCol*g*(.5+.9*scale)*min(1.,reflectedLight.directDiffuse.g*6.+.15);
  float f=1.-max(dot(wn,wv),0.);f=f*f*f;outgoingLight=mix(outgoingLight,e*mix(vec3(1.),diffuseColor.rgb*1.45+.06,.86),mirror*(.62+.3*f))+E*.05*f;
  outgoingLight+=vK.z*diffuseColor.rgb*(1.1+2.6*pow(1.-abs(wn.y),3.)*(.5+.5*sin(uTime*2.1+vWp.x*5.+vWp.z*4.+scale*3.)))*mix(.55,1.,uNight);}
#endif
`;
export function herdMaterial(ctx, kind, skin) {
  const U = ctx.uniforms, m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), own = { uSwell: { value: new THREE.Vector2(-0.1, 0.03) }, uFr: { value: 0 } }; m.name = 'life-' + ['sea', 'air', 'bed'][kind]; m.defines = { HERD: kind }; m.userData.own = own;
  const vert = (s) => s.vertexShader.replace('#include <common>', '#include <common>\n' + VS).replace('#include <batching_vertex>', FETCH).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=NN;').replace('#include <begin_vertex>', 'vec3 transformed=P;');
  const bind = (s) => { Object.assign(s.uniforms, own, { uTime: U.uTime, uHor: U.uHor, uZen: U.uZen, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uNight: U.uNight }); if (skin) s.uniforms.tSkin = { value: skin }; };
  m.onBeforeCompile = (s) => { bind(s); s.vertexShader = vert(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FS).replace('#include <map_fragment>', COLOUR).replace('#include <normal_fragment_begin>', NORM).replace('#include <lights_fragment_maps>', AMB).replace('#include <envmap_fragment>', SHINE); }; m.customProgramCacheKey = () => 'bay-herd' + kind;
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.defines = { HERD: kind }; d.onBeforeCompile = (s) => { bind(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VS).replace('#include <batching_vertex>', FETCH).replace('#include <begin_vertex>', 'vec3 transformed=P;'); }; d.customProgramCacheKey = () => 'bay-herd-depth' + kind; m.userData.depth = d; return m;
}
const list = (cap) => { const S = Math.ceil(Math.sqrt(cap * 2)), tex = new THREE.DataTexture(new Uint32Array(S * S), S, S, THREE.RedIntegerFormat, THREE.UnsignedIntType); tex.needsUpdate = true; return { starts: new Int32Array(cap), counts: new Int32Array(cap), n: 0, tris: 0, tex }; };
export class Herd {
  // shapes = [[fine, middle, coarse], ...]; cap = most animals; shadow = casts one close to the camera
  constructor(ctx, kind, shapes, cap, material, { name, shadow = false, most = cap } = {}) {
    let nv = 0, ni = 0; for (const s of shapes) for (const g of s) { nv += g.attributes.position.count; ni += g.index.count; } const M = (this.mesh = new THREE.BatchedMesh(cap, nv, ni, material)); this.ctx = ctx; this.cap = cap; this.start = []; this.count = [];
    for (const s of shapes) for (let l = 0; l < 3; l++) { const id = M.addGeometry(s[Math.min(l, s.length - 1)]), i = M._geometryInfo[id]; this.start.push(i.start); this.count.push(i.count); } for (const s of shapes) for (const g of s) g.dispose(); this.bytes = M.geometry.index.array.BYTES_PER_ELEMENT;
    this.tex = M._matricesTexture; this.d = this.tex.image.data; this.d.fill(0); this.whole = true; this.touched = 0; this.main = list(most); this.near = shadow ? list(128) : null; M._indirectTexture.dispose(); M.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); M.name = 'life-' + name; M.frustumCulled = M.perObjectFrustumCulled = M.sortObjects = false; M.castShadow = shadow; M.receiveShadow = true; M.customDepthMaterial = material.userData.depth; M.layers.set(1); M.visible = false; this.use(this.main);
    M.onBeforeRender = () => { this.use(this.main); material.userData.own.uFr.value = ctx.pipeline?.taa ? ctx.pipeline.frameN % 32 : 0; }; M.onBeforeShadow = (r, o, c, cam) => { this.use(this.near); if (passOf(ctx, cam) !== NEAR) M._multiDrawCount = 0; }; M.onAfterShadow = () => this.use(this.main); const free = M.dispose; M.dispose = () => { this.main.tex.dispose(); this.near?.tex.dispose(); free.call(M); };
  }
  use(L) { const M = this.mesh; if (!L) return; M._multiDrawStarts = L.starts; M._multiDrawCounts = L.counts; M._multiDrawCount = L.n; M._indirectTexture = L.tex; }
  begin() { this.main.n = this.main.tris = 0; if (this.near) this.near.n = this.near.tris = 0; }
  put(L, shape, lod, i) { if (L.n >= L.starts.length) return; const g = shape * 3 + lod, k = L.n++; L.starts[k] = this.start[g] * this.bytes; L.counts[k] = this.count[g]; L.tris += this.count[g] / 3; if (L.tex.image.data[k] !== i) { L.tex.image.data[k] = i; L.dirty = true; } }
  push(shape, lod, i) { this.put(this.main, shape, lod, i); }
  shade(shape, lod, i) { if (this.near) this.put(this.near, shape, lod, i); }
  /** Only animal i has changed since the last upload. */
  touch(i) { this.stale = true; if (!this.whole && ++this.touched < 400) this.tex.addUpdateRange(i * 16, 16); }
  // moved = the numbers of all animals have changed since the last upload
  end(moved) { const R = this.ctx.renderer; this.mesh.visible = this.main.n > 0; if (!this.mesh.visible) { if (moved) this.whole = true; return; } if (moved || this.whole || this.stale) { if (moved || this.whole || this.touched >= 400) this.tex.clearUpdateRanges(); this.tex.needsUpdate = true; R.initTexture(this.tex); this.tex.clearUpdateRanges(); this.whole = this.stale = false; this.touched = 0; } for (const L of [this.main, this.near]) if (L?.dirty) { L.dirty = false; L.tex.needsUpdate = true; R.initTexture(L.tex); } this.use(this.main); }
}
