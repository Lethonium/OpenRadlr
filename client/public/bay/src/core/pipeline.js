// Frame graph: water.prepare (reflection) -> scene (HDR+depth, jittered, internal size) -> contact shadows, light in the air (small)
//   -> B: scene x contact shadow, then water, then light in the air -> temporal upscale to the output size -> [overlay particles] -> glow, distance blur,
//   sun rays (small) -> sharpen + grade, straight to the canvas.
// W, H = output size, iW, iH = internal size (W * scale). Without temporal upscaling (still images, tests) both are equal and MSAA is used.
// Layers: 0 = everything incl. reflection, 1 = main view only (skipped by the water reflection).
// Tile-based graphics cards (Apple, phones) read a target back into tile memory when drawing to it begins. So every pass that covers its whole
// target clears it first (free), and all drawing into one target stands together. B carries the view distance in alpha, which saves the upscaler
// its depth reads: whatever is blended into B must leave alpha alone.
import * as THREE from '../../lib/three.module.min.js';
import { FullScreenQuad } from '../../lib/addons/postprocessing/Pass.js';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const HAL = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const IGN = 'float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}';
// uPJ = (1/m00, 1/m11, m02, m12) of the projection, uCW = camera matrix: view distance and position without matrix products per pixel
const LZ = 'uniform highp sampler2D tDepth;uniform vec2 uNF;float lz(vec2 u){return uNF.x*uNF.y/(uNF.y-texture2D(tDepth,u).x*(uNF.y-uNF.x));}', DEPTH = LZ + 'uniform vec4 uPJ;vec3 vpos(vec2 u){return vec3((u*2.-1.+uPJ.zw)*uPJ.xy,-1.)*lz(u);}';
const VR = 'varying vec2 vUv;varying vec3 vRay;uniform vec4 uPJ;uniform mat4 uCW;void main(){vUv=uv;vRay=mat3(uCW)*vec3((position.xy+uPJ.zw)*uPJ.xy,-1.);gl_Position=vec4(position.xy,0.,1.);}';
const fsq = (fragmentShader, uniforms, extra = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }));
const BODIES = 8; // rigid bodies the upscaler can follow (also in its shader)
const GLOW = [0.44, 0.52, 0.6, 0.68, 0.72, 0.5]; // share of each size, small to large
export class Pipeline {
  constructor(renderer, quality) {
    this.r = renderer; this.q = quality; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = quality.shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
    this.pp = new THREE.Vector3(1e9, 0, 0); this.pd = new THREE.Vector3(); this.part = null; this.at = [2, 2, 1];
    this.settings = { exposure: 0.92, bloom: 0.22, bloomThreshold: 1.6, ao: 0.85, rays: 0.22, shafts: 1, dust: 0, vignette: 0.26, saturation: 1.06, sharpen: 0.6, farBlur: 1.3 };
    this.taa = !!quality.taa; this.scale = this.taa ? quality.scale : 1; if (this.taa) quality.samples = 0; this.frameN = 0; this.movers = []; this.gpuMs = 0; { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); this.loose = /metal|apple/i.test(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); } // see pacer.js
    const hf = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.A = new THREE.WebGLRenderTarget(4, 4, { ...hf, samples: quality.samples }); this.A.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.B = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false });
    this.hist = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false })); this.C = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false }); this.vol = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false });
    const small = { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }; // 4 bytes a pixel, for light that needs no alpha
    this.ao = new THREE.WebGLRenderTarget(4, 4, { ...hf, format: THREE.RGFormat, depthBuffer: false }); this.rays = new THREE.WebGLRenderTarget(4, 4, small); this.soft = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false });
    const depth = { value: this.A.depthTexture }, NF = (this.uNF = { value: new THREE.Vector2() }), PJ = (this.uPJ = { value: new THREE.Vector4() }), CW = (this.uCW = { value: new THREE.Matrix4() }), CAM = (this.uCam = { value: new THREE.Vector3() }), eye = { uNF: NF, uPJ: PJ, uCW: CW, uCam: CAM };
    // r = share of open sky, g = view distance, so the pass that enlarges it needs no second depth lookup
    this.aoQ = fsq(/* glsl */`varying vec2 vUv;uniform vec2 uRes,uPr;uniform float uFr;uniform int uN;${DEPTH}
      void main(){vec3 p=vpos(vUv);if(-p.z>260.){gl_FragColor=vec4(1.,-p.z,0.,1.);return;}
      vec3 px=vpos(vUv+vec2(uRes.x,0.))-p,nx=p-vpos(vUv-vec2(uRes.x,0.)),py=vpos(vUv+vec2(0.,uRes.y))-p,ny=p-vpos(vUv-vec2(0.,uRes.y));
      vec3 n=cross(abs(px.z)<abs(nx.z)?px:nx,abs(py.z)<abs(ny.z)?py:ny);n/=max(length(n),1e-9);/* never NaN: this target keeps what 8 bits would have hidden */
      float R=clamp(-p.z*.05,.45,2.6);float ph=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFr*5.588238,vec2(.06711056,.00583715))))*6.2832;float o=0.,N=float(uN);
      for(int i=0;i<uN;i++){float f=(float(i)+.5)/N;float a=ph+float(i)*2.39996;vec2 d=vec2(cos(a),sin(a))*sqrt(f)*R*uPr*.5/-p.z;
       vec3 v=vpos(vUv+d)-p;float l=length(v);o+=max(dot(n,v)/(l+.001)-.08,0.)*(1.-smoothstep(R*.6,R*1.6,l));}
      gl_FragColor=vec4(1.-min(o/N*1.9,1.),-p.z,0.,1.);}`, { tDepth: depth, uNF: NF, uPJ: PJ, uPr: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() }, uFr: { value: 0 }, uN: { value: 12 } });
    this.copyQ = fsq(/* glsl */`varying vec2 vUv;uniform sampler2D tA,tAO;uniform float uAO;uniform bool uFine;uniform vec2 uRes;${LZ}
      void main(){vec4 c=texture2D(tA,vUv);float z=lz(vUv);if(!(c.r+c.g+c.b<1e6))c.rgb=vec3(0.);c.rgb=min(c.rgb,vec3(60.));if(uAO>0.&&z<264.){float s=0.,w=0.,e=1./(z*.02+.05);
       if(uFine)for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){vec2 g=texture2D(tAO,vUv+(vec2(x,y)-.5)*uRes).rg;float k=1./(.02+abs(g.y-z)*e);s+=g.x*k;w+=k;}
       else for(int y=-1;y<=1;y+=2)for(int x=-1;x<=1;x+=2){vec2 g=texture2D(tAO,vUv+vec2(x,y)*uRes*.9).rg;float k=1./(.02+abs(g.y-z)*e);s+=g.x*k;w+=k;}
       c.rgb*=mix(1.,s/w,uAO);}gl_FragColor=vec4(c.rgb,z);}`, { tA: { value: this.A.texture }, tAO: { value: this.ao.texture }, uAO: { value: 1 }, uFine: { value: true }, uRes: { value: new THREE.Vector2() }, tDepth: depth, uNF: NF });
    // Sunlight scattered in the air, marched through the shadow maps: shafts from the dome struts, trees and windows.
    this.volQ = fsq(/* glsl */`varying vec2 vUv;varying vec3 vRay;uniform highp sampler2DShadow tN,tF;uniform mat4 uN,uF;uniform vec3 uCam,uSun,uCol;uniform float uFr,uAmt,uDust,uSteps;uniform vec3 uAir;${IGN}${LZ}
      float lit(vec3 p){vec3 c=(uN*vec4(p,1.)).xyz;if(all(lessThan(abs(c.xy-.5),vec2(.47))))return textureLod(tN,vec3(c.xy,c.z-.0012),0.);c=(uF*vec4(p,1.)).xyz;if(any(greaterThan(abs(c.xy-.5),vec2(.499))))return 1.;return textureLod(tF,vec3(c.xy,c.z-.0016),0.);}
      void main(){vec3 P=uCam+vRay*lz(vUv);if(P.y<0.)P=mix(uCam,P,uCam.y/(uCam.y-P.y));vec3 D=P-uCam;float L=min(length(D),300.);D=normalize(D);
       float m=dot(D,uSun),g=.62,ph=.30*(1.-g*g)/pow(1.+g*g-2.*g*m,1.5)+.03;float j=ign(gl_FragCoord.xy+uFr*5.588238),s=0.,near=uDust>.01?min(L,14.):0.;
       float N=uSteps;float t0=0.;for(float i=0.;i<N;i++){float t1=L*pow((i+1.)/N,1.7),t=mix(t0,t1,j);vec3 p=uCam+D*t;float r2=dot(p.xz,p.xz);float dn=(.00022+.00085*exp(-max(p.y,0.)/10.))*uAir.x*step(r2,uAir.y)*step(p.y,uAir.z);if(t<near)dn+=.010*uDust;if(dn>0.)s+=dn*(t1-t0)*lit(p)*exp(-t*.0022);t0=t1;}
       gl_FragColor=vec4(uCol*s*ph*uAmt,L);}`, { ...eye, tDepth: depth, tN: { value: null }, tF: { value: null }, uN: { value: new THREE.Matrix4() }, uF: { value: new THREE.Matrix4() }, uSun: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uFr: { value: 0 }, uAmt: { value: 1 }, uDust: { value: 0 }, uSteps: { value: 16 }, uAir: { value: new THREE.Vector3(1, 46225, 96) } }, { vertexShader: VR });
    this.volAddQ = fsq(/* glsl */`varying vec2 vUv;varying vec3 vRay;uniform sampler2D tV;uniform vec2 uRes;uniform vec3 uCam;${LZ}void main(){vec3 P=uCam+vRay*lz(vUv);if(P.y<0.)P=mix(uCam,P,uCam.y/(uCam.y-P.y));float z=min(length(P-uCam),300.);vec2 p=vUv/uRes-.5,f=fract(p);p=(floor(p)+.5)*uRes;vec4 a=texture2D(tV,p),b=texture2D(tV,p+vec2(uRes.x,0.)),c=texture2D(tV,p+vec2(0.,uRes.y)),d=texture2D(tV,p+uRes);
       vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y)/(.02+abs(vec4(a.w,b.w,c.w,d.w)-z)/(z*.06+.2));gl_FragColor=vec4((a.rgb*w.x+b.rgb*w.y+c.rgb*w.z+d.rgb*w.w)/dot(w,vec4(1.)),0.);}`, { ...eye, tV: { value: this.vol.texture }, tDepth: depth, uRes: { value: new THREE.Vector2() } }, { vertexShader: VR, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    // Temporal upscaling: jittered low-resolution frames gathered into a full-resolution history. Camera motion comes from depth (water
    // from its surface plane), rigid movers (player, canoes) from their matrices, everything else is held by neighbourhood clipping.
    this.taaQ = fsq(/* glsl */`varying vec2 vUv;varying vec3 vRay;uniform sampler2D tC,tH;uniform vec2 uIn,uOut,uJit;uniform mat4 uPrevVP,uBI[8],uBP[8];uniform vec3 uBH[8];uniform int uNB;uniform vec3 uCam;uniform float uReset,uHand,uScale;
      vec3 enc(vec3 c){c=c/(1.+max(c.r,max(c.g,c.b)));return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25)));}
      vec3 dec(vec3 y){float t=y.x-y.z;vec3 c=max(vec3(t+y.y,y.x+y.z,t-y.y),0.);return c/max(1.-max(c.r,max(c.g,c.b)),1e-3);}
      vec3 hist(vec2 uv){vec2 p=uv/uOut,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,o=w2/w;vec2 a=(c-1.)*uOut,b=(c+2.)*uOut,m=(c+o)*uOut;
       vec3 c0=texture2D(tH,m).rgb;vec4 s=vec4(texture2D(tH,vec2(m.x,a.y)).rgb,1.)*(w.x*w0.y)+vec4(texture2D(tH,vec2(a.x,m.y)).rgb,1.)*(w0.x*w.y)+vec4(c0,1.)*(w.x*w.y)+vec4(texture2D(tH,vec2(b.x,m.y)).rgb,1.)*(w3.x*w.y)+vec4(texture2D(tH,vec2(m.x,b.y)).rgb,1.)*(w.x*w3.y);return clamp(s.rgb/s.a,c0*.55,c0*1.8+.02);}
      void main(){float uK=1./(2.*.2209*uScale*uScale);vec2 q=(vUv-uJit*uIn)/uIn,b=floor(q);vec3 m1=vec3(0.),m2=vec3(0.),cs=vec3(0.),cw=vec3(0.),mn=vec3(9.),mx=vec3(-9.);float ws=0.,ww=0.,wm=0.,wa=0.,z=1e5;
       for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),uv=(b+o+.5)*uIn;vec4 t=texture2D(tC,uv);z=min(z,t.a);vec3 c=enc(min(t.rgb,vec3(48.)));vec2 d=b+o+.5-q;float e=dot(d,d),w=exp(-e*uK),g=exp(-.6*e);cs+=c*w;ws+=w;float wd=exp(-1.9*e);cw+=c*wd;ww+=wd;m1+=c*g;m2+=c*c*g;wm+=g;mn=min(mn,c);mx=max(mx,c);wa=max(wa,exp(-e*uK));}
       cs/=max(ws,1e-6);cw/=ww;m1/=wm;m2/=wm;vec3 sd=sqrt(max(m2-m1*m1,0.));vec3 p=uCam+vRay*z;if(p.y*uCam.y<0.)p=mix(uCam,p,uCam.y/(uCam.y-p.y));
       float rigid=0.;for(int i=0;i<uNB;i++){vec3 l=(uBI[i]*vec4(p,1.)).xyz;if(all(lessThan(abs(l),uBH[i]))){p=(uBP[i]*vec4(l,1.)).xyz;rigid=1.;break;}}
       vec4 h=uPrevVP*vec4(p,1.);vec2 hu=h.xy/h.w*.5+.5;if(uHand>.5&&z<1.05){hu=vUv;rigid=2.;}
       float a=mix(.012,.15,wa);vec3 o=cw;if(uReset<.5&&h.w>0.&&all(greaterThan(hu,vec2(0.)))&&all(lessThan(hu,vec2(1.)))){float v=length((hu-vUv)/uOut)+(rigid>1.5?5.:0.);float G=mix(1.35,1.,min(v*.08,1.));vec3 lo=max(m1-sd*G,mn),hi=min(m1+sd*G,mx),H=enc(hist(hu)),ce=(lo+hi)*.5,ex=max((hi-lo)*.5,1e-4),dv=H-ce,ad=abs(dv/ex);float mxa=max(ad.x,max(ad.y,ad.z));if(mxa>1.)H=ce+dv/mxa;float rj=clamp((mxa-1.)*.4,0.,1.);a=mix(a,max(a,.14),rj);o=mix(H,mix(cs,cw,max(rj,min(v*.12,.75))*(1.-.6*wa)),a);}
       gl_FragColor=vec4(dec(o),1.);}`, { uCW: CW, uCam: CAM, uPJ: { value: new THREE.Vector4() }, tC: { value: this.B.texture }, tH: { value: null }, uIn: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() }, uJit: { value: new THREE.Vector2() }, uPrevVP: { value: new THREE.Matrix4() }, uNB: { value: 0 }, uBI: { value: Array.from({ length: BODIES }, () => new THREE.Matrix4()) }, uBP: { value: Array.from({ length: BODIES }, () => new THREE.Matrix4()) }, uBH: { value: Array.from({ length: BODIES }, () => new THREE.Vector3()) }, uReset: { value: 1 }, uHand: { value: 0 }, uScale: { value: 0.6 } }, { vertexShader: VR });
    this.blitQ = fsq('varying vec2 vUv;uniform sampler2D tA;void main(){gl_FragColor=texture2D(tA,vUv);}', { tA: { value: null } });
    this.rayQ = fsq(/* glsl */`varying vec2 vUv;uniform sampler2D tB,tDepth;uniform vec2 uSun;void main(){vec2 d=(uSun-vUv)/28.;vec2 u=vUv+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));vec3 s=vec3(0.);float w=1.;
      for(int i=0;i<28;i++){vec2 e=smoothstep(vec2(0.),vec2(.04),u)*smoothstep(vec2(0.),vec2(.04),1.-u);s+=min(texture2D(tB,u).rgb,vec3(4.))*step(.99995,texture2D(tDepth,u).x)*w*e.x*e.y;w*=.955;u+=d;}gl_FragColor=vec4(s/28.,1.);}`,
      { tB: { value: this.B.texture }, tDepth: depth, uSun: { value: new THREE.Vector2() } });
    // Slight softness in the distance: a half-size disc blur that only gathers far pixels, so nothing near bleeds into it.
    this.farQ = fsq(/* glsl */`varying vec2 vUv;uniform sampler2D tB;${LZ}uniform vec2 uPx;uniform float uR,uFrom,uTo,uTaps;float am(vec2 u){float z=lz(u);return smoothstep(uFrom,uTo,z)*(1.-.8*smoothstep(1300.,2200.,z)*step(z,uNF.y*.9));}
      void main(){vec2 k=uPx*1.6;float a=min(am(vUv),min(min(am(vUv+k),am(vUv-k)),min(am(vUv+vec2(k.x,-k.y)),am(vUv+vec2(-k.x,k.y)))));vec3 c=min(texture2D(tB,vUv).rgb,vec3(24.));vec4 s=vec4(c,1.)*max(a,.02);if(a>.01)for(float i=0.;i<uTaps;i++){float f=i+.5,r=sqrt(f/uTaps)*uR*a,t=f*2.39996;vec2 u=vUv+vec2(cos(t),sin(t))*r*uPx;s+=vec4(min(texture2D(tB,u).rgb,vec3(24.)),1.)*am(u);}gl_FragColor=vec4(s.rgb/s.a,a);}`,
      { tB: { value: null }, tDepth: depth, uNF: NF, uTaps: { value: 12 }, uPx: { value: new THREE.Vector2() }, uR: { value: 0 }, uFrom: { value: 45 }, uTo: { value: 260 } });
    this.outQ = fsq(/* glsl */`varying vec2 vUv;uniform sampler2D tB,tR,tF,tG;uniform float uGlow,uFar,uExp,uRay,uVig,uSat,uT,uShp;uniform vec2 uRes;vec3 tm(vec3 c){return c/(1.+max(c.r,max(c.g,c.b)));}
      vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
      void main(){vec3 c=texture2D(tB,vUv).rgb;if(uShp>0.){vec3 e=tm(c),n=tm(texture2D(tB,vUv+vec2(0.,uRes.y)).rgb),s=tm(texture2D(tB,vUv-vec2(0.,uRes.y)).rgb),r=tm(texture2D(tB,vUv+vec2(uRes.x,0.)).rgb),l=tm(texture2D(tB,vUv-vec2(uRes.x,0.)).rgb);vec3 mn=min(e,min(min(n,s),min(r,l))),mx=max(e,max(max(n,s),max(r,l)));vec3 k=sqrt(clamp(min(mn,1.-mx)/max(mx,1e-4),0.,1.))*-.19*uShp;vec3 lim=(mx-mn)*.12;e=clamp((e+(n+s+r+l)*k)/(1.+4.*k),max(mn-lim,vec3(0.)),min(mx+lim,vec3(.995)));c=e/(1.-max(e.r,max(e.g,e.b)));}if(uFar>0.){vec4 f=texture2D(tF,vUv);c=mix(c,f.rgb,smoothstep(0.,.5,f.a));}if(uGlow>0.)c+=texture2D(tG,vUv).rgb*uGlow;if(uRay>0.)c+=texture2D(tR,vUv).rgb*uRay;c*=uExp*1.25;vec2 q=vUv-.5;c*=1.-uVig*smoothstep(.12,.62,dot(q,q)*1.6);c=aces(c);float l=dot(c,vec3(.2126,.7152,.0722));c=max(mix(vec3(l),c,uSat),0.);
      c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(.41666))-.055,step(.0031308,c));c+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;gl_FragColor=vec4(c,1.);}`,
      { tB: { value: this.B.texture }, tR: { value: this.rays.texture }, tF: { value: this.soft.texture }, tG: { value: null }, uGlow: { value: 0 }, uFar: { value: 0 }, uExp: { value: 1 }, uRay: { value: 0 }, uVig: { value: 0 }, uSat: { value: 1 }, uT: { value: 0 }, uShp: { value: 0 }, uRes: { value: new THREE.Vector2() } });
    // Glow: bright parts are halved in size step by step, then one pass gathers all sizes with four smooth taps each.
    this.glow = GLOW.map(() => new THREE.WebGLRenderTarget(4, 4, small)); this.halo = new THREE.WebGLRenderTarget(4, 4, small);
    this.brightQ = fsq(/* glsl */`varying vec2 vUv;uniform sampler2D tB;uniform vec2 uPx;uniform float uTh;vec4 b(vec2 o){vec3 c=min(texture2D(tB,vUv+o*uPx).rgb,vec3(40.));float l=dot(c,vec3(.2126,.7152,.0722));return vec4(c*smoothstep(uTh,uTh+.25,l),1.)/(1.+l*.25);}
      void main(){vec4 s=b(vec2(-.75,-.75))+b(vec2(.75,-.75))+b(vec2(-.75,.75))+b(vec2(.75,.75));gl_FragColor=vec4(s.rgb/s.a,1.);}`, { tB: { value: null }, uPx: { value: new THREE.Vector2() }, uTh: { value: 1.4 } });
    this.downQ = fsq('varying vec2 vUv;uniform sampler2D tB;uniform vec2 uPx;void main(){vec3 s=texture2D(tB,vUv).rgb*4.+texture2D(tB,vUv+uPx).rgb+texture2D(tB,vUv-uPx).rgb+texture2D(tB,vUv+vec2(uPx.x,-uPx.y)).rgb+texture2D(tB,vUv+vec2(-uPx.x,uPx.y)).rgb;gl_FragColor=vec4(s/8.,1.);}', { tB: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.sumQ = fsq(/* glsl */`varying vec2 vUv;uniform sampler2D t0,t1,t2,t3,t4,t5;uniform vec2 uS[6];uniform float uW[6];vec3 q(sampler2D t,vec2 h){return texture2D(t,vUv+h).rgb+texture2D(t,vUv-h).rgb+texture2D(t,vUv+vec2(h.x,-h.y)).rgb+texture2D(t,vUv+vec2(-h.x,h.y)).rgb;}
      void main(){vec3 c=texture2D(t0,vUv).rgb*uW[0]+.25*(q(t1,uS[1])*uW[1]+q(t2,uS[2])*uW[2]+q(t3,uS[3])*uW[3]+q(t4,uS[4])*uW[4]);if(uW[5]>0.)c+=.25*q(t5,uS[5])*uW[5];gl_FragColor=vec4(c,1.);}`,
      { ...Object.fromEntries(this.glow.map((t, i) => ['t' + i, { value: t.texture }])), uS: { value: GLOW.map(() => new THREE.Vector2()) }, uW: { value: GLOW.slice() } });
    this.F = { scene: null, camera: null, water: null, overlay: null, sky: null, fr: 0, jx: 0, jy: 0 }; this.again = null; this.times = 0;
  }
  // Air that shows light shafts: { density, radius, top } of the lit space
  setAir({ density = 1, radius = 215, top = 96, blur = [45, 260] }) { this.farQ.material.uniforms.uFrom.value = blur[0]; this.farQ.material.uniforms.uTo.value = blur[1]; this.volQ.material.uniforms.uAir.value.set(density, radius * radius, top); }
  // part = [x, y] in page pixels from the lower left: this picture fills only a part of the canvas (split screen). null = all of it.
  setSize(w, h, dpr = 1) {
    if (!this.part) { this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); } const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr)); this.at = [w, h, dpr]; if (this.W === W && this.H === H && this._s === this.scale) return; const out = this.W !== W || this.H !== H; this.W = W; this.H = H; this._s = this.scale;
    const iW = (this.iW = Math.max(2, Math.round(W * this.scale))), iH = (this.iH = Math.max(2, Math.round(H * this.scale)));
    this.A.setSize(iW, iH); this.B.setSize(iW, iH); if (out && this.taa) { for (const t of this.hist) t.setSize(W, H); this.reset = true; } // the small targets are fitted when they are used
    this.aoQ.material.uniforms.uRes.value.set(2 / iW, 2 / iH); this.copyQ.material.uniforms.uRes.value.set(2 / iW, 2 / iH); this.outQ.material.uniforms.uRes.value.set(1 / W, 1 / H); this.taaQ.material.uniforms.uIn.value.set(1 / iW, 1 / iH); this.taaQ.material.uniforms.uOut.value.set(1 / W, 1 / H);
  }
  // Changes only the internal size; the history survives, so this is not visible as a jump.
  setScale(s) { if (!this.taa || Math.abs(s - this.scale) < 0.01) return; this.scale = s; this.setSize(...this.at); }
  // Bodies that move rigidly: [{ object, half: Vector3, centre: Vector3 }]
  setMovers(list) { this.movers = list.slice(0, BODIES).map((m) => ({ ...m, prev: new THREE.Matrix4(), now: new THREE.Matrix4(), ok: false })); }
  timer() { // GPU time of whole frames, where the browser offers it
    const gl = this.r.getContext(); if (this.ext === undefined) { this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.qs = []; } if (!this.ext) return null;
    while (this.qs.length && gl.getQueryParameter(this.qs[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.qs.shift(); if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; if (ms > 0 && ms < 400) { this.gpuMs = this.gpuMs ? this.gpuMs * 0.9 + ms * 0.1 : ms; this.gpuLast = ms; } } gl.deleteQuery(q); }
    if (this.qs.length > 5) return null; const q = gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); return () => { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.qs.push(q); };
  }
  // Begins a pass that covers its whole target. The clear tells tile-based cards not to read the old picture back. (`old`: performance check, the way it was.)
  into(t, w, h) { if (w && (t.width !== w || t.height !== h)) t.setSize(w, h); this.r.setRenderTarget(t); if (!this.old) this.r.clear(true, false, false); }
  // Runs one step of the frame; the performance check draws a chosen step several times and measures how much longer the frame takes.
  step(name, f) { for (let n = this.again === name ? this.times : 0; n >= 0; n--) f.call(this, this.F, n); }
  render({ scene, camera, water, overlay, sky, time = 0 }) {
    const r = this.r, s = this.settings, F = this.F, end = this.timed && !this.again ? this.timer() : null; r.info.reset(); camera.layers.enable(1); camera.updateMatrixWorld(); scene.updateMatrixWorld(); const pe = camera.projectionMatrix.elements, keep8 = pe[8], keep9 = pe[9], T = this.taaQ.material.uniforms;
    F.scene = scene; F.camera = camera; F.water = water; F.overlay = overlay; F.sky = sky; F.fr = this.taa ? this.frameN % 32 : 0; if (sky) sky.shadows.key = this;
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); let jx = 0, jy = 0; const cut = this.taa && (this.reset || this.pp.distanceToSquared(camera.position) > 9 || this.pd.dot(camera.getWorldDirection(_v2)) < 0.8); this.pp.copy(camera.position); this.pd.copy(_v2);
    T.uPJ.value.set(1 / pe[0], 1 / pe[5], keep8, keep9); if (this.taa) { const n = Math.min(32, Math.ceil(8 / (this.scale * this.scale))), i = (this.frameN % n) + 1; jx = HAL(i, 2) - 0.5; jy = HAL(i, 3) - 0.5; pe[8] += 2 * jx / this.iW; pe[9] += 2 * jy / this.iH; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
    this.frameN++; this.jitter = [2 * jx / this.iW, 2 * jy / this.iH]; this.uPJ.value.set(1 / pe[0], 1 / pe[5], pe[8], pe[9]); this.uNF.value.set(camera.near, camera.far); this.uCW.value.copy(camera.matrixWorld); this.uCam.value.copy(camera.position);
    const ac = r.autoClear; if (water) this.step('mirror', this.doMirror); r.autoClear = true; this.step('scene', this.doScene); r.autoClear = false; this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    const n = sky?.sun.shadow, f = sky?.far.shadow; F.ao = this.q.ao && s.ao > 0; F.air = this.q.rays && s.shafts > 0 && n?.map && f?.map && camera.position.y > 0;
    if (F.ao) this.step('contact', this.doContact); if (F.air) this.step('air', this.doAir);
    this.copyQ.material.uniforms.uAO.value = F.ao ? s.ao : 0; this.copyQ.material.uniforms.uFine.value = this.q.ao !== 1; this.into(this.B); this.step('join', this.doJoin); if (water) this.step('water', this.doWater);
    if (F.air) { this.volAddQ.material.uniforms.uRes.value.set(1 / this.vol.width, 1 / this.vol.height); r.setRenderTarget(this.B); this.volAddQ.render(r); }
    pe[8] = keep8; pe[9] = keep9; if (this.taa) camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); let I = this.B;
    if (this.taa) {
      const [H0, H1] = this.hist; T.tH.value = H0.texture; T.uJit.value.set(jx, jy); T.uPrevVP.value.copy(this._pvp || _vp); T.uReset.value = cut ? 1 : 0; T.uScale.value = this.scale; T.uHand.value = this.hands ? 1 : 0;
      let nb = 0; for (const m of this.movers) { if (this.hands && m.self) { m.ok = false; continue; } m.now.copy(m.object.matrixWorld); if (m.centre) m.now.multiply(_m.makeTranslation(m.centre)); T.uBI.value[nb].copy(m.now).invert(); T.uBP.value[nb].copy(m.ok ? m.prev : m.now); m.prev.copy(m.now); m.ok = true; T.uBH.value[nb++].copy(m.half); } T.uNB.value = nb; // only filled places are looped over
      this.step('upscale', this.doUpscale); this.hist.reverse(); this.reset = false; (this._pvp ??= new THREE.Matrix4()).copy(_vp); I = H1;
    }
    if (overlay && busy(overlay)) { // particles must stay out of the history: only then the picture is copied
      if (this.taa) { this.blitQ.material.uniforms.tA.value = I.texture; this.into(this.C, this.W, this.H); this.blitQ.render(r); I = this.C; } else r.setRenderTarget(I); r.render(overlay, camera); } else if (this.old && this.taa) { this.blitQ.material.uniforms.tA.value = I.texture; this.into(this.C, this.W, this.H); this.blitQ.render(r); I = this.C; }
    F.I = I; F.glow = s.bloom > 0 && this.q.glow > 0; if (F.glow) this.step('glow', this.doGlow); F.blur = s.farBlur > 0 && !this.farOff; if (F.blur) this.step('blur', this.doBlur); F.ray = 0;
    if (this.q.rays && s.rays > 0 && sky && sky.elevation > -3) { const v = _v.copy(sky.sunDir).multiplyScalar(1000).add(camera.position).project(camera), k = _v2.set(0, 0, -1).applyQuaternion(camera.quaternion).dot(sky.sunDir);
      if (k > 0.05) { F.ray = s.rays * Math.min(1, (k - 0.05) * 1.6); this.rayQ.material.uniforms.uSun.value.set(v.x * .5 + .5, v.y * .5 + .5); this.into(this.rays, Math.max(2, this.iW >> 2), Math.max(2, this.iH >> 2)); this.rayQ.render(r); } }
    const u = this.outQ.material.uniforms; u.tB.value = I.texture; u.uFar.value = F.blur ? 1 : 0; u.tG.value = this.halo.texture; u.uGlow.value = F.glow ? s.bloom : 0; u.uShp.value = this.taa ? s.sharpen : 0; u.uExp.value = s.exposure * (sky?.exposure ?? 1) * (sky?.indoor ?? 1); u.uRay.value = F.ray; u.uVig.value = s.vignette; u.uSat.value = s.saturation; u.uT.value = time % 7;
    r.setRenderTarget(null); const part = this.part; if (!this.old && !(part && part[0] > 0)) r.clear(true, false, false); /* the second half of a split screen keeps the first */ if (part) { const k = this.at[2]; r.setViewport(part[0], part[1], this.W / k, this.H / k); } this.step('final', this.doFinal); r.autoClear = ac; if (part) r.setViewport(0, 0, r.domElement.width / this.at[2], r.domElement.height / this.at[2]); end?.();
  }
  doMirror(F) { this.r.autoClear = true; F.water.prepare(this.r, F.scene, F.camera, this.again === 'mirror'); }
  doScene(F, n) { const m = this.r.shadowMap, a = m.autoUpdate; if (n) m.autoUpdate = false; this.r.setRenderTarget(this.A); this.r.render(F.scene, F.camera); m.autoUpdate = a; } // render() clears after the shadow maps are drawn
  doContact(F) { const u = this.aoQ.material.uniforms, e = F.camera.projectionMatrix.elements; u.uPr.value.set(e[0], e[5]); u.uFr.value = F.fr; u.uN.value = this.q.ao === 1 ? 6 : 12; this.into(this.ao, this.iW >> 1, this.iH >> 1); this.aoQ.render(this.r); }
  doAir(F) { const u = this.volQ.material.uniforms, k = F.sky, n = k.sun.shadow, f = k.far.shadow; u.tN.value = n.map.texture; u.tF.value = f.map.texture; u.uN.value.copy(n.matrix); u.uF.value.copy(f.matrix); u.uSun.value.copy(k.lightDir); u.uCol.value.copy(k.sunColor); u.uFr.value = F.fr; u.uAmt.value = this.settings.shafts; u.uDust.value = this.settings.dust; u.uSteps.value = this.q.rays === 1 ? 10 : 16; this.into(this.vol, Math.max(2, this.iW >> 2), Math.max(2, this.iH >> 2)); this.volQ.render(this.r); }
  doJoin() { this.r.setRenderTarget(this.B); this.copyQ.render(this.r); }
  doWater(F) { this.r.autoClear = false; F.water.render(this.r, F.camera, { color: this.A.texture, depth: this.A.depthTexture, target: this.B, width: this.iW, height: this.iH }); }
  doUpscale() { this.into(this.hist[1]); this.taaQ.render(this.r); }
  doGlow(F) {
    const G = this.glow, from = this.q.glow === 1 ? 2 : 1, N = from === 2 ? 5 : 6, r = this.r, b = this.brightQ.material.uniforms, d = this.downQ.material.uniforms, p = this.sumQ.material.uniforms, W = this.W, H = this.H, w = (i) => Math.max(2, W >> (i + from)), h = (i) => Math.max(2, H >> (i + from));
    b.tB.value = F.I.texture; b.uPx.value.set(from === 2 ? 1.34 / W : 1 / W, from === 2 ? 1.34 / H : 1 / H); b.uTh.value = this.settings.bloomThreshold; this.into(G[0], w(0), h(0)); this.brightQ.render(r);
    for (let i = 1; i < N; i++) { d.tB.value = G[i - 1].texture; d.uPx.value.set(0.5 / w(i), 0.5 / h(i)); this.into(G[i], w(i), h(i)); this.downQ.render(r); p.uS.value[i].set(0.71 / w(i), 0.71 / h(i)); }
    for (let i = 0; i < 6; i++) p.uW.value[i] = from === 1 ? GLOW[i] : i ? GLOW[i + 1] ?? 0 : GLOW[0] + GLOW[1]; this.into(this.halo, w(0), h(0)); this.sumQ.render(r);
  }
  doBlur(F) { const u = this.farQ.material.uniforms; u.tB.value = F.I.texture; u.uPx.value.set(1 / this.W, 1 / this.H); u.uR.value = this.settings.farBlur * this.H / 540; u.uTaps.value = this.q.blurTaps || 12; this.into(this.soft, this.W >> 1, this.H >> 1); this.farQ.render(this.r); }
  doFinal() { this.outQ.render(this.r); }
  dispose() { for (const t of [this.A, this.B, this.ao, this.rays, this.vol, this.C, this.soft, this.halo, ...this.hist, ...this.glow]) t.dispose(); for (const q of [this.aoQ, this.copyQ, this.rayQ, this.outQ, this.farQ, this.brightQ, this.downQ, this.sumQ, this.volQ, this.volAddQ, this.taaQ, this.blitQ]) { q.material.dispose(); q.dispose(); } }
}
// Is there anything to see in the overlay? A thing that has nothing to show says so with visible = false.
function busy(o) { if (!o.visible) return false; if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && !(o.isInstancedMesh && !o.count) && o.geometry?.drawRange.count !== 0) return true; const c = o.children; for (let i = 0; i < c.length; i++) if (busy(c[i])) return true; return false; }
const _vp = new THREE.Matrix4(), _m = new THREE.Matrix4();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
