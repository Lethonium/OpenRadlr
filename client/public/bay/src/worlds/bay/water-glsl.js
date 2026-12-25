// The sea itself: one full-screen pass that meets the surface with the view ray, above and below the water. See water.js for the passes.
import { seaFar } from '../../island/air.js'; import { SEA_GLSL } from '../../island/seaLayers.js';
import { GLSL_NOISE } from '../../core/noise.js';
import { BODY } from './water-sim-glsl.js';
export const MAX_HOLES = 8, N_SWELL = 5;

// Detail of the surface: WQ 0 simple, 1 good, 2 fine. STEPS along the ray to the waves, SLOPES a wave can have inside one pixel (SPREAD apart).
export const LEVELS = [{ WQ: 0, STEPS: 4, SLOPES: 2, SPREAD: '1.35' }, { WQ: 1, STEPS: 6, SLOPES: 3, SPREAD: '1.2' }, { WQ: 2, STEPS: 7, SLOPES: 5, SPREAD: '.85' }];

export const VS_WATER = /* glsl */`
varying vec2 vUv; varying vec3 vRay; uniform mat4 uCamW; uniform vec2 uTan,uJ; // uJ = sub-pixel jitter of the projection
void main(){ vUv=uv; vRay=mat3(uCamW)*vec3((position.xy+uJ)*uTan,-1.); gl_Position=vec4(position.xy,0.,1.); }`;

