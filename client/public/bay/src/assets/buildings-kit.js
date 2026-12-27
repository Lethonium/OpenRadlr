// Shared construction kit of the building module: baked material textures, shaders and a merged-geometry builder.
import * as THREE from '../../lib/three.module.min.js';
import { rng, GLSL_NOISE, clamp } from '../core/noise.js';

// ---------- textures, baked once on the GPU ----------
// A pass writes rgb = colour multiplier (0.5 = neutral) and a = height in metres*K; a second pass derives normals.
const PN = /* glsl */`
float ph(vec2 i,vec2 p){return hash12(mod(i,p)+.37);}
float pn(vec2 x,vec2 p){vec2 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(ph(i,p),ph(i+vec2(1,0),p),f.x),mix(ph(i+vec2(0,1),p),ph(i+vec2(1,1),p),f.x),f.y);}
float pf(vec2 u,vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*pn(u*p+float(i)*7.,p);p*=2.;a*=.5;}return s;}`;
const WOOD = /* glsl */`vec4 surf(vec2 u){
 vec2 m=u*vec2(.6,2.4);float r=u.x*26.+3.4*pf(u,vec2(2.,1.))+.5*pn(u*vec2(9.,7.),vec2(9.,7.));float kn=0.,ring=0.;
 for(int i=0;i<3;i++){vec2 k=vec2(hash12(vec2(float(i),3.)),(float(i)+.2+.6*hash12(vec2(float(i),8.)))/3.);vec2 d=abs(u-k);d=min(d,1.-d)*vec2(.6,2.4);float l=length(d*vec2(1.,.55));float R=.007+.007*hash12(vec2(float(i),5.));r+=2.6*exp(-l*l/(R*R*9.));kn=max(kn,1.-smoothstep(R*.8,R*1.25,l));ring+=.5*sin(l*2600.)*(1.-smoothstep(R*.7,R,l));}
 float f=fract(r),late=smoothstep(.35,.9,f)*(1.-smoothstep(.93,1.,f));
 float fib=pn(u*vec2(256.,22.),vec2(256.,22.)),fib2=pn(u*vec2(90.,9.),vec2(90.,9.)),patchy=pf(u+.3,vec2(4.,3.));
 float ck=pn(u*vec2(46.,4.),vec2(46.,4.));float crack=(1.-smoothstep(.0,.035,abs(ck-.5)))*smoothstep(.5,.66,pn(u*vec2(11.,7.)+3.,vec2(11.,7.)));
 vec3 c=mix(vec3(.60,.60,.60),vec3(.37,.32,.27),late*.62);c*=.80+.40*fib;c*=.84+.32*fib2;c*=.72+.56*patchy;
 c=mix(c,vec3(.20,.13,.09)*(1.+.3*ring),kn*.85);c*=1.-.72*crack;
 float h=.0006*(1.-late)*-1.+.0005*fib+.0004*fib2-.0022*crack-.0006*kn;return vec4(c,h);}`;
const STONE = /* glsl */`
float bnd(float k,float n,float s,float j){return k+(hash12(vec2(mod(k,n),s))-.5)*j;}
vec4 surf(vec2 u){const float T=3.2,NR=13.,NC=7.;vec2 w=vec2(pf(u,vec2(9.)),pf(u+.41,vec2(9.)))-.5;vec2 q=u+w*.020+(vec2(pn(u*40.,vec2(40.)),pn(u*40.+9.,vec2(40.)))-.5)*.0028;
 float Y=q.y*NR,k=floor(Y);if(Y<bnd(k,NR,1.,.5))k-=1.;else if(Y>=bnd(k+1.,NR,1.,.5))k+=1.;
 float y0=bnd(k,NR,1.,.5),y1=bnd(k+1.,NR,1.,.5),row=mod(k,NR);
 float X=q.x*NC+hash12(vec2(row,31.)),c=floor(X);if(X<bnd(c,NC,row+50.,.75))c-=1.;else if(X>=bnd(c+1.,NC,row+50.,.75))c+=1.;
 float x0=bnd(c,NC,row+50.,.75),x1=bnd(c+1.,NC,row+50.,.75);vec2 id=vec2(mod(c,NC),row);
 float sp=hash12(id+7.);if(sp>.62){float m=mix(y0,y1,.35+.3*hash12(id+17.));if(Y<m){y1=m;id+=100.;}else{y0=m;id+=200.;}}
 else if(sp<.16){float m=mix(x0,x1,.35+.3*hash12(id+19.));if(X<m){x1=m;id+=300.;}else{x0=m;id+=400.;}}
 vec2 ce=vec2((x0+x1)*.5/NC,(y0+y1)*.5/NR)*T,hs=vec2((x1-x0)*.5/NC,(y1-y0)*.5/NR)*T,p=vec2(X/NC,Y/NR)*T-ce;
 float an=(hash12(id+3.)-.5)*.10;p+=vec2(-p.y,p.x)*an;float R=min(.055,min(hs.x,hs.y)*.6);vec2 d=abs(p)-hs+R+.004;float e=-(length(max(d,0.))+min(max(d.x,d.y),0.)-R);
 float r1=hash12(id+11.),r2=hash12(id+23.),r3=hash12(id+29.);float face=pf(u+r1,vec2(14.)),fine=pn(u*300.,vec2(300.));
 float in_=smoothstep(-.002,.030,e);float strat=pn(vec2(u.x*20.,u.y*130.),vec2(20.,130.));
 float h=in_*(.030+.022*r1)+in_*(.024*(face-.5)+.003*fine+.005*strat+dot(p/hs,vec2(r2-.5,r3-.5))*.014);
 vec3 col=mix(vec3(.40,.40,.41),vec3(.62,.58,.52),r2);if(r3>.80)col=mix(col,vec3(.60,.45,.31),.65);if(r3<.16)col*=.62;
 col*=.55+.9*face;col*=.84+.32*fine;col*=.86+.28*strat;float lich=smoothstep(.60,.70,pf(u+.77,vec2(11.)))*step(.35,r1);col=mix(col,vec3(.66,.66,.54),lich*.5*in_);
 col*=mix(.10,1.,smoothstep(-.004,.022,e));return vec4(col,h);}`;
const ROCK = /* glsl */`vec4 surf(vec2 u){float a=pf(u,vec2(5.)),b=pf(u+.3,vec2(17.)),f=pn(u*160.,vec2(160.));float cr=abs(pf(u+.6,vec2(3.))-.5);cr=1.-smoothstep(0.,.012,cr);
 vec3 c=vec3(.5)*(.52+.6*a+.42*b)*(.85+.3*f);c=mix(c,vec3(.62,.60,.46),.45*smoothstep(.58,.68,pf(u+.15,vec2(8.))));c*=1.-.5*cr;return vec4(c,.024*a+.012*b+.0016*f-.006*cr);}`;
