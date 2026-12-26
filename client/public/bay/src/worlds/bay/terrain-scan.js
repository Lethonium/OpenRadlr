// Close-up ground of the bay, baked like a scan (the technique of the crater): needles, straw, stones, shells and seagrass ribbons are laid out
// one by one on a 1.6 m tile and drawn from above with depth. Colour and height come from that picture, slope and occlusion from the height.
import * as THREE from '../../../lib/three.module.min.js';
import { FullScreenQuad } from '../../../lib/addons/postprocessing/Pass.js';
import { rng } from '../../core/noise.js';
export const TILE = 1.6;
export const SCANS = ['soil', 'litter', 'straw', 'path', 'sand', 'pebble', 'bed', 'wrack'];
const DEPTH = { soil: 0.034, litter: 0.03, straw: 0.05, path: 0.022, sand: 0.03, pebble: 0.055, bed: 0.06, wrack: 0.05 }; // relief in metres that maps to height 0..1
const LIB = /* glsl */`precision highp float;precision highp int;
#define T ${TILE.toFixed(2)}
uniform float uD;uniform int uM;
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vn(vec2 p,vec2 per){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
 return mix(mix(hash12(mod(i,per)),hash12(mod(i+vec2(1,0),per)),f.x),mix(hash12(mod(i+vec2(0,1),per)),hash12(mod(i+1.,per)),f.x),f.y);}
float fbm(vec2 u,float per,int o){float a=.5,s=0.,n=0.;for(int i=0;i<o;i++){s+=a*vn(u*per+float(i)*7.,vec2(per));n+=a;per*=2.;a*=.55;}return s/n;}
// the bare surface under the scatter, 0..1 of the relief
float base(vec2 u){
 if(uM==0)return .18+.42*fbm(u,4.,6);
 if(uM==1)return .16+.30*fbm(u,5.,4);
 if(uM==2)return .10+.34*fbm(u,6.,4);
 if(uM==3)return .30+.26*fbm(u,3.,3)+.10*fbm(u,34.,4);
 if(uM==4){vec2 w=u+.05*vec2(fbm(u,3.,3),fbm(u+.4,3.,3));float a=fract(dot(w,vec2(3.,11.))+.35*fbm(u,5.,2)),r=a<.68?a/.68:(1.-a)/.32;return .22+.30*r*r*smoothstep(.35,.65,fbm(u+.2,3.,2))+.30*fbm(u,4.,4)+.05*fbm(u,60.,3);}
 if(uM==5)return .02+.12*fbm(u,4.,3);
 if(uM==6){vec2 w=u+.07*vec2(fbm(u,2.,3),fbm(u+.4,3.,3));float a=fract(dot(w,vec2(2.,7.))+.5*fbm(u,3.,2)),r=a<.6?a/.6:(1.-a)/.4;return .12+.62*r*r*(3.-2.*r)*(.55+.6*fbm(u+.2,3.,2))+.05*fbm(u,50.,3);}
 return .10+.34*fbm(u,5.,4);}
`;
const BASE_FS = /* glsl */`${LIB}in vec2 vUv;layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;
void main(){vec2 u=vUv;float h=base(u),n=fbm(u,24.,5),g=vn(u*410.,vec2(410.)),k=vn(u*180.,vec2(180.)),m=fbm(u+.5,6.,4);vec3 c;
 if(uM==0)c=mix(vec3(.13,.052,.024),vec3(.36,.175,.088),n*.55+g*.25+m*.2)*mix(.8,1.15,k);
 else if(uM==1)c=mix(vec3(.07,.040,.020),vec3(.25,.150,.080),n*.6+g*.4);
 else if(uM==2)c=mix(vec3(.12,.062,.030),vec3(.31,.190,.100),n*.6+g*.4);
 else if(uM==3){c=mix(vec3(.38,.285,.185),vec3(.62,.50,.345),n*.35+g*.35+k*.3)*mix(.86,1.08,m);h+=.05*(g-.5)+.05*(k-.5);}
 else if(uM==4){c=mix(vec3(.50,.415,.280),vec3(.70,.61,.440),n*.25+g*.5+k*.25)*mix(.93,1.05,m);h+=.035*(g-.5)+.03*(k-.5);if(vn(u*640.,vec2(640.))>.93)c*=vec3(.62,.52,.45);}
 else if(uM==5)c=mix(vec3(.16,.13,.10),vec3(.36,.31,.24),n*.5+g*.5);
 else if(uM==6){c=mix(vec3(.46,.43,.32),vec3(.66,.63,.50),n*.3+g*.45+k*.25)*mix(.80,1.10,smoothstep(.1,.6,h));h+=.02*(g-.5);}
 else c=mix(vec3(.22,.17,.115),vec3(.42,.34,.235),n*.6+g*.4);
 o0=vec4(sqrt(c*1.6),1.);o1=vec4(h);gl_FragDepth=clamp(.9-h*.6,0.,1.);}`;
