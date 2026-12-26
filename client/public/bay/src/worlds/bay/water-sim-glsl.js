// Small passes of the sea: wave tiles, foam and noise tile, caustics, ripples around the player, long trails, particles.
import { BED_GLSL } from '../../island/seaLayers.js';
import { GLSL_NOISE } from '../../core/noise.js';
export const N_WAVES = 48, MAX_BODIES = 10, MAX_DROPS = 24, MAX_STAMPS = 12;
export const VS_QUAD = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

// Tileable wave patch: slopes in rg, squared slope in b (its mips give the lost variance), height in a (1 = rms).
// uChop > 0 pulls the water towards the crests, which makes them narrow and steep and the troughs wide.
export const FS_TILE = /* glsl */`
varying vec2 vUv; uniform vec4 uW[${N_WAVES}]; uniform float uSize,uChop,uInv;
void main(){ vec2 p=vUv*6.28318531,q=p; float K=6.28318531/uSize;
  if(uChop>0.){ vec2 d=vec2(0.); for(int i=0;i<${N_WAVES};i++){ vec4 w=uW[i]; d+=w.xy*inversesqrt(dot(w.xy,w.xy))*(w.w*cos(dot(w.xy,p)-w.z)); } q=p-d*uChop*K; }
  vec2 s=vec2(0.); float h=0.; vec3 J=vec3(0.);
  for(int i=0;i<${N_WAVES};i++){ vec4 w=uW[i]; float a=dot(w.xy,q)-w.z,sn=sin(a); s+=w.xy*(w.w*cos(a)); h+=w.w*sn; J+=vec3(w.x*w.x,w.y*w.y,w.x*w.y)*(w.w*sn*inversesqrt(dot(w.xy,w.xy))); }
  s*=K; J*=uChop*K; float xx=1.-J.x,zz=1.-J.y,xz=-J.z,det=max(xx*zz-xz*xz,.22); if(uChop>0.) s=vec2(zz*s.x-xz*s.y,xx*s.y-xz*s.x)/det;
  s/=max(1.,length(s)/.75); gl_FragColor=vec4(s,dot(s,s),h*uInv); }`;

// Drawn once. r foam lace (threshold it: high = the last bubbles to go), g fine bubbles, b soft clouds, a a second set of clouds.
export const FS_NOISE = /* glsl */`
varying vec2 vUv;
vec2 hh(vec2 p,float n){ p=mod(p,n); vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33+n); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p,float n){ p*=n; vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i,n).x,hh(i+vec2(1,0),n).x,f.x),mix(hh(i+vec2(0,1),n).x,hh(i+vec2(1,1),n).x,f.x),f.y); }
float fb(vec2 p,float n){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(p+float(i)*.137,n); n*=2.; a*=.52; } return s; }
float web(vec2 p,float n){ p*=n; vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),o=hh(i+g,n); float d=length(g+o-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return 1.-smoothstep(0.,.5,b-a); }
void main(){ vec2 u=vUv; vec2 w=vec2(fb(u+.3,5.),fb(u+.71,5.))-.5; vec2 p=u+w*.12; float c=fb(u,4.),c2=fb(u+.45,3.);
  float l=.50*web(p,9.)+.30*web(p+w*.05,21.)+.20*web(p,47.); l=l*.62+.75*(fb(u+.2,11.)-.25)*.62+.30*(c-.5);
  gl_FragColor=vec4(clamp(l,0.,1.),web(p,61.)*.6+vn(p,150.)*.4,smoothstep(.18,.80,c),smoothstep(.18,.80,c2)); }`;

// Refracted light mesh: every grid cell is moved by the slope above it, brightness = how much it shrank.
export const VS_CAUSTIC = /* glsl */`
uniform sampler2D tB; uniform float uFocus; varying vec2 vOld;
void main(){ vec2 u=position.xy; vOld=u; vec2 s=textureLod(tB,u,3.).xy; gl_Position=vec4((u+s*uFocus)*2.-1.,0.,1.); }`;
export const FS_CAUSTIC = /* glsl */`
varying vec2 vOld; uniform float uRes;
void main(){ vec2 a=dFdx(vOld),b=dFdy(vOld); gl_FragColor=vec4(min(abs(a.x*b.y-a.y*b.x)*uRes*uRes,12.)); }`;