const SHINGLE = /* glsl */`vec4 surf(vec2 u){const float NR=6.,NC=17.;float k=floor(u.y*NR),v=fract(u.y*NR);float X=u.x*NC+hash12(vec2(k,2.))+.03*(pn(u*vec2(30.,24.),vec2(30.,24.))-.5),c=floor(X);
 float j0=c+(hash12(vec2(mod(c,NC),k+9.))-.5)*.6,j1=c+1.+(hash12(vec2(mod(c+1.,NC),k+9.))-.5)*.6;if(X<j0){c-=1.;j1=j0;j0=c+(hash12(vec2(mod(c,NC),k+9.))-.5)*.6;}else if(X>=j1){c+=1.;j0=j1;j1=c+1.+(hash12(vec2(mod(c+1.,NC),k+9.))-.5)*.6;}
 vec2 id=vec2(mod(c,NC),k);float e=min(X-j0,j1-X)/NC*2.4,r=hash12(id+4.),r2=hash12(id+14.);float g=pn(u*vec2(260.,14.)+r*40.,vec2(260.,14.)),g2=pn(u*vec2(70.,8.)+r*9.,vec2(70.,8.)),st=pf(u,vec2(5.,4.));
 float gap=smoothstep(.0015,.005,e);vec3 col=mix(vec3(.40,.375,.35),vec3(.64,.62,.60),r);if(r2>.82)col*=vec3(.95,.76,.60);if(r2<.12)col*=.58;col*=.72+.56*g;col*=.78+.44*g2;col*=.62+.76*st;
 col*=mix(.75,1.08,v);col*=mix(.16,1.,gap);return vec4(col,gap*(.004+.007*r+.0016*g+.0012*g2+(X-j0-.5)*(r2-.5)*.009));}`;
const cache = new WeakMap();
function bakeAll(renderer, q) {
  if (cache.has(renderer)) return cache.get(renderer);
  const hi = q.detail >= 1 ? 2048 : 1024, out = {}, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const old = renderer.getRenderTarget(), ac = renderer.autoClear, sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
  const mk = (n, type) => { const t = new THREE.WebGLRenderTarget(n, n, { type, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy()) }); return t; };
  const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  for (const [name, src, n, w, h, amp] of [['wood', WOOD, 1024, .6, 2.4, 1], ['stone', STONE, hi, 3.2, 3.2, .8], ['rock', ROCK, 512, 1, 1, 1], ['shingle', SHINGLE, hi, 2.4, 1.2, 1]]) {
    const A = mk(n, THREE.HalfFloatType), B = mk(n, THREE.UnsignedByteType);
    const m1 = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 vUv;${GLSL_NOISE}${PN}${src}\nvoid main(){gl_FragColor=surf(vUv);}`, depthTest: false, toneMapped: false });
    const m2 = new THREE.ShaderMaterial({ vertexShader: VS, uniforms: { t: { value: A.texture }, e: { value: 1 / n }, s: { value: new THREE.Vector2(w, h) }, amp: { value: amp } }, depthTest: false, toneMapped: false,
      fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform float e,amp;uniform vec2 s;float H(vec2 o){return textureLod(t,vUv+o*e,0.).a;}
      void main(){vec2 g=vec2(H(vec2(1,0))-H(vec2(-1,0)),H(vec2(0,1))-H(vec2(0,-1)))/(2.*e*s)*amp;vec3 n=normalize(vec3(-g,1.));float c=0.;for(int i=0;i<8;i++){float a=float(i)*.785;c+=H(vec2(cos(a),sin(a))*6.);}
      gl_FragColor=vec4(n.xy*.5+.5,clamp(.5+(H(vec2(0.))-c/8.)*60.,0.,1.),1.);}` });
    quad.material = m1; renderer.setRenderTarget(A); renderer.render(scene, cam); quad.material = m2; renderer.setRenderTarget(B); renderer.render(scene, cam); m1.dispose(); m2.dispose(); out[name] = { c: { value: A.texture }, n: { value: B.texture } };
  }
  renderer.setRenderTarget(old); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sh; quad.geometry.dispose(); cache.set(renderer, out); return out;
}