const SPLAT_VS = /* glsl */`${LIB}in vec3 position;in vec4 aA,aB,aC;out vec2 q;flat out vec4 vA,vB,vC;
void main(){vA=aB;vB=vec4(aA.z,aC.a,0.,0.);vC=vec4(aC.rgb,floor(aA.w));vec2 s=vec2(aB.x,aB.y)*1.12+.0012;q=position.xy*s;float a=aA.z,c=cos(a),n=sin(a);vec2 w=aA.xy+vec2(q.x*c-q.y*n,q.x*n+q.y*c);
 vA.z=aB.z+base(fract(aA.xy/T))*uD;gl_Position=vec4(w/T*2.-1.,0.,1.);}`;
// vA = half length, half width, height of the middle in metres, tilt; vB = angle, seed; vC = colour, kind
const SPLAT_FS = /* glsl */`${LIB}in vec2 q;flat in vec4 vA,vB,vC;layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;
void main(){float L=vA.x,W=vA.y,sd=vB.y,kind=vC.w,h=0.,t=q.x/L;vec3 c=vC.rgb;vec2 S=q*900.+sd*91.;
 if(kind<.5){float y=q.y-(sd-.5)*W*2.2*(t*t-.4),w=W*(1.-.7*pow(abs(t),4.)),k=abs(y)/w;if(abs(t)>1.||k>1.)discard;h=w*.9*sqrt(1.-k*k);c*=mix(.72,1.14,1.-k*k)*(.85+.3*vn(vec2(q.x*300.,sd*50.),vec2(999.)));}
 else if(kind<1.5){float x=t*.5+.5;float w=W*pow(max(sin(3.1416*pow(clamp(x,0.,1.),.8)),0.),.7)*(1.+.05*sin(x*70.));float k=abs(q.y)/max(w,1e-5);if(abs(t)>1.||k>1.)discard;float cu=(fract(sd*7.3)-.3)*1.1;
  h=W*cu*k*k+W*.35*(sd-.5)*t*t;float rib=smoothstep(.10,.0,k),vein=smoothstep(.75,1.,sin((q.x-abs(q.y)*.7)*3.1416/(L*.17)));c*=mix(1.,.72,vein*.5)*mix(1.,1.35,rib)*mix(1.05,.78,k*k)*(.72+.5*vn(S*.35,vec2(9999.)));c=mix(c,vec3(.05,.03,.016),.75*smoothstep(.66,.8,vn(S*.16+3.,vec2(9999.))));}
 else if(kind<2.5){vec2 p=q/vec2(L,W);float r=0.;for(int i=0;i<8;i++){float a=(float(i)+.8*hash12(vec2(sd*77.,float(i))))*.7854,d=.80+.20*hash12(vec2(float(i),sd*53.));float e=dot(p,vec2(cos(a),sin(a)))/d;r+=pow(max(e,0.),9.);}r=pow(r,1./9.);if(r>1.)discard;
  float fl=mix(2.2,4.5,fract(sd*13.)),dome=pow(1.-pow(r,fl),.62);h=W*mix(.55,.95,fract(sd*5.7))*dome+.12*W*(vn(S*.10,vec2(9999.))-.5);float n=vn(S*.55,vec2(9999.)),g=vn(S*1.3,vec2(9999.)),m=vn(S*.12,vec2(9999.));
  c*=.74+.22*n+.34*(m-.2)+.10*(g-.5);c=mix(c,c*vec3(1.35,1.3,1.22)+.03,.5*smoothstep(.72,.86,g));c*=mix(1.,.62,smoothstep(.75,1.,r));if(fract(sd*31.)>.965){float b=abs(q.y*.8+q.x*.35-(sd-.5)*W);c=mix(c,vec3(.42,.39,.35),smoothstep(.0014,.0003,b)*.45);}}
 else if(kind<3.5){float y=q.y-W*3.*(vn(vec2(q.x*26.+sd*40.,sd*9.),vec2(9999.))-.5),w=W*(1.-.45*(t*.5+.5))*(.85+.3*vn(vec2(q.x*70.,sd*20.),vec2(9999.)));float k=abs(y)/w;if(abs(t)>1.||k>1.)discard;h=w*sqrt(1.-k*k);c*=mix(.6,1.15,1.-k*k)*(.55+.8*vn(vec2(q.x*160.,y*900.+sd*70.),vec2(9999.)));}
 else if(kind<4.5){vec2 p=vec2(t*.5+.5,q.y/W);float rr=length(vec2(p.x,p.y*.62));if(abs(t)>1.||rr>1.||abs(p.y)>1.15*pow(max(p.x,0.),.75)+.03)discard;float an=atan(p.y*.62,p.x+.02);h=W*(.42*sqrt(max(1.-rr*rr,0.))+.05*cos(an*34.)*rr);c*=mix(1.12,.78,.5+.5*sin(rr*26.+sd*9.))*(.9+.16*cos(an*34.))*mix(1.,.72,smoothstep(.9,1.,rr));}
 else{float x=t*.5+.5,y=q.y-W*(sd-.5)*7.*(t*t-.5),w=W*pow(max(1.-x*x,0.),.6)*smoothstep(-.02,.06,x);float k=y/max(w,1e-5);if(abs(t)>1.||abs(k)>1.)discard;h=w*.45*abs(k)+.0008;c*=mix(.62,1.18,x)*mix(1.12,.82,smoothstep(.0,.25,abs(k)))*(.86+.28*vn(vec2(q.x*40.,y*2600.+sd*30.),vec2(9999.)));}
 h=(vA.z+h+vA.w*q.x)/uD;o0=vec4(sqrt(clamp(c,0.,.62)*1.6),1.);o1=vec4(h);gl_FragDepth=clamp(.9-h*.6,0.,1.);}`;
