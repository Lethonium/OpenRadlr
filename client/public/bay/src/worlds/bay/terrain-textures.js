// Tiling detail layers and the baked world maps of the bay's ground. Everything is drawn once on the GPU when the world is built.
import * as THREE from '../../../lib/three.module.min.js';
import { FullScreenQuad } from '../../../lib/addons/postprocessing/Pass.js';
import { bakeScans, SCANS } from './terrain-scan.js';
import { SPAN } from './terrain-maps.js'; import { RES } from './layout.js';
// One array holds every tiling layer, so the ground needs one sampler for all of them. Rock layers: RG = slope, B = height, A = variation.
export const LAYER = { karst: 0, strata: 1, scan: 2, slope: 2 + SCANS.length, count: 2 + SCANS.length + SCANS.length / 2 };
const COMMON = /* glsl */`precision highp float;varying vec2 vUv;
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 hash22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
float gd(vec2 i,vec2 f,vec2 per,float s){float a=hash12(mod(i,per)+s)*6.28318;return dot(vec2(cos(a),sin(a)),f);}
float pn(vec2 p,vec2 per,float s){vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);
 return 1.5*mix(mix(gd(i,f,per,s),gd(i+vec2(1,0),f-vec2(1,0),per,s),u.x),mix(gd(i+vec2(0,1),f-vec2(0,1),per,s),gd(i+1.,f-1.,per,s),u.x),u.y);}
float fbm(vec2 uv,float per,int oct,float s){float a=.5,r=0.;for(int i=0;i<oct;i++){r+=a*pn(uv*per,vec2(per),s+float(i)*17.);per*=2.;a*=.5;}return r;}
// x = distance to the nearest point, y = distance to the cell edge, zw = cell id
vec4 vor(vec2 uv,float per,float s,out vec2 rel){vec2 p=uv*per,n=floor(p),f=p-n,mg,mr;float md=8.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+.1+.8*hash22(mod(n+g,per)+s)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
 float e=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+.1+.8*hash22(mod(n+g,per)+s)-f;if(dot(mr-r,mr-r)>1e-5)e=min(e,dot(.5*(mr+r),normalize(r-mr)));}
 rel=-mr;return vec4(sqrt(md),e,mod(n+mg,per)+s);}
`;
// Karst limestone: lumps, solution pits of four sizes with sharp rims, thin fissures.
const KARST = /* glsl */`float pits(vec2 uv,float per,float s,float dens,float w){vec2 r;vec4 a=vor(uv+w/per*vec2(fbm(uv,per,3,s+5.),fbm(uv,per,3,s+9.)),per,s,r);float k=hash12(a.zw+3.);if(k>dens)return 0.;float R=.20+.30*fract(k*7.31);return smoothstep(R,R*.35,a.x)*(.55+.45*fract(k*13.7));}
void main(){vec2 uv=vUv,r;float h=.70+.30*fbm(uv,3.,6,5.)-.16*abs(fbm(uv,6.,5,21.));
 h-=.34*pits(uv,7.,3.,.55,.5)+.24*pits(uv,15.,13.,.62,.6)*(.4+.6*smoothstep(-.2,.2,fbm(uv,4.,2,71.)))+.15*pits(uv,33.,23.,.7,.7)*smoothstep(-.25,.15,fbm(uv,5.,2,81.))+.07*pits(uv,74.,33.,.75,.7);
 vec4 a=vor(uv+.07*vec2(fbm(uv,4.,5,41.),fbm(uv,4.,5,47.)),4.,7.,r);h-=.22*(1.-smoothstep(0.,.045,a.y))*smoothstep(-.2,.1,fbm(uv,5.,2,12.));h+=.10*dot(hash22(a.zw)-.5,r);
 h+=.05*fbm(uv,40.,4,14.)+.03*fbm(uv,120.,2,15.);
 gl_FragColor=vec4(h,clamp(.5+.62*fbm(uv,5.,6,55.)+.2*(hash12(a.zw+3.)-.5),0.,1.),0.,1.);}`;