// ---------- materials ----------
const HEAD = /* glsl */`varying vec4 vAux;varying vec4 vGlow;varying vec4 vLv;varying vec3 vWP;varying vec2 vT;uniform float uNight,uTime;uniform vec3 uHor,uZen,uSunCol;uniform sampler2D tA,tN,tB,tBN,tRooms;${GLSL_NOISE}
// Sunlight may enter a room only through its windows: the ray to the sun is tested against the window rectangles of the room.
// The shadow maps still cut out mullions and furniture; this test removes their bias leaks at walls and roof.
float roomSun(int id,vec3 s){vec4 f=texelFetch(tRooms,ivec2(0,id),0);float c=cos(f.w),n=sin(f.w);vec3 d=vWP-f.xyz,p=vec3(d.x*c-d.z*n,d.y,d.x*n+d.z*c),l=vec3(s.x*c-s.z*n,s.y,s.x*n+s.z*c);
 for(int k=0;k<8;k++){vec4 r=texelFetch(tRooms,ivec2(1+k*2,id),0),q=texelFetch(tRooms,ivec2(2+k*2,id),0);if(q.z<.5)break;float o=q.x<.5?p.z:p.x,v=q.x<.5?l.z:l.x;float t=(q.y-o)/v;if(t<=0.)continue;vec3 h=p+l*t;float a=q.x<.5?h.x:h.z;if(a>r.x&&a<r.y&&h.y>r.z&&h.y<r.w)return 1.;}return 0.;}
vec3 bend(vec3 N,vec3 p,vec2 uv,vec2 k){vec3 a=dFdx(p),b=dFdy(p);vec2 s=dFdx(uv),t=dFdy(uv);vec3 bp=cross(b,N),ap=cross(N,a);vec3 T=bp*s.x+ap*t.x,B=bp*s.y+ap*t.y;float d=max(dot(T,T),dot(B,B));float c=d==0.?0.:inversesqrt(d);return normalize(T*(k.x*c)+B*(k.y*c)+N);}`;
const WARM = 'vec3(1.0,.60,.29)', FIRE = 'vec3(1.0,.40,.11)';
export const ROOF_OCC = .625; // sky occlusion value that marks rafters and soffit: the roof always hides the sun from them
const CODE = {
  // aux: seed, end grain, height above ground, sky occlusion
  wood: /* glsl */`vec2 tu=vT/vec2(.6,2.4);vec4 tx=texture2D(tA,tu),tn=texture2D(tN,tu);float dist=length(vViewPosition);vec3 base=diffuseColor.rgb;
   float mac=fbm2(vWP.xz*.7+vWP.y*.9);if(vAux.y>.5){vec2 c=vT+(vec2(hash12(vec2(vAux.x)),hash12(vec2(vAux.x+2.)))-.5)*.10;float l=length(c)*(1.+.12*vnoise(c*40.));float rg=fract(l*210.);tx=vec4(vec3(.42,.36,.30)*(.7+.5*mix(rg,.5,smoothstep(3.,14.,dist)))*(.7+.6*vnoise(c*160.)),0.);float an=atan(c.y,c.x);tx.rgb*=1.-.55*smoothstep(.93,.99,vnoise(vec2(an*5.,vAux.x)))*step(.01,l);tn=vec4(.5);}
   diffuseColor.rgb=base*tx.rgb*2.05*(.78+.44*mac);
   float sun=smoothstep(.35,.75,mac)*.35;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.4,.45,.15)))*vec3(1.03,.98,.92),sun);
   float gn=vnoise3(vWP*vec3(5.,3.,5.)),dt=1.-smoothstep(.0,.55,vAux.z+.45*(gn-.35));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.036,.024)*(.6+.8*gn),dt*.75);
   vec3 wn=inverseTransformDirection(normalize(vNormal),viewMatrix);float ms=smoothstep(.62,.8,fbm3(vWP*3.1))*smoothstep(1.2,.1,vAux.z)*.7;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.085,.022)*(.6+.9*gn),ms);
   float wy=vWP.y+.10*(gn-.5),wet=smoothstep(.34,.06,wy);diffuseColor.rgb*=mix(1.,.42,wet);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.028,.042,.014),smoothstep(.16,-.05,wy)*.75);
   float sR=clamp(.74+.2*(1.-tx.r)-.42*wet,.2,1.),sM=0.;vec2 sN=(tn.xy*2.-1.)*1.25;`,
  // aux: 1 = single stone, seed, height above ground, sky occlusion
  stone: /* glsl */`float dist=length(vViewPosition);vec2 mt=vT;vec3 base=diffuseColor.rgb;float gn=vnoise3(vWP*4.3),mac=fbm3(vWP*.55);vec2 sN;float cav=.5;
   if(vAux.x<.5){vec2 tu=vT/3.2;vec2 gx=dFdx(tu),gy=dFdy(tu);
    if(dist<16.){vec3 N=normalize(vNormal),V=normalize(vViewPosition);vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition);vec2 s=dFdx(vT),t=dFdy(vT);vec3 bp=cross(b,N),ap=cross(N,a);vec3 T=bp*s.x+ap*t.x,B=bp*s.y+ap*t.y;float iv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));vec3 tv=vec3(dot(T*iv,V),dot(B*iv,V),max(dot(N,V),.25));
     float D=.058*(1.-smoothstep(9.,16.,dist));vec2 st=-tv.xy/tv.z*D/3.2/10.;float hh=1.,pv=1.,sm=textureGrad(tA,tu,gx,gy).a/.058;vec2 o=tu;for(int i=0;i<10;i++){if(sm>=hh)break;pv=hh-sm;hh-=.1;o+=st;sm=textureGrad(tA,o,gx,gy).a/.058;}float k=clamp((sm-hh)/max(sm-hh+pv,1e-3),0.,1.);tu=o-st*k*step(hh,.999);}
    vec4 tx=textureGrad(tA,tu,gx,gy),tn=textureGrad(tN,tu,gx,gy);sN=tn.xy*2.-1.;cav=tn.z;vec4 rk=texture2D(tB,vT*1.7);diffuseColor.rgb=base*tx.rgb*2.*mix(1.,rk.r*2.,.55);sN+=(texture2D(tBN,vT*1.7).xy*2.-1.)*.35;}
   else{vec2 tu=vT+vAux.y*3.7;vec4 rk=texture2D(tB,tu);sN=(texture2D(tBN,tu).xy*2.-1.)*1.1;diffuseColor.rgb=base*rk.rgb*2.1;}
   diffuseColor.rgb*=.66+.68*mac;vec3 wn=inverseTransformDirection(normalize(vNormal),viewMatrix);
   float up=clamp(wn.y,0.,1.),low=smoothstep(1.3,0.,vAux.z);float ms=smoothstep(.50,.66,fbm3(vWP*2.3+4.)+.17*up+.13*low-.05+(.5-cav)*.10*step(vAux.x,.5))*clamp(.15+up*.4+low*.8,0.,1.);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05,.058,.014),vec3(.16,.14,.035),gn),ms*.85);
   float dt=1.-smoothstep(0.,.5,vAux.z+.4*(gn-.4));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.036,.024)*(.6+.8*gn),dt*.6);
   float wet=smoothstep(.36,.05,vWP.y+.12*(gn-.5));diffuseColor.rgb*=mix(1.,.4,wet);float sR=mix(.93,.4,wet),sM=0.;`,
  // aux: slope position, -, -, sky occlusion
  shingle: /* glsl */`vec2 tu=vT/vec2(2.4,1.2);vec4 tx=texture2D(tA,tu),tn=texture2D(tN,tu);float mac=fbm2(vWP.xz*.45),gn=vnoise(vWP.xz*6.);diffuseColor.rgb*=tx.rgb*2.*(.66+.68*mac);float st=vnoise(vec2(vT.x*2.3,vT.y*.12));diffuseColor.rgb*=.78+.44*st;
   float ms=smoothstep(.55,.72,fbm2(vWP.xz*2.6+vWP.y)*.8+.2*vnoise(vWP.xz*11.)+.07*vAux.x)*.6;diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05,.052,.016),vec3(.12,.105,.035),gn),ms);
   float lit=smoothstep(.80,.86,vnoise(vWP.xz*19.+7.))*smoothstep(.5,.7,fbm2(vWP.xz*.8+9.));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.23,.05),lit*.8);float sR=.86,sM=0.;vec2 sN=(tn.xy*2.-1.)*1.2;`,
  // aux: roughness, metalness, emission, wood amount (-1 = lamp of a lived-in house only, -2 = follows the fire)
  misc: /* glsl */`float gn=vnoise3(vWP*23.),g2=fbm3(vWP*3.);vec2 tu=vT/vec2(.6,2.4);vec4 tx=texture2D(tA,tu);diffuseColor.rgb*=mix(vec3((.82+.24*gn)*(.8+.4*g2)),tx.rgb*2.,max(vAux.w,0.));float sR=clamp(vAux.x+.18*(gn-.5),.05,1.),sM=vAux.y;vec2 sN=(texture2D(tN,tu).xy*2.-1.)*max(vAux.w,0.);
   if(vAux.z>0.){float lv=vAux.w<-1.5?vLv.x:vAux.w<-.5?vLv.z:vGlow.y>.5?vLv.y:vLv.w;diffuseColor.rgb=mix(vAux.w<-1.5?vec3(.045,.041,.038)*(.6+.8*gn):vec3(.30,.27,.22),diffuseColor.rgb,min(1.,lv*3.));totalEmissiveRadiance+=vColor.rgb*vAux.z*(.10+uNight)*lv;}`,
};
const BATCH = '#ifdef USE_BATCHING\n#define BATCH_M batchingMatrix\n#else\n#define BATCH_M mat4(1.)\n#endif\n';
const matCache = new WeakMap();
// One texel row per room: house frame, then up to eight windows as (a0, a1, y0, y1), (axis, plane, 1, 0), then the light levels (fire, lamps, lamps of a lived-in house, porch).
function roomTable() {
  const W = 18, H = 40, d = new Float32Array(W * H * 4), t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  return { u: { value: t }, set(id, R, f) { const o = id * W * 4; d.fill(0, o, o + W * 4); d.set([f.x, f.y, f.z, f.yaw], o); R.wins.slice(0, 8).forEach((w, k) => d.set([w.a0, w.a1, w.y0, w.y1, w.ax === 'x' ? 1 : 0, w.c, 1, 0], o + 4 + k * 8)); d.fill(1, o + 68, o + 72); t.needsUpdate = true; },
    light(id, a) { d.set(a, id * W * 4 + 68); t.needsUpdate = true; } };
}
export function getMaterials(ctx) {
  if (matCache.has(ctx)) return matCache.get(ctx);
  const T = bakeAll(ctx.renderer, ctx.quality), M = {};
  const make = (name, t, t2, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...extra }); m.name = 'bld-' + name;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNight: ctx.uniforms.uNight, tA: t.c, tN: t.n, tB: t2.c, tBN: t2.n, tRooms: M.rooms.u, uTime: ctx.uniforms.uTime, uHor: ctx.uniforms.uHor, uZen: ctx.uniforms.uZen, uSunCol: ctx.uniforms.uSunCol });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BATCH}attribute vec4 aux;attribute vec4 glow;uniform sampler2D tRooms;varying vec4 vAux;varying vec4 vGlow;varying vec4 vLv;varying vec3 vWP;varying vec2 vT;`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux;vGlow=glow;vT=uv;{int h=int((glow.y>.5?glow.y:glow.w)+.05);vLv=h>0?texelFetch(tRooms,ivec2(17,h),0):vec4(1.);}vWP=(modelMatrix*BATCH_M*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <color_fragment>', '#include <color_fragment>\n' + CODE[name])
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=sR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=sM;')
        .replace('#include <normal_fragment_maps>', 'normal=bend(normal,-vViewPosition,vT,sN);')
        .replace('#include <lights_fragment_begin>', 'int room=int(vGlow.y+.5);\n' + THREE.ShaderChunk.lights_fragment_begin
          .replace('getDirectionalLightInfo( sunL, directLight );', `getDirectionalLightInfo( sunL, directLight );if(room>0)directLight.color*=roomSun(room,inverseTransformDirection(directLight.direction,viewMatrix));${name === 'wood' ? 'else if(abs(vAux.w-.625)<.004)directLight.color*=0.;' : ''}`)
          .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );directLight.color*=(room>0)==(pointLight.decay<2.0005)?1.:0.;'))
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\nfloat occ=${name === 'misc' ? '1.' : 'vAux.w'};vec3 skyL=mix(uHor,uZen,.3);
        if(room>0){reflectedLight.indirectDiffuse=vec3(0.);reflectedLight.indirectSpecular*=.10+.5*vGlow.w;float fl=.84+.16*sin(uTime*7.3+2.*sin(uTime*3.1+float(room)))*sin(uTime*11.7+float(room)*3.)+.10*(vnoise(vec2(uTime*5.,float(room)))-.5);
         totalEmissiveRadiance+=diffuseColor.rgb*((skyL*2.7+uSunCol*.09)*vGlow.w+(vGlow.x*vLv.y+(vGlow.y-float(room))*12.5*vLv.z)*${WARM}*(.16+.84*uNight)+vGlow.z*vLv.x*${FIRE}*(.45+.55*uNight)*fl);}
        else{reflectedLight.indirectDiffuse*=occ;reflectedLight.indirectSpecular*=occ;totalEmissiveRadiance+=diffuseColor.rgb*uNight*((vGlow.x*vLv.w+vGlow.z*(.55*vLv.y+.45*vLv.z))*${WARM}+vec3(.030,.036,.058)*occ);}`);
    };
    m.customProgramCacheKey = () => 'bld-' + name; return m;
  };
  M.rooms = roomTable(); M.wood = make('wood', T.wood, T.rock); M.stone = make('stone', T.stone, T.rock); M.shingle = make('shingle', T.shingle, T.rock); M.shingle.side = THREE.DoubleSide; M.shingle.shadowSide = THREE.BackSide; M.misc = make('misc', T.wood, T.rock);
  // Glass adds its reflection to what lies behind it (premultiplied blending). The sky map has no crater in it, so a dark treeline is cut into the reflection.
  M.glass = new THREE.MeshStandardMaterial({ name: 'bld-glass', color: 0x000000, roughness: 0.03, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  M.glass.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNight: ctx.uniforms.uNight, tRooms: M.rooms.u, uHor: ctx.uniforms.uHor, uZen: ctx.uniforms.uZen, uSunCol: ctx.uniforms.uSunCol });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BATCH}attribute vec4 aux;uniform sampler2D tRooms;varying vec3 vWP;varying vec4 vPn;`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*BATCH_M*vec4(position,1.)).xyz;vPn=vec4(uv,1.,1.);if(aux.x>.5)vPn.zw=texelFetch(tRooms,ivec2(17,int(aux.x+.5)),0).xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;varying vec4 vPn;uniform float uNight;uniform vec3 uHor,uZen,uSunCol;${GLSL_NOISE}`)
      .replace('#include <normal_fragment_maps>', 'vec2 wq=vWP.xz*1.3+vWP.y*vec2(.9,.4);normal=normalize(normal+.006*(vec3(vnoise(wq),vnoise(wq+7.),vnoise(wq+13.))-.5));')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      {vec3 R=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);float az=atan(R.x,R.z);float sk=.17+.05*vnoise(vec2(az*7.,1.))+.05*vnoise(vec2(az*31.,2.))*vnoise(vec2(az*90.,4.));float k=smoothstep(sk+.01,sk-.01,R.y)*smoothstep(-.35,-.02,R.y);radiance*=mix(vec3(1.),vec3(.26,.17,.10)*(.6+.9*vnoise(vec2(az*24.,R.y*30.))),k);}`)
      .replace('#include <opaque_fragment>', `float fz=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),5.);outgoingLight=reflectedLight.directSpecular+reflectedLight.indirectSpecular*2.;diffuseColor.a=clamp(.16+.84*fz,0.,1.);\nif(!gl_FrontFacing){outgoingLight=reflectedLight.directSpecular*.2+${WARM}*uNight*(.010+.09*fz)*vPn.w;diffuseColor.a=.05+.35*fz;}
      float cold=1.-smoothstep(.02,.45,vPn.z);if(cold>.01){vec2 fq=vec2(vWP.x+vWP.z,vWP.y);vec2 ed=min(vPn.xy,1.-vPn.xy);float e=min(ed.x*1.3,ed.y);float n=fbm2(fq*5.),cr=1.-abs(2.*fbm2(fq*vec2(23.,17.)+n*5.)-1.);float fr=smoothstep(.30,.0,e+(n-.5)*.42)*(.35+.65*smoothstep(.55,.95,cr))+.10*smoothstep(.62,.95,cr);fr=clamp(fr*cold,0.,1.)*.62;
       outgoingLight+=(uHor*.42+uZen*.38+uSunCol*.05+vec3(.004,.005,.008))*vec3(.92,.97,1.05)*fr;diffuseColor.a=clamp(diffuseColor.a+fr*.8,0.,1.);}