export const BODY = /* glsl */`
float hullW(float z,float L,float W){ float k=z/L; return W*pow(max(1.-k*k,0.),.6); }
float bodyMask(vec2 p,vec4 b,vec2 s){ vec2 d=p-b.xy; float x=dot(d,b.zw),z=dot(d,vec2(-b.w,b.z)); if(abs(z)>s.x) return 0.; float e=1.-smoothstep(s.x*.72,s.x,abs(z)); return smoothstep(-.28,.42,hullW(z,s.x,s.y)-abs(x))*e; }`;

// Wave equation on a window that scrolls with the player. r height, g velocity per step, b foam, a stirred energy (the glow).
// uD: x, z, radius (negative: stir only), strength.
export const FS_SIM = /* glsl */`
varying vec2 vUv; uniform sampler2D tS; uniform vec2 uShift,uCentre; uniform float uSize,uRes,uC; uniform int uNB,uND;
uniform vec4 uB0[${MAX_BODIES}],uB1[${MAX_BODIES}],uBS[${MAX_BODIES}],uD[${MAX_DROPS}];
${BODY}
${BED_GLSL}
vec4 S(vec2 o){ vec2 u=vUv+uShift+o/uRes; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) return vec4(0.); return textureLod(tS,u,0.); }
void main(){
  vec2 p=uCentre+(vUv-.5)*uSize; vec4 c=S(vec2(0.)),l=S(vec2(-1,0)),r=S(vec2(1,0)),d=S(vec2(0,-1)),u=S(vec2(0,1));
  float bed=bedAt(p);
  float k=uC*clamp(-bed*1.6,.12,1.);
  c.y+=k*(l.x+r.x+d.x+u.x-4.*c.x)+.05*((l.y+r.y+d.y+u.y)*.25-c.y)-.0045*c.x; c.y*=.9962; c.x=(c.x+c.y)*.9992;
  c.z=mix(c.z,(l.z+r.z+d.z+u.z)*.25,.12)*.9925; c.w=mix(c.w,(l.w+r.w+d.w+u.w)*.25,.06)*.989+smoothstep(.0022,.011,abs(c.y))*.045;
  for(int i=0;i<uNB;i++){ vec2 q=p-uB1[i].xy; if(dot(q,q)>(uBS[i].x+1.)*(uBS[i].x+1.)) continue; float a=bodyMask(p,uB0[i],uBS[i].xy),b=bodyMask(p,uB1[i],uBS[i].xy); float m=b-a; c.x+=m*uBS[i].z; c.z+=(max(m,0.)*.8+max(-m,0.)*1.6)*uBS[i].w; c.w+=abs(m)*2.8; }
  for(int i=0;i<uND;i++){ vec2 e=(p-uD[i].xy)/uD[i].z; float q=dot(e,e); if(q<9.){ float g=exp(-q); if(uD[i].z<0.){ c.w+=uD[i].w*g; continue; } c.x-=uD[i].w*(1.-q)*g; c.z+=max(abs(uD[i].w)-.012,0.)*9.*g; c.w+=min(abs(uD[i].w)*22.,.9)*g; } }
  vec2 ed=abs(vUv-.5)*2.; float sp=smoothstep(.86,1.,max(ed.x,ed.y)); c.xy*=1.-.12*sp; c.z*=1.-.05*sp;
  c*=1.-smoothstep(-.02,.10,bed);
  c.x=clamp(c.x,-.25,.25); c.y=clamp(c.y,-.1,.1); c.z=clamp(c.z,0.,1.5); c.w=clamp(c.w,0.,1.);
  gl_FragColor=c; }`;