// Bedded limestone: layers of uneven thickness that weather back differently, split by short joints.
const STRATA = /* glsl */`float bed(vec2 uv,float per,float s,out float id){float y=uv.y*per+.45*fbm(uv,3.,4,s)+.12*fbm(uv,14.,3,s+3.);id=mod(floor(y),per)+s;float f=fract(y),k=.35+.5*hash12(vec2(id,s));float g=smoothstep(0.,.16,f)*(1.-smoothstep(1.-.10-.2*k*.5,1.,f));return g*(.45+.55*hash12(vec2(id,s+7.)));}
void main(){vec2 uv=vUv,r;float i,j,k;float a=bed(uv,7.,3.,i),b=bed(uv,19.,23.,j),d=bed(uv,53.,43.,k);
 float h=.16+.34*a+.20*b+.09*d+.24*fbm(uv,3.,6,5.)+.10*pn(uv*vec2(7.,46.),vec2(7.,46.),9.)+.05*fbm(uv,36.,4,14.);
 float x=uv.x*6.+hash12(vec2(j,5.))*6.+.25*fbm(uv,9.,3,61.);h-=.20*(1.-smoothstep(0.,.05,abs(fract(x)-.5)))*step(.45,hash12(vec2(floor(x),j)));
 vec4 v=vor(uv+.05*vec2(fbm(uv,4.,4,41.),fbm(uv,4.,4,47.)),3.,7.,r);h-=.16*(1.-smoothstep(0.,.03,v.y));
 gl_FragColor=vec4(h,clamp(.5+.35*fbm(uv,4.,5,55.)+.34*(hash12(vec2(i,9.))-.5)+.26*(hash12(vec2(j,3.))-.5),0.,1.),0.,1.);}`;
const NOISE = /* glsl */`void main(){vec2 uv=vUv;vec2 w=uv+.04*vec2(fbm(uv,4.,4,31.),fbm(uv,4.,4,37.));
 gl_FragColor=clamp(vec4(.5+.85*fbm(uv,4.,7,1.),.5+.85*fbm(w,5.,7,101.),.5+.95*fbm(w+.03*fbm(uv,20.,4,8.),9.,5,57.),.5+.9*fbm(uv,32.,5,201.)),0.,1.);}`;
const NORMAL = /* glsl */`precision highp float;varying vec2 vUv;uniform sampler2D tH;uniform float uRes,uK;
void main(){float t=1./uRes;vec4 c=texture2D(tH,vUv);float x=texture2D(tH,vUv+vec2(t,0.)).r-texture2D(tH,vUv-vec2(t,0.)).r,y=texture2D(tH,vUv+vec2(0.,t)).r-texture2D(tH,vUv-vec2(0.,t)).r;
 vec2 s=vec2(x,y)*uRes*.5*uK;s/=sqrt(1.+dot(s,s));gl_FragColor=vec4(s*.5+.5,clamp(c.r,0.,1.),c.g);}`;
