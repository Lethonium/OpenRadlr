// One material for the whole dressed body. The bind-pose position drives every pattern, so nothing swims while the body moves.
import * as THREE from '../../lib/three.module.min.js';
import { rng, GLSL_NOISE } from '../core/noise.js';
import { BAFFLE } from './character-body.js';
let tex;
// Tileable height data: R woven cloth, G soft fbm, B ridged creases, A knit loops.
export function clothTexture() {
  if (tex) return tex; const n = 512, d = new Uint8Array(n * n * 4), r = rng(4217), G = [];
  for (let o = 0; o < 6; o++) { const c = 4 << o; G.push([c, Float32Array.from({ length: c * c }, r)]); }
  const vn = (o, x, y) => { const [c, g] = G[o], X = x * c, Y = y * c, i = Math.floor(X), j = Math.floor(Y); let a = X - i, b = Y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (p, s) => g[(p % c) + (s % c) * c]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, k = (x + y * n) * 4; let f = 0, rd = 0, a = 0.5; for (let o = 0; o < 6; o++) { const q = vn(o, u, v); f += a * q; rd += a * (1 - Math.abs(2 * q - 1)) ** 2; a *= 0.5; }
    const wx = x % 8, wy = y % 8, up = ((x >> 3) + (y >> 3)) & 1; const wv = up ? Math.sin((wx + 0.5) / 8 * Math.PI) : Math.sin((wy + 0.5) / 8 * Math.PI);
    const kx = (u * 16) % 1, ky = v * 20 + Math.abs(kx - 0.5) * 1.3, l = Math.abs(((ky % 1) + 1) % 1 - 0.5) * 2, leg = Math.sin(Math.PI * ((kx * 2) % 1)); const kn = Math.pow(leg, 0.6) * (0.45 + 0.55 * Math.sqrt(1 - l * l * 0.9)); // V-shaped stitches
    d[k] = 255 * wv * (0.8 + 0.2 * vn(5, u, v)); d[k + 1] = 255 * f; d[k + 2] = 255 * Math.min(rd, 1); d[k + 3] = 255 * kn;
  }
  tex = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true; return tex;
}
export const TOOLS = /* glsl */`vec3 bumpN(vec3 sp,vec3 n,vec2 dh,float fd){vec3 sx=dFdx(sp),sy=dFdy(sp),r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1)*fd;vec3 g=sign(det)*(dh.x*r1+dh.y*r2);return normalize(abs(det)*n-g+1e-12);}
vec4 tri(vec3 p,vec3 w){return texture2D(tCloth,p.zy)*w.x+texture2D(tCloth,p.xz)*w.y+texture2D(tCloth,p.xy)*w.z;}
float ln(float d,float w){return smoothstep(w,w*.35,abs(d));}
float sleeve(vec3 p){float ax=abs(p.x);return smoothstep(.0,.02,(ax-.175)*.643-(p.y-1.43)*.766-.02)*step(.19,ax);}
vec3 handQ(vec3 p){float x=abs(p.x)-.175,y=p.y-1.43;return vec3(x*.64279-y*.76604-.54,-x*.76604-y*.64279,.012-p.z);}
float zipX(vec3 p){return p.x+.0015*sin(p.y*60.);}
`;
const COMMON = /* glsl */`
varying vec3 vB,vBN,vPt;uniform sampler2D tCloth;uniform vec3 uJacket,uHat,uPack,uTrouser,uBoot,uGlove,uSkin,uHair;uniform float uWet,uFP;${GLSL_NOISE}
${TOOLS}// height in metres
float partH(int id,vec3 p,float v,vec3 w){
 if(id==0){float q=pow(abs(sin(3.14159265*v/${BAFFLE.toFixed(4)})),.42);float s=1.-q;vec4 t=tri(p*vec3(3.4,1.5,3.4),w),m=tri(p*24.,w);float body=1.-sleeve(p);
   float h=q*.0082+(t.b-.45)*.0042*(.35+.65*s)+(t.g-.5)*.003+m.r*.00007;float fr=body*step(p.z,-.02);h-=fr*ln(zipX(p),.007)*.004;h+=fr*ln(zipX(p),.0032)*(.0022+.0007*step(.5,fract(p.y*260.)));
   float pk=body*step(p.z,.02)*ln(abs(p.x)-.112-(p.y-1.03)*-.30,.0035)*step(abs(p.y-1.03),.062);return h-pk*.0022;}
 if(id==1){vec4 t=tri(p*vec3(4.,2.6,4.),w),m=tri(p*24.,w);float h=(t.b-.45)*.0040+(t.g-.5)*.003+m.r*.00007;float c=step(p.z,-.02);h-=c*ln(zipX(p),.007)*.003;h+=c*ln(zipX(p),.0032)*.002;return h-ln(p.y-1.505-p.z*.1,.0028)*c*.0014;}
 if(id==2){vec4 t=tri(p*vec3(2.2,3.2,2.2),w),m=tri(p*17.,w);float x=abs(p.x)-.102,h=(t.b-.45)*.0055+(t.g-.5)*.004+m.r*.00013;h-=ln(p.z-.004,.0022)*step(.03,x)*.0016;h+=ln(p.z-.011,.004)*step(.03,x)*.0007;
   h-=step(p.z,0.)*(ln(p.y-.585-x*x*3.,.0022)+ln(p.y-.415+x*x*3.,.0022))*.0014;h-=step(.045,x)*ln(p.y-.712,.002)*step(abs(p.z),.06)*.0022;return h;}
 if(id==3){vec4 t=tri(p*9.,w);float up=smoothstep(.030,.036,p.y),h=(t.g-.5)*.0014+(tri(p*30.,w).b)*.00022;float x=abs(p.x)-.104;h-=up*ln(p.y-.066-.25*max(-p.z-.05,0.)*0.,.0022)*.0012;
   float fr=smoothstep(.030,.026,abs(x))*step(p.z,.0)*step(.075,p.y);float r=fract((p.y-p.z*.55)*38.+abs(x)*8.);h+=fr*smoothstep(.5,.2,abs(r-.5))*.0030;h-=up*ln(p.z-.045+.2*p.y,.002)*.0012;
   h+=(1.-up)*(smoothstep(.2,.35,abs(fract(p.z*46.)-.5))*.0030*step(.012,p.y));return h;}
 if(id==4){vec3 q=handQ(p);vec4 t=tri(p*9.,w),f=tri(p*26.,w);float bk=step(q.y,-.002),cf=smoothstep(-.021,-.025,q.x);
   float h=(t.b-.45)*.0011+(f.g-.5)*.00055+(f.b-.45)*.00035;float jt=exp(-pow((q.x-.126)/.0055,2.))+.8*exp(-pow((q.x-.153)/.004,2.))+.7*exp(-pow((q.x-.090)/.007,2.));h+=jt*sin(q.x*2300.+vnoise(q.xz*260.)*4.)*.00022;
   h-=ln(v,.0011)*(1.-cf)*.0009;h+=ln(abs(v)-.0020,.0007)*(1.-cf)*.00018*step(.35,fract(q.x*330.));
   float bl=bk*smoothstep(.026,.034,q.x)*smoothstep(.084,.076,q.x)*max(max(ln(q.z-.0200+(.08-q.x)*.10,.0011),ln(q.z,.0011)),ln(q.z+.0195-(.08-q.x)*.10,.0011));h+=bl*.0011;
   h+=cf*pow(abs(sin(atan(q.z,q.y)*18.)),.7)*.0013;h-=(ln(q.x+.0185,.0008)+ln(q.x-.0025,.0008))*.0008;return h;}
 if(id==5){float hr=smoothstep(.018,.034,p.z)*smoothstep(1.588,1.606,p.y);vec4 t=tri(p*11.,w);float br=ln(p.y-1.6945-.10*(abs(p.x)-.032)*-1.,.0042)*step(.011,abs(p.x))*step(abs(p.x),.052)*step(p.z,-.04);
   float st=vnoise(vec2(atan(p.x,p.z-.01)*90.,p.y*26.));return (t.g-.5)*.0009+hr*st*.0011+br*vnoise(vec2(p.x*900.+p.y*500.,p.y*260.))*.0010;}
 if(id==6){float a=atan(p.x,p.z-.014),e=p.y-1.688+p.z*.24,bd=1.-smoothstep(.050,.054,e);float N=mix(26.,34.,bd),rr=abs(sin(a*N*.5)),dep=mix(.0034,.0030,bd)*smoothstep(1.812,1.785,p.y);float row=abs(fract(e*180.+.35*abs(fract(a*N*.15915)-.5)*2.)-.5)*2.;
   return pow(rr,.55)*dep+(1.-row*row)*.0009*rr-ln(e-.0535,.003)*.0035;}
 if(id==7){return vnoise3(p*420.)*.0032+vnoise3(p*150.)*.0040;}
 {vec4 t=tri(p*vec3(3.,2.4,3.),w),m=tri(p*11.,w);float h=(t.b-.45)*.0045+(t.g-.5)*.004+m.r*.00035;if(id==8){h-=ln(p.y-1.322+(p.z-.21)*.10,.003)*.003;h-=ln(abs(p.x)-.102,.002)*step(.33,p.z)*.0014;h-=ln(p.y-1.128,.0024)*step(.325,p.z)*.0022;}
  else{h-=ln(abs(abs(p.x)-.098-.034*smoothstep(1.40,1.13,p.y))-.021,.0018)*.0012;}return h;}
}
`;
const COLOR = /* glsl */`
int pid=int(vPt.x+.5);if(uFP>.5&&(pid==4||(pid==0&&sleeve(vB)>.5)||(pid==1&&vB.y>1.47)||length(vViewPosition)<(pid<=1&&vB.y>1.33&&abs(vB.x)>.135?.36:.17)))discard;vec3 tw=pow(abs(normalize(vBN)),vec3(4.));tw/=tw.x+tw.y+tw.z;vec4 cl=tri(vB*3.1,tw),cf=tri(vB*13.,tw);float gN=fbm3(vB*9.);float rgh=.8;vec3 c=vec3(.4);float ax=abs(vB.x);
if(pid<=1){c=uJacket;float q=pid==0?pow(abs(sin(3.14159265*vPt.y/${BAFFLE.toFixed(4)})),.42):.8;c*=.62+.42*q;c*=.86+.28*cl.g;c=mix(c,c*vec3(1.16,1.12,1.08)+.008,smoothstep(.52,.75,gN)*.5);rgh=.58+.2*cl.b-.06*q;float zf=(1.-sleeve(vB))*step(vB.z,-.02)*ln(zipX(vB),.0042);c=mix(c,vec3(.035),zf);rgh=mix(rgh,.4,zf);
 float cuff=pid==0?max(sleeve(vB)*smoothstep(1.052,1.046,vPt.y+.0)*0.+smoothstep(.935,.930,vPt.y)*sleeve(vB),(1.-sleeve(vB))*smoothstep(.893,.888,vB.y)):0.;c=mix(c,uJacket*.35+.004,cuff*.8);
 if(pid==1){float ins=smoothstep(.066,.060,length(vec2(vB.x,vB.z-.012)))*step(1.49,vB.y);c=mix(c,uJacket*.22+.012,ins);if(vB.z<-.108-.03*smoothstep(1.47,1.40,vB.y)&&ax>.016&&ax<.046&&vB.y<1.475)c=vec3(.42,.38,.32);}}
else if(pid==2){c=uTrouser*(.8+.4*cl.g);float dirt=smoothstep(.30,.10,vB.y)*smoothstep(.2,.8,gN);c=mix(c,vec3(.13,.10,.075),dirt*.4);c*=.94+.12*cf.r;float kp=step(vB.z,.0)*step(vB.y,.585)*step(.415,vB.y);c*=1.-.18*kp;rgh=.88;}
else if(pid==3){float so=1.-smoothstep(.032,.036,vB.y);c=mix(uBoot*(.65+.7*cl.g),vec3(.028,.026,.025),so);float x=ax-.104;float fr=smoothstep(.030,.027,abs(x))*step(vB.z,0.)*step(.075,vB.y);float r=fract((vB.y-vB.z*.55)*38.+abs(x)*8.);c=mix(c,vec3(.16,.085,.045),fr*smoothstep(.32,.2,abs(r-.5)));c=mix(c,vec3(.05,.045,.04),fr*smoothstep(.2,.32,abs(r-.5)));c=mix(c,vec3(.17,.12,.085),smoothstep(.10,.02,vB.y)*smoothstep(.38,.66,gN)*.7);c=mix(c,vec3(.05),smoothstep(.198,.205,vB.y));rgh=mix(.55,.9,so);}
else if(pid==4){vec3 q=handQ(vB);float cu=smoothstep(-.021,-.025,q.x),pal=smoothstep(.0006,.0016,vPt.y),st=step(-.0185,q.x)*step(q.x,.0025);c=uGlove*(.62+.75*cl.g);c=mix(c,c*vec3(1.22,1.15,1.05),smoothstep(.5,.8,gN)*.6);c=mix(c,vec3(.155,.088,.046)*(.6+.8*cl.g),pal);
 c*=1.-.45*ln(vPt.y,.0014)*(1.-cu);c=mix(c,vec3(.42,.34,.24),ln(abs(vPt.y)-.0022,.0007)*step(.35,fract(q.x*330.))*(1.-cu)*.22);c=mix(c,vec3(.040,.038,.037)*(.8+.4*cl.r),st);c=mix(c,vec3(.060,.056,.053)*(.80+.3*abs(sin(atan(q.z,q.y)*18.))),cu);rgh=mix(mix(.62,.74,pal),.95,max(cu,st));}
else if(pid==5){float hr=smoothstep(.018,.034,vB.z)*smoothstep(1.588,1.606,vB.y);c=uSkin*(.88+.24*cl.g);float ck=exp(-dot(vec2(ax-.046,vB.y-1.640),vec2(ax-.046,vB.y-1.640))/.0005)*step(vB.z,-.02),ns=exp(-dot(vB-vec3(0.,1.638,-.108),vB-vec3(0.,1.638,-.108))/.00028);c=mix(c,c*vec3(1.12,.72,.66),clamp(ck*.7+ns*.6,0.,.8));
 float f=step(vB.z,-.05);float stb=smoothstep(1.632,1.60,vB.y)*smoothstep(1.545,1.565,vB.y)*smoothstep(.02,-.03,vB.z);c=mix(c,c*vec3(.74,.70,.70),stb*.45);
 float lip=f*smoothstep(1.,.75,length(vec2(vB.x/.0235,(vB.y-1.605)/.0112)));c=mix(c,uSkin*vec3(.80,.50,.47),lip*.75);c=mix(c,vec3(.10,.035,.03),lip*ln(vB.y-1.605-.6*vB.x*vB.x,.0014)*.8);
 vec2 e=vec2(ax-.0318,vB.y-1.6705);float lid=.0050*(1.-pow(abs(e.x)/.0142,2.));float op=f*step(abs(e.x),.0142)*smoothstep(-.0006,.0006,lid-abs(e.y+.0004));float ir=length(e*vec2(1.,1.)-vec2(0.,.0004));vec3 ey=mix(vec3(.55,.52,.50),vec3(.10,.065,.035),smoothstep(.0060,.0054,ir));ey=mix(ey,vec3(.008),smoothstep(.0029,.0024,ir));ey*=smoothstep(.0065,.0,e.y)*.75+.25;c=mix(c,ey,op);
 float lash=f*step(abs(e.x),.0155)*ln(e.y-lid+.0002,.0013);c=mix(c,vec3(.03,.02,.015),lash*.85);c*=1.-f*.22*exp(-dot(e/vec2(.018,.011),e/vec2(.018,.011)));
 float br=ln(vB.y-1.6945+.10*(ax-.032),.0045)*smoothstep(.010,.014,ax)*smoothstep(.054,.044,ax)*step(vB.z,-.04);c=mix(c,uHair,br*(.55+.4*vnoise(vB.xy*vec2(900.,500.))));c=mix(c,uHair*(.75+.5*vnoise(vec2(atan(vB.x,vB.z-.01)*90.,vB.y*26.))),hr);rgh=mix(.52,.62,hr);rgh=mix(rgh,.08,op);}
else if(pid==6){float a=atan(vB.x,vB.z-.014),e=vB.y-1.688+vB.z*.24,bd=1.-smoothstep(.050,.054,e),N=mix(26.,34.,bd),rr=abs(sin(a*N*.5));c=uHat*(.55+.5*pow(rr,.5))*(.88+.24*cf.g);rgh=.95;}
else if(pid==7){c=uHat*(.55+.6*vnoise3(vB*300.))*(.9+.2*cl.g);rgh=1.;}
else if(pid==8){c=uPack*(.72+.5*cl.g)*(.9+.2*cf.r);c=mix(c,uPack*vec3(1.35,1.3,1.2)+.02,smoothstep(.56,.72,gN)*.4);float ws=smoothstep(.0145,.0125,abs(ax-.066));vec3 lea=vec3(.115,.055,.026)*(.8+.5*cl.g);c=mix(c,lea,ws*step(.20,vB.z));c=mix(c,lea,smoothstep(.962,.958,vB.y));float bk=step(abs(ax-.066),.0185)*step(abs(vB.y-1.262),.0128)*step(.30,vB.z);c=mix(c,vec3(.10,.095,.09),bk*.0);rgh=mix(.9,.6,ws);}
else{c=uPack*.55*(.8+.4*cl.g);float bk=step(ax,.0175)*step(abs(vB.y-1.292),.0145)*step(vB.z,-.05);c=mix(c,vec3(.02),bk);rgh=mix(.85,.4,bk);}
c*=mix(vec3(1.),vec3(.42),uWet);rgh=mix(rgh,rgh*.45,uWet);diffuseColor.rgb=c;`;
export function clothMaterial(U) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.35, 0.32, 0.30) });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPart;varying vec3 vB,vBN,vPt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;vBN=normal;vPt=aPart;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON).replace('#include <color_fragment>', COLOR).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(rgh,.05,1.);')
      .replace('#include <normal_fragment_maps>', `{vec3 dx=dFdx(vB),dy=dFdy(vB);float h=partH(pid,vB,vPt.y,tw),hx=partH(pid,vB+dx,vPt.y+dFdx(vPt.y),tw),hy=partH(pid,vB+dy,vPt.y+dFdy(vPt.y),tw);float fw=max(length(dx),length(dy));normal=bumpN(-vViewPosition,normal,clamp(vec2(hx-h,hy-h),-.55*fw,.55*fw)*smoothstep(.03,.004,fw),faceDirection);}`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vPt.z;reflectedLight.indirectSpecular*=vPt.z;reflectedLight.directDiffuse*=mix(.75,1.,vPt.z);'); };
  m.customProgramCacheKey = () => 'larch-cloth'; return m;
}