export const FS_WATER = /* glsl */`
varying vec2 vUv; varying vec3 vRay; vec3 dFdxRay,dFdyRay;
uniform sampler2D tColor,tDepth,tRefl,tReflD,tA,tB,tC,tR,tShaft,tG,tN,tT; uniform highp sampler2DShadow tS0,tS1;
uniform mat4 uVP,uVPr,uPr,uM0,uM1; uniform vec3 uCam,uL,uLCol,uHor,uZen,uGlow,uDeep,uTurq,uUw,uFog,uRip,uTr; uniform vec4 uSw[${N_SWELL}];
uniform vec4 uHole[${MAX_HOLES}]; uniform vec2 uHoleS[${MAX_HOLES}]; uniform int uNH;
uniform vec2 uNF,uPx,uWdir,uTile,uMouth; uniform float uT,uLap,uWindK,uClar,uFogD,uShadow,uHasR,uNight,uFoam,uTan2,uTop,uHA,uCap,uBio,uBioN,uSea;
uniform vec4 uLampP,uPl,uCave; uniform vec3 uLampD;
${GLSL_NOISE}
${BODY}
const mat2 R1=mat2(.9272,.3746,-.3746,.9272), R2=mat2(.8480,-.5299,.5299,.8480), R3=mat2(.1045,-.9945,.9945,.1045);
const vec3 CYAN=vec3(.04,.60,1.);
float sq(float x){ return x*x; }
float lin(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
float sceneZ(vec2 u){ return lin(textureLod(tDepth,u,0.).x); }
vec2 toUv(mat4 m,vec3 p){ vec4 c=m*vec4(p,1.); return c.xy/max(c.w,1e-3)*.5+.5; }
${SEA_GLSL}
vec2 ripUv(vec2 p){ return (p-uRip.xy)/uRip.z+.5; }
float ripFade(vec2 u){ vec2 e=abs(u-.5)*2.; return 1.-smoothstep(.85,.98,max(e.x,e.y)); }
vec3 trail(vec2 p){ vec2 u=(p-uTr.xy)/uTr.z+.5,e=abs(u-.5)*2.; float f=1.-smoothstep(.86,.98,max(e.x,e.y)); return f>0.?textureLod(tT,u,0.).rgb*f:vec3(0.); }
float caveK(vec2 p){ vec2 q=p-uCave.xy; if(dot(q,q)>1900.) return 0.; vec2 b=uMouth-uCave.xy; float t=clamp(dot(q,b)/dot(b,b),0.,1.); return max(1.-smoothstep(uCave.z-1.,uCave.z+2.5,length(q)),1.-smoothstep(3.5,6.5,length(q-b*t))); }
// --- waves -------------------------------------------------------------------------------------
float swellH(vec2 p){ float h=0.; for(int i=0;i<${N_SWELL};i++) h+=uSw[i].z*sin(dot(uSw[i].xy,p)-uSw[i].w); return h; }
float lapN(vec2 p){ return .5*sin(p.x*.11+p.y*.07)+.35*sin(p.y*.19-p.x*.05)+.2*sin(p.y*.43+p.x*.31); }
// Lap on the shore. x height, y phase of the run-up, z profile of the little breaker coming in, w its slope towards the sea. Same as lapHeight() on the CPU.
vec4 lap(vec2 p,float d,float amp,float dep){ if(d>13.) return vec4(0.); float ph=uLap+lapN(p),u=fract(ph),lev=u<.28?smoothstep(0.,.28,u):1.-smoothstep(.28,1.,u),s=fract(ph+d/5.5);
  float b=s<.5?exp(-s*s*39.):exp(-(1.-s)*(1.-s)*400.),e=smoothstep(.2,1.6,d)*(1.-smoothstep(5.,13.,d))*(1.-smoothstep(.8,2.,dep));
  float A=e*(.045+.16*amp); return vec4(((.1+.25*amp)*lev-.03)*exp(-max(d,0.)/4.)+b*A,u,b*e,(s<.5?-78.*s:800.*(1.-s))*b*A/5.5); }
float chopH(vec2 p,float c,float t){ return c*textureLod(tA,p/uTile.x,1.+log2(1.+t*.06)).a; }
float ripH(vec2 p){ vec2 u=ripUv(p); float f=ripFade(u); return f>0.?textureLod(tR,u,0.).z*f:0.; }
float hgt(vec2 p){ vec4 m=seaAt(p); return m.r*swellH(p)+chopH(p,uHA*uWindK*m.a,0.)+lap(p,m.g,m.r,-bedAt(p)).x+ripH(p); }
float gust(vec2 p){ vec2 q=p-uWdir*uT*2.2; q=vec2(dot(q,uWdir),dot(q,vec2(-uWdir.y,uWdir.x))); return .62*textureLod(tN,q*vec2(.0052,.0094),1.).b+.38*textureLod(tN,q*vec2(.021,.034)+.37,1.).a; }
// From high up one would see the noise tile repeat all over the sea: far out the gusts come from noise without a tile.
float gustFar(vec2 p){ vec2 q=p-uWdir*uT*2.2; q=vec2(dot(q,uWdir),dot(q,vec2(-uWdir.y,uWdir.x))*1.8); return .30+.38*(.5*vnoise(q/430.)+.3*vnoise(R1*q/170.+7.)+.2*vnoise(R2*q/64.+3.)); }
// Texture mips fade detail with distance, and what they lose comes back as slope variance.
float layer(sampler2D t,vec2 p,mat2 m,float k,float w,vec2 gx,vec2 gy,inout vec2 s,inout float v){
  vec4 a=textureGrad(t,m*p*k,m*gx*k,m*gy*k); s+=w*(a.xy*m); v+=w*w*max(a.z-dot(a.xy,a.xy),0.); return a.a; }
void surf(vec2 p,vec2 gx,vec2 gy,float dist,vec4 m,float slick,out vec2 s,out float v,out float ha,out float wk){
  float g=gust(p),hi=smoothstep(300.,1200.,dist)*smoothstep(45.,140.,uCam.y); if(hi>0.) g=mix(g,gustFar(p),hi); g=smoothstep(.30,.68,g); wk=uWindK*m.a*mix(.50,1.40,g)*(1.-.72*slick); s=vec2(0.); v=3e-5+.0022*wk*wk;
  for(int i=0;i<${N_SWELL};i++) s+=uSw[i].xy*(m.r*uSw[i].z*cos(dot(uSw[i].xy,p)-uSw[i].w));
  gx*=.75; gy*=.75; float ka=min(wk,1.35),kb=.07+.80*min(wk,1.3);
  ha=layer(tA,p,mat2(1.),1./uTile.x,(WQ>0?.92:1.14)*ka,gx,gy,s,v); if(WQ>0) layer(tA,p+5.3,R1,.617/uTile.x,.68*ka,gx,gy,s,v);
  if(dist<260.){ float f=1.-smoothstep(170.,260.,dist); layer(tB,p,mat2(1.),1./uTile.y,.72*kb*f,gx,gy,s,v); v+=.0150*kb*kb*(1.-f); } else v+=.0150*kb*kb;
  if(WQ>0&&dist<120.){ float f=1.-smoothstep(70.,120.,dist); layer(tB,p+1.7,R2,.571/uTile.y,.60*kb*f,gx,gy,s,v); v+=.0104*kb*kb*(1.-f); } else v+=.0104*kb*kb;
  if(WQ>1&&dist<26.) layer(tB,p+.9,R3,2.3/uTile.y,.26*kb*(1.-smoothstep(12.,26.,dist)),gx,gy,s,v); }
// --- light -------------------------------------------------------------------------------------
float shTap(highp sampler2DShadow t,vec3 c,float bias){ return textureLod(t,vec3(c.xy,c.z-bias),0.); }
float sunVis1(vec3 w){ if(uShadow<.5) return 1.; vec4 a=uM0*vec4(w,1.); vec3 c=a.xyz/a.w; vec2 q=abs(c.xy-.5)*2.; if(max(q.x,q.y)<.94) return shTap(tS0,c,.0006);
  a=uM1*vec4(w,1.); c=a.xyz/a.w; q=abs(c.xy-.5)*2.; if(max(q.x,q.y)>1.||c.z>1.) return 1.; return shTap(tS1,c,.0015); }
float sunVis(vec3 w){ if(uShadow<.5) return 1.; vec4 a=uM0*vec4(w,1.); vec3 c=a.xyz/a.w; vec2 q=abs(c.xy-.5)*2.;
  if(max(q.x,q.y)<.94){ if(WQ<2) return shTap(tS0,c,.0006); float e=1.2/float(textureSize(tS0,0).x); return .25*(shTap(tS0,c+vec3(e,e,0),.0006)+shTap(tS0,c+vec3(-e,e,0),.0006)+shTap(tS0,c+vec3(e,-e,0),.0006)+shTap(tS0,c+vec3(-e,-e,0),.0006)); } return sunVis1(w); }
vec3 skyCol(vec3 d){ float up=max(d.y,0.),m=max(dot(d,uL),0.); return mix(uHor,uZen,pow(smoothstep(0.,.75,up),.55))+uGlow*(.55*pow(m,6.)+.9*pow(m,48.)); }
// Clear sea water: red goes within a few metres, green and blue reach far. ex = what a view ray loses, absorb = what the light loses on its way down.
vec3 absorb(){ return vec3(.33,.052,.038)/uClar; }
vec3 extinct(){ return vec3(.36,.070,.052)/uClar; }
vec3 absU(){ return vec3(.17,.034,.027)/uClar; }
vec3 exU(){ return vec3(.215,.098,.088)/uClar; }
vec3 sunIn(){ return vec3(-uL.x*.7519,-sqrt(1.-.5653*(1.-uL.y*uL.y)),-uL.z*.7519); }
vec3 ambient(){ return .45*uHor+.55*uZen; }
vec3 scatterLight(float vis){ return uLCol*max(uL.y,.05)*.13*mix(.35,1.,vis)+ambient()*.75; }
float caustic(vec3 w,float d){ vec3 sd=sunIn(); vec2 p=w.xz-sd.xz/sd.y*d; float lod=max(0.,1.6-d*1.4)*1.6+max(0.,d-2.5)*.33;
  float dist=length(w-uCam); lod+=max(0.,log2(dist*uPx.y*900./3.)); vec2 q=p/uTile.y;
  float a=textureLod(tC,q*.8,lod).x,b=WQ>0?textureLod(tC,R1*q*.63+.31,lod).x:a; float c=mix(1.,min(a,b)*1.12+.12*(a+b),smoothstep(.02,.35,d));
  vec2 u=ripUv(p); float f=ripFade(u); if(f>0.&&d<3.&&dist<30.){ float e=.1/uRip.z; float lp=(textureLod(tR,u+vec2(e,0.),0.).x-textureLod(tR,u-vec2(e,0.),0.).x+textureLod(tR,u+vec2(0.,e),0.).y-textureLod(tR,u-vec2(0.,e),0.).y)*5.; c*=mix(1.,1./clamp(1.+.55*min(d,1.5)*lp,.35,3.),f*(1.-smoothstep(1.8,3.,d))); }
  return c; }
// Reflection texture: distance along the mirrored ray, reconstructed from its oblique depth.
float reflDist(vec2 u){ vec2 n=u*2.-1.; float a=n.x/uPr[0][0],b=n.y/uPr[1][1]; float z=textureLod(tReflD,u,0.).x*2.-1.; float s=uPr[3][2]/(z-(uPr[0][2]*a+uPr[1][2]*b-uPr[2][2])); s=(s<=0.||s>1500.)?1500.:s; return s*length(vec3(a,b,1.)); }
bool inHole(vec2 p,vec3 W,vec3 N){ if(W.y<-.7) return false; for(int i=0;i<uNH;i++){ vec2 d=p-uHole[i].xy; vec2 X=uHole[i].zw; float x=dot(d,X),z=dot(d,vec2(-X.y,X.x)); if(abs(z)>uHoleS[i].x) continue;
    float w=hullW(z,uHoleS[i].x,uHoleS[i].y); if(abs(x)<w*.72) return true;
    if(abs(x)<w){ float o=dot(N.xz,X)*sign(x); if(!(o>.25&&N.y<.75)) return true; } } return false; }
// Reflectance guessed from the rendered colour and the light that made it, so lamps can light what the scene pass left dark.
vec3 albedo(vec3 c,vec3 W,vec3 N,float v){ vec3 E=uLCol*v*max(dot(N,uL),0.)*.318+ambient()*mix(.45,1.,N.y*.5+.5)+.004; vec3 a=max(c/E,.02); a*=min(1.,mix(.30,.55,v)/max(a.r,max(a.g,a.b))); return a+.015; }
float coneAt(vec3 v,float r){ return smoothstep(.80,.97,dot(v,uLampD)/max(r,1e-3))*smoothstep(.2,.9,r); }
vec3 lampLight(vec3 W,vec3 N,vec3 ab){ if(uLampP.w<=0.||W.y>.05) return vec3(0.); vec3 v=W-uLampP.xyz; float d2=dot(v,v),d=sqrt(d2); if(d>40.) return vec3(0.); return vec3(1.,.86,.64)*uLampP.w*30.*(coneAt(v,d)+.012*smoothstep(.3,1.,d))*max(-dot(N,v)/d*.85+.15,0.)/(d2+1.2)*exp(-ab*d); }
// The diver's beam, sampled evenly in angle around the lamp so the bright core never aliases.
vec3 beam(vec3 o,vec3 D,float L,float j,int n,vec3 ex){ vec3 a=vec3(0.); if(uLampP.w<=0.) return a; vec3 v=uLampP.xyz-o; float s0=dot(v,D),h=sqrt(max(dot(v,v)-s0*s0,0.)+.02); if(h>16.) return a;
  float A=atan(-s0/h),B=atan((L-s0)/h); for(int i=0;i<n;i++){ float t=s0+h*tan(mix(A,B,(float(i)+j)/float(n))); vec3 w=o+D*t; if(w.y>0.) continue; vec3 q=w-uLampP.xyz; float d=length(q); a+=(coneAt(q,d)*smoothstep(.2,1.6,d)+.01)*(.72+.56*vnoise3(w*1.7+vec3(0.,uT*.12,0.)))*exp(-ex*(t+d)); }
  return a*vec3(1.,.86,.64)*uLampP.w*(B-A)/(h*float(n))*.050; }
// --- glow ----------------------------------------------------------------------------------------
float energy(vec2 p){ vec2 u=ripUv(p); float f=ripFade(u); return f>0.?textureLod(tG,u,0.).x*f:0.; }
// e = how much the water is stirred, k = strength of the glow here
vec3 sparkle(vec2 p,float t,float e,float still,float k){ float n=textureLod(tN,p*.21+uT*.004,0.).b; e*=.4+1.1*n; float g=0.,E=max(e,still*.26*(.3+n));
  if(E<.004) return vec3(0.); if(t<24.) for(int l=0;l<2;l++){ vec2 q=p*(l==0?9.:19.)+vec2(uT*.05,float(l)*7.3),i=floor(q),o=hash22(i+31.*float(l)); float d=length(fract(q)-.2-.6*o),h=hash12(i+5.); g+=smoothstep(.06+.16*o.y*o.y,.01,d)*step(1.-E*.6,h)*(.12+.88*o.x*o.x*o.x)*(.55+.45*sin(uT*(2.+5.*o.x)+o.y*40.))*(l==0?1.:.6); }
  g=mix(g,E*.05,smoothstep(8.,24.,t)); return CYAN*k*(e*e*.42+e*.06+still*(.012+.075*n*n)+g*(.3+E)*1.7); }
// One night the whole bay lights up: slow clouds of light that brighten on the waves.
vec3 seaLight(vec2 p,float t,vec3 n){ mat2 Q=mat2(.829,.559,-.559,.829); vec2 w1=(textureLod(tN,p/451.,0.).rg-.5)*46.; float z=textureLod(tN,Q*p/389.+vec2(uT*.0008,0.),0.).b,a=textureLod(tN,(p+w1)/127.+vec2(uT*.0014,-uT*.0009),1.).b,b=textureLod(tN,Q*Q*(p-w1)/37.-vec2(uT*.003,0.),max(0.,log2(t*.006))).r,c=textureLod(tN,Q*p/7.1+vec2(0.,uT*.011),max(0.,log2(t*.07))).a; float far=smoothstep(120.,420.,t),k=smoothstep(.30,.84,.34*z+.40*a+.28*b),w=smoothstep(.02,.22,length(n.xz)); k=mix(k*k,.24+.5*(z-.4),far*.75); return CYAN*uSea*(.026+.36*max(k,0.)*(.45+.9*c)*(.55+.6*w)); }
vec3 bioBody(float cave,float mouth){ return CYAN*uCave.w*cave*.080*(.6+.4*exp(-mouth*.1)); }
// --- foam ------------------------------------------------------------------------------------------
float lace(vec2 p,float a,float t){ float v=textureLod(tN,p/7.3+vec2(uT*.0021,0.),max(0.,log2(t*uPx.y*120.))).r; if(t<70.) v=mix(v,textureLod(tN,R2*p/2.3-vec2(0.,uT*.004),max(0.,log2(t*uPx.y*220.))).r,.42*(1.-smoothstep(40.,70.,t))); float w=.26+.40*smoothstep(20.,180.,t); float k=.88-.84*a; return smoothstep(k,k+w,v+.02)*min(1.,a*4.); }
// Share of the water covered with foam: surf on the rocks with streaks drifting off, the lap on sand, whitecaps, wakes.
float foamCover(vec2 p,vec4 m,vec4 lp,float hs,float dr,float ha,float wk,vec3 tr,float rip,float t,float cave){
  float d=max(m.g,0.),E=clamp(m.r*2.1,0.,1.)*(1.-cave),c=0.;
  if(d<40.){ vec4 n=textureLod(tN,p/43.+vec2(uT*.0035,uT*.002),1.); vec4 q=textureLod(tN,p/17.-vec2(uT*.006,0.),1.);
    float su=smoothstep(-.45,.75,hs),w=.35+6.5*E*E*mix(.35,1.6,n.b); float rock=smoothstep(.10,.30,E);
    c=(.14*(1.-rock)+.70*rock)*exp(-d/w)*(.50+.55*su)*(.70+.45*q.b)+rock*.60*exp(-d/(w*2.4+2.))*smoothstep(.42,.74,.6*q.a+.4*n.a+.10*su); }
  if(t<140.&&d<13.){ float u=lp.y,f=1.-smoothstep(70.,140.,t); float edge=(1.-smoothstep(.010,.065,dr))*mix(.86,.46,smoothstep(.22,.80,u)),sheet=exp(-d/2.1)*(1.-smoothstep(.25,1.,u))*.66; c=max(c,max(max(edge,sheet),smoothstep(.20,.90,lp.z)*.68)*f); }
  if(uCap>.01){ float n=textureLod(tN,(p-uWdir*uT*3.1)/83.,1.).a; c+=smoothstep(1.35,2.5,ha)*smoothstep(.50,.74,n)*uCap*smoothstep(.35,.9,wk)*.95; }
  return clamp(c+max(tr.r,rip*.9),0.,.98)*uFoam; }
vec3 fogged(vec3 c,float t){ return mix(c,uFog,1.-exp(-uFogD*uFogD*t*t)); }

// What is not water: a wet film where the lap has been, light thrown up from the waves onto rock and hulls, glow on the walls of the cave.
vec4 dry(vec3 W,vec3 N,vec3 D,float zd){
  if(W.y>11.||zd>110.||W.y<-.5) return vec4(0.); vec4 m=seaAt(W.xz); float cave=caveK(W.xz+N.xz*1.5); if(m.g<-7.&&cave<=0.) return vec4(0.);
  float fade=1.-smoothstep(60.,110.,zd),u=fract(uLap+lapN(W.xz)),hw=.095+.95*m.r-.035*u,wet=(1.-smoothstep(hw*.55,hw+.05*textureLod(tN,W.xz*.3,0.).b,W.y))*fade; vec3 c=vec3(0.);
  float a=wet*.22; float film=wet*smoothstep(.80,.97,N.y)*(1.-smoothstep(.0,.05,W.y-m.r*swellH(W.xz)-.055)); if(film>.01){ vec3 r=reflect(D,vec3(0.,1.,0.)); c+=skyCol(r)*(.02+.98*pow(1.-max(-D.y,0.),5.))*film*.9; }
  float side=smoothstep(.75,.2,N.y); if(side>.0&&W.y>.0){
    vec3 alb=min(textureLod(tColor,vUv,0.).rgb/(ambient()*.6+uLCol*.12),vec3(.5));
    if(uL.y>.12&&zd<70.){ vec3 up=vec3(-uL.x,uL.y,-uL.z); vec2 q=W.xz-up.xz/up.y*W.y; float f=max(-dot(N,up),0.); if(f>.02&&seaAt(q).g>.1){ float w=textureLod(tC,q/uTile.y*.42+W.y*.02,2.2).x*textureLod(tC,R1*q/uTile.y*.31,2.4).x; c+=alb*uLCol*f*w*.040*sunVis1(vec3(q.x,.05,q.y))*exp(-W.y*.22)*side*fade; } }
    if(cave>0.&&uCave.w>0.) c+=alb*CYAN*uCave.w*cave*.42*exp(-W.y*.20)*(.6+.8*textureLod(tC,W.xz/uTile.y*.3+W.y*.05,3.5).x); }
  if(dot(c,c)<1e-9) return vec4(0.,0.,0.,a); a=max(a,.02); return vec4(c/a,a); }

vec4 above(vec3 D,float len,float zd,vec2 gx,vec2 gy,vec3 N){
  float tf=D.y<-1e-4?-uCam.y/D.y:1e6; vec3 W=uCam+vRay*zd; bool low=uCam.y<uTop+.03; float t=tf,h=0.;
  if(D.y>-1e-4&&!low) return dry(W,N,D,zd);
  if(tf<190.||low){ // walk down through the layer of the waves; the crossing is refined by one secant step
    vec2 q0=uCam.xz+D.xz*(low?min(tf,25.):tf); vec4 m=seaAt(q0); float cA=uHA*uWindK*m.a,fd=low?1.:1.-smoothstep(110.,190.,tf),a=(m.r*.95+cA*2.7+(m.g<13.?.12:0.))*fd+.01;
    float t0=low?uNF.x:(a-uCam.y)/D.y,t1=D.y<-1e-4?min((-a-uCam.y)/D.y,low?90.:1e4):90.,tp=t0,ep=1.; t=low&&D.y>-1e-4?1e6:tf; float lq=m.g<13.?lap(q0,m.g,m.r,-bedAt(q0)).x:0.;
    for(int i=0;i<STEPS;i++){ float f=(float(i)+1.)/float(STEPS),ti=mix(t0,t1,low?f*f:f); vec3 P=uCam+D*ti; float e=P.y-(m.r*swellH(P.xz)+chopH(P.xz,cA,ti)+lq)*fd; if(e<0.){ t=mix(tp,ti,ep/(ep-e)); break; } tp=ti; ep=e; }
    if(t>1e5) return dry(W,N,D,zd); vec3 P=uCam+D*t; h=P.y; if(t<60.&&D.y<-.02){ float hd=ripH(P.xz)*fd; if(m.g<13.){ vec4 m2=seaAt(P.xz); hd+=(lap(P.xz,m2.g,m2.r,-bedAt(P.xz)).x-lq)*fd; } t=max(t+hd/D.y,uNF.x); h+=hd; } }
  vec3 P=uCam+D*t; float zs=t/len;
  vec4 zn=vec4(sceneZ(vUv+vec2(uPx.x,0.)),sceneZ(vUv-vec2(uPx.x,0.)),sceneZ(vUv+vec2(0.,uPx.y)),sceneZ(vUv-vec2(0.,uPx.y)));
  float cov=.5*step(zs,zd)+dot(step(vec4(zs),zn),vec4(.125));
  if(cov<=0.) return dry(W,N,D,zd); if(inHole(P.xz,W,N)) return vec4(0.);
  vec2 bu=vUv; float zb=zd;
  if(zd<zs){ float x=max(max(zn.x,zn.y),max(zn.z,zn.w)); bu=vUv+(x==zn.x?vec2(uPx.x,0.):x==zn.y?vec2(-uPx.x,0.):x==zn.z?vec2(0.,uPx.y):vec2(0.,-uPx.y)); zb=x; }
  vec4 m=seaAt(P.xz); float cave=caveK(P.xz),mouth=cave>0.?length(P.xz-uMouth):0.,bd=bedAt(P.xz); vec3 tr=trail(P.xz); vec2 s; float var,ha,wk; surf(P.xz,gx,gy,t,m,max(tr.b,tr.r*.6),s,var,ha,wk);
  vec4 rp=vec4(0.); { vec2 u=ripUv(P.xz); float f=ripFade(u); if(f>0.) rp=textureGrad(tR,u,gx/uRip.z,gy/uRip.z)*f; } s+=rp.xy;
  vec4 lp=lap(P.xz,m.g,m.r,h-bd); if(lp.z>.002){ vec2 g=vec2(seaAt(P.xz+vec2(2.,0.)).g-seaAt(P.xz-vec2(2.,0.)).g,seaAt(P.xz+vec2(0.,2.)).g-seaAt(P.xz-vec2(0.,2.)).g); s+=g/max(length(g),.5)*lp.w*(1.-smoothstep(50.,110.,t)); }
  vec3 V=-D,n=normalize(vec3(-s.x,1.,-s.y)); float vis=sunVis1(P+vec3(0.,.05,0.)); vec3 amb=ambient()*(1.-.90*cave);
  // --- what comes from below: the bed, seen through the water, and the light the water itself sends back
  float d0=max(h-(uCam.y+vRay.y*zb),0.); vec3 rf=refract(D,n,.75),r0=refract(D,vec3(0.,1.,0.),.75); vec2 ru=bu; float zr=zb; vec3 Wr=uCam+vRay*zb;
  if(t<260.){ float Lc=min(d0*1.3,3.5); vec2 off=toUv(uVP,P+rf*Lc)-toUv(uVP,P+r0*Lc); ru=clamp(bu+off,uPx,1.-uPx); zr=sceneZ(ru); Wr=uCam+(vRay+(ru.x-vUv.x)*dFdxRay+(ru.y-vUv.y)*dFdyRay)*zr; if(zr<zs||Wr.y>h-.004){ ru=bu; zr=zb; Wr=uCam+vRay*zb; } }
  float dr=max(h-Wr.y,0.),path=dr/max(-r0.y,.6),mu=-sunIn().y; vec3 ex=extinct(),raw=min(textureLod(tColor,ru,0.).rgb,vec3(12.)),under=vec3(0.); float sunk=max(uL.y,0.);
  vec3 scat=(uLCol*max(uL.y,.05)*.13*mix(.35,1.,vis)+amb*.75)*(1.+clamp(dot(s,uL.xz)*1.6,-.45,.8));
  if(dr<24.){ vec3 bed=raw*mix(1.,.72,smoothstep(0.,.06,dr)); if(abs(Wr.y-bedAt(Wr.xz))<.9&&dr>.8){ float gr=seaAt(Wr.xz).b; if(gr>.02){ gr=smoothstep(.08,.95,gr+.6*(textureLod(tN,Wr.xz/9.,max(0.,log2(t*uPx.y*60.))).a-.5)); vec3 dk=(uLCol*sunk*.32+amb)*vec3(.030,.052,.030); bed=mix(bed,min(bed,dk),gr*mix(.40,.84,smoothstep(12.,45.,t))); } }
    float bv=dr<9.?sunVis(Wr+uL*.05):vis,k=dr<12.?caustic(Wr,dr)-1.:0.; bed*=max(1.+k*clamp(sunk*3.5,0.,1.)*bv*exp(-dr*.13)*.95,.25)*exp(-absorb()*dr*.95/mu); under=bed*exp(-ex*path); }
  vec3 wc=mix(uTurq,uDeep,smoothstep(2.5,10.,min(dr,-bd+1.5))); vec3 kb=1.-exp(-vec3(.30,.10,.085)/uClar*(path+dr*.8/mu)); under+=wc*scat*kb;
  if(m.r>.1||ha>0.){ float back=max(dot(normalize(D.xz+1e-5),uL.xz),0.); under+=uTurq*uLCol*vis*back*smoothstep(.6,3.,ha)*min(wk,1.)*.10*smoothstep(0.,2.,dr); } // sun through thin crests
  if(cave>0.) under+=vec3(.01,.42,.58)*uLCol*max(uL.y,0.)*.30*cave*exp(-mouth*.13)*(1.-exp(-dr*.8)); // daylight that comes in under water, through the mouth
  float bk=max(uBioN,uCave.w*cave); 
  if(uNight>.01||uLampP.w>0.||bk>0.){ if(uLampP.w>0.){ float Lu=min(dr/max(-rf.y,.5),40.); under+=albedo(raw,Wr,N,sunVis1(Wr+uL*.05))*lampLight(Wr,N,ex)*exp(-ex*path)*min(1.,dr*6.)*(1.-smoothstep(14.,38.,t))+beam(P,rf,Lu,.5,8,ex);
      vec3 q=vec3(P.x,-.1,P.z)-uLampP.xyz-uLampD*vec3(2.4,0.,2.4); float d2=dot(q,q); if(uLampP.y<.1) under+=vec3(.40,1.,.90)*uLampP.w*.20*exp(-sqrt(d2)*.33)/(1.+d2*.12)*exp(uLampP.y*.12); }
    if(bk>.002){ float e=max(energy(P.xz+n.xz*.3),tr.g*.8)+smoothstep(.35,.95,lp.z)*.55; under+=sparkle(P.xz+n.xz*.3,t,e,cave,bk)*exp(min(uPl.y+.5,0.)*.6)*smoothstep(0.,.15,dr); under+=bioBody(cave,mouth)*(1.-exp(-dr*.7)); } }
  if(uSea>.002) under+=seaLight(P.xz+n.xz*.3,t,n)*(1.-cave)*smoothstep(0.,.5,dr);
  // --- what comes from above: the mirror, looked up for five slopes the wave can have inside this pixel
  vec2 az=normalize(D.xz+1e-5); float sg=.66*sqrt(min(var,.05)); vec3 refl=vec3(0.); float ws=0.,Fs=0.,rg=smoothstep(.004,.045,var); vec3 PL=P+vec3(0.,t*uTan2,0.); float L0=60.; if(uHasR>.5) L0=max(reflDist(clamp(toUv(uVPr,PL+vec3(0.,.01,0.)),.002,.998))-t,.02);
  float leak=0.; vec3 bank=vec3(0.); if(dr<1.5&&t<90.&&cave<=0.) for(int i=0;i<3;i++){ float X=1.8*exp2(float(i)); vec2 g=P.xz+az*X; float b=bedAt(g); if(b>X*max(-D.y,.0)+.12){ if(L0>X*3.+4.){ leak=1.; bank=min(textureLod(tColor,clamp(toUv(uVP,vec3(g.x,b+.1,g.y)),uPx,1.-uPx),0.).rgb,vec3(2.))*.85; } break; } }
  for(int i=0;i<SLOPES;i++){ float k=(float(i)-float(SLOPES-1)*.5)*SPREAD; vec2 si=s+az*(sg*k); vec3 ni=normalize(vec3(-si.x,1.,-si.y)); float cv=max(dot(ni,V),0.),w=exp(-.5*k*k)*(cv+.015);
    float F=.02+.90*pow(1.-clamp(cv,0.,1.),4.8); vec3 r=reflect(D,ni); float dn=smoothstep(.0,-.22,r.y); r.y=max(r.y,.006); vec3 sk=skyCol(r)*(1.-.92*cave),c=sk;
    if(uHasR>.5){ float L=min(L0,500.); vec2 u=toUv(uVPr,PL+r*L),o=max(abs(u-.5)-.5,0.); float lod=clamp(log2(1.+sg*L/(t+L)*220.),0.,4.); c=min(textureLod(tRefl,clamp(u,.004,.996),lod).rgb,vec3(4.)); c=mix(c,sk,smoothstep(.05,.45,max(o.x,o.y))); }
    c=mix(c,bank,leak); c=mix(mix(c,sk,rg*.38),wc*scat,dn); refl+=c*F*w; Fs+=F*w; ws+=w; }
  refl*=mix(vec3(1.),vec3(.50,.62,.80),rg)/ws; Fs*=(1.-.3*rg)/ws; float soft=smoothstep(0.,.03,dr); vec3 col=under*(1.-Fs*soft)+refl*soft;
  // sun glitter with the variance the mips lost, so it stays sharp close up and turns into a sheen far away
  if(uL.y>0.&&vis>0.){ vec3 H=normalize(V+uL); vec2 hs=-H.xz/max(H.y,.05); float s2=var*.5+7e-5; vec2 e=hs-s; float Dn=exp(-dot(e,e)/(2.*s2))/(6.2832*s2*H.y*H.y*H.y*H.y),F=.02+.98*pow(1.-max(dot(V,H),0.),5.); col+=min(uLCol*F*Dn/(4.*max(dot(n,V),.05))*vis,vec3(12.))*soft; }
  // --- foam
  float fc=foamCover(P.xz,m,lp,m.r>.02?swellH(P.xz):0.,dr,ha,wk,tr,rp.w,t,cave);
  if(fc>.012){ float f=lace(P.xz-s*.35,fc,t); vec3 lit=uLCol*max(uL.y,.05)*vis*.318+amb*.85; col=mix(col,(uTurq*2.2+.03)*lit*1.15,min(fc*fc*.75,.6)*smoothstep(.05,.6,dr)); // air in the water under the foam
    col=mix(col,lit*vec3(.80,.83,.84)*(.80+.20*n.y+.35*clamp(dot(s,uL.xz),-.4,.4)),f*.92); if(bk>.002) col+=CYAN*bk*f*.20; }
  float a=cov*mix(.30,1.,smoothstep(0.,.014,dr));
  // Haze: towards the fog colour, and at the horizon into the very sky that stands behind it, so the two always meet.
  float hz=1.-exp(-uFogD*uFogD*t*t); vec3 fogC=zd>uNF.y*.995?mix(uFog,textureLod(tColor,vUv,0.).rgb,smoothstep(500.,1500.,t)):uFog; hz=max(hz,smoothstep(1800.,3800.,${seaFar('t', 'uFogD')})); return vec4(mix(col,fogC,hz),a); }

vec3 bedMirror(vec3 P,vec3 R,vec3 S){ float t=.4,b=0.; for(int i=0;i<6;i++){ vec3 q=P+R*t; b=q.y-bedAt(q.xz); if(b<.05) break; t+=max(b*.9,.3); } vec3 q=P+R*t; float d=max(-q.y,0.);
  vec3 alb=mix(vec3(.46,.42,.33),vec3(.05,.07,.04),smoothstep(.3,.7,seaAt(q.xz).b)); vec3 c=alb*(uLCol*max(uL.y,0.)*.3+ambient())*1.2*exp(-absU()*d*1.1); c*=mix(1.,caustic(q,d),.6*exp(-d*.16)); vec3 k=exp(-exU()*t); return c*k+S*(1.-k); }
// Half-res march through the sunlit water. The 4x4 jitter is averaged away exactly by the 4x4 blur that follows.
vec4 shafts(){ float len=length(vRay); vec3 D=vRay/len; float zd=sceneZ(vUv),t=zd*len; if(D.y>1e-4) t=min(t,max(.3-uCam.y,0.)/D.y);
  ivec2 b=ivec2(gl_FragCoord.xy)&3; int m=b.x^b.y; float j=(float(((m&1)<<3)|((b.y&1)<<2)|((m&2))|((b.y&2)>>1))+.5)/16.;
  float far=min(t,24.),dt=far/16.,cv=caveK(uCam.xz); vec3 a=vec3(0.),sd=sunIn(),ex=exU(),ab=absU(); float ph=.5+1.3*pow(max(dot(D,-sd),0.),4.);
  if(uL.y>.02) for(int i=0;i<16;i++){ float q=(float(i)+j)*dt; vec3 w=uCam+D*q; if(w.y>-.02) continue; float d=-w.y; vec2 p=(w.xz-sd.xz/sd.y*d)/uTile.y;
    float c=textureLod(tC,p*.42+vec2(uT*.004,0.),2.2+d*.14).x*.55+textureLod(tC,(R1*p)*.19+vec2(uT*.006),2.2+d*.11).x*.45; c*=.5+.9*textureLod(tN,w.xz*.035+vec2(uT*.004,0.),0.).b;
    c=max(c-.58,0.)*smoothstep(.3,3.5,q)*smoothstep(0.,.6,d); if(c>0.) c*=sunVis1(w); a+=c*exp(-ex*q-ab*d*1.1)*dt; }
  a*=uLCol*max(uL.y,.05)*(uUw*.115+.0016)*ph*(1.-.7*uNight); a+=beam(uCam,D,min(t,30.),j,10,ex);
  float bk=max(uBioN,uCave.w*cv); if(bk>.01){ float L=min(t,9.),g=0.; for(int i=0;i<8;i++){ float q=(float(i)+j)*L/8.; vec3 w=uCam+D*q; if(w.y>0.) continue; g+=(energy(w.xz)*(exp(-abs(w.y-uPl.y)*2.2)*uPl.w+exp(w.y*3.)*.6)+trail(w.xz).g*exp(w.y*2.)*.5)*exp(-ex.b*q); } a+=CYAN*bk*g*L/8.*.045; }
  return vec4(a,zd); }
vec4 below(vec3 D,float len,float zd,vec2 gx,vec2 gy,vec3 N){
  vec3 ex=exU(); float depth=max(-uCam.y,0.),mu=-sunIn().y,cave=caveK(uCam.xz); vec3 col; float t=zd*len,shade=1.-.88*cave;
  vec3 S=uUw*scatterLight(1.)*exp(-absU()*depth*.8)*(.42+.95*smoothstep(-.9,1.,D.y))*shade+vec3(.0025,.014,.036)*uNight*(.75+.25*D.y)+bioBody(cave,length(uCam.xz-uMouth))*1.1;
  if(cave>0.){ vec2 q=normalize(uMouth-uCam.xz+1e-4); S+=vec3(.01,.36,.52)*uLCol*max(uL.y,0.)*.11*cave*pow(max(dot(normalize(D.xz+1e-4),q),0.),3.)*smoothstep(26.,3.,length(uMouth-uCam.xz)-3.); } // the blue doorway
  float h=hgt(uCam.xz),ts=D.y>1e-4?max((h-uCam.y)/D.y,uNF.x):1e6;
  if(D.y>1e-4&&ts<45.) for(int i=0;i<2;i++){ h=hgt((uCam+D*ts).xz); ts=max((h-uCam.y)/D.y,uNF.x); }
  if(t<ts){ vec3 W=uCam+vRay*zd; float d=max(-W.y,0.),v=d<14.?sunVis(W+uL*.05):1.;
    // Edge pixels hold a mix with the background: step the colour lookup away from the silhouette, and take normals from the smoother side.
    vec2 ex1=vec2(uPx.x,0.),ey=vec2(0.,uPx.y); float zr=sceneZ(vUv+ex1),zl=sceneZ(vUv-ex1),zu=sceneZ(vUv+ey),zd2=sceneZ(vUv-ey); vec4 dz=step(vec4(.12*zd),abs(vec4(zr,zl,zu,zd2)-zd));
    vec2 cu=vUv+vec2(dz.y-dz.x,dz.w-dz.z)*uPx*1.2; col=textureLod(tColor,abs(sceneZ(cu)-zd)<.12*zd?cu:vUv,0.).rgb;
    vec3 px=abs(zr-zd)<abs(zl-zd)?(vRay+dFdxRay*uPx.x)*zr-vRay*zd:vRay*zd-(vRay-dFdxRay*uPx.x)*zl, py=abs(zu-zd)<abs(zd2-zd)?(vRay+dFdyRay*uPx.y)*zu-vRay*zd:vRay*zd-(vRay-dFdyRay*uPx.y)*zd2;
    N=normalize(cross(px,py)); if(dot(N,D)>0.) N=-N;
    col=min(col,(uLCol*max(dot(N,uL),0.)*.318+ambient())*.85); vec3 alb=albedo(col,W,N,v);
    // Water blurs shadows with depth: swap the crisp shadow in the picture for a wide penumbra.
    if(d>.25&&d<14.&&t<40.&&uShadow>.5&&uL.y>0.){ float R=min(.06+.17*d,1.7),sv=0.; vec3 tx=normalize(cross(uL,vec3(0.,0.,1.))),ty=cross(uL,tx); for(int i=0;i<8;i++){ float a=float(i)*2.39996,q=sqrt((float(i)+.5)/8.)*R; sv+=sunVis1(W+uL*.12+tx*cos(a)*q+ty*sin(a)*q); }
      vec3 Es=uLCol*max(dot(N,uL),0.)*.318,Ea=ambient()*.8+.002; float v0=v; v=mix(v,sv/8.,smoothstep(.25,.9,d)); col*=clamp((Es*v+Ea)/(Es*v0+Ea),.3,3.); }
    float lit=clamp(max(uL.y,0.)*3.5,0.,1.)*v*exp(-d*.09),up=smoothstep(-.8,1.,N.y); col*=max(1.+(caustic(W,d)-1.)*lit*.95,.3)*exp(-absU()*d*1.05/mu)*mix(.95,1.45,up)*mix(1.,.35,cave*(1.-v));
    float cw=caveK(W.xz); col+=alb*(lampLight(W,N,absU())+vec3(.018,.06,.12)*uNight*mix(.35,1.,up)*(.35+.65*exp(-t*.12))+vec3(.03,.40,.95)*uCave.w*cw*.26+CYAN*uBioN*(trail(W.xz).g*exp(W.y*.5)*.25)); } // light arrives from above, spread by the surface
  else { t=ts; vec3 P=uCam+D*t; vec4 m=seaAt(P.xz); vec3 tr=trail(P.xz); vec2 s; float var,ha,wk; surf(P.xz,gx,gy,t,m,tr.b,s,var,ha,wk); vec2 ru=ripUv(P.xz); vec4 rp=textureGrad(tR,ru,gx/uRip.z,gy/uRip.z)*ripFade(ru); s+=rp.xy; vec3 n=normalize(vec3(-s.x,1.,-s.y));
    float ci=clamp(dot(D,n),0.,1.),k=1.-1.7689*(1.-ci*ci),F=1.,cw=caveK(P.xz); vec3 trans=vec3(0.);
    if(k>0.){ float ct=sqrt(k),a=(1.33*ci-ct)/(1.33*ci+ct),b=(ci-1.33*ct)/(ci+1.33*ct); F=.5*(a*a+b*b); vec3 T=normalize(1.33*D+(ct-1.33*ci)*n); T.y=max(T.y,.01);
      vec3 c=skyCol(T)*(1.-.9*cw); if(uHasR<-.5){ vec4 q=uVPr*vec4(P+T*40.,1.); vec2 u=q.xy/max(q.w,1e-3)*.5+.5; vec2 e=min(u,1.-u); float in_=q.w>0.?smoothstep(0.,.05,min(e.x,e.y)):0.; if(in_>0.) c=mix(c,min(textureLod(tRefl,u,.5).rgb,vec3(6.)),in_); }
      float o=max(dot(T,uL),0.); c+=uLCol*(6.*pow(o,700.)+.35*pow(o,40.))*sunVis1(P+vec3(0.,.1,0.))*step(0.,uL.y);
      float fc=foamCover(P.xz,m,vec4(0.,.9,0.,0.),swellH(P.xz),1.,ha,wk,tr,rp.w,t,cw),f=fc>.01?lace(P.xz,fc,t):0.; trans=mix(c*1.12,(uLCol*max(uL.y,.05)*.10+ambient()*.5)*vec3(.72,.95,1.)*(1.-.9*cw),f*.75); }
    vec3 R=reflect(D,-n); R.y=min(R.y,-.02); col=trans*(1.-F)+bedMirror(P,normalize(R),S)*F*shade; float bk=max(uBioN,uCave.w*cw); if(bk>.002) col+=sparkle(P.xz,t,max(energy(P.xz),tr.g*.8),cw,bk); if(uSea>.002) col+=seaLight(P.xz,t,n)*(1.-F)*(1.-cw); }
  vec3 tk=exp(-ex*t); col=col*tk+S*(1.-tk); col+=textureLod(tShaft,vUv,0.).rgb; return vec4(col,1.); }
#ifdef SHAFTS
void main(){ gl_FragColor=shafts(); }
#else
void main(){
  float len=length(vRay); vec3 D=vRay/len; float zd=sceneZ(vUv); dFdxRay=dFdx(vRay)/uPx.x; dFdyRay=dFdy(vRay)/uPx.y;
  float tp=min(max(abs(uCam.y),.04)/max(abs(D.y),1e-4),8000.); vec2 P0=uCam.xz+D.xz*tp; vec2 gx=dFdx(P0),gy=dFdy(P0);
  vec3 Wd=uCam+vRay*zd; vec3 N=normalize(cross(dFdx(Wd),dFdy(Wd))); if(dot(N,D)>0.) N=-N;
  bool near=abs(uCam.y)<uTop+.03; vec3 pn=uCam+vRay*uNF.x*1.05; float dh=near?pn.y-hgt(pn.xz):uCam.y;
  vec4 o=dh<0.?below(D,len,zd,gx,gy,N):above(D,len,zd,gx,gy,N);
  if(near){ float w=uPx.y*uNF.x*.6,m=1.-smoothstep(w*2.,w*7.,abs(dh)); o=mix(o,vec4(uTurq*scatterLight(1.)*.6,1.),m*.75); }
  if(any(isnan(o))||any(isinf(o))) o=vec4(0.);
  gl_FragColor=o; }
#endif`;