#include <opaque_fragment>`);
  };
  M.fire = new THREE.ShaderMaterial({ name: 'bld-fire', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: ctx.uniforms.uTime, uNight: ctx.uniforms.uNight, tRooms: M.rooms.u }, vertexShader: 'attribute vec4 aux;attribute vec4 glow;uniform sampler2D tRooms;varying vec2 vT;varying float vS,vK;void main(){vT=uv;vS=aux.x;int h=int(glow.y+.05);vK=h>0?texelFetch(tRooms,ivec2(17,h),0).x:1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vT;varying float vS,vK;uniform float uTime,uNight;${GLSL_NOISE}
    void main(){if(vK<.01)discard;vec2 p=vT;p.y/=mix(.32,1.,vK);if(p.y>1.)discard;float t=uTime*1.5+vS*7.;p.x+=(vnoise(vec2(p.x*3.+vS*5.,p.y*2.4-t))-.5)*.42*p.y;float n=fbm2(vec2(p.x*5.+vS*11.,p.y*2.6-t*1.5));float w=1.-smoothstep(.0,.46,abs(p.x-.5)*(1.+p.y*1.1));float tongue=vnoise(vec2(p.x*6.+vS*3.,t*.9));
     float f=smoothstep(.05,.62,w*(1.12-p.y*(1.05+.7*(1.-tongue)))+(n-.5)*.75-.12)*smoothstep(0.,.05,p.y)*smoothstep(1.,.8,p.y);vec3 c=mix(vec3(1.,.13,.012),vec3(1.,.55,.12),smoothstep(.25,.95,f));c=mix(c,vec3(1.,.83,.45),smoothstep(.8,1.,f)*(1.-p.y));gl_FragColor=vec4(c*f*f*(1.9+.3*uNight)*smoothstep(0.,.3,vK),1.);}` });
  M.glass.customProgramCacheKey = () => 'bld-glass';
  matCache.set(ctx, M); return M;
}

// ---------- geometry builder ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mad = (o, a, s, b, t) => [o[0] + a[0] * s + b[0] * t, o[1] + a[1] * s + b[1] * t, o[2] + a[2] * s + b[2] * t];
export const COL = { honey: [.42, .245, .115], amber: [.47, .285, .135], brown: [.235, .142, .080], dark: [.115, .070, .042], grey: [.225, .185, .148], deck: [.27, .195, .13], stone: [.25, .225, .20], basalt: [.13, .12, .115], shingle: [.27, .235, .20], slate: [.17, .165, .17], iron: [.035, .033, .032], rope: [.36, .27, .16], lamp: [1, .60, .27] };
export class Kit {
  constructor(seed, detail = 1) { this.r = rng(seed); this.detail = detail; this.ch = {}; this.cols = []; this.lamps = []; this.seats = []; this.occ = 1; this.ins = 0; this.home = 0; this.pane = 0; this.frame(0, 0, 0, 0); } // home = room whose light levels the outside follows, pane = room behind a glass pane
  // Local frame: position + yaw. `ground` = local height that counts as soil for dirt and moss.
  frame(x, y, z, yaw, ground = 0) { this.ox = x; this.oy = y; this.oz = z; this.yaw = yaw; this.cy = Math.cos(yaw); this.sy = Math.sin(yaw); this.ground = ground; return this; }
  world(x, y, z) { return [this.ox + this.cy * x + this.sy * z, this.oy + y, this.oz - this.sy * x + this.cy * z]; }
  chan(n) { return (this.ch[n] ??= { p: [], n: [], uv: [], c: [], a: [], g: [], i: [] }); }
  v(n, p, nr, u, v, c, a0 = 0, a1 = 0, a2, a3) {
    const h = this.chan(n), { cy, sy } = this; h.p.push(this.ox + cy * p[0] + sy * p[2], this.oy + p[1], this.oz - sy * p[0] + cy * p[2]); h.n.push(cy * nr[0] + sy * nr[2], nr[1], -sy * nr[0] + cy * nr[2]);
    h.uv.push(u, v); h.c.push(c[0], c[1], c[2]); h.a.push(n === 'glass' ? this.pane : a0, a1, a2 ?? p[1] - this.ground, a3 ?? this.occ); h.g.push(0, this.ins, 0, 0); return h.p.length / 3 - 1;
  }
  tone(c, k = .22) { const f = 1 + (this.r() - .5) * 2 * k, w = (this.r() - .5) * k * .35; return [c[0] * f * (1 + w), c[1] * f, c[2] * f * (1 - w)]; }
  // round: how far the light at the rim turns outwards, so that one flat face is lit like a rounded stone.
  poly(n, pts, uvs, c, a = [], round = 0) { const nr = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))), h = this.chan(n), keep = this.ins; if (this.autoIn && !keep) { const q = [0, 1, 2].map((e) => pts.reduce((s, p) => s + p[e], 0) / pts.length + nr[e] * .03); this.ins = this.autoIn(q, nr); } const mid = round && [0, 1, 2].map((e) => pts.reduce((s, p) => s + p[e], 0) / pts.length), k = pts.map((p, i) => this.v(n, p, round ? norm(mad([0, 0, 0], nr, 1 - round, norm(sub(p, mid)), round)) : nr, uvs[i][0], uvs[i][1], c, ...a)); this.ins = keep; for (let i = 2; i < k.length; i++) h.i.push(k[0], k[i - 1], k[i]); }
  // Prism between two points: w across, h along `up`; the grain follows the member.
  beam(p0, p1, w, h, o = {}) {
    const n = o.ch || 'wood', r = this.r, d = sub(p1, p0), L = Math.hypot(...d), t = norm(d); let up = o.up || [0, 1, 0]; if (Math.abs(t[0] * up[0] + t[1] * up[1] + t[2] * up[2]) > .985) up = [0, 0, 1];
    const rt = norm(cross(t, up)), u2 = cross(rt, t), c = o.raw ? o.color : this.tone(o.color || COL.honey, o.vary ?? .2), cf = this.detail < .6 ? 0 : (o.chamfer ?? 0), a = w / 2, b = h / 2;
    const S = cf ? [[-a + cf, -b], [a - cf, -b], [a, -b + cf], [a, b - cf], [a - cf, b], [-a + cf, b], [-a, b - cf], [-a, -b + cf]] : [[-a, -b], [a, -b], [a, b], [-a, b]];
    const ou = r() * 9, ov = r() * 9, sd = Math.floor(r() * 97), wood = n === 'wood', ax = wood ? [sd, 0] : o.aux || [0, 0, 0, 0], ae = wood ? [sd, 1] : ax, j = o.warp || 0, A = [], B = [];
    for (const s of S) { const q = j ? 1 + (r() - .5) * j : 1; A.push(mad(p0, rt, s[0] * q, u2, s[1] * q)); B.push(mad(p1, rt, s[0] * q, u2, s[1] * q)); }
    let per = 0; for (let i = 0; i < S.length; i++) { const k = (i + 1) % S.length, e = Math.hypot(S[k][0] - S[i][0], S[k][1] - S[i][1]); const sg = o.seg || 1, M = (X, Y, t) => [X[0] + (Y[0] - X[0]) * t, X[1] + (Y[1] - X[1]) * t, X[2] + (Y[2] - X[2]) * t]; for (let q = 0; q < sg; q++) { const t0 = q / sg, t1 = (q + 1) / sg; this.poly(n, [M(A[i], B[i], t1), M(A[k], B[k], t1), M(A[k], B[k], t0), M(A[i], B[i], t0)], [[ou + per, ov + L * t1], [ou + per + e, ov + L * t1], [ou + per + e, ov + L * t0], [ou + per, ov + L * t0]], c, ax); } per += e; }
    if (o.caps !== false) { this.poly(n, A, S, c, ae); this.poly(n, [...B].reverse(), [...S].reverse(), c, ae); }
  }
  // Axis-aligned box in the misc channel (furniture, metal): rough, metal, emit, wood
  mb(x, y, z, sx, sy, sz, color, aux = [.8, 0, 0, 0], vary = .08) { const l = sx >= sz; this.beam(l ? [x - sx / 2, y, z] : [x, y, z + sz / 2], l ? [x + sx / 2, y, z] : [x, y, z - sz / 2], l ? sz : sx, sy, { ch: 'misc', color, aux, vary }); }
  log(p0, p1, r0, r1 = r0, seg = 9, o = {}) {
    const n = o.ch || 'wood', r = this.r, d = sub(p1, p0), L = Math.hypot(...d), t = norm(d), up = Math.abs(t[1]) > .9 ? [0, 0, 1] : [0, 1, 0], rt = norm(cross(t, up)), u2 = cross(rt, t), c = this.tone(o.color || COL.honey, o.vary ?? .2), wood = n === 'wood', sd = Math.floor(r() * 97), ax = wood ? [sd, 0] : o.aux || [0, 0, 0, 0], ae = wood ? [sd, 1] : ax, h = this.chan(n), ou = r() * 9, ov = r() * 9, irr = o.irr ?? .06, k0 = [], k1 = [], R = Array.from({ length: seg }, () => 1 + (r() - .5) * 2 * irr);
    for (let i = 0; i <= seg; i++) { const q = -i / seg * Math.PI * 2, cs = Math.cos(q), sn = Math.sin(q), f = R[i % seg], nr = norm(mad([0, 0, 0], rt, cs, u2, sn)), u = ou + i / seg * 6.283 * r0; k0.push(this.v(n, mad(p0, rt, cs * r0 * f, u2, sn * r0 * f), nr, u, ov, c, ...ax)); k1.push(this.v(n, mad(p1, rt, cs * r1 * f, u2, sn * r1 * f), nr, u, ov + L, c, ...ax)); }
    for (let i = 0; i < seg; i++) h.i.push(k0[i], k0[i + 1], k1[i + 1], k0[i], k1[i + 1], k1[i]);
    if (o.caps !== false) for (const [P, rad, s] of [[p0, r0, 1], [p1, r1, -1]]) { const pts = [], uv = []; for (let i = 0; i < seg; i++) { const q = i / seg * Math.PI * 2 * s, f = R[((s > 0 ? -i : i) + seg) % seg] * rad; pts.push(mad(P, rt, Math.cos(q) * f, u2, Math.sin(q) * f)); uv.push([Math.cos(q) * rad, Math.sin(q) * rad]); } this.poly(n, pts, uv, c, ae); }
  }
  // Chamfered, slightly crooked stone block.
  stone(x, y, z, sx, sy, sz, yaw = 0, o = {}) {
    const r = this.r, c = this.tone(o.color || COL.stone, o.vary ?? .28), b = Math.min(sx, sy, sz) * (o.round ?? .16), j = (o.jit ?? .07) * Math.min(sx, sy, sz), cs = Math.cos(yaw), sn = Math.sin(yaw), h = this.chan('stone'), sd = r(), K = [];
    for (let i = 0; i < 8; i++) { const s = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1], q = [s[0] * sx / 2 + (r() - .5) * 2 * j, s[1] * sy / 2 + (r() - .5) * (o.flat ? .3 : 2) * j, s[2] * sz / 2 + (r() - .5) * 2 * j], k = [];
      for (let a = 0; a < 3; a++) { const p = q.map((v, m) => (m === a ? v : v - s[m] * b)), nr = [0, 0, 0]; nr[a] = s[a]; const nn = norm([nr[0] + s[0] * .1, nr[1] + s[1] * .1, nr[2] + s[2] * .1]); const u = a === 0 ? p[2] : p[0], v = a === 1 ? p[2] : p[1];
        k.push(this.v('stone', [x + cs * p[0] + sn * p[2], y + p[1], z - sn * p[0] + cs * p[2]], [cs * nn[0] + sn * nn[2], nn[1], -sn * nn[0] + cs * nn[2]], u, v, c, 1, sd)); } K.push(k); }
    const Q = (a, b, c, d, f) => (f ? h.i.push(a, b, c, a, c, d) : h.i.push(a, c, b, a, d, c));
    for (let a = 0; a < 3; a++) { const u = 1 << ((a + 1) % 3), w = 1 << ((a + 2) % 3), e = 1 << a; for (const s of [0, 1]) { const m = s ? e : 0; Q(K[m][a], K[m | u][a], K[m | u | w][a], K[m | w][a], s); }
      const A1 = (a + 1) % 3, A2 = (a + 2) % 3; for (const su of [0, 1]) for (const sw of [0, 1]) { const m = (su ? u : 0) | (sw ? w : 0); Q(K[m][A1], K[m | e][A1], K[m | e][A2], K[m][A2], su !== sw ? 1 : 0); } }
    for (let i = 0; i < 8; i++) { const s = ((i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1)) & 1; s ? h.i.push(K[i][0], K[i][1], K[i][2]) : h.i.push(K[i][0], K[i][2], K[i][1]); }
  }
  // Subdivided rectangle O + u*U + v*V (normal = U x V), so baked lamp light has vertices to live on.
  grid(n, O, U, V, lu, lv, step, c, a = [], uv0 = [0, 0]) {
    const nu = Math.max(1, Math.round(lu / step)), nv = Math.max(1, Math.round(lv / step)), nr = norm(cross(U, V)), h = this.chan(n), k = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = i / nu * lu, t = j / nv * lv; k.push(this.v(n, mad(O, U, s, V, t), nr, uv0[0] + s, uv0[1] + t, c, ...a)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; h.i.push(k[q], k[q + 1], k[q + nu + 2], k[q], k[q + nu + 2], k[q + nu + 1]); }
  }
  // Rounded cushion-like body in the misc channel.
  soft(x, y, z, sx, sy, sz, color, o = {}) {
    const h = this.chan('misc'), nu = o.nu || 10, nv = o.nv || 5, e = o.e ?? .45, c = this.tone(color, o.vary ?? .08), cs = Math.cos(o.yaw || 0), sn = Math.sin(o.yaw || 0), tl = o.tilt || 0, ct = Math.cos(tl), st = Math.sin(tl), k = [], pw = (v, q) => Math.sign(v) * Math.abs(v) ** q, ph = this.r() * 9;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu * Math.PI * 2, b = (j / nv - .5) * Math.PI, cb = pw(Math.cos(b), e), w = 1 + .025 * Math.sin(a * 5 + ph + j), p = [pw(Math.cos(a), e) * cb * sx / 2 * w, pw(Math.sin(b), o.ev ?? e) * sy / 2, pw(Math.sin(a), e) * cb * sz / 2 * w], n = norm([pw(Math.cos(a), 2 - e) * pw(Math.cos(b), 2 - e) / sx, pw(Math.sin(b), 2 - e) / sy, pw(Math.sin(a), 2 - e) * pw(Math.cos(b), 2 - e) / sz]); const R = (q) => { const y1 = q[1] * ct - q[2] * st, z1 = q[1] * st + q[2] * ct; return [cs * q[0] + sn * z1, y1, -sn * q[0] + cs * z1]; }, P = R(p), N = R(n); k.push(this.v('misc', [x + P[0], y + P[1], z + P[2]], N, i / nu, j / nv, c, ...(o.aux || [.95, 0, 0, 0]))); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; h.i.push(k[q], k[q + nu + 1], k[q + nu + 2], k[q], k[q + nu + 2], k[q + 1]); }
  }
  // Turned body: profile = [[radius, height], ...] from bottom to top.
  lathe(x, y, z, prof, color, o = {}) {
    const h = this.chan('misc'), n = o.seg || 10, c = this.tone(color, o.vary ?? .1), aux = o.aux || [.4, 0, 0, 0], k = [];
    prof.forEach(([r, hy], j) => { const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2, cc = o.band ? o.band(i, j, c) : c; k.push(this.v('misc', [x + Math.cos(t) * r, y + hy, z + Math.sin(t) * r], [Math.cos(t) * dy / l, -dr / l, Math.sin(t) * dy / l], i / n * 6.28 * r, hy, cc, ...aux)); } });
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const q = j * (n + 1) + i; h.i.push(k[q], k[q + n + 1], k[q + n + 2], k[q], k[q + n + 2], k[q + 1]); }
  }
  seat(x, y, z, yaw, kind = 'bench') { const w = this.world(x, y, z); this.seats.push({ x: w[0], y: w[1], z: w[2], yaw: this.yaw + yaw, kind }); }
  box(x, y, z, hx, hy, hz, yaw = 0) { const w = this.world(x, y, z); this.cols.push({ kind: 'obb', x: w[0], y: w[1], z: w[2], hx, hy, hz, yaw: this.yaw + yaw }); }
  post(x, z, r, y0, y1) { const w = this.world(x, 0, z); this.cols.push({ kind: 'cyl', x: w[0], z: w[2], r, y0: this.oy + y0, y1: this.oy + y1 }); }
  // inside: lights room vertices only. real: may be picked for one of the six point lights.
  lamp(x, y, z, I, o = {}) { const w = this.world(x, y, z); this.lamps.push({ x: w[0], y: w[1], z: w[2], I, inside: 0, real: !o.inside, ...o }); }
  lantern(x, y, z, s = 1, I = 1, o) { // small iron lantern, centre at y
    const fe = [.55, .7, 0, 0], w = .16 * s, h = .24 * s; this.mb(x, y, z, w * .72, h * .8, w * .72, COL.lamp, [.3, 0, o?.inside ? 2.3 : 6, o?.extra ? -1 : 0], 0); this.mb(x, y - h / 2, z, w, .02 * s, w, COL.iron, fe); this.mb(x, y + h / 2, z, w * 1.25, .025 * s, w * 1.25, COL.iron, fe); this.mb(x, y + h / 2 + .035 * s, z, w * .7, .04 * s, w * .7, COL.iron, fe);
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.beam([x + i * w * .42, y - h / 2, z + j * w * .42], [x + i * w * .42, y + h / 2, z + j * w * .42], .014 * s, .014 * s, { ch: 'misc', color: COL.iron, aux: fe, caps: false }); this.lamp(x, y, z, I, o);
  }
  rope(a, b, sag, rad = .018) { const n = 12, P = (i) => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }; for (let i = 0; i < n; i++) this.log(P(i), P(i + 1), rad, rad, 5, { ch: 'misc', color: COL.rope, aux: [.95, 0, 0, 0], caps: false, vary: .15, irr: 0 }); }
  // Merge into one mesh per material, after baking the lamps into the vertices.
  build(ctx, name, rooms = null) {
    const M = getMaterials(ctx), g = new THREE.Group(); g.name = name;
    for (const [n, h] of Object.entries(this.ch)) { if (!h.i.length) continue; const N = h.p.length / 3;
      if (n !== 'glass' && n !== 'fire') for (let i = 0; i < N; i++) { const id = h.g[i * 4 + 1]; if (id && rooms?.[id]) { bakeRoom(h, i, rooms[id], this.lamps, id); continue; } let s = 0, sp = 0; const X = h.p[i * 3], Y = h.p[i * 3 + 1], Z = h.p[i * 3 + 2]; for (const l of this.lamps) { if (l.inside) continue; const x = l.x - X, y = l.y - Y, z = l.z - Z, d2 = x * x + y * y + z * z; if (d2 > 90) continue; const k = (h.n[i * 3] * x + h.n[i * 3 + 1] * y + h.n[i * 3 + 2] * z) / Math.sqrt(d2 + 1e-4); const q = l.I * Math.max(0, k * .8 + .2) / (d2 + .3) * (1 - d2 / 90); if (l.spill) sp += q; else s += q; } const k = 5 / Math.max(5, s + sp); h.g[i * 4] = s * k; h.g[i * 4 + 2] = sp * k; h.g[i * 4 + 3] = this.home; }
      const G = new THREE.BufferGeometry(), at = (k, a, s) => G.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); at('position', h.p, 3); at('normal', h.n, 3);
      at('uv', h.uv, 2); at('aux', h.a, 4); if (n !== 'glass') { at('color', h.c, 3); at('glow', h.g, 4); } G.setIndex(N > 65535 ? new THREE.Uint32BufferAttribute(h.i, 1) : new THREE.Uint16BufferAttribute(h.i, 1)); G.computeBoundingSphere();
      const m = new THREE.Mesh(G, M[n]); m.name = `${name}-${n}`; m.castShadow = m.receiveShadow = n !== 'glass' && n !== 'fire'; if (n === 'glass') m.renderOrder = 2; if (n === 'fire') m.renderOrder = 1; g.add(m); }
    this.ch = {}; return g;
  }
}
// Light of one room vertex: window daylight with furniture occlusion, warm lamps, fire, and darkening towards walls and corners.
function bakeRoom(h, i, R, lamps, id) {
  const nx = h.n[i * 3], ny = h.n[i * 3 + 1], nz = h.n[i * 3 + 2], X = h.p[i * 3] + nx * .035, Y = h.p[i * 3 + 1] + ny * .035, Z = h.p[i * 3 + 2] + nz * .035, S = (R.samples ??= sampleWindows(R));
  const seen = (x, y, z) => { for (const b of R.occ) { let t0 = .01, t1 = .985; for (let a = 0; a < 3; a++) { const o = a === 0 ? X : a === 1 ? Y : Z, d = (a === 0 ? x : a === 1 ? y : z) - o, lo = b[a], hi = b[a + 3]; if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { t1 = -1; break; } continue; } let u = (lo - o) / d, v = (hi - o) / d; if (u > v) { const q = u; u = v; v = q; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 >= t1) break; } if (t0 < t1) return b[6] ?? 0; } return 1; };
  let ao = 1; const wall = (d, k) => { if (Math.abs(k) < .7) ao *= 1 - .42 * Math.exp(-Math.max(0, d) / .28); }; wall(X - R.x0, nx); wall(R.x1 - X, nx); wall(Z - R.zf, nz); wall(R.zb - Z, nz); wall(Y - R.y, ny); wall((R.top ? R.top(X) : R.y + 2.5) - Y, ny * .75);
  let day = 0; for (const s of S) { const x = s.x - X, y = s.y - Y, z = s.z - Z, d2 = x * x + y * y + z * z + .05, d = Math.sqrt(d2), cn = (nx * x + ny * y + nz * z) / d, cw = Math.max(0, s.ax ? s.dir * x : s.dir * z) / d; if (cw <= 0 || cn < -.25) continue; const f = Math.max(0, cn * .85 + .15) * cw * s.A / (Math.PI * d2 + s.A); if (f < .0012) { day += f; continue; } day += f * seen(s.x, s.y, s.z); }
  let warm = 0, fire = 0, extra = 0; for (const l of lamps) { if (l.inside !== id) continue; const x = l.x - X, y = l.y - Y, z = l.z - Z, d2 = x * x + y * y + z * z, k = Math.max(0, (nx * x + ny * y + nz * z) / Math.sqrt(d2 + 1e-4) * .8 + .2) * l.I / (d2 + .35); if (k < .004) continue; const q = k * (.25 + .75 * seen(l.x, l.y, l.z)); if (l.fire) fire += q; else if (l.extra) extra += q; else warm += q; }
  const wk = (.35 + .65 * ao) * 5 / Math.max(5, (warm + extra + .05) * (.35 + .65 * ao)); h.g[i * 4] = (warm + .05) * wk; h.g[i * 4 + 1] = id + extra * wk * .08; // the lamps of a lived-in house ride on the fraction of the room id
  h.g[i * 4 + 2] = Math.min(6, fire * (.4 + .6 * ao)); h.g[i * 4 + 3] = (Math.min(1, day * .92) + .055) * ao;
}
function sampleWindows(R) { const out = []; for (const w of R.wins) { if (w.noBake) continue; const L = w.a1 - w.a0, H = Math.min(w.y1, w.bake ?? w.y1) - w.y0, n = Math.max(1, Math.round(L / 1.3)), m = H > 1.6 ? 2 : 1; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = w.a0 + L * (i + .5) / n, y = w.y0 + H * (j + .5) / m, x = w.ax === 'x'; out.push({ x: x ? w.c : a, y, z: x ? a : w.c, ax: x, dir: x ? Math.sign(w.c - (R.x0 + R.x1) / 2) : Math.sign(w.c - (R.zf + R.zb) / 2), A: L * H / (n * m) * .8 }); } } return out; }
// Rectangle minus openings -> smaller rectangles.
export function minus(u0, u1, y0, y1, ops) {
  const xs = [u0, u1]; for (const o of ops) xs.push(clamp(o.u0, u0, u1), clamp(o.u1, u0, u1)); xs.sort((a, b) => a - b); const out = [];
  for (let i = 1; i < xs.length; i++) { const a = xs[i - 1], b = xs[i]; if (b - a < .01) continue; const m = (a + b) / 2; let y = y0; for (const o of ops.filter((o) => o.u0 < m && o.u1 > m).sort((p, q) => p.y0 - q.y0)) { if (o.y0 > y + .01) out.push([a, b, y, Math.min(o.y0, y1)]); y = Math.max(y, o.y1); } if (y < y1 - .01) out.push([a, b, y, y1]); } return out;
}
// Six real point lights. They serve the lamps of the room the player stands in first, then the closest outdoor lamps. A light fades out before it moves on.
export function lampLights(ctx, lamps, count = 6, roomAt = () => 0, gain = () => 1) {
  const g = new THREE.Group(), S = Array.from({ length: Math.min(count, lamps.length) }, () => { const l = new THREE.PointLight(0xffab66, 0, 16, 2); g.add(l); return { l, lamp: null, w: 0 }; }), warm = new THREE.Color(0xffab66), fire = new THREE.Color(0xff7a30), others = new Map(); let E = lamps.map((l) => ({ l, d: 0 })), init = false; const gather = () => { E = [...lamps, ...[...others.values()].flat()].map((l) => ({ l, d: 0 })); };
  // addLamps, removeLamps: of an area that comes and goes; the lights stay the same ones
  return { object: g, addLamps(owner, list) { others.set(owner, list); gather(); }, removeLamps(owner) { others.delete(owner); gather(); }, update(env, dt = 0) {
    const n = ctx.uniforms.uNight.value, p = env?.player?.pos && !ctx.freeCam ? env.player.pos : ctx.camera.position, cam = ctx.camera.position, room = roomAt(cam.x, cam.z, cam.y) || roomAt(p.x, p.z, p.y + 1); const O = env?.others || [], more = O.map((q) => ({ q, room: roomAt(q.x, q.y > -1e3 ? q.z : 0, q.y + 1) })), any = room || more.some((m) => m.room); if (n <= .001 && !any) { for (const s of S) s.l.intensity = 0; init = false; return; }
    for (const e of E) e.d = gain(e.l) < .02 ? 1e6 : e.l.inside ? (e.l.inside === room ? -100 : 1e6) + Math.hypot(e.l.x - p.x, e.l.y - p.y, e.l.z - p.z) : Math.hypot(e.l.x - p.x, e.l.y - p.y, e.l.z - p.z); for (const m of more) for (const e of E) { if (gain(e.l) < .02) continue; const d = Math.hypot(e.l.x - m.q.x, e.l.y - m.q.y, e.l.z - m.q.z); e.d = Math.min(e.d, e.l.inside ? (e.l.inside === m.room ? d - 100 : 1e6) : d); } E.sort((a, b) => a.d - b.d); const want = new Set(); for (const e of E) { if (want.size >= S.length || e.d > 9e5) break; want.add(e.l); }
    const k = !init || dt <= 0 ? 1 : 1 - Math.exp(-5 * dt); init = true; for (const s of S) if (want.has(s.lamp)) want.delete(s.lamp), (s.t = 1); else s.t = 0;
    for (const s of S) { if (!s.t && (s.w < .03 || k === 1) && want.size) { s.lamp = want.values().next().value; want.delete(s.lamp); s.t = 1; s.w = 0; const a = s.lamp; s.l.position.set(a.x, a.y, a.z); s.l.color.copy(a.fire ? fire : warm); s.l.decay = a.inside ? 2 : 2.001; s.l.distance = a.inside ? 9 : 16; }
      s.w += (s.t - s.w) * k; const a = s.lamp; if (!a) { s.l.intensity = 0; continue; } const T = ctx.uniforms.uTime.value, fl = a.fire ? .85 + .15 * Math.sin(T * 7.3 + 2 * Math.sin(T * 3.1)) * Math.sin(T * 11.7) : 1; s.l.intensity = a.I * s.w * fl * gain(a) * (a.inside ? (a.fire ? .5 + 1.2 * n : 1.5 * n) : 10 * n); }
  } };
}
