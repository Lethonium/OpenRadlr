// One shading library for ground, rocks, cave and distant land, patched into MeshStandardMaterial.
// Far ground reads two baked world pictures and one noise. Within about 50 m it is composed from scanned layers, front to back: what is fully covered is never read.
import * as THREE from '../../../lib/three.module.min.js';
import { terrainTextures, LAYER, COLORS } from './terrain-textures.js';
import { TILE, SCANS } from './terrain-scan.js'; import { BED } from './terrain-maps.js'; import * as L from './layout.js';
const f = (v) => v.toFixed(4), v3 = (...a) => `vec3(${a.map(f).join(',')})`;
// rows of the rotation that lays the beds level
const BY = BED.clone(), BX = new THREE.Vector3(1, 0, 0).addScaledVector(BY, -BY.x).normalize(), BZ = new THREE.Vector3().crossVectors(BX, BY);
const mouth = [L.CAVE.mouth[0], 0.3, L.CAVE.mouth[1] + 2], pool = [L.CAVE.shaft[0], -0.5, L.CAVE.shaft[1]];
const LIB = /* glsl */`
#define L_SCAN ${LAYER.scan}.
#define L_SLOPE ${LAYER.slope}.
#define T_SCAN ${TILE.toFixed(2)}
#define S_ROT mat2(.7986,.6018,-.6018,.7986)
#define BEDS mat3(${[BX.x, BY.x, BZ.x, BX.y, BY.y, BZ.y, BX.z, BY.z, BZ.z].map(f).join(',')})
varying vec3 vW,vNw;uniform highp sampler2DArray tLay;uniform sampler2D tNoise,tWC,tWN,tW0,tW1;uniform vec3 uMean[${SCANS.length}];uniform vec4 uPlace;uniform float uShore;uniform vec3 uSunCol;
vec3 gC,gN,gE,gDx,gDy,gT;float gR,gAO,gD;vec2 gP,uA,uB,xA,yA,xB,yB;
${COLORS}
// Distance that picks the detail level. Reflections (camera below the sea, land above it) always take the cheap path.
void setup(){gE=vec3(0.);gDx=dFdx(vW)*MIP;gDy=dFdy(vW)*MIP;gD=length(vW-cameraPosition)+(cameraPosition.y<0.&&vW.y>.5?400.:0.);}
#ifdef LEAN
#define CUT .30
#define LEAN_K(k) 0.
#else
#define CUT .16
#define LEAN_K(k) (k)
#endif
void project3(vec3 n){vec3 w=pow(abs(n),vec3(5.));w=max(w/(w.x+w.y+w.z)-CUT,0.);gT=w/(w.x+w.y+w.z);}
void tri(float t,vec3 q,vec3 x,vec3 y,float s,out vec3 g,out vec2 hv){g=vec3(0.);hv=vec2(0.);q*=s;x*=s;y*=s;
 if(gT.y>0.){vec4 b=TL(t,q.xz,x.xz,y.xz);g+=gT.y*vec3(b.x*2.-1.,0.,b.y*2.-1.);hv+=gT.y*b.zw;}
 if(gT.x>0.){vec4 a=TL(t,q.zy+.37,x.zy,y.zy);g+=gT.x*vec3(0.,a.y*2.-1.,a.x*2.-1.);hv+=gT.x*a.zw;}
 if(gT.z>0.){vec4 c=TL(t,q.xy+.71,x.xy,y.xy);g+=gT.z*vec3(c.x*2.-1.,c.y*2.-1.,0.);hv+=gT.z*c.zw;}}
// kind 0 = tan bedded rock, 1 = grey karst; k = 1 close, 0 far: fine scales fade out and are then not read
void rockSurf(vec3 p,vec3 n,float kind,float k,float fine,float nz,out vec3 c,out vec3 g,out float h){
 bool st=kind<.5;float l=st?1.:0.;vec3 q=p,x=gDx,y=gDy,m=n;if(st){q=BEDS*p;x=BEDS*x;y=BEDS*y;m=BEDS*n;}project3(m);
 vec3 g1=vec3(0.),g2;vec2 a=vec2(.62,.5),b;tri(l,q,x,y,.093,g2,b);if(k>0.){vec2 t;tri(l,q,x,y,.31,g1,t);a=mix(a,t,k);}
 g=g1*k+g2*.9;h=a.x*.6+b.x*.4;c=st?strataC(a,b,nz):karstC(a,b,nz);
 float s=smoothstep(.50,.66,nz)*smoothstep(.70,.36,b.x)*(st?.45:.9);if(s>0.)c=mix(c,stainC(clamp(a.x*.7+a.y*.3,0.,1.))*mix(.5,1.05,smoothstep(.2,.55,a.x)),s);
 if(LEAN_K(fine)>0.){vec3 e;vec2 t;tri(l,q,x,y,1.31,e,t);g+=e*.8*fine;c*=mix(1.,(.66+.62*t.y)*mix(.50,1.10,smoothstep(.25,.6,t.x)),fine);h=mix(h,h*.75+t.x*.25,fine);}
 if(st)g=g*BEDS;}
float swellAt(vec2 w){if(w.x>900.)return .62*mix(.3,1.,smoothstep(80.,190.,distance(w,vec2(1450.,1092.))))*mix(.3,1.,smoothstep(55.,115.,distance(w,vec2(2136.,463.)))); // Beach Island: calm in its harbour and at the salt pans
 float s=clamp(.12+.88*smoothstep(120.,460.,w.x)+.5*smoothstep(300.,330.,w.y)*smoothstep(120.,260.,w.x),0.,1.);
 if(w.x>390.){vec2 a=(w-vec2(${L.ISLE.x.toFixed(1)},${L.ISLE.z.toFixed(1)}))/vec2(72.,96.);if(dot(a,a)<1.)s*=mix(.4,.85,smoothstep(445.,492.,w.x));else if(distance(w,vec2(${L.ROCK.x.toFixed(1)},${L.ROCK.z.toFixed(1)}))<46.)s*=.5;}return s;} // a narrower dark band where the islands are calm
// What the sea does to rock: dark algae in the wash, a white crust of salt and barnacles above it, brown turf below. k = how much of the pixel is rock.
void washed(vec3 p,float h,float n,float k,inout vec3 c,inout float r){float y=p.y;if(y>7.||k<=0.||uShore<.5)return;float sw=swellAt(p.xz),top=.24+2.1*sw*sw+(n-.5)*(.35+1.5*sw)+(h-.5)*.3;
 float crust=smoothstep(top*.95,top*1.15+.1,y)*(1.-smoothstep(top*1.2+.25,top*2.1+.9,y))*smoothstep(.38,.60,h*.6+n*.5);c=mix(c,vec3(.66,.64,.60)*(.52+.6*h),crust*mix(.18,.75,smoothstep(.2,.6,sw))*k);
 float dark=1.-smoothstep(top*.72,top,y);vec3 d=mix(c*vec3(.20,.17,.135),vec3(.020,.018,.011),.55)+vec3(.012,.010,.006)*h;d=mix(d,vec3(.150,.125,.045)*(.35+.9*h),(1.-smoothstep(-.05,.18+.3*sw,y))*smoothstep(.45,.62,n));
 float un=1.-smoothstep(-.9,-.15,y);d=mix(d,mix(c*vec3(.52,.50,.36),vec3(.105,.090,.034)*(.45+1.1*h),smoothstep(.36,.62,n+.1)),un);c=mix(c,d,dark*k);r=mix(r,.38,k*(1.-smoothstep(.0,.35+.7*sw,y)));}
vec3 decodeC(vec4 a){return a.rgb*a.rgb*.6667;}
vec3 decodeN(vec4 a){vec2 n=a.xy*2.-1.;return vec3(n.x,sqrt(max(.02,1.-dot(n,n))),n.y);}
// One scanned layer: colour and height, slope. Two turned copies meet along a noise line, so the tile never shows; most pixels read one.
void scan(float m,float s,float tb,float par,out vec4 ch,out vec2 g){float n=L_SLOPE+floor(m*.5),o=mod(m,2.);vec4 a=vec4(0.),b=a;vec2 ga=vec2(0.),gb=ga;
 if(tb<1.){vec2 u=uA*s;if(par>0.)u+=gP*(.62-TL(L_SCAN+m,u,xA*s,yA*s).a)*par;a=TL(L_SCAN+m,u,xA*s,yA*s);vec4 q=TL(n,u,xA*s,yA*s);ga=(o>.5?q.zw:q.xy)*2.-1.;}
 if(tb>0.){vec2 u=uB*s;if(par>0.)u+=S_ROT*gP*(.62-TL(L_SCAN+m,u,xB*s,yB*s).a)*par;b=TL(L_SCAN+m,u,xB*s,yB*s);vec4 q=TL(n,u,xB*s,yB*s);gb=((o>.5?q.zw:q.xy)*2.-1.)*S_ROT;}
 float k=tb<=0.?0.:tb>=1.?1.:smoothstep(.35,.65,tb+(b.a-a.a)*.5);ch=mix(a,b,k);g=mix(ga,gb,k);ch.rgb*=ch.rgb*.625;}
float cover(float w,float h){return smoothstep(1.-w-.14,1.-w+.14,h*.84+.08);} // the high parts of a layer come first
vec3 toward(int m,vec3 c,float k){return mix(vec3(1.),clamp(c/uMean[m],.3,2.2),k);}
`;
// Lean: beyond a few metres the baked picture of the world and one noise, close by the one scanned layer that weighs most here.
// Rock is always the grey one: the lines of the bedded one, not turned to lie level here, look like wood.
const GROUND = /* glsl */`
#ifdef LEAN
{setup();vec3 p=vW;float y=p.y;vec2 uW=(p.xz-uPlace.xy)/uPlace.z+.5;vec4 wc=TG(tWC,uW,gDx.xz/uPlace.z,gDy.xz/uPlace.z),wn=TG(tWN,uW,gDx.xz/uPlace.z,gDy.xz/uPlace.z),nf=TG(tNoise,p.xz*.19,gDx.xz*.19,gDy.xz*.19);
 vec3 fc=decodeC(wc),n=decodeN(wn),c=fc*(.62+.42*nf.a+.34*nf.r)*(.80+.4*wn.b),N=wc.a>.3?normalize(n-vec3(nf.g-.5,0.,nf.b-.5)*.9*wc.a):n;float r=.93,ao=wn.a,near=NEAR_K*(1.-smoothstep(9.,17.,gD));
 if(near>0.){vec4 W0=textureLod(tW0,uW,0.),W1=textureLod(tW1,uW,0.);float wv=(nf.r-.5)*.4,land=step(-.08,y);float w[7];w[0]=.30;w[1]=W0.b*(.75+.5*nf.b);w[2]=W0.a*(.8+.6*nf.a);w[3]=(W0.g+wv)*land*1.2;w[4]=W1.r*land;w[5]=W1.g*1.1;w[6]=y<.1?.6:0.;float rk=W0.r+wv*.7;int m=0;float b=w[0],s=0.;for(int i=1;i<7;i++){if(w[i]>b){s=b;b=w[i];m=i;}else s=max(s,w[i]);}
  vec4 t;vec3 g;if(rk>max(b,.35)){s=b;b=rk;project3(n);vec3 q;vec2 a;tri(0.,p,gDx,gDy,.31,q,a);t=vec4(fc*(.55+.95*a.x*.6+.5*a.y*.6),a.x);g=q;}else{int side=n.y>.76?0:abs(n.x)>abs(n.z)?1:2;vec2 u=(side==0?p.xz:side==1?p.zy:p.xy)/T_SCAN,x=(side==0?gDx.xz:side==1?gDx.zy:gDx.xy)/T_SCAN,z=(side==0?gDy.xz:side==1?gDy.zy:gDy.xy)/T_SCAN;float M=float(m); // on steep ground from the side, or it is drawn out like wood
   t=TL(L_SCAN+M,u,x,z);t.rgb*=t.rgb*.625*toward(m,fc,.45);vec4 q=TL(L_SLOPE+floor(M*.5),u,x,z);vec2 h=(mod(M,2.)>.5?q.zw:q.xy)*2.-1.;g=side==0?vec3(h.x,0.,h.y):side==1?vec3(0.,h.y,h.x):vec3(h.x,h.y,0.);}
  float k=near*mix(.45,1.,smoothstep(0.,.12,b-s));c=mix(c,t.rgb*(.84+.32*nf.a),k);N=normalize(mix(N,normalize(n-g*.9),k));ao*=mix(1.,mix(.5,1.,smoothstep(.12,.58,t.a)),k);
  if(uShore>.5&&y<1.2){float wet=(1.-smoothstep(.10,.42,y+(nf.a-.5)*.4))*land*(1.-W0.r);c*=1.-.5*wet;r=mix(r,.42,wet);}}
 washed(p,.5,nf.g,wc.a,c,r);gC=c;gR=r;gAO=ao;gN=N;}
#else
{setup();vec3 p=vW;float y=p.y;vec2 uW=(p.xz-uPlace.xy)/uPlace.z+.5;vec4 wc=TG(tWC,uW,gDx.xz/uPlace.z,gDy.xz/uPlace.z),wn=TG(tWN,uW,gDx.xz/uPlace.z,gDy.xz/uPlace.z);
 vec3 fc=decodeC(wc),n=decodeN(wn),c=fc,N=n;float r=.93,ao=wn.a,far=max(1.-NEAR_K,smoothstep(30.,52.,gD));
 vec4 nf=TG(tNoise,p.xz*.19,gDx.xz*.19,gDy.xz*.19);
 if(far>0.){float k=1.-smoothstep(160.,420.,gD);c*=mix(1.,.62+.42*nf.a+.34*nf.r,k*.9)*(.80+.4*wn.b);if(wc.a>.3){N=normalize(n-vec3(nf.g-.5,0.,nf.b-.5)*.9*wc.a*k);washed(p,.5,nf.g,wc.a,c,r);}}
 if(far<1.){
  vec4 W0=textureLod(tW0,uW,0.),W1=textureLod(tW1,uW,0.),nl=textureLod(tNoise,p.xz*.043,0.),t;vec2 q;
  float wr=clamp(W0.r+(nf.r-.5)*.5*(1.-abs(2.*W0.r-1.)),0.,1.);vec3 rc=vec3(0.),rg=rc;float rh=.5;if(wr>.06)rockSurf(p,n,step(W1.b,.5+(nf.g-.5)*.5),1.-smoothstep(24.,44.,gD),1.-smoothstep(5.,10.,gD),nl.g*.6+nl.b*.4,rc,rg,rh);
  uA=p.xz/T_SCAN;xA=gDx.xz/T_SCAN;yA=gDy.xz/T_SCAN;uB=S_ROT*uA*.93+.37;xB=S_ROT*xA*.93;yB=S_ROT*yA*.93;
  float tb=smoothstep(.45,.55,nl.r*.7+nf.g*.3),par=(1.-smoothstep(3.5,6.,gD)),rem=1.,k,land=step(-.08,y);vec3 V=p-cameraPosition;gP=V.xz/max(-V.y,.35*gD)*(.034/T_SCAN);
  float pa=smoothstep(.25,.75,W0.g+(nf.r-.5)*.5),shoreY=y+(nl.a-.5)*.5+(nf.g-.5)*.3;
  float wrack=land*max(W1.r,W1.g)*smoothstep(.34,.55,shoreY)*(1.-smoothstep(.85,1.3,shoreY))*smoothstep(.50,.60,nl.b*.7+nf.b*.3);
  vec3 cd=vec3(0.),gd=vec3(0.);float hd=0.,rd=0.;
#define ADD(M,S,W,TK,RO,PX) if(rem>.02&&(W)>.10){scan(float(M),S,tb,PX,t,q);k=rem*cover(W,t.a);rem-=k;cd+=k*t.rgb*toward(M,fc,TK);gd+=k*vec3(q.x,0.,q.y);hd+=k*t.a;rd+=k*(RO);}
  ADD(7,1.,wrack,0.,.9,0.)
  ADD(1,1.,W0.b*(.75+.5*nf.b),.12,.92,0.)
  ADD(3,1.,pa*land,.30,.94,par*.6)
  ADD(5,1.,W1.g,.10,.80,par)
  if(rem>.02&&wr>.06){k=smoothstep(.28,.62,wr+(rh-.5)*.9*(1.-abs(2.*wr-1.)))*rem;rem-=k;cd+=k*rc;gd+=k*rg;hd+=k*rh;rd+=k*.86;wr=k;}else wr=0.;
  ADD(2,1.,W0.a*(.8+.6*nf.a),.12,.95,0.)
  ADD(4,1.,W1.r*land*1.15,.25,.90,0.)
  if(y<.1&&rem>.02){scan(6.,.55,tb,0.,t,q);k=rem;rem=0.;cd+=k*t.rgb*toward(6,fc,.45);gd+=k*vec3(q.x,0.,q.y)*1.2;hd+=k*(t.a*.5+.5);rd+=k*.9;}
  if(rem>.02){scan(0.,1.,tb,0.,t,q);cd+=rem*t.rgb*toward(0,fc,.30);gd+=rem*vec3(q.x,0.,q.y);hd+=rem*t.a;rd+=rem*.95;}
  cd*=.84+.32*nl.r;float grass=W1.a*smoothstep(.2,.6,W1.a+(nf.a-.5)*.8);cd=mix(cd,vec3(.085,.098,.036)*(.35+1.1*nf.a),grass*.86);
  if(uShore>.5&&y<1.2){float soft=1.-wr;float wet=(1.-smoothstep(.10,.42,shoreY))*soft*land;cd*=mix(1.,.50,wet);rd=mix(rd,.30,wet*(1.-smoothstep(.02,.24,shoreY)));gd*=1.-.75*wet*(1.-W1.g);}
  washed(p,rh,nf.g,wr,cd,rd);
  vec3 Nd=normalize(n-gd*(.85+.15*n.y));float ad=mix(.42,1.,smoothstep(.12,.58,hd))*wn.a;
  c=mix(cd,c,far);N=normalize(mix(Nd,N,far));r=mix(rd,r,far);ao=mix(ad,ao,far);}
 gC=c;gR=r;gAO=ao;gN=N;}
#endif
`;
// vK = kind, baked occlusion, cave, share of red stain
const ROCK = /* glsl */`{setup();vec3 p=vW,n=normalize(vNw);vec4 nl=textureLod(tNoise,p.xz*.043+p.y*.017,0.),nf=textureLod(tNoise,p.xz*.19+p.y*.11,clamp(log2(gD*.02),0.,5.));
 float near=LEAN_K(1.)>0.?1.-smoothstep(24.,48.,gD):1.-smoothstep(9.,18.,gD),cave=vK.z,under=smoothstep(.15,-.5,n.y);vec3 c,g;float h,r=.86;
 rockSurf(p,n,step(.5,vK.x+(nf.g-.5)*.4),near,1.-smoothstep(5.,10.,gD),nl.g*.6+nl.b*.4+(vK.w-.5)*.22+under*.10,c,g,h);
 c*=.84+.32*nl.r;c=mix(c,c*vec3(.70,.70,.68),smoothstep(.52,.66,nl.a*.5+nf.b*.5)*smoothstep(.2,.8,n.y)*.8); // grey patina on top
 float ao=vK.y*mix(.46,1.,smoothstep(.16,.56,h));
 if(cave>.5){c=mix(c,c*vec3(.50,.47,.40),.75);c=mix(c,vec3(.50,.44,.33)*(.4+.8*h),smoothstep(.56,.70,nl.b)*.5);r=mix(.62,.26,smoothstep(.4,.7,nf.r));
  float a=distance(p,${v3(...pool)}),b=distance(p,${v3(...mouth)}),lo=exp(-max(p.y,0.)*.16);gE=c*uSunCol*(vec3(.055,.360,.400)*(exp(-a*.11)*1.1+exp(-b*.10)*.30)*lo+vec3(.20,.20,.17)*exp(-a*.20))*(.85-.45*n.y)*vK.y*2.*(1.-.93*smoothstep(.40,.72,vK.y));} // light thrown up by the bright water
 washed(p,h,nf.g,1.,c,r);gC=c;gR=r;gAO=ao;gN=normalize(n-g*(cave>.5?.6:.8));}`;
