// The sky shader of the bay. Texture reads per pixel: cumulus 4 per ring (rings overlap little), altocumulus 6, cirrus 3, far coast 4 (only at the horizon), night 3 (only at night).
// All lookups carry their own gradients, so seams, branches and the temporal jitter cannot pick a wrong detail level.
export const FRAG = /* glsl */`
uniform vec3 uZen,uHor,uGlow,uSunDir,uSunCol,uGround;uniform float uNight,uTime,uEnv;varying vec3 vDir;
uniform sampler2D tNoise,tPuffA,tPuffB;uniform vec4 uWx;uniform vec3 uCDir,uCLow,uCHigh,uMoon,uBelt;uniform vec2 uDusk;
const float TAU=6.2831853;
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h32(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
// One ring of cumulus at the distance D (km): repeats n times round the horizon. c = colour times cover, returns what still shines through.
float ring(float D,float n,float seed,float flip,float mk,float az,float tn,vec2 gx,vec2 gy,vec3 R,vec3 F,vec3 back,float fade,float m,inout vec3 c,float T){
 float H=.7854*D/n,base=.9-D*D/12740.,v=(tn*D-base)/H;v-=.05*sin(az*TAU*(n-1.)+seed*4.);if(v<0.||v>1.)return T;
 float u=(az*n+seed*.37+uTime*.000028*n)*flip;vec2 dx=vec2(gx.x*n*flip,gx.y*D/H),dy=vec2(gy.x*n*flip,gy.y*D/H);R*=flip;
 float big=texture2DLodEXT(tNoise,vec2(az*mk+seed*.31+uTime*.000028*mk,seed*.173),4.5).r;float cov=clamp(uWx.x*1.5-.30+(big-.5)*2.3,0.,1.);if(cov<=.01)return T;
 vec4 g=texture2DGradEXT(tNoise,vec2(u*8.,v)*1.9+uTime*vec2(.0007,.0011),dx*vec2(15.2,1.9),dy*vec2(15.2,1.9));
 vec2 q=vec2(u,v)+(g.rg-.5)*vec2(.0022,.017);vec4 A=texture2DGradEXT(tPuffA,q,dx,dy);if(A.a<.004)return T;vec4 B=texture2DGradEXT(tPuffB,q,dx,dy);
 float er=1.-cov,a=A.a*smoothstep(er-.16,er+.16,B.a+(g.a-.5)*.30+(g.g-.5)*.16+.1)*smoothstep(.03,.34,cov);A.rgb/=A.a;B.rgb/=A.a;
 vec3 s=vec3(dot(uCDir,R),uCDir.y,dot(uCDir,F)),w=s*s;float L=w.x*(s.x>0.?A.r:A.g)+w.y*(s.y>0.?A.b:B.r)+w.z*(s.z>0.?B.b:B.g);
 vec3 sky=uZen*.75+uHor*.42,k=uCLow*L*(1.+(1.2+3.*uNight)*pow(m,10.)*(1.-.75*A.a))+sky*(.30*A.b+.16*B.g+.10*(A.r+A.g))+(uGround*.5+uHor*.10)*B.r*.5;
 c+=T*a*mix(back,k,fade);return T*(1.-a);}
vec4 shell(vec3 d,float h,vec3 dx,vec3 dy,out vec4 g){float u=max(d.y,0.)*6371.,k=12742.*h+h*h,s=sqrt(u*u+k),t=k/(s+u),q=-6371.*t/s;g=vec4(dx.xz*t+d.xz*q*dx.y,dy.xz*t+d.xz*q*dy.y);return vec4(d.xz*t,t,0.);}
vec3 stars(vec3 d,float N,float px,float rare,float power){vec3 a=abs(d);vec2 p;float f,mx;if(a.x>a.y&&a.x>a.z){p=d.yz/a.x;f=d.x>0.?1.:2.;mx=a.x;}else if(a.y>a.z){p=d.xz/a.y;f=d.y>0.?3.:4.;mx=a.y;}else{p=d.xy/a.z;f=d.z>0.?5.:6.;mx=a.z;}
 vec2 g=(p+1.)*.5*N,i=floor(g);vec3 h=h32(i+f*157.);float e=h12(i*1.7+f*91.+3.);if(e>rare)return vec3(0.);float r=length((fract(g)-.22-.56*h.xy)*2./N)*mx,s=max(px*.72,.0006),b=.03+pow(h.z,power+1.);
 b*=min(1.,1.3e-6/(s*s))*(1.+.12*sin(uTime*(.7+h.x)+h.y*40.));float c=fract(h.z*37.+h.x*11.);return b*exp(-r*r/(2.*s*s))*mix(vec3(1.,.80,.62),vec3(.70,.83,1.),smoothstep(.1,.75,c));}
void main(){vec3 v3=vDir-cameraPosition,d=normalize(v3),dx=dFdx(d),dy=dFdy(d);float up=max(d.y,0.),px=max(length(dx),length(dy));
 float hh=max(dot(d.xz,d.xz),1e-5),hl=sqrt(hh);vec3 F=vec3(d.x,0.,d.z)/hl;float m=max(dot(d,uSunDir),0.),s=dot(F.xz,uSunDir.xz)/max(length(uSunDir.xz),.05);
 // air: deep blue above, pale haze low down; towards the evening the light gathers around the sun and a rose band rises opposite
 float dep=1.-exp(-3.1*up-1.6*up*up);vec3 c=mix(uHor*mix(vec3(.60,.88,1.08),vec3(1.),exp(-up*17.)),uZen,dep);
 float side=clamp(s*.5+.5,0.,1.),low=smoothstep(-.10,.03,d.y);c*=mix(vec3(1.),mix(vec3(.62,.70,.88),vec3(1.05,1.,.96),side),uDusk.x*(1.-.6*dep));
 c+=uGlow*low*(uDusk.y*side*side*side*exp(-up*11.)+.16*pow(m,5.)+.32*pow(m,36.)+1.6*pow(m,500.));
 float bh=(up-.15)/.10;c+=uBelt*(1.-side)*(1.-side)*exp(-bh*bh);
 vec3 clear=c;
 if(uEnv>.5){vec3 w=uCHigh*.55+(uZen+uHor)*.22;c=mix(c,w,.55*clamp(uWx.y*1.2,0.,1.)*smoothstep(.04,.3,up)+.12*uWx.z*smoothstep(.05,.4,up));c=mix(c,uCLow*.45+(uZen+uHor)*.2,.42*uWx.x*smoothstep(.03,.08,up)*(1.-smoothstep(.16,.36,up)));
  c+=uNight*vec3(.05,.06,.09)*pow(max(dot(d,uMoon),0.),24.);c=mix(c,uGround,smoothstep(.0,-.12,d.y));gl_FragColor=vec4(c,1.);return;}
 float T=1.;vec3 cl=vec3(0.);
 if(d.y>0.){vec3 R=vec3(-F.z,0.,F.x);float az=atan(d.z,d.x)/TAU,tn=d.y/hl;vec2 gx=vec2((d.x*dx.z-d.z*dx.x)/hh/TAU,(dx.y-tn*dot(F.xz,dx.xz))/hl),gy=vec2((d.x*dy.z-d.z*dy.x)/hh/TAU,(dy.y-tn*dot(F.xz,dy.xz))/hl);float cm=max(dot(d,uCDir),0.);
  if(uWx.x>.01&&tn<.43){T=ring(7.5,3.,1.,1.,2.,az,tn,gx,gy,R,F,clear,.93,cm,cl,T);if(T>.02)T=ring(17.,7.,2.6,-1.,5.,az,tn,gx,gy,R,F,clear,.78,cm,cl,T);if(T>.02)T=ring(38.,16.,5.2,1.,7.,az,tn,gx,gy,R,F,clear,.50,cm,cl,T);}
  if(uWx.y>.01&&T>.02){vec4 g,p=shell(d,3.2,dx,dy,g);p.xy+=uTime*vec2(.006,.0026);mat2 M=mat2(.94,.34,-.34,.94);vec2 st=vec2(1./uWx.w,1.),q=M*p.xy*st;g=vec4(M*g.xy*st,M*g.zw*st);
   float la=texture2DGradEXT(tNoise,q/43.+.21,g.xy/43.,g.zw/43.).r,mi=texture2DGradEXT(tNoise,q.yx/12.7,g.yx/12.7,g.wz/12.7).r,ce=texture2DGradEXT(tNoise,q/5.1,g.xy/5.1,g.zw/5.1).g,fi=texture2DGradEXT(tNoise,q/2.3+mi*.1,g.xy/2.3,g.zw/2.3).a;
   float b=uWx.y*1.5-.62+(la-.5)*1.25,n=b+(mi-.5)*.95+(ce-.5)*.62+(fi-.5)*.20;
   if(n>0.){vec2 o=M*(uCDir.xz/max(length(uCDir.xz),.25))*(.10+.10*(1.-uCDir.y));float n2=b+(texture2DGradEXT(tNoise,(q+o*2.).yx/12.7,g.yx/12.7,g.wz/12.7).r-.5)*.95+(texture2DGradEXT(tNoise,(q+o)/5.1,g.xy/5.1,g.zw/5.1).g-.5)*.62;
    float a=smoothstep(0.,.42,n)*.96,li=exp(-1.05*max(n2+.05,0.))*mix(1.06,.80,smoothstep(.15,.9,n)),fa=exp(-p.z/38.);vec3 k=uCHigh*li*(1.+1.2*pow(cm,8.)*(1.-a*.7))+(uZen*.5+uHor*.5)*.42;a*=smoothstep(.0,.05,d.y);cl+=T*a*mix(clear,k,fa);T*=1.-a;}}
  if(uWx.z>.01&&T>.02){vec4 g,p=shell(d,8.,dx,dy,g);p.xy+=uTime*vec2(.009,.004);mat2 M=mat2(.80,-.60,.60,.80);vec2 q=M*p.xy;g=vec4(M*g.xy,M*g.zw);vec4 w=texture2DGradEXT(tNoise,q/95.+.4,g.xy/95.,g.zw/95.);
   vec2 z=vec2(1./46.,1./30.);float f=texture2DGradEXT(tNoise,q*z+vec2((w.b-.5)*.02,(w.r-.5)*.17),g.xy*z,g.zw*z).b,f2=texture2DGradEXT(tNoise,q.yx/17.+w.r*.4,g.yx/17.,g.wz/17.).r;
   float a=smoothstep(.32,1.05,f*.72+f2*.34+(w.r-.5)*.9+uWx.z*.62-.40);a*=(.30+.5*a)*smoothstep(.0,.10,d.y)*min(1.,uWx.z*4.);vec3 k=uCHigh*(.92+.9*pow(cm,6.))+uHor*.14;cl+=T*a*mix(clear,k,exp(-p.z/110.));T*=1.-a;}}
 if(uNight>.004&&d.y>-.01&&T>.02){float x=smoothstep(-.01,.24,d.y)*uNight*uNight*uNight;vec3 st=vec3(0.);
  const vec3 P=vec3(.602,.391,.696),E1=vec3(-.545,.838,0.),E2=vec3(-.583,-.380,.718);float b=dot(d,P),lo=atan(dot(d,E2),dot(d,E1)),cen=.5+.5*cos(lo-.5);vec2 q=vec2(lo/TAU*3.,b*.62);
  float n1=texture2DLodEXT(tNoise,q,0.).r,n2=texture2DLodEXT(tNoise,q*vec2(3.,2.6)+.3,0.).r,bb=b+(n1-.5)*.10,band=exp(-bb*bb*mix(34.,17.,cen)),dust=smoothstep(.28,.68,n1*.42+n2*.58+.55*abs(bb+.02)*(3.-cen))*.75+.25;
  float mw=band*dust*(.35+.65*cen);st+=mw*mix(vec3(.020,.024,.036),vec3(.040,.034,.030),cen*band)*(.6+.8*n2);
  st+=stars(d,34.,px,.42,6.)*1.5+stars(d.zxy,105.,px,.36,7.)*.6;if(mw>.03)st+=stars(d.yzx,230.,px,.62*mw,5.)*.30;
  float mm=dot(d,uMoon),r2=2.-2.*mm;const float RM=.0155;float disc=1.-smoothstep(RM-px*1.2,RM+px*1.2,sqrt(max(r2,0.)));
  if(disc>0.){vec3 e=normalize(cross(uMoon,vec3(0.,1.,0.))),w=cross(e,uMoon);vec2 f=vec2(dot(d,e),dot(d,w))/RM;float ma=texture2DLodEXT(tNoise,f*.085+.27,1.).r;st=mix(st,vec3(.78,.75,.67)*mix(.48,1.,smoothstep(.36,.60,ma))*(1.-.22*dot(f,f)),disc);x=max(x,uNight*disc*smoothstep(-.01,.05,d.y));}
  clear+=(st+(vec3(.10,.115,.14)*exp(-r2*700.)+vec3(.030,.036,.050)*exp(-r2*28.))*(1.-disc))*x;}
 clear+=uSunCol*6.*smoothstep(.99990,.99996,m)*(1.-uNight)*step(-.012,uSunDir.y);
 c=clear*T+cl;
 // the far shore: two chains and a low island over the open sea, faint in the haze
 if(d.y<.05&&d.y>-.006&&d.x>-.3){float a=atan(d.z,d.x),e=abs(dx.y)+abs(dy.y)+1e-5;vec2 g=vec2(px*.5,0.);
  float r1=texture2DGradEXT(tNoise,vec2(a*.42+.13,.31),g*.42,g*0.).r,r2=texture2DGradEXT(tNoise,vec2(a*1.9,.77),g*1.9,g*0.).r,r3=texture2DGradEXT(tNoise,vec2(a*.55+.6,.12),g*.55,g*0.).r,r4=texture2DGradEXT(tNoise,vec2(a*2.7+.2,.53),g*2.7,g*0.).r;
  float w1=smoothstep(-.215,-.42,a)*smoothstep(-1.45,-1.0,a)+.72*smoothstep(.40,.60,a)*smoothstep(1.35,1.0,a),w2=smoothstep(-.245,-.60,a)*smoothstep(-1.6,-1.1,a)+smoothstep(.30,.66,a)*smoothstep(1.5,1.1,a),is=max(1.-pow(abs(a-.075)/.085,2.),0.);
  float hN=w1*(.005+.026*smoothstep(.22,.85,r1)+.007*(r2-.4))+sqrt(is)*(.0032+.0050*smoothstep(-.02,.09,.08-abs(a-.052))*(.6+.8*r2)),hF=w2*(.012+.026*smoothstep(.2,.9,r3)+.005*(r4-.4));
  vec3 haze=mix(clear,uHor,.35);float hz=exp(-up*70.);c=mix(c,haze*mix(vec3(.44,.61,.83),vec3(.72,.82,.93),hz),smoothstep(-e,e,hF-d.y));c=mix(c,haze*mix(vec3(.23,.39,.62),vec3(.46,.62,.82),hz)*(.95+.1*r4),smoothstep(-e,e,hN-d.y));}
 // under the horizon (seen only where the sea ends): the colour of the haze
 c=mix(c,mix(uZen,uHor,.6),smoothstep(0.,-.003,d.y));
 gl_FragColor=vec4(max(c,vec3(0.)),1.);}`;
// Soft shadows of drifting clouds, 0.6..1, for the direct sunlight on ground and sea. xz = world position in metres. One texture read.
export const CLOUD_SHADOW = /* glsl */`
uniform sampler2D tCloudSh;uniform vec4 uCloudSh;uniform float uCloudTime;
float cloudLight(vec2 xz){vec2 p=(xz-uCloudSh.xy*uCloudTime)/1500.;float n=texture2DLodEXT(tCloudSh,p,2.5).r;return 1.-uCloudSh.w*smoothstep(uCloudSh.z,uCloudSh.z+.16,n);}`;