// Colours of the ground, shared by the baked maps and the close-up shader.
export const COLORS = /* glsl */`
vec3 karstC(vec2 a,vec2 b,float n){float v=a.y*.5+b.y*.5,h=a.x*.6+b.x*.4;vec3 c=mix(vec3(.19,.162,.130),vec3(.52,.470,.390),smoothstep(.24,.66,v*.55+h*.45+(n-.5)*.35));
 c=mix(c,vec3(.46,.305,.185),.6*smoothstep(.50,.70,b.y+(n-.5)*.5));return c*vec3(.80,.775,.74)*mix(.26,1.06,smoothstep(.20,.56,a.x))*mix(.55,1.05,smoothstep(.24,.56,b.x));}
vec3 strataC(vec2 a,vec2 b,float n){float v=a.y*.5+b.y*.5,h=a.x*.6+b.x*.4;vec3 c=mix(vec3(.235,.138,.070),vec3(.56,.385,.220),smoothstep(.24,.70,v*.6+h*.4+(n-.5)*.3));
 c=mix(c,vec3(.47,.385,.285),.5*smoothstep(.54,.36,b.y));return c*mix(.34,1.05,smoothstep(.16,.46,a.x))*mix(.62,1.04,smoothstep(.18,.46,b.x));}
vec3 stainC(float h){return mix(vec3(.23,.072,.026),vec3(.58,.250,.100),h);}
const vec3 ASPHALT=vec3(.315,.288,.240); // what the lane (mode road) looks like from afar
`;
// Reads heights (32 bit) and the masks from terrain-maps.js. WEIGHTS: how much of each kind of ground. Otherwise: the finished look for distance.
const WORLD = /* glsl */`precision highp float;in vec2 vUv;layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;
uniform highp sampler2DArray tLay;uniform highp sampler2D tH;uniform sampler2D tNoise,tM,tP;uniform vec3 uMean[${SCANS.length}];
uniform vec4 uPlace; // middle x and z, size (m), lines - 1
uniform float uOwn; // 1 for an area with a layout: its red mask says how much bare rock there is, and the fourth where sand lies; 2: the lane's picture says in its fourth value where that is so
uniform float uWild; // above 0 where nobody has planted anything: the picture shows the bushes that are missing
${COLORS}
float hf(ivec2 i){return texelFetch(tH,clamp(i,ivec2(0),ivec2(uPlace.w)),0).r;}
float hAt(vec2 w){vec2 u=((w-uPlace.xy)/uPlace.z+.5)*uPlace.w,f=fract(u);ivec2 i=ivec2(floor(u));return mix(mix(hf(i),hf(i+ivec2(1,0)),f.x),mix(hf(i+ivec2(0,1)),hf(i+ivec2(1,1)),f.x),f.y);}
#define NZ(s,o) texture(tNoise,w*s+o,-1.2)
#define TA(l,u) texture(tLay,vec3(u,l),-1.2)
void main(){vec2 w=(vUv-.5)*uPlace.z+uPlace.xy;float y=hAt(w),e=max(.73,uPlace.z/uPlace.w*.98);vec3 n=normalize(vec3(hAt(w-vec2(e,0.))-hAt(w+vec2(e,0.)),2.*e,hAt(w-vec2(0.,e))-hAt(w+vec2(0.,e))));
 vec4 M=texture(tM,vUv),P=texture(tP,vUv),n0=NZ(.0031,.2),n1=NZ(.0113,.1),n2=NZ(.043,.6),n3=NZ(.171,.3);
 float own=uOwn>1.5?P.a:uOwn,bare=M.r*own,sandy=mix(M.r,M.a,own),wood=M.g,grass=M.b,beds=M.a*(1.-own),strata=beds*smoothstep(30.,16.,y+(n1.r-.5)*12.),peb=P.g,soft=max(sandy,peb),path=smoothstep(.30,.72,P.r+(n3.r-.5)*.4);
 float steep=smoothstep(.86,.68,n.y+(n2.r-.5)*.22+(n3.r-.5)*.16);
 float edge=(1.-soft)*smoothstep(5.8,2.2,y+(n2.g-.5)*6.)*smoothstep(-1.2,.2,y);
 float crop=smoothstep(.505,.585,n2.b*.42+n3.b*.30+n1.r*.28+.05*(1.-beds)-.05*wood)*smoothstep(1.,3.,y);
 float high=smoothstep(26.,62.,y+(n1.g-.5)*34.),stone=n3.r*.42+n3.b*.28+n2.r*.30,stony=mix(high*smoothstep(.42,.52,stone),smoothstep(-.03,.05,mix(.33,.60,bare)-stone),own);crop*=mix(1.,.45+.55*bare,own);
 float bedrock=smoothstep(.56,.66,n2.r*.5+n1.b*.5+.10*smoothstep(-5.,-1.,y))*(1.-sandy)*step(y,.2);
 float rock=max(max(steep,edge),max(crop*(1.-.35*wood),max(stony,bedrock)))*(1.-soft*.9)*(1.-path);
 float land=smoothstep(-.1,.3,y),litter=land*(1.-soft)*smoothstep(.22,.62,wood*.85+(n2.a-.5)*.7+(n3.g-.5)*.4)*(1.-rock*.75)*(1.-.75*path);
 float straw=land*(1.-soft)*smoothstep(.32,.50,n2.g*.5+n3.a*.35+n1.b*.15)*(1.-path)*(1.-rock*.8)*(1.-litter*.7);
 float sand=max(sandy*mix(smoothstep(4.6,2.6,y+(n2.r-.5)*2.4),1.,own),(1.-land)*(1.-rock));
#ifdef WEIGHTS
 o0=vec4(rock,path,litter,straw);o1=vec4(sand,peb*smoothstep(3.2,1.8,y+(n2.r-.5)*1.5),strata,grass*(1.-rock)*smoothstep(-.9,-2.,y));
#else
 float sm=2.6;vec3 q=vec3(w.x,y,w.y);vec3 aw=pow(abs(n),vec3(5.));aw/=aw.x+aw.y+aw.z;float L=strata>.5+(n3.r-.5)*.5?1.:0.;
 vec4 a=aw.y*TA(L,q.xz*.31)+aw.x*TA(L,q.zy*.31)+aw.z*TA(L,q.xy*.31),b=aw.y*TA(L,q.xz*.093+.4)+aw.x*TA(L,q.zy*.093+.4)+aw.z*TA(L,q.xy*.093+.4);
 vec3 rc=L>.5?strataC(a.zw,b.zw,n2.r):karstC(a.zw,b.zw,n2.r);float st=smoothstep(.52,.66,n2.g*.5+n1.b*.3+n3.g*.2)*smoothstep(.66,.34,b.z)*(L>.5?.35:.8);rc=mix(rc,stainC(a.w),st);
 vec3 c=mix(uMean[0],vec3(.25,.195,.125),.45+.5*n1.a)*(.72+.56*n2.b)*(.8+.4*n3.a);c=mix(c,mix(uMean[2],uMean[2]*vec3(.72,.80,.62),smoothstep(.45,.6,n1.g)),straw);
 // low grey-green scrub, too small and too far away to be planted
 vec3 scrub=mix(vec3(.095,.115,.036),vec3(.215,.215,.088),n3.a);float sc=(.35+.65*high)*land*(1.-soft)*(1.-path)*smoothstep(.45,.55,n3.g*.45+n3.a*.2+n2.a*.35+own*.07*(1.-bare));c=mix(c,scrub,sc*.85);
 if(uWild>0.){float th=smoothstep(.40,.56,n2.a*.38+n1.b*.36+n3.a*.26)*smoothstep(170.,40.,y+(n1.g-.5)*90.)*.55+.40*smoothstep(.42,.60,n3.g*.5+n2.r*.5);th=mix(th,th*.4,own);c=mix(c,mix(vec3(.052,.074,.022),vec3(.135,.150,.052),n3.a),uWild*clamp(th,0.,1.)*land*(1.-soft));}
 c=mix(c,rc,smoothstep(.3,.7,rock+(a.z-.5)*.5*(1.-abs(2.*rock-1.))));c=mix(c,scrub,sc*mix(.35,.62,own)*stony);
 // in a wood whose trees are fewer far from the road: the crowns that are missing
 if(own*uWild>0.){float k=smoothstep(.12,.62,wood+(n2.g-.5)*.7+(n3.b-.5)*.5)*land*(1.-path)*(1.-.85*steep);c=mix(c,mix(vec3(.034,.050,.016),vec3(.125,.150,.050),smoothstep(.30,.70,n3.a*.6+n3.g*.4)),k*.88);}
 c=mix(c,uMean[1]*(.8+.4*n3.b),litter*.9);c=mix(c,uMean[3]*(.88+.24*n3.r),path);c=mix(c,uMean[4]*(.94+.12*n2.r),sand*land);c=mix(c,uMean[6]*(.90+.2*n2.g),sand*(1.-land));c=mix(c,uMean[5],peb*smoothstep(3.2,1.8,y));
 // grass on the dunes, whose tufts are real only near the rider
 c=mix(c,mix(vec3(.13,.135,.052),vec3(.33,.29,.15),n3.a),own*sandy*min(1.,uWild*1.5)*land*(1.-path)*smoothstep(2.3,3.4,y)*smoothstep(.37,.50,n2.g*.45+n3.g*.3+n3.a*.25)*.72);
 c=mix(c,rc*vec3(.42,.42,.27)+vec3(.010,.012,.004),rock*(1.-land)*.8);c=mix(c,vec3(.085,.098,.036)*(.7+.6*n3.r),grass*(1.-rock)*smoothstep(-.9,-2.,y)*.86);
 c=mix(c,ASPHALT*(.86+.28*n2.r),P.b); // the lane: only pictures of areas that it runs through have any blue here
 float ao=0.;for(int i=0;i<8;i++){vec2 d=vec2(cos(float(i)*.7854+.3),sin(float(i)*.7854+.3));float t=0.;for(int j=0;j<4;j++){float s=j==0?2.5:j==1?7.:j==2?18.:42.;t=max(t,(hAt(w+d*s)-y)/s);}ao+=1.-t/sqrt(1.+t*t);}ao/=8.;
 vec2 g=(aw.y*vec2(a.x+b.x-1.,a.y+b.y-1.))*rock*1.2;vec3 N=normalize(n-vec3(g.x,0.,g.y));
 o0=vec4(sqrt(clamp(c*1.5,0.,1.)),rock);o1=vec4(n.xz*.5+.5,clamp(.5+.5*(dot(N.xz-n.xz,vec2(.7)))*2.,0.,1.),clamp(ao*1.06,0.,1.));
#endif
}`;
const cache = new WeakMap();
const W = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false }, M = { ...W, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter };
// Draws one square into a target, or only the part of it from row a to row b (0..1), and leaves the renderer as it was.
function pass(r, mat, uniforms, target, layer = 0, a = 0, b = 1) {
  const prev = r.getRenderTarget(), ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false;
  if (b - a < 1) { const y = Math.round(a * target.height); target.scissor.set(0, y, target.width, Math.round(b * target.height) - y); target.scissorTest = true; }
  const q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...mat })); r.setRenderTarget(target, layer); q.render(r); q.material.dispose(); q.dispose();
  target.scissorTest = false; r.setRenderTarget(prev); r.autoClear = ac; r.shadowMap.autoUpdate = sh;
}
// Returns { layers, noise, mean } and, with maps, the bay's pictures { color, normal, w0, w1 }.
export function terrainTextures(ctx, maps = null) {
  const r = ctx.renderer; let out = cache.get(r); if (out && (out.w0 || !maps)) return out;
  if (!out) {
    const res = ctx.quality.detail < 0.6 ? 512 : 1024, vs = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
    const layers = new THREE.WebGLArrayRenderTarget(res, res, LAYER.count, M); layers.texture.anisotropy = Math.min(ctx.quality.aniso, 8); layers.texture.generateMipmaps = false;
    const tmp = new THREE.WebGLRenderTarget(res, res, { ...W, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const make = (src, k, l) => { pass(r, { vertexShader: vs, fragmentShader: COMMON + src }, {}, tmp); pass(r, { vertexShader: vs, fragmentShader: NORMAL }, { tH: { value: tmp.texture }, uRes: { value: res }, uK: { value: k } }, layers, l); };
    make(KARST, 0.115, LAYER.karst); make(STRATA, 0.10, LAYER.strata); const n = new THREE.WebGLRenderTarget(512, 512, M); pass(r, { vertexShader: vs, fragmentShader: COMMON + NOISE }, {}, n); tmp.dispose();
    const prev = r.getRenderTarget(), ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false;
    out = { layers: layers.texture, noise: n.texture, mean: bakeScans(r, layers, res, LAYER.scan, LAYER.slope) }; cache.set(r, out);
    r.setRenderTarget(prev); r.autoClear = ac; r.shadowMap.autoUpdate = sh;
  }
  if (maps) for (const step = squarePictures(ctx, maps, { x: 0, z: 0, size: SPAN, lines: RES }, { weights: 1024, color: ctx.quality.detail >= 1 ? 2048 : 1024 }); ;) { const { done, value } = step.next(); if (done) { Object.assign(out, value); break; } }
  return out;
}
/**
 * The pictures of one square, drawn in small steps: { color, normal, w0, w1, place, dispose() }.
 * maps: heights, masks and paths (freed at the end); place: { x, z, size, lines }; sizes: { weights: 0 for none, color, strips }; wild: 0...1 how much the picture shows of plants that nobody has planted; own: 1 where the mask is that of an area with a layout.
 */
export function* squarePictures(ctx, maps, place, { weights, color, strips = 1, wild = 0, own = 0 }) {
  const r = ctx.renderer, tx = terrainTextures(ctx), at = new THREE.Vector4(place.x, place.z, place.size, place.lines - 1), out = { place: at }, made = [];
  const target = (size) => { const t = new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2 }); made.push(t); return t; };
  const uniforms = Object.fromEntries(Object.entries({ tLay: tx.layers, tNoise: tx.noise, tH: maps.height, tM: maps.mask, tP: maps.path, uMean: tx.mean, uPlace: at, uWild: wild, uOwn: own }).map(([k, value]) => [k, { value }]));
  const bake = function* (t, defines) { for (let i = 0; i < strips; i++) { for (const x of t.textures) x.generateMipmaps = i === strips - 1; pass(r, { glslVersion: THREE.GLSL3, defines, vertexShader: 'out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: WORLD }, uniforms, t, 0, i / strips, (i + 1) / strips); yield; } return t.textures; };
  if (weights) [out.w0, out.w1] = yield* bake(target(weights), { WEIGHTS: 1 });
  [out.color, out.normal] = yield* bake(target(color), {}); for (const t of [maps.height, maps.mask, maps.path]) t.dispose(); for (const k of ['tH', 'tM', 'tP']) uniforms[k].value = null; // `dispose` keeps this function's things alive
  out.dispose = () => { for (const t of made) t.dispose(); }; return out;
}