// Averages the double-size picture down, adds occlusion to the colour and turns height into slope.
const POST_VS = 'precision highp float;in vec3 position;in vec2 uv;out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const COLOR_FS = /* glsl */`${LIB}in vec2 vUv;layout(location=0) out vec4 o0;uniform sampler2D tC,tH;uniform float uR;
void main(){vec2 u=vUv;float h=texture(tH,u).r,o=0.;for(int i=0;i<30;i++){float f=(float(i)+.5)/30.,a=float(i)*2.39996,d=mix(.0018,.030,f*f);float e=(textureLod(tH,u+vec2(cos(a),sin(a))*d/T,0.).r-h)*uD/d;o+=max(e-.08,0.)/sqrt(1.+e*e);}
 float ao=1.-min(o/30.*1.75,1.);vec3 c=texture(tC,u).rgb;o0=vec4(c*sqrt(mix(.30,1.06,ao)),clamp(h,0.,1.));}`;
const SLOPE_FS = /* glsl */`${LIB}in vec2 vUv;layout(location=0) out vec4 o0;uniform sampler2D tH,tI;uniform float uR,uD2;
vec2 sl(sampler2D t,float D){float e=1./uR;vec2 s=vec2(texture(t,vUv+vec2(e,0.)).r-texture(t,vUv-vec2(e,0.)).r,texture(t,vUv+vec2(0.,e)).r-texture(t,vUv-vec2(0.,e)).r)*D*uR/(2.*T);return s/sqrt(1.+dot(s,s))*.5+.5;}
void main(){o0=vec4(sl(tH,uD),sl(tI,uD2));}`;

const KIND = { needle: 0, leaf: 1, stone: 2, twig: 3, shell: 4, blade: 5 };
function layout(name) {
  const r = rng(4100 + SCANS.indexOf(name) * 17), A = [], B = [], C = [], D = DEPTH[name]; const T = TILE;
  const put = (kind, x, y, L, W, z, tilt, c, a = r() * 6.2832) => { const m = L * 1.2; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const X = x + i * T, Y = y + j * T; if (X < -m || X > T + m || Y < -m || Y > T + m) continue; A.push(X, Y, a, KIND[kind]); B.push(L, W, z, tilt); C.push(c[0], c[1], c[2], s0); } }; let s0 = 0;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), many = (n, f) => { for (let i = 0; i < n; i++) { s0 = r(); f(r() * T, r() * T, i / n); } };
  // clumped spots: fewer, denser drifts instead of an even sprinkle
  const drift = (n, k, R, f) => { const P = Array.from({ length: k }, () => [r() * T, r() * T, R * r.range(0.5, 1.3)]); for (let i = 0; i < n; i++) { s0 = r(); const [x, y, q] = P[(r() * k) | 0], a = r() * 6.2832, d = q * Math.sqrt(-2 * Math.log(1 - r() * 0.98)) * 0.6; f((x + Math.cos(a) * d + 4 * T) % T, (y + Math.sin(a) * d + 4 * T) % T, i / n); } };
  const needle = (fresh, z) => (x, y) => { const a = r() * 6.2832, L = r.range(0.026, 0.046), t = r(), c = mix(fresh ? [0.42, 0.20, 0.070] : [0.17, 0.085, 0.040], fresh ? [0.66, 0.41, 0.19] : [0.40, 0.255, 0.145], t), k = r.range(-0.16, 0.16); for (const d of [0, 1]) put('needle', x + d * 0.004, y, L, r.range(0.00085, 0.00125), z * r(), k, c, a + d * r.range(-0.16, 0.16)); };
  const twig = (z) => (x, y) => put('twig', x, y, r.range(0.02, 0.085), r.range(0.0014, 0.0036), z, r.range(-0.05, 0.05), mix([0.13, 0.085, 0.055], [0.36, 0.29, 0.23], r()));
  const leaf = (z) => (x, y) => { const L = r.range(0.007, 0.015); put('leaf', x, y, L, L * r.range(0.3, 0.45), z, r.range(-0.25, 0.25), mix([0.15, 0.10, 0.05], r.pick([[0.30, 0.20, 0.075], [0.21, 0.205, 0.075], [0.36, 0.14, 0.06], [0.33, 0.27, 0.15]]), r.range(0.3, 1))); };
  const PALE = [[0.56, 0.51, 0.42], [0.46, 0.41, 0.33], [0.62, 0.58, 0.50], [0.50, 0.36, 0.23], [0.36, 0.32, 0.26], [0.52, 0.30, 0.18]], BEACH = [[0.60, 0.56, 0.48], [0.40, 0.37, 0.32], [0.27, 0.25, 0.225], [0.55, 0.43, 0.30], [0.68, 0.65, 0.59], [0.42, 0.26, 0.17], [0.33, 0.35, 0.31]];
  const stone = (lo, hi, sink, set = PALE, gain = 1, pow = 1.4) => (x, y) => { const L = lo + (hi - lo) * Math.pow(r(), pow), W = L * r.range(0.6, 0.95), k = gain * r.range(0.75, 1.15), t = r.range(-0.06, 0.06); put('stone', x, y, L, W, -W * r.range(sink * 0.6, sink), r.range(-0.18, 0.18), r.pick(set).map((v, i) => v * k * (1 + t * (1 - i)))); };
  const blade = (lo, hi, a, b, z) => (x, y) => put('blade', x, y, r.range(lo, hi), r.range(0.0011, 0.0023), z * r(), r.range(-0.08, 0.14), mix(a, b, r()));
  const shell = (lo, hi) => (x, y) => { const L = r.range(lo, hi); put('shell', x, y, L, L * r.range(0.8, 1.05), -L * 0.1, r.range(-0.12, 0.12), mix(r.pick([[0.62, 0.50, 0.38], [0.66, 0.42, 0.30], [0.50, 0.44, 0.40]]), [0.62, 0.60, 0.55], r())); };
  if (name === 'soil') { many(5200, stone(0.0015, 0.006, 0.4, [[0.34, 0.17, 0.09], [0.26, 0.12, 0.06], [0.42, 0.27, 0.17]])); many(1300, stone(0.006, 0.018, 0.55)); many(170, stone(0.018, 0.05, 0.62)); drift(1500, 14, 0.14, needle(false, 0.003)); many(500, blade(0.012, 0.045, [0.42, 0.32, 0.15], [0.66, 0.54, 0.31], 0.006)); many(160, leaf(0.002)); many(110, twig(0.002)); }
  if (name === 'litter') { many(200, stone(0.006, 0.022, 0.5)); many(6500, needle(false, 0.004)); many(260, twig(0.003)); many(9000, needle(false, 0.010)); drift(5200, 20, 0.2, needle(true, 0.014)); many(170, leaf(0.010)); many(90, twig(0.011)); }
  if (name === 'straw') { many(900, stone(0.003, 0.014, 0.5)); many(900, needle(false, 0.003)); many(8200, blade(0.02, 0.06, [0.33, 0.235, 0.105], [0.60, 0.47, 0.25], 0.012)); drift(9500, 130, 0.17, blade(0.03, 0.085, [0.44, 0.33, 0.145], [0.76, 0.63, 0.36], 0.022)); drift(700, 34, 0.12, blade(0.02, 0.05, [0.19, 0.21, 0.065], [0.36, 0.36, 0.13], 0.02)); many(120, leaf(0.012)); }
  if (name === 'path') { many(15000, stone(0.0012, 0.004, 0.3)); many(2600, stone(0.004, 0.011, 0.45)); many(330, stone(0.011, 0.028, 0.6)); many(26, stone(0.028, 0.055, 0.72)); drift(1100, 13, 0.15, needle(false, 0.0015)); drift(420, 9, 0.12, needle(true, 0.002)); many(34, twig(0.001)); many(60, leaf(0.001)); }
  if (name === 'sand') { many(900, stone(0.0015, 0.0036, 0.3, [[0.62, 0.54, 0.42], [0.36, 0.29, 0.22], [0.66, 0.62, 0.54]])); many(80, shell(0.004, 0.009)); drift(420, 7, 0.10, stone(0.0015, 0.0045, 0.25, [[0.66, 0.60, 0.50], [0.60, 0.44, 0.33]])); drift(60, 6, 0.10, shell(0.004, 0.013)); many(6, shell(0.012, 0.02)); drift(60, 5, 0.12, blade(0.01, 0.05, [0.13, 0.085, 0.05], [0.28, 0.20, 0.12], 0.002)); }
  if (name === 'pebble') { many(15000, stone(0.003, 0.008, 0.1, BEACH)); many(6000, stone(0.008, 0.017, 0.12, BEACH)); many(1500, stone(0.017, 0.032, 0.2, BEACH)); many(230, stone(0.032, 0.058, 0.3, BEACH)); many(24, stone(0.058, 0.085, 0.45, BEACH)); many(12, twig(0.02)); }
  if (name === 'bed') { many(600, stone(0.002, 0.006, 0.4, BEACH)); many(60, shell(0.006, 0.014)); drift(120, 6, 0.12, stone(0.004, 0.016, 0.5, BEACH)); drift(130, 7, 0.14, blade(0.03, 0.09, [0.06, 0.055, 0.03], [0.17, 0.13, 0.07], 0.002)); }
  if (name === 'wrack') { many(1500, blade(0.03, 0.11, [0.075, 0.048, 0.028], [0.17, 0.115, 0.07], 0.004)); drift(6500, 30, 0.2, blade(0.04, 0.13, [0.10, 0.062, 0.036], [0.27, 0.19, 0.12], 0.02)); drift(1600, 22, 0.14, blade(0.03, 0.10, [0.30, 0.23, 0.15], [0.50, 0.42, 0.31], 0.024)); many(30, shell(0.006, 0.013)); many(14, twig(0.02)); }
  return { A: new Float32Array(A), B: new Float32Array(B), C: new Float32Array(C), D };
}
// Writes colour layers at `c0 + scan` and slope layers at `n0 + scan / 2` (two scans share one) of the array target. Returns the mean colours.
export function bakeScans(r, target, res, c0, n0) {
  const S = res * 2, wrap = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const big = new THREE.WebGLRenderTarget(S, S, { ...wrap, count: 2, depthBuffer: true }); big.textures[1].type = THREE.HalfFloatType; const hs = [0, 1].map(() => new THREE.WebGLRenderTarget(res, res, { ...wrap, type: THREE.HalfFloatType, depthBuffer: false }));
  const U = { uD: { value: 1 }, uD2: { value: 1 }, uM: { value: 0 }, uR: { value: res }, tC: { value: big.textures[0] }, tH: { value: null }, tI: { value: null } };
  const mat = (vertexShader, fragmentShader, o = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: U, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...o });
  const depth = { depthTest: true, depthWrite: true }, base = new FullScreenQuad(mat(POST_VS, BASE_FS, { ...depth, depthFunc: THREE.AlwaysDepth })), splat = mat(SPLAT_VS, SPLAT_FS, { ...depth, side: THREE.DoubleSide }), color = new FullScreenQuad(mat(POST_VS, COLOR_FS)), slope = new FullScreenQuad(mat(POST_VS, SLOPE_FS)), copy = new FullScreenQuad(mat(POST_VS, 'precision highp float;in vec2 vUv;uniform sampler2D tH;layout(location=0) out vec4 o0;void main(){o0=vec4(texture(tH,vUv).r);}'));
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mean = [], one = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false }), px = new Float32Array(4);
  target.texture.generateMipmaps = false;
  SCANS.forEach((name, i) => {
    const l = layout(name), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [k, v] of [['aA', l.A], ['aB', l.B], ['aC', l.C]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(v, 4)); g.instanceCount = l.A.length / 4;
    const m = new THREE.Mesh(g, splat); m.frustumCulled = false; scene.add(m); U.uM.value = i; U.uD.value = l.D; r.setRenderTarget(big); r.clear(); base.render(r); r.render(scene, cam); scene.remove(m); g.dispose();
    U.tH.value = big.textures[1]; r.setRenderTarget(hs[i & 1]); copy.render(r); U.tH.value = hs[i & 1].texture; r.setRenderTarget(target, c0 + i); color.render(r);
    if (i & 1) { U.uD.value = DEPTH[SCANS[i - 1]]; U.uD2.value = l.D; U.tH.value = hs[0].texture; U.tI.value = hs[1].texture; target.texture.generateMipmaps = i === SCANS.length - 1; r.setRenderTarget(target, n0 + (i >> 1)); slope.render(r); }
  });
  const avg = new FullScreenQuad(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: POST_VS, fragmentShader: 'precision highp float;precision highp sampler2DArray;uniform sampler2DArray t;uniform float l;out vec4 o0;void main(){vec3 s=vec3(0.);for(int j=0;j<16;j++)for(int i=0;i<16;i++){vec3 c=textureLod(t,vec3((vec2(i,j)+.5)/16.,l),5.).rgb;s+=c*c*.625;}o0=vec4(s/256.,1.);}', uniforms: { t: { value: target.texture }, l: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false }));
  SCANS.forEach((_, i) => { avg.material.uniforms.l.value = c0 + i; r.setRenderTarget(one); avg.render(r); r.readRenderTargetPixels(one, 0, 0, 1, 1, px); mean.push(new THREE.Vector3(px[0], px[1], px[2])); });
  for (const q of [base, color, slope, copy, avg]) { q.material.dispose(); q.dispose(); } splat.dispose(); for (const t of [big, ...hs, one]) t.dispose(); return mean;
}