// Slopes, height and foam of the ripple window, filterable and mipmapped.
export const FS_DERIVE = /* glsl */`
varying vec2 vUv; uniform sampler2D tS; uniform float uRes,uSize;
vec4 T(float x,float y){ return textureLod(tS,vUv+vec2(x,y)/uRes,0.); }
void main(){ vec4 c=T(0.,0.);
#ifdef GLOW
  gl_FragColor=vec4((T(.5,.5).w+T(-.5,.5).w+T(.5,-.5).w+T(-.5,-.5).w)*.25);
#else
  float k=uRes/(8.*uSize),a=T(-1.,-1.).x,b=T(1.,-1.).x,d=T(-1.,1.).x,e=T(1.,1.).x;
  vec2 s=vec2(b+e+2.*T(1.,0.).x-a-d-2.*T(-1.,0.).x,d+e+2.*T(0.,1.).x-a-b-2.*T(0.,-1.).x)*k; s/=1.+1.8*length(s);
  gl_FragColor=vec4(s,c.x,c.z);
#endif
}`;
// Long memory of the water, 0.75 m per texel: r foam, g glow, b smoothed chop behind boats.
export const FS_TRAIL = /* glsl */`
varying vec2 vUv; uniform sampler2D tS; uniform vec2 uShift,uCentre; uniform float uSize,uDt,uPx; uniform int uN; uniform vec4 uA[${MAX_STAMPS}],uB[${MAX_STAMPS}];
void main(){ vec2 u=vUv+uShift; vec4 c=vec4(0.); if(all(greaterThan(u,vec2(uPx)))&&all(lessThan(u,vec2(1.-uPx)))){ c=textureLod(tS,u,0.); vec4 n=(textureLod(tS,u+vec2(uPx,0.),0.)+textureLod(tS,u-vec2(uPx,0.),0.)+textureLod(tS,u+vec2(0.,uPx),0.)+textureLod(tS,u-vec2(0.,uPx),0.))*.25; c=mix(c,n,min(uDt*vec4(.5,.8,.35,0.),.2)); }
  c*=exp(-uDt*vec4(.075,.42,.045,0.)); vec2 p=uCentre+(vUv-.5)*uSize;
  for(int i=0;i<uN;i++){ vec2 a=p-uA[i].xy,b=uA[i].zw-uA[i].xy; float d=length(a-b*clamp(dot(a,b)/max(dot(b,b),1e-4),0.,1.))/uB[i].x,w=exp(-d*d*1.6); c.rgb=max(c.rgb,uB[i].yzw*w); }
  gl_FragColor=c; }`;

export const FS_BLUR = /* glsl */`
varying vec2 vUv; uniform sampler2D tI; uniform vec2 uPx;
void main(){ float z=textureLod(tI,vUv,0.).a; vec3 s=vec3(0.); float n=0.; for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){ vec4 c=textureLod(tI,vUv+vec2(x,y)*uPx,0.); float w=1./(1.+max(abs(c.a-z)/(.08*z+.05)-1.,0.)*4.); s+=c.rgb*w; n+=w; } gl_FragColor=vec4(s/n,z); }`;

export const VS_MOTES = /* glsl */`
uniform vec3 uCam,uCol,uLampD,uRip; uniform vec4 uLampP,uPl,uCave; uniform float uT,uH,uBioN; uniform sampler2D tG; attribute float seed; varying vec3 vC; varying float vZ;
void main(){ vec3 p=position+vec3(sin(uT*.13+seed*40.)*.25+uT*.018,sin(uT*.21+seed*70.)*.12,cos(uT*.11+seed*55.)*.25);
#ifdef GLOW
  vec3 cc=uPl.w>.5?uPl.xyz:uCam; p=cc+mod(p-cc+3.,6.)-3.;
#else
  p=uCam+mod(p-uCam+5.,10.)-5.;
#endif
  vec4 v=viewMatrix*vec4(p,1.); vZ=-v.z; gl_Position=projectionMatrix*v;
  float s=(.0022+.005*seed*seed)*uH/max(vZ,.2); gl_PointSize=clamp(s,1.2,14.); float near=smoothstep(.15,.6,vZ)*smoothstep(-.02,-.15,p.y)*min(1.,s/1.2);
#ifdef GLOW
  vec2 u=(p.xz-uRip.xy)/uRip.z+.5; float cv=1.-smoothstep(uCave.z,uCave.z+4.,length(p.xz-uCave.xy)); float e=textureLod(tG,u,0.).x*(exp(-pow(abs(p.y-uPl.y)*1.5,2.))*uPl.w+exp(p.y*2.5)); e=max(e*1.5-.4*seed,cv*max(0.,seed-.55)*.6)*(.55+.45*sin(uT*(2.+5.*seed)+seed*90.));
  vC=vec3(.06,.7,1.)*near*min(e*1.6,1.)*max(uBioN,cv*uCave.w)*exp(-.10*vZ); if(e<=0.) gl_Position=vec4(2.,2.,2.,1.);
#else
  float a=(1.-smoothstep(3.5,5.,length(v.xyz)))*near*(.35+.65*seed); vec3 q=p-uLampP.xyz; float d=length(q);
  vC=(uCol+vec3(1.,.86,.64)*uLampP.w*smoothstep(.80,.97,dot(q,uLampD)/max(d,.01))*2.2/(d*d+1.5))*a;
#endif
}`;
export const FS_MOTES = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uPx,uNF; varying vec3 vC; varying float vZ;
void main(){ float z=uNF.x*uNF.y/(uNF.y-textureLod(tDepth,gl_FragCoord.xy*uPx,0.).x*(uNF.y-uNF.x)); if(z<vZ) discard; float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*smoothstep(1.,.2,r),1.); }`;
export { GLSL_NOISE };