const FAR = /* glsl */`{gE=vec3(0.);vec3 p=vW,n=normalize(vNw);vec4 a=texture2D(tNoise,p.xz*.0031),b=texture2D(tNoise,p.xz*.013+.3),d=texture2D(tNoise,p.xz*.057),e=texture2D(tNoise,p.xz*.19);
 float w=smoothstep(.34,.50,a.g*.45+b.r*.35+d.g*.2+smoothstep(120.,60.,p.y)*.12),st=smoothstep(.44,.56,e.r*.4+d.b*.35+b.b*.25+smoothstep(.95,.75,n.y)*.2);
 vec3 c=mix(vec3(.30,.185,.095),vec3(.50,.45,.375),st);c=mix(c,vec3(.115,.130,.045),smoothstep(.45,.58,e.g*.5+d.a*.5)*.8);c=mix(c,mix(vec3(.040,.062,.022),vec3(.105,.135,.045),e.a*.6+d.r*.4),w*.8);c=mix(c,vec3(.30,.29,.22),step(p.y,-.3));
 gC=c*(.8+.4*d.r);gR=.95;gAO=mix(.7,1.,b.r);gN=normalize(n-vec3(d.a-.5,0.,d.b-.5)*.9-vec3(b.a-.5,0.,b.g-.5)*.5);}`;
