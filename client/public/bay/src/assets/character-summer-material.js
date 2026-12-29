// One material for the summer body, one more for the head: linen, cotton, bare skin, canvas, straw. Patterns hang on the bind pose, as in winter.
// Skin and thin cloth let some light around the edge of the shadow (red goes furthest). Eyelids are cut out of the face, so that people blink.
import * as THREE from '../../lib/three.module.min.js';
import { GLSL_NOISE } from '../core/noise.js';
import { TOOLS } from './character-material.js';
import { EYES } from './character-summer-body.js';
const COMMON = /* glsl */`
varying vec3 vB,vBN,vPt;flat varying float vId;uniform sampler2D tCloth;uniform vec3 uJacket,uHat,uBand,uPack,uTrouser,uBoot,uSole,uSkin,uHair,uTowel,uScarf;uniform vec4 uLook;uniform vec2 uRoll;uniform float uWet,uFP,uGear,uAge,uStyle,uFem;${GLSL_NOISE}
vec3 gWrap=vec3(0.);float gSh=1.;
${TOOLS}
float g1(float x,float c,float w){x=(x-c)/w;return exp(-x*x);}
float lid(float x){float q=x/.0148;return 1.-q*q;}
vec2 eyeQ(vec3 p){return vec2(abs(p.x)-${EYES[0]},p.y-${EYES[1]});}
float upper(float x){float h=mix(-.0022,.0053,uLook.z)*lid(x+.0012)*(1.+.12*x/.0148);return uFem>.5?h*1.20:h;}
float lower(float x){return -.0040*lid(x);}
// nails: distance to the nearest one in hand space, 1 inside
float nail(vec3 q){if(q.x<.055||q.y>.004)return 0.;float m=0.;
 vec4 a=vec4(.0364,.0109,-.0151,-.0383),b=vec4(.1545,.1665,.1565,.1315);for(int i=0;i<4;i++){vec2 d=(q.xz-vec2(b[i],a[i]))/vec2(.0068,.0046);d*=d;m=max(m,smoothstep(1.15,.85,dot(d*d,vec2(1.))));}return m;}
float thumbNail(vec3 q){vec2 d=(q.xy-vec2(.0905,.0205))/vec2(.0075,.0065);d*=d;return smoothstep(1.15,.85,dot(d*d,vec2(1.)))*step(.0625,q.z);}
float weave(vec3 p,vec3 w,float k){return tri(p*k,w).r;}
float plait(vec2 s){float r=s.y*150.,k=fract(r)-.5,i=floor(r);float d=abs(k)*2.,x=s.x*(230.)+(mod(i,2.)*.5)+sign(k)*d*.55;return (1.-d*d*d)*(.62+.38*sin(6.2832*x));}
// height in metres
float partH(int id,vec3 p,float v,vec3 w){
 if(id<=1){vec4 t=tri(p*vec3(3.1,1.7,3.1),w),u=tri(p*vec3(6.3,4.1,6.3)+.37,w);float m=weave(p,w,uStyle>.5?34.:21.);float k=uStyle>.5?.55:1.;float h=(t.b-.45)*.0052*k+(u.b-.45)*.0020*k+(t.g-.5)*.0025+m*(uStyle>.5?.00004:.00011);
  if(id==1){float e=fract(v);h=h*.55-ln(e-.18,.03)*.0004;}return h;}
 if(id<=3){vec4 t=tri(p*vec3(2.6,3.4,2.6),w);float m=weave(p,w,17.);float x=abs(p.x)-.098;float h=(t.b-.45)*.0046+(t.g-.5)*.0035+m*.00013;if(id==2){h-=ln(p.z-.004,.0022)*step(.03,x)*.0014;h-=ln(p.y-.80-.55*(x-.03),.0024)*step(.03,x)*step(p.z,-.02)*.0010;h-=ln(p.x-.0005,.002)*step(.80,p.y)*step(p.z,-.03)*.0014;}return h;}
 if(id==4){vec3 q=handQ(p);vec4 f=tri(p*22.,w);float bk=smoothstep(.001,-.004,q.y);float h=(f.g-.5)*.00050+(tri(p*64.,w).b-.4)*.00010;float jt=g1(q.x,.128,.0050)+.8*g1(q.x,.153,.0036)+.55*g1(q.x,.097,.006);h+=jt*sin(q.x*2600.+vnoise(q.xz*240.)*4.)*.00016;
  float vn=1.-abs(2.*vnoise(vec2(q.x*26.+q.z*20.,q.z*95.-q.x*18.))-1.);h+=bk*smoothstep(.70,1.,vn)*.00022*smoothstep(-.16,-.05,q.x)*smoothstep(.085,.06,q.x);h-=(1.-bk)*smoothstep(.0,.02,q.x)*(ln(q.z-.012-6.*(q.x-.06)*(q.x-.06),.0012)+ln(q.z+.010-.18*(q.x-.05),.0011))*step(q.x,.082)*.0005;
  float nl=max(nail(q),thumbNail(q));h=mix(h,.0006,nl);return h;}
 if(id==5){return (tri(p*20.,w).g-.5)*.00055+(tri(p*60.,w).b-.4)*.00012-g1(p.y,.485,.004)*.0003*step(p.z,0.);}
 if(id==6){float up=smoothstep(.0265,.0285,p.y),x=abs(p.x)-.1035,m=weave(p,w,15.);float h=(tri(p*7.,w).g-.5)*.0016+m*.00022*up;h-=up*ln(p.z+.108+x*x*14.,.0018)*.0010;h-=ln(p.z-.052,.0018)*up*.0010;float fr=smoothstep(.026,.023,abs(x))*step(p.z,-.012)*step(-.098,p.z)*step(.045,p.y);float r=fract(-p.z*62.+abs(x)*6.);h+=fr*smoothstep(.5,.2,abs(r-.5))*.0026;h+=(1.-up)*(uSole.g<.3?pow(abs(sin(p.y*620.+sin(atan(p.x,p.z)*60.)*.5)),.6)*.0012:ln(p.y-.021,.0012)*.0008);return h;}
 if(id==7){float h=(tri(p*17.,w).g-.5)*.00045+(tri(p*55.,w).b-.4)*.00013;float ax=abs(p.x);h-=step(p.z,-.03)*smoothstep(.0245,.021,ax)*g1(p.y,1.605+3.6*ax*ax,.0009)*.0006;vec2 e=eyeQ(p);h-=step(p.z,-.04)*step(abs(e.x),.018)*g1(e.y,.0092*lid(e.x*.8)-.0006,.0011)*.0010;
  float o=uAge;h-=o*(step(p.z,-.03)*step(.047,ax)*ln(fract((e.y+.3*(ax-.05)*sin(e.y*90.))*210.)-.5,.35)*.00022*smoothstep(.066,.05,ax)*g1(e.y,0.,.012)+step(1.704,p.y)*step(p.z,-.03)*pow(abs(sin(p.y*330.+sin(p.x*70.)*.7)),6.)*.00035);h+=lnBrow(p)*vnoise(vec2(p.x*900.+p.y*500.,p.y*260.))*.0009;
  float lp=step(p.z,-.06)*smoothstep(1.,.7,length(vec2(p.x/.0225,(p.y-1.6055-3.6*ax*ax)/.0105)));h+=lp*sin(p.x*1900.+vnoise(p.xy*300.)*3.)*.00012;return h;}
 if(id==8){float a=atan(p.x,p.z-.01);float s=uStyle>1.5||uLook.w>.5?vnoise(vec2(p.y*22.+a*5.,length(p.xz)*260.+p.y*190.)):vnoise(vec2(a*85.+p.y*30.,p.y*22.+p.z*30.));float s2=vnoise(vec2(a*190.-p.y*60.,p.y*36.));return s*.0013+s2*.0007;}
 if(id==9)return 0.;
 if(id==10){float a=atan(p.x,p.z-.013);if(v>.099&&v<.136)return weave(p,w,22.)*.00016+(tri(p*5.,w).g-.5)*.001;return plait(vec2(a*.105,v))*.0011+(vnoise(vec2(a*90.,v*900.)))*.0002;}
 if(id==11){vec4 t=tri(p*vec3(3.4,2.7,3.4),w);float m=weave(p,w,12.);float h=(t.b-.45)*.0056+(t.g-.5)*.005+m*.00030;h-=ln(abs(p.x)-.081,.002)*step(.27,p.z)*.0014;return h;}
 if(id==12)return weave(p,w,26.)*.00008+(tri(p*8.,w).g-.5)*.0010;
 if(id==13){vec2 o=uFem>.5?uRoll:vec2(1.372,.196);float r=length(p.yz-o),a=atan(p.y-o.x,p.z-o.y);float sp=abs(fract((r+a*.00143)*111.)-.5)*2.;return step(.143,abs(p.x))*smoothstep(.55,1.,sp)*-.003+vnoise3(p*520.)*.0016+(tri(p*8.,w).b-.4)*.003;}
 if(id==14)return 0.;
 return (tri(p*4.,w).b-.45)*.0040+(tri(p*7.,w).g-.5)*.002+weave(p,w,34.)*.00005;
}
`.replace('float partH(', `float lnBrow(vec3 p){float ax=abs(p.x);if(uFem>.5){float u=(ax-.013)/.041;return ln(p.y-1.6978-.0056*sin(min(u,1.)*2.5)*step(0.,u),mix(.0034,.0016,u))*smoothstep(.012,.018,ax)*smoothstep(.054,.046,ax)*step(p.z,-.04)*.8;}return ln(p.y-1.6990+.13*max(ax-.034,0.)-.05*(ax-.02),.0042)*smoothstep(.009,.014,ax)*smoothstep(.054,.043,ax)*step(p.z,-.04);}\nfloat partH(`);
const COLOR = /* glsl */`
int pid=int(vId+.5);float dst=length(vViewPosition);
if(uFP>.5&&(pid==4||(pid<=1&&sleeve(vB)>.4)||((pid==1||pid==7||pid==12)&&vB.y>1.40)||dst<(pid<=1&&vB.y>1.33&&abs(vB.x)>.13?.36:.17)))discard;
if(uFem>.5&&pid==0&&vB.y>1.42&&abs(vB.x)<.071&&vB.y>(vB.z>.02?mix(1.476,1.492,smoothstep(.02,.086,vB.z)):1.445+6.3*vB.x*vB.x)-.006)discard; // the neckline is cut exactly where the ribbed band covers it
if(pid>=10&&pid<=13&&uGear<.999&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=uGear)discard;
vec3 tw=pow(abs(normalize(vBN)),vec3(4.));tw/=tw.x+tw.y+tw.z;vec4 cl=tri(vB*3.1,tw),cf=tri(vB*13.,tw);float gN=fbm3(vB*9.),rgh=.8,wetK=.52,ax=abs(vB.x);vec3 c=vec3(.4);
if(pid<=1){float th=tri(vB*vec3(1.4,23.,1.4),tw).g,tv=tri(vB*vec3(23.,1.4,23.),tw).g;c=uJacket*(.90+.16*cl.g);if(uStyle<.5)c*=.88+.13*th+.13*tv;c*=.95+.08*cf.r;c=mix(c,c*vec3(.93,.90,.84),smoothstep(.5,.75,gN)*.35);rgh=.86;gWrap=vec3(.20,.18,.15);if(pid==1){float e=fract(vPt.y);c*=.97;c*=1.-.10*ln(e-.18,.05);}wetK=.50;gSh=.6;}
else if(pid<=3){c=uTrouser*(.84+.30*cl.g)*(.92+.14*cf.r);c=mix(c,c*1.22+.012,smoothstep(.55,.78,gN)*.35);if(pid==3)c*=.94;rgh=.90;gWrap=vec3(.08);wetK=.48;gSh=.5;}
else if(pid==4||pid==5||pid==7){
 c=uSkin*(.90+.20*cl.g);c*=.965+.07*cf.g;c=mix(c,c*vec3(1.06,.86,.82),smoothstep(.45,.8,gN)*.30);float red=0.,dark=0.;rgh=.50+.10*cf.b;gWrap=vec3(.24,.10,.065);gSh=.25;wetK=.86;
 if(pid==4){vec3 q=handQ(vB);float bk=smoothstep(.002,-.004,q.y);red=bk*(g1(q.x,.128,.010)*.45+g1(q.x,.090,.012)*.45+g1(q.x,.155,.006)*.3)+g1(q.x,-.265,.03)*.3*step(0.,.012-vB.z)+(1.-bk)*.42*smoothstep(-.01,.02,q.x)+smoothstep(.145,.168,q.x)*.35;c=mix(c,c*vec3(1.13,1.08,1.05),(1.-bk)*smoothstep(-.01,.02,q.x)*.55);c*=1.-.06*bk*smoothstep(-.35,-.1,q.x);
  float vn=1.-abs(2.*vnoise(vec2(q.x*26.+q.z*20.,q.z*95.-q.x*18.))-1.);c=mix(c,c*vec3(.86,.93,.98),bk*smoothstep(.70,1.,vn)*.16*smoothstep(-.16,-.05,q.x)*smoothstep(.085,.06,q.x));float nl=max(nail(q),thumbNail(q));c=mix(c,uSkin*vec3(1.22,.98,.93)+.03,nl*.8);rgh=mix(rgh,.30,nl);dark=bk*(g1(q.x,.128,.0045)+g1(q.x,.153,.0032))*.10;}
 else if(pid==5){red=g1(vB.y,.505,.040)*step(vB.z,-.02)*.45+g1(vB.y,.10,.03)*.2;float hr=smoothstep(.70,.96,vnoise(vec2(atan(ax-.1,vB.z)*46.+vB.y*70.,vB.y*85.)));c=mix(c,uHair*.7+.05,hr*(.28-.25*uAge)*step(uStyle,1.5)*(1.-uLook.w)*smoothstep(.06,.14,vB.y)*smoothstep(.52,.40,vB.y));}
 else{float F=step(vB.z,-.02);vec2 k=vec2(ax-.046,vB.y-1.648);red=clamp(exp(-dot(k,k)/.00042)*F*.45+exp(-dot(vB-vec3(0.,1.639,-.113),vB-vec3(0.,1.639,-.113))/.00026)*.50+step(.071,ax)*step(1.62,vB.y)*step(vB.y,1.70)*.35+smoothstep(1.50,1.44,vB.y)*F*.16,0.,.8);
  float sb=uLook.w>.5?0.:smoothstep(1.634,1.60,vB.y)*smoothstep(1.540,1.562,vB.y)*smoothstep(.02,-.03,vB.z)*smoothstep(1.25,.9,length(vec2(vB.x/.075,1.)));sb=max(sb,uLook.w>.5?0.:F*step(ax,.026)*g1(vB.y,1.6215,.006));c=mix(c,c*vec3(.70,.68,.70),sb*(.30+.35*vnoise(vB.xy*1400.)));
  float my=vB.y-1.605-3.6*ax*ax,lip=step(vB.z,-.06)*smoothstep(1.,.78,length(vec2(vB.x/.0225,(my+.0006)/(my>0.?.0072:.0092))));c=mix(c,uFem>.5?uSkin*vec3(.86,.42,.41):uSkin*vec3(.86,.50,.46),lip*(uLook.w>.5?.85:.6));rgh=mix(rgh,.36,lip);c=mix(c,vec3(.09,.03,.025),step(vB.z,-.06)*smoothstep(.0245,.020,ax)*g1(my,0.,.0010)*.75);
  c=mix(c,vec3(.06,.022,.016),step(vB.z,-.09)*smoothstep(1.,.4,length((vec2(ax,vB.y)-vec2(.0062,1.6310))/vec2(.0036,.0024)))*.8);c*=1.-.35*exp(-pow(length((vec2(vB.z,vB.y)-vec2(.013,1.664))/vec2(.008,.013)),2.))*step(.076,ax);
  vec2 e=eyeQ(vB);if(vB.z<-.045){float up=upper(e.x),lo=lower(e.x),in_=step(abs(e.x),.0146);if(in_>.5&&e.y<up&&e.y>lo){if(dst<4.6&&uLook.z>.12)discard;vec2 i=e-vec2(uLook.x*(vB.x>0.?1.:-1.),uLook.y);float r=length(i);c=mix(vec3(.50,.46,.43),vec3(.09,.05,.025),smoothstep(.0062,.0052,r));c=uLook.z>.12?c:uSkin*.72;rgh=.2;}
   float rim=in_*max(ln(e.y-up-.0004,.0013),.0);if(uFem>.5){rim=in_*ln(e.y-up-.0005,.0013+.0007*smoothstep(-.004,.012,e.x));rim=max(rim,ln(e.y-.0016-.40*(e.x-.0128),.0011)*smoothstep(.0118,.0132,e.x)*smoothstep(.0185,.0160,e.x));}c=mix(c,vec3(.035,.022,.018),rim*(uLook.w>.5?.9:.7));c=mix(c,uSkin*vec3(.95,.58,.50),in_*ln(e.y-lo+.0005,.0012)*.55);c*=1.-.24*exp(-dot(e/vec2(.019,.0115),e/vec2(.019,.0115)));c*=1.-.20*g1(e.y,.0092*lid(e.x*.8)-.0006,.0014)*step(abs(e.x),.017);c*=1.-uAge*.12*g1(e.y,-.0135,.004)*step(abs(e.x),.016);}
  c=mix(c,uHair*.8,lnBrow(vB)*(.45+.45*vnoise(vB.xy*vec2(900.,500.)))*(1.-.35*uAge));}
 c=mix(c,c*vec3(1.20,.90,.86),clamp(red,0.,.85));c*=1.-dark;if(uFem>.5)gN*=.72;float fr=smoothstep(.80,.92,vnoise3(vB*240.))*smoothstep(.45,.7,gN);c*=1.-.16*fr;}
else if(pid==6){float so=1.-smoothstep(.0265,.0285,vB.y),x=ax-.1035;c=uBoot*(.80+.34*cl.g)*(.86+.22*cf.r);c=mix(c,vec3(.30,.26,.20),smoothstep(.075,.02,vB.y)*smoothstep(.40,.68,gN)*.45);float fr=smoothstep(.026,.023,abs(x))*step(vB.z,-.012)*step(-.098,vB.z)*step(.045,vB.y),r=fract(-vB.z*62.+abs(x)*6.);c=mix(c,vec3(.62,.60,.55),fr*smoothstep(.34,.22,abs(r-.5)));c=mix(c,uBoot*.35,fr*smoothstep(.24,.36,abs(r-.5)));vec3 s=uSole*(.86+.22*cl.g);s=mix(s,s*.55,ln(vB.y-.021,.0014)*step(.3,uSole.g));s=mix(s,vec3(.20,.16,.12),smoothstep(.35,.7,gN)*.35);c=mix(c,s,so);rgh=mix(.92,.62,so);wetK=.55;gSh=.4;}
else if(pid==8){float a=atan(vB.x,vB.z-.01),s=vnoise(vec2(a*85.+vB.y*30.,vB.y*22.+vB.z*30.)),g=vnoise(vec2(a*46.+vB.y*20.,vB.y*9.+vB.z*12.));c=uHair*(.55+.75*s);c=mix(c,uHair*1.7+.012,smoothstep(.55,.9,g)*.45);if(uAge>.3)c=mix(c,vec3(.36,.35,.34),smoothstep(.35,.75,vnoise(vec2(a*60.+vB.y*18.,vB.y*8.))+.25*smoothstep(-.02,-.06,vB.z))*.75*uAge);rgh=.60;wetK=.45;gSh=.15;if(uFem>.5){c*=.92+.35*smoothstep(.3,.8,vnoise(vec2(a*30.,vB.y*6.)));if(vB.z>.112&&ax<.036){float tb=smoothstep(.0085,.0070,abs(vB.y-1.6405));c=mix(c,uBand*(.7+.5*cf.r),tb);rgh=mix(.50,.9,tb);}}}
else if(pid==9){vec2 e=vec2(ax-${EYES[0]},vB.y-${EYES[1]});float sg=vB.x>0.?1.:-1.;vec2 i=e-vec2(uLook.x*sg,uLook.y);float r=length(i);c=vec3(.56,.52,.49);c=mix(c,vec3(.50,.26,.22),smoothstep(.009,.0145,abs(e.x))*.35);vec3 ir=mix(vec3(.19,.12,.06),vec3(.07,.04,.02),smoothstep(.0030,.0058,r)+.4*vnoise(vec2(atan(i.y,i.x)*14.,r*300.)));c=mix(c,ir,smoothstep(.0061,.0054,r));c=mix(c,vec3(.006),smoothstep(.0028,.0023,r));c*=mix(.38,1.,smoothstep(.0052,-.0005,e.y));c*=mix(1.,.55,smoothstep(.0105,.0145,abs(e.x)));rgh=.07;gSh=0.;wetK=1.;}
else if(pid==10){float a=atan(vB.x,vB.z-.013);float bd=smoothstep(.0985,.0995,vPt.y)*smoothstep(.1365,.1355,vPt.y);float pl=plait(vec2(a*.105,vPt.y));vec3 st=uHat*(.70+.42*pl)*(.86+.28*vnoise(vec2(a*34.,floor(vPt.y*150.)*7.3)));st=mix(st,st*vec3(1.08,.90,.66),smoothstep(.45,.75,gN)*.5);c=mix(st,uBand*(.8+.35*cf.r),bd);rgh=mix(.66,.9,bd);gWrap=vec3(.22,.17,.10)*(1.-bd);wetK=.7;gSh=.3;}
else if(pid==11){c=uPack*(.74+.46*cl.g)*(.88+.22*cf.r);c=mix(c,c*vec3(1.35,1.30,1.22)+.02,smoothstep(.52,.72,gN)*.45);float ws=smoothstep(.0120,.0100,abs(ax-.048))*step(.2,vB.z)*step(1.02,vB.y);vec3 lea=vec3(.17,.075,.032)*(.7+.6*cl.g);c=mix(c,lea,ws);if(uFem<.5)c=mix(c,lea,smoothstep(1.022,1.018,vB.y));float bk=ws*step(abs(vB.y-(uFem>.5?1.168:1.150)),.0125)*step(uFem>.5?.288:.300,vB.z);c=mix(c,vec3(.42,.30,.12),bk);rgh=mix(mix(.92,.55,ws),.35,bk);gSh=.4;}
else if(pid==12){c=vec3(.18,.085,.038)*(.70+.6*cl.g);c=mix(c,c*1.5,ln(fract(vB.y*160.)-.5,.2)*0.);rgh=.58;gSh=.2;}
else if(pid==13){float st=step(.5,fract(vB.x*13.+.5))*.0+smoothstep(.006,.004,abs(abs(vB.x)-.112))+smoothstep(.0035,.002,abs(abs(vB.x)-.096))+smoothstep(.0035,.002,abs(abs(vB.x)-.128));c=mix(vec3(.62,.58,.51),uTowel,clamp(st,0.,1.))*(.78+.4*vnoise3(vB*430.));rgh=1.;gWrap=vec3(.15);}
else if(pid==14){c=vec3(.50,.44,.36)*(.8+.4*cl.g);rgh=.28;gSh=0.;}
else{c=uScarf*(.84+.3*cl.g);vec2 g=vec2(atan(vB.x,vB.z-.014)*.095,vPt.y)*46.;g.x+=.5*mod(floor(g.y),2.);vec2 d=fract(g)-.5;c=mix(c,vec3(.62,.57,.49),smoothstep(.13,.08,length(d))*.9);rgh=.84;gWrap=vec3(.12);}
float lin=(pid==4||pid==5||pid==7)?1.:0.;c*=mix(vec3(1.),vec3(wetK),uWet);rgh=mix(rgh,mix(rgh*.62,.17+.22*cf.g,lin),uWet*(pid==9?0.:1.));diffuseColor.rgb=c;`;
// ext = { key, decl, color }: more kinds of cloth, ids from 16 (see character-winter-f.js).
export function summerMaterial(U, ext) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, sheen: 0.30, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.35, 0.33, 0.30) });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPart;attribute float aId;varying vec3 vB,vBN,vPt;flat varying float vId;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;vBN=normal;vPt=aPart;vId=aId;');
    const lights = THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color;vec3 soft=clamp((dot(geometryNormal,directLight.direction)+gWrap)/((1.+gWrap)*(1.+gWrap)),0.,1.)*directLight.color;').replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', 'reflectedLight.directDiffuse += soft * BRDF_Lambert( material.diffuseColor );');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (ext ? COMMON.replace('float partH(int id,vec3 p,float v,vec3 w){', () => ext.decl + '\nfloat partH(int id,vec3 p,float v,vec3 w){if(id>=16)return partW(id,p,v,w);') : COMMON)).replace('#include <lights_physical_pars_fragment>', lights).replace('#include <color_fragment>', () => (ext ? COLOR.replace('if(pid<=1){float th', () => ext.color + 'else if(pid<=1){float th') : COLOR)).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(rgh,.05,1.);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor*=gSh;')
      .replace('#include <normal_fragment_maps>', `{vec3 dx=dFdx(vB),dy=dFdy(vB);float vx=dFdx(vPt.y),vy=dFdy(vPt.y),fw=max(length(dx),length(dy));if(fw<.03){float h=partH(pid,vB,vPt.y,tw),hx=partH(pid,vB+dx,vPt.y+vx,tw),hy=partH(pid,vB+dy,vPt.y+vy,tw);normal=bumpN(-vViewPosition,normal,clamp(vec2(hx-h,hy-h),-.55*fw,.55*fw)*smoothstep(.03,.004,fw),faceDirection);}}`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(vec3(vPt.z),vec3(1.),gWrap*.5);reflectedLight.indirectSpecular*=vPt.z;reflectedLight.directDiffuse*=mix(.78,1.,vPt.z);'); };
  m.customProgramCacheKey = () => 'larch-summer' + (ext?.key ?? ''); return m;
}