// The same sea for the lean way of drawing, see core/lean-water.js.
export const LEAN_HEIGHT = /* glsl */`float leanHeight(vec2 p,float r){ vec4 m=seaAt(p); float f=1.-smoothstep(150.,260.,r); return m.r*swellH(p)*f+(r<70.?lap(p,m.g,m.r,-bedAt(p)).x:0.)+(r<16.?ripH(p):0.); }`;
export const LEAN_MAIN = /* glsl */`
void main(){ vec3 P=vP.xyz,V=cameraPosition-P; float t=length(V); V/=t; vec3 D=-V; vec4 m=seaAt(P.xz); float bd=bedAt(P.xz),dr=max(P.y-bd,0.),cave=caveK(P.xz),up=cameraPosition.y>P.y?1.:-1.;
  if(up>0.&&inHole(P.xz,P,vec3(0.,1.,0.))){ gl_FragColor=vec4(0.); return; }
  vec2 gx=dFdx(P.xz),gy=dFdy(P.xz); vec3 tr=trail(P.xz); vec2 s; float var,ha,wk; surf(P.xz,gx,gy,t,m,max(tr.b,tr.r*.6),s,var,ha,wk);
  float rf=0.; { vec2 u=ripUv(P.xz); float f=ripFade(u); if(f>0.){ vec4 q=textureGrad(tR,u,gx/uRip.z,gy/uRip.z)*f; s+=q.xy; rf=q.w; } }
  vec4 lp=t<120.?lap(P.xz,m.g,m.r,dr):vec4(0.); vec3 n=normalize(vec3(-s.x,1.,-s.y)),amb=ambient()*(1.-.9*cave); float vis=t<90.?sunVis1(P+vec3(0.,.05,0.)):1.;
  if(up<0.){ // seen from below
    float ci=clamp(dot(D,n),0.,1.),k=1.-1.7689*(1.-ci*ci),F=1.; vec3 c=vec3(0.); if(k>0.){ float ct=sqrt(k),a=(1.33*ci-ct)/(1.33*ci+ct),b=(ci-1.33*ct)/(ci+1.33*ct); F=.5*(a*a+b*b); vec3 T=normalize(1.33*D+(ct-1.33*ci)*n); T.y=max(T.y,.01); float o=max(dot(T,uL),0.); c=skyCol(T)*(1.-.9*cave)*1.12+uLCol*(6.*pow(o,700.)+.35*pow(o,40.))*vis; }
    float fc=foamCover(P.xz,m,lp,0.,1.,ha,wk,tr,rf,t,cave); if(fc>.02) c=mix(c,(uLCol*max(uL.y,.05)*.10+amb*.5)*vec3(.72,.95,1.),lace(P.xz,fc,t)*.7);
    vec3 S=uL_S(D.y); float bk=max(uBioN,uCave.w*cave); c=c*(1.-F)+S*F*.9; if(bk>.002) c+=sparkle(P.xz,t,max(energy(P.xz),tr.g*.8),cave,bk); if(uSea>.002) c+=seaLight(P.xz,t,n)*(1.-F); vec3 q=exp(-exU()*t); gl_FragColor=vec4(c*q+S*(1.-q),1.); return; }
  float cv=max(dot(n,V),0.),rg=smoothstep(.004,.045,var),F=(.02+.90*pow(1.-cv*(1.-.12*rg),4.8))*(1.-.3*rg); vec3 r=reflect(D,n); r.y=abs(r.y)+.012+.10*rg; r=normalize(r); vec3 refl=mirrored(P,r,.03+.35*sqrt(var))*(1.-.92*cave)*mix(vec3(1.),vec3(.50,.62,.80),rg);
  float soft=smoothstep(0.,.03,dr),deep=smoothstep(6.,13.,dr); vec3 col=refl*F*soft; float a=F*soft;
  // over deep water the bed is no longer seen: the surface carries the colour itself
  if(deep>0.||m.r>.1){ vec3 sc=(uLCol*max(uL.y,.05)*.13*mix(.35,1.,vis)+amb*.75)*(1.+clamp(dot(s,uL.xz)*1.6,-.45,.8)); vec3 un=mix(uTurq,uDeep,smoothstep(2.5,10.,min(dr,14.)))*sc; float back=max(dot(normalize(D.xz+1e-5),uL.xz),0.); un+=uTurq*uLCol*vis*back*smoothstep(.6,3.,ha)*min(wk,1.)*.10; col+=un*(1.-F)*deep; a=mix(a,1.,deep); }
  if(uL.y>0.&&vis>0.){ vec3 H=normalize(V+uL); vec2 e=-H.xz/max(H.y,.05)-s; float s2=var*.5+7e-5,Dn=exp(-dot(e,e)/(2.*s2))/(6.2832*s2*H.y*H.y*H.y*H.y); vec3 g=min(uLCol*(.02+.98*pow(1.-max(dot(V,H),0.),5.))*Dn/(4.*max(cv,.05))*vis,vec3(12.))*soft; col+=g; a=max(a,min(1.,dot(g,vec3(.2)))); }
  float bk=max(uBioN,uCave.w*cave); if(bk>.002){ float e=max(energy(P.xz+n.xz*.3),tr.g*.8)+smoothstep(.35,.95,lp.z)*.55; col+=sparkle(P.xz+n.xz*.3,t,e,cave,bk)*smoothstep(0.,.15,dr)*(1.-F); } if(uSea>.002) col+=seaLight(P.xz+n.xz*.3,t,n)*(1.-cave)*smoothstep(0.,.5,dr);
  float fc=foamCover(P.xz,m,lp,m.r>.02?swellH(P.xz):0.,dr,ha,wk,tr,rf,t,cave); if(fc>.012){ float f=lace(P.xz-s*.35,fc,t)*.92; vec3 lit=uLCol*max(uL.y,.05)*vis*.318+amb*.85; float air=min(fc*fc*.75,.6)*smoothstep(.05,.6,dr); col=mix(col,(uTurq*2.2+.03)*lit*1.15,air); a=mix(a,1.,air); col=mix(col,lit*vec3(.80,.83,.84)*(.80+.20*n.y),f); a=mix(a,1.,f); }
  float edge=smoothstep(0.,.014,dr); float hz=1.-exp(-uFogD*uFogD*t*t),out_=1.-smoothstep(1500.,3300.,${seaFar('t', 'uFogD')}); col=mix(col,uFog*a,hz)*edge*out_; gl_FragColor=vec4(col,a*edge*out_); }`.replace(/uL_S\(D\.y\)/, '(uUw*scatterLight(1.)*exp(-absU()*max(-cameraPosition.y,0.)*.8)*(.42+.95*smoothstep(-.9,1.,D.y))*(1.-.88*cave)+vec3(.0025,.014,.036)*uNight)');