// The climb's lane: old asphalt, bleached and patched in three ages, with cracks and an edge that crumbles into sand and straw.
// vR = metres to the right of its middle, along it, and to the asphalt's edge. Further off its picture on the ground takes over.
const ROAD = /* glsl */`{setup();vec3 p=vW,n=normalize(vNw);float dth=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(gD>150.+45.*dth)discard;
 vec4 nl=TG(tNoise,p.xz*.043,gDx.xz*.043,gDy.xz*.043),nf=TG(tNoise,p.xz*.19,gDx.xz*.19,gDy.xz*.19),ng=TG(tNoise,p.xz*.83,gDx.xz*.83,gDy.xz*.83);
 float edge=vR.z-.42*smoothstep(.42,.72,nf.a*.6+ng.r*.4)-.10*ng.a;if(edge<0.)discard;
 float near=LEAN_K(1.)>0.?1.-smoothstep(16.,38.,gD):1.-smoothstep(8.,16.,gD),wide=gD*.0007;
 vec3 c=ASPHALT*mix(.80,1.20,smoothstep(.32,.68,nl.r*.55+nf.g*.45))*(.90+.20*ng.b);float h=.5,seam=0.;
 for(int i=0;i<2;i++){float L=i==0?9.:5.3,q=vR.y/L+float(i)*.37,id=floor(q);vec2 r=vec2(fract(sin(id*12.9898+float(i)*4.1)*43758.5453),fract(sin(id*78.233+float(i)*7.7)*24634.6345)),r2=vec2(fract(r.x*91.7),fract(r.y*57.3));if(r.x>(i==0?.55:.42))continue;
  vec2 b=vec2(mix(.35,i==0?1.7:.8,r2.x),mix(.5,L*.42,r2.y)),d=abs(vec2(vR.x-(r.y-.5)*(3.6-b.x),(fract(q)-.5)*L)+(nf.rb-.5)*.55)-b;float e=max(d.x,d.y)+(ng.r-.5)*.10,in_=1.-smoothstep(-.015-wide,.015+wide,e);
  vec3 a=r2.y<.34?vec3(.112,.105,.095):r2.y<.68?vec3(.190,.174,.148):vec3(.365,.330,.270);c=mix(c,a*(.86+.28*nf.a),in_*.80);seam=max(seam*(1.-in_),1.-smoothstep(.006+wide,.026+wide*2.,abs(e)));}
 c*=1.-.42*seam*mix(.35,1.,near);
 float worn=smoothstep(.46,.60,nl.b*.55+nf.b*.45+.10*smoothstep(1.,1.9,abs(vR.x))),w=.0026+wide*.45,ck=(1.-smoothstep(w,w*2.6,abs(nf.r-.5)))*smoothstep(.42,.56,nl.g);
 ck=max(ck,(1.-smoothstep(w*2.2,w*6.,min(abs(ng.r-.5),abs(ng.g-.5))))*worn*.85);ck*=1.-smoothstep(30.,70.,gD);c*=1.-.62*ck;
 float track=exp(-pow((abs(vR.x)-.78)/.30,2.));c*=1.+.07*track-.06*smoothstep(.34,.0,abs(vR.x));
 float dust=clamp(1.-edge/(.16+.75*nf.g*nf.g*2.),0.,1.);dust=max(dust*dust,.55*ck*worn);vec3 sand=vec3(.47,.375,.255)*(.72+.5*ng.b),dry=vec3(.205,.185,.070)*(.5+1.1*ng.a);vec3 g=vec3(0.);
 if(near>0.){vec2 u=p.xz/T_SCAN*1.7,x=gDx.xz/T_SCAN*1.7,y=gDy.xz/T_SCAN*1.7;vec4 a=TL(L_SCAN+3.,u,x,y),s=TL(L_SLOPE+1.,u,x,y);a.rgb*=a.rgb*.625;float v=clamp(dot(a.rgb,vec3(.33))/dot(uMean[3],vec3(.33)),.35,1.9);h=a.a;
  c*=mix(1.,mix(.72,1.18,v*.6),near*.75);sand=mix(sand,a.rgb*(.75+.4*ng.b),near);vec2 t=(s.zw*2.-1.)*(.34+.5*dust);g=vec3(t.x,0.,t.y)*near;}
 c=mix(c,sand,dust*.85);c=mix(c,dry,smoothstep(.52,.62,nf.a*.5+ng.g*.5)*smoothstep(.42,.05,edge)*.8);
 gC=c;gR=mix(.90,.97,dust);gAO=mix(1.,mix(.62,1.,smoothstep(.12,.55,h)),near);gN=normalize(n-g);}`;
// distant = ground that is never seen from close by: its baked picture alone
const MODES = { ground: '#define NEAR_K 1.\n' + GROUND, distant: '#define NEAR_K 0.\n' + GROUND, rock: ROCK, road: ROAD, far: FAR };
// Lookups sit inside branches, so they pass explicit gradients. SwiftShader (headless pictures) ignores anisotropy on those and gets the plain call.
let isSoft; const soft = (r) => (isSoft ??= (() => { const g = r.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return /swiftshader|llvmpipe|software/i.test(String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER))); })());
// share: how much of it is shown while two forms change over ({ value }): k > 0 shows the pixels below k, k < 0 all the others
// world: the baked pictures of its square (squarePictures), without it the bay's
export function terrainMaterial(ctx, mode, { shore = 1, world = null, share = null } = {}) {
  const tx = terrainTextures(ctx), px = world || tx, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }), rock = mode === 'rock', road = mode === 'road'; if (road) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const u = (m.userData.uniforms = { tLay: { value: tx.layers }, tNoise: { value: tx.noise }, uMean: { value: tx.mean }, tWC: { value: px.color || null }, tWN: { value: px.normal || null }, tW0: { value: px.w0 || null }, tW1: { value: px.w1 || null }, uPlace: { value: px.place || new THREE.Vector4(0, 0, 1, 1) }, uShore: { value: shore }, uSunCol: ctx.uniforms.uSunCol });
  if (share) u.uShow = share; m.customProgramCacheKey = () => `bay-terrain-${mode}${share ? '-share' : ''}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW,vNw;${rock ? 'attribute vec4 aK;varying vec4 vK;' : road ? 'attribute vec3 lane;varying vec3 vR;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>
 {vec4 wp=vec4(position,1.);
 #ifdef USE_BATCHING
 wp=batchingMatrix*wp;
 #endif
 vW=(modelMatrix*wp).xyz;vNw=(vec4(transformedNormal,0.)*viewMatrix).xyz;}${rock ? 'vK=aK;' : road ? 'vR=lane;transformed.y+=min(.18,.0011*distance(vW,cameraPosition));' : ''}`); // the further away, the coarser the ground: the lane keeps above it
    let q = s.fragmentShader.replace('#include <common>', `#include <common>\n#define MIP ${(ctx.quality.taa ? ctx.quality.scale * 0.785 : 1).toFixed(3)}\n${soft(ctx.renderer) ? '#define TG(t,u,x,y) texture2D(t,u)\n#define TL(l,u,x,y) texture(tLay,vec3(u,l))' : '#define TG(t,u,x,y) textureGrad(t,u,x,y)\n#define TL(l,u,x,y) textureGrad(tLay,vec3(u,l),x,y)'}\n${LIB}${rock ? 'varying vec4 vK;' : road ? 'varying vec3 vR;' : ''}${share ? 'uniform float uShow;' : ''}`)
      .replace('#include <color_fragment>', `${share ? '{float q=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(uShow>=0.?q>=uShow:q<-uShow)discard;}\n' : ''}${MODES[mode]}\ndiffuseColor.rgb*=gC;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', 'if(!(dot(gN,gN)>.5))gN=vec3(0.,1.,0.);normal=normalize((viewMatrix*vec4(gN,0.)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=gAO;reflectedLight.indirectSpecular*=gAO*gAO;reflectedLight.directDiffuse*=mix(1.,gAO,.35);');
    // unlit lamps and faces turned from the sun cost nothing, and matte ground skips the glossy sky lookup
    const D = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
    q = q.replace('#include <lights_fragment_begin>', () => THREE.ShaderChunk.lights_fragment_begin.replaceAll(D, `if ( directLight.visible ) ${D}`).replace('if ( receiveShadow ) { vec3 c0', 'if ( receiveShadow && dot( geometryNormal, sunL.direction ) > 0. ) { vec3 c0'))
      .replace('#include <lights_fragment_maps>', `#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
 iblIrradiance += getIBLIrradiance( geometryNormal ); if ( material.roughness < .7 ) radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ); else radiance += iblIrradiance * RECIPROCAL_PI;
#endif`);
    s.fragmentShader = q;
  };
  return m;
}
