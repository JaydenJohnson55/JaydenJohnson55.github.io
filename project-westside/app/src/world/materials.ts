import * as THREE from 'three';
import { PHOTO, SKYDEF, SKYREF } from './shade';

/** Shared uniforms, updated once per frame. */
export const U = { uNight: { value: 0 }, uTime: { value: 0 }, uSig: { value: 0 }, uDetail: { value: 1 }, uWet: { value: 0 }, uCold: { value: 0 }, uBrolly: { value: 0 }, uWindV: { value: new THREE.Vector2(2, 0) },
  uSky: { value: null as THREE.Texture | null }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uHaze: { value: new THREE.Color(.5, .6, .7) }, uSunCol: { value: new THREE.Color() }, uCover: { value: 0 }, uAir: { value: 1 / 12000 }, uAbove: { value: 0 },
  uPhoto: { value: null as THREE.Texture | null }, uPhotoAt: { value: null as THREE.Texture | null }, uPhotoBox: { value: new THREE.Vector4(0, 0, 1, 1) } };

export const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float grid(vec2 p,float w){ vec2 d=abs(fract(p-.5)-.5), a=fwidth(p)+1e-5; vec2 g=1.-smoothstep(vec2(w),vec2(w)+a,d); return max(g.x,g.y)*clamp(1.-max(a.x,a.y)*1.6,0.,1.); }
`;

/** Tileable 512 px surface texture, generated once: r asphalt aggregate, g broad stains, b concrete grain, a grass blades. */
function surfaceTexture() {
  const S = 512, d = new Uint8Array(S * S * 4); let s = 1234567; const rnd = () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const lat = (n: number) => { const g = Float32Array.from({ length: n * n }, rnd); return (x: number, y: number) => { const u = x * n / S, v = y * n / S, i = u | 0, j = v | 0, f = u - i, k = v - j, a = f * f * (3 - 2 * f), b = k * k * (3 - 2 * k), p = (q: number, w: number) => g[(w % n) * n + q % n]; return (p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b; }; };
  const A = lat(256), B = lat(128), C = lat(8), D = lat(16), E = lat(32), F = lat(64), G = lat(170), stone = new Float32Array(S * S);
  for (let k = 0; k < 9500; k++) { const x = rnd() * S, y = rnd() * S, r = 1.1 + rnd() * 2.6, v = rnd() < .5 ? -.5 - rnd() * .4 : .35 + rnd() * .65; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const q = 1 - Math.hypot(i, j) / r; if (q > 0) { const o = ((y + j | 0) + S) % S * S + ((x + i | 0) + S) % S; stone[o] = Math.max(-1, Math.min(1, stone[o] * .4 + v * Math.min(1, q * 2))); } } }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = y * S + x, n = rnd(), big = C(x, y) * .45 + D(x, y) * .28 + E(x, y) * .17 + F(x, y) * .1, bl = lat; void bl; d[o * 4] = 127 + stone[o] * 85 + (A(x, y) - .5) * 50 + (n - .5) * 26; d[o * 4 + 1] = Math.max(0, Math.min(255, (big - .5) * 420 + 128)); d[o * 4 + 2] = Math.max(0, 140 + (B(x, y) - .5) * 60 + (n - .5) * 44 - (G(x, y) > .9 ? 70 : 0)); d[o * 4 + 3] = Math.max(0, Math.min(255, 128 + (A(x * 2 % S, y) - .5) * 190 + (B(x, y) - .5) * 90)); }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
let surf: THREE.DataTexture | null = null;

export function groundMaterial(marks = false) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: marks, depthWrite: !marks, polygonOffset: marks, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); surf ??= surfaceTexture();
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uSurf: { value: surf } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 a; flat varying vec4 vA; varying vec2 vK; varying vec3 vW;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvA=a; vK=a.yz/255.; vW=(modelMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying vec4 vA; varying vec2 vK; varying vec3 vW; uniform float uDetail,uWet,uNight,uAbove; uniform sampler2D uSurf; float gBump=0.; float gAlpha=1.;\n${NOISE}\n${SKYDEF}\n${SKYREF}\n${PHOTO}
/* The drawn surface up close, the photograph further away. Up close the photograph still sets the overall tone, so real patches, worn lanes and dry lawns show. */
vec3 real(vec3 c,float k,vec2 p,float dist){ if(k>=16.&&k!=20.) return c; vec4 h=photo(p,0.); if(h.a<.5) return c; float road=(k==1.||k==12.)?1.:0.; if(uDetail<.5) return mix(c,h.rgb,max(smoothstep(30.,150.,dist)*(road>.5?.62:.86),uAbove*.97)); if(uAbove>.98) return h.rgb; float fk=smoothstep(55.,200.,dist)*(road>.5?.62:.86); if(dist>205.) return mix(c,h.rgb,max(fk,uAbove*.97)); vec3 b=photo(p,4.).rgb; float lb=dot(b,vec3(.3,.55,.15)), lc=dot(c,vec3(.3,.55,.15)); vec3 tone=clamp(b/max(lc,.02),vec3(.62),vec3(1.5)); float green=(k==3.||k==8.||k==9.||k==15.)?1.:0.;
  vec3 near=c*mix(vec3(1.),mix(vec3(clamp(lb/max(lc,.02),.7,1.35)),tone,.45+.3*green),road>.5?.30:k==7.?.80:.60); return mix(near,h.rgb,max(fk,uAbove*.97)); }
vec4 tx(vec2 p){ return texture2D(uSurf,p); }
float line(float d,float w){ float a=fwidth(d)+1e-5; return (1.-smoothstep(w,w+a,abs(d)))*clamp(w*2./a+.15,0.,1.); }
float joint(float x,float w){ return line(abs(fract(x-.5)-.5),w); }
float box2(vec2 p,vec2 c,vec2 h){ vec2 d=abs(p-c)-h; return max(d.x,d.y); }
float tri(vec2 p,vec2 tip,float h,float w){ vec2 q=p-tip; return max(q.y,abs(q.x)*h-(-q.y)*w)/h+step(h,-q.y); }
// Broken, wandering tar-sealed cracks: zero contours of smooth noise, only in some areas.
float cracks(vec2 p){ float r=smoothstep(.6,.72,tx(p*.0043).g); vec2 q=p+3.*(tx(p*.013).rg-.5); float n=tx(q*.017).g-.5, n2=tx(q.yx*.024+.37).g-.5; float a=fwidth(n)+1e-5, b=fwidth(n2)+1e-5; return r*max((1.-smoothstep(.0025,.0025+a*1.5,abs(n)))*clamp(.011/a,0.,1.),(1.-smoothstep(.002,.002+b*1.5,abs(n2)))*clamp(.009/b,0.,1.)*.7); }
vec3 asphalt(vec2 p,vec2 q,float near,float age){
  vec4 f=tx(p*.86), g=tx(p*.171+.3), l=tx(p*.0091), k=tx(q*.031);
  float ag=(f.r-.5)*near+(g.r-.5)*.5; vec3 c=mix(vec3(.108,.110,.114),vec3(.176,.172,.166),clamp(age+(l.g-.5)*.9,0.,1.));
  c*=1.+ag*.62+(k.g-.5)*.22; gBump=f.r*.0045*near;
  vec2 cell=floor(q/vec2(9.,5.)); float id=h21(cell); vec2 u=fract(q/vec2(9.,5.))*vec2(9.,5.); vec2 sz=vec2(1.2+2.6*h21(cell+7.),.8+1.2*h21(cell+3.)); float pd=box2(u,vec2(4.5,2.5),sz);
  if(id>.86){ float in_=1.-smoothstep(0.,.03,pd); c=mix(c,vec3(.082,.084,.088)*(1.+ag*.5),in_*.75); c*=1.-.35*line(pd,.03); }
  float cr=cracks(p); c=mix(c,vec3(.075,.075,.077),cr*.34); return c; }
vec3 concrete(vec2 p,vec2 q,float near,float size,vec3 base){
  vec4 f=tx(p*.7), l=tx(p*.019); vec2 id=floor(q/size); float s=h21(id); vec3 c=base*(1.+(s-.5)*.17+(l.g-.5)*.3+(f.b-.5)*(.1+.25*near));
  c=mix(c,c*vec3(1.05,1.,.93),h21(id+9.)); float j=max(joint(q.x/size,.006/size*1.5),joint(q.y/size,.006/size*1.5)); c*=1.-.42*j;
  vec2 e=abs(fract(q/size-.5)-.5)*size; c*=1.-.09*(1.-smoothstep(0.,.12,min(e.x,e.y)))*near;
  float gum=smoothstep(.985,.995,vn(p*3.1+s*9.))*near; c*=1.-.4*gum; float st=smoothstep(.62,.8,tx(p*.043+.6).g); c*=1.-.16*st;
  if(s>.93){ vec2 w=q+.35*(tx(p*.05).rg-.5); c*=1.-.5*line(fract(w.x/size)-.35-.3*fract(w.y/size)+.1*sin(w.y*7.),.004)*near; }
  gBump=f.b*.0016*near; return c; }
vec3 grass(vec2 p,float near,vec3 a_,vec3 b_){ vec4 f=tx(p*.63), g=tx(p.yx*.22), l=tx(p*.015); vec3 c=mix(a_,b_,clamp(l.g*.9+(g.g-.5)*.5,0.,1.)); c=mix(c,vec3(.21,.185,.085),smoothstep(.62,.85,tx(p*.031+.2).g)*.45); gBump=f.a*.018*near; return c*(1.+(f.a-.5)*(.4+.7*near)+(g.a-.5)*.4); }
vec3 paint(vec3 c,float wear,float near){ vec4 f=tx(vW.xz*.86), l=tx(vW.xz*.09); gAlpha=clamp(1.05-wear*(smoothstep(.42,.75,l.g)*.55+smoothstep(.55,.72,f.r)*.5*near),.15,1.); gBump=f.r*.002*near; return c*(.92+.16*l.g); }
float letters(vec2 k){ int r=int(floor((1.-k.x)*7.)), c=22-int(floor(k.y*23.)); if(r<0||r>6||c<0||c>22) return 0.; int B[7]; B[0]=0x39F39E; B[1]=0x444451; B[2]=0x404451; B[3]=0x38445E; B[4]=0x044450; B[5]=0x444450; B[6]=0x384390; return float((B[r]>>c)&1); }
vec3 groundColor(float c, vec2 p, float dist){
  float near=clamp(1.-dist/30.,0.,1.)*uDetail, th=(vA.y*256.+vA.z)/65535.*1.5707963; vec2 o=p-floor(p/256.+.0001)*256., d=vec2(cos(th),sin(th)), q=vec2(dot(p,d),dot(p,vec2(-d.y,d.x))); vec4 l=tx(p*.02), f=tx(p*.8);
  float big=l.g, mid=tx(p*.11).g, fine=mix(.5,f.b,.4+.6*near);
  if(c==1.) return asphalt(p,q,near,.35);
  if(c==12.) return mix(asphalt(p,q,near,.8),concrete(p,q,near,3.,vec3(.27,.262,.245)),step(.62,vn(floor(p/40.)+.5)))*.95;
  if(c==2.) return concrete(p,q,near,1.52,vec3(.415,.398,.368));
  if(c==14.) { vec3 k=concrete(p,q,near,30.,vec3(.40,.385,.355)); return k*(1.-.22*joint(q.x/.06,.12)*near); }
  if(c==3.) return grass(p,near,vec3(.066,.125,.030),vec3(.125,.175,.050));
  if(c==4.) return vec3(.60,.495,.35)*(.86+.2*big+.12*(mid-.5)+.05*sin(p.x*2.1+mid*9.)*near+.22*(fine-.5));
  if(c==5.) return concrete(p,q,near,3.6,vec3(.30,.292,.275));
  if(c==6.) return asphalt(p,q,near,.6);
  /* Patterned brick belongs to the Third Street Promenade. Other plazas and campus walks are plain concrete. */
  if(c==7.&&(p.x<-440.||p.x>70.||p.y<-250.||p.y>270.)) return concrete(p,q,near,2.44,vec3(.43,.39,.335));
  if(c==7.) { vec2 b=q/vec2(.2,.1); b.x+=.5*mod(floor(b.y),2.); float t=h21(floor(b)), P=step(.5,fract((floor(q.x/3.6)+floor(q.y/3.6))*.5)); vec3 k=mix(vec3(.40,.30,.235),vec3(.39,.36,.32),P)*(.86+.24*mix(.5,t,near)+.2*(big-.5)+.12*(fine-.5)); float j=max(joint(b.x,.018),joint(b.y,.035)); return k*(1.-.35*j*near)*(1.-.22*max(joint(q.x/3.6,.008),joint(q.y/3.6,.008))); }
  if(c==8.) return grass(p,near,vec3(.075,.145,.035),vec3(.13,.19,.055));
  if(c==9.) return grass(p,near,vec3(.19,.16,.085),vec3(.12,.135,.05));
  if(c==10.) return vec3(.05,.27,.34)*(.9+.2*vn(p*2.));
  if(c==11.) return vec3(.34,.23,.14)*(.9+.2*mid);
  if(c==13.) return vec3(.19,.175,.16)*(.7+.9*(tx(p*.5).r-.25));
  if(c==15.) return mix(vec3(.25,.22,.155)*(.85+.4*(f.b-.4)),grass(p,near,vec3(.09,.14,.04),vec3(.14,.17,.06)),smoothstep(.38,.55,big));
  if(c==20.) { float k=p.x*.829+p.y*.559; float b=floor(k/.2); return vec3(.27,.205,.145)*(.72+.5*h21(vec2(b,floor((p.x*.559-p.y*.829)/4.+h21(vec2(b,3.))))))*(1.-.55*near*smoothstep(.42,.5,abs(fract(k/.2)-.5))); }
  if(c==21.) return vec3(.36,.345,.32)*(.9+.15*mid);
  if(c==22.) return vec3(.20,.24,.25);
  if(c==32.) return paint(vec3(.66,.66,.63),1.,near);
  if(c==33.) return paint(vec3(.66,.40,.045),.9,near);
  if(c==34.) return paint(vec3(.07,.33,.17),1.,near);
  if(c==35.) return vec3(.30,.30,.31);
  if(c==36.) return concrete(p,vec2(q.x,.5),near,3.,vec3(.40,.385,.355));
  if(c==49.) { vec3 k=concrete(p,vec2(q.x,.5),near,3.,vec3(.40,.385,.355)); return mix(k,vec3(.42,.045,.03),.95-.65*smoothstep(.6,.75,f.r)*near); }
  if(c==50.) { vec3 k=concrete(p,vec2(q.x,.5),near,3.,vec3(.33,.318,.295)); return k*(1.-.34*smoothstep(.35,1.,vK.y)*(.6+.8*mid)); }
  vec2 m=vec2(vK.y,vK.x); // x left to right, y forward
  if(c==37.) { vec2 e=min(m,1.-m); float r=step(.07,min(e.x,e.y)); return mix(vec3(.30,.29,.27),vec3(.105,.075,.05)*(.6+.9*f.r),r); }
  if(c==38.) { vec2 e=(m-.5)*2.; float r=length(e); gAlpha=1.-smoothstep(.94,1.,r); vec2 g=e*5.; float t=max(joint(g.x,.1),joint(g.y,.1)); return vec3(.085,.083,.08)*(1.+.6*t*near)*(1.-.6*line(r-.84,.03)); }
  if(c==39.) { vec2 e=fract(m*vec2(1.4,.62)/.062)-.5; float r=length(e); gBump=(1.-smoothstep(.15,.34,r))*.005*near; return vec3(.60,.40,.05)*(.82+.3*(1.-smoothstep(.2,.36,r))*near)*(.85+.3*mid); }
  if(c==46.) { float x=m.x-.5, tyre=exp(-pow((abs(x)-.33)*9.,2.)), oil=exp(-x*x*60.); gAlpha=(oil*(.18+.4*smoothstep(.45,.75,tx(p*.045).g))+tyre*.2)*(.7+.6*(f.r-.3)); return vec3(.038,.038,.04); }
  vec3 w=paint(vec3(.66,.66,.63),1.,near); float A=0.;
  if(c==47.) A=letters(vec2(m.y,m.x));
  else if(c==40.) { vec2 e=vec2((m.x-.5)*1.1,m.y*1.9); float wl=min(abs(length(e-vec2(-.27,.32))-.2),abs(length(e-vec2(.27,.32))-.2)); vec2 a1=vec2(-.27,.32),a2=vec2(-.1,.62),a3=vec2(.17,.62),a4=vec2(.27,.32),a5=vec2(0.,.3);
#define SG(P,Q) length(e-(P)-((Q)-(P))*clamp(dot(e-(P),(Q)-(P))/dot((Q)-(P),(Q)-(P)),0.,1.))
    float fr=min(min(min(SG(a1,a2),SG(a2,a5)),min(SG(a1,a5),SG(a5,a3))),min(min(SG(a2,a3),SG(a3,a4)),SG(a3+vec2(-.03,.1),a3))); fr=min(fr,SG(vec2(-.17,.66),vec2(-.04,.66))); float ch=min(min(SG(vec2(-.36,1.05),vec2(0.,1.35)),SG(vec2(.36,1.05),vec2(0.,1.35))),min(SG(vec2(-.36,1.4),vec2(0.,1.7)),SG(vec2(.36,1.4),vec2(0.,1.7)))); A=max(1.-smoothstep(.03,.045,min(wl,fr)),1.-smoothstep(.05,.065,ch)); }
  else { vec2 e=vec2((m.x-.5)*1.5,m.y*2.5); float sg=(c==43.||c==45.)?1.:-1.; float D=9.; if(c!=41.&&c!=43.) D=min(box2(e,vec2(0.,.85),vec2(.075,.85)),max(abs(e.x)-(2.45-e.y)*.36,max(1.65-e.y,e.y-2.45)));
    if(c!=42.) { vec2 b=vec2(e.x*sg,e.y); if(c==41.||c==43.) D=min(D,box2(e,vec2(0.,.75),vec2(.075,.75))); float y0=c==41.||c==43.?1.5:1.05; D=min(D,box2(b,vec2(.16,y0),vec2(.235,.09))); D=min(D,max(abs(b.y-y0)-(.72-b.x)*.95,max(.34-b.x,b.x-.72))); } A=1.-smoothstep(0.,fwidth(D)+.004,D); }
  if(c>=39.&&c<=47.){ gAlpha*=A; return w; }
  { vec4 g=tx(p*.33); vec3 k=mix(vec3(.31,.295,.27),vec3(.235,.225,.205),smoothstep(.35,.7,big)); return mix(k*(.9+.3*(mid-.5)+.3*(fine-.5)),concrete(p,q,near,3.2,k*1.1),step(.45,vn(floor(p/34.)+.5)))*(1.+(g.b-.5)*.15); }
}
vec3 bumpN(vec3 n,float h,vec3 pos){ vec3 sx=dFdx(pos),sy=dFdy(pos); vec3 r1=cross(sy,n),r2=cross(n,sx); float det=dot(sx,r1)*(gl_FrontFacing?1.:-1.); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }`).replace('#include <color_fragment>', `#include <color_fragment>\nfloat gD=distance(vW,cameraPosition); diffuseColor.rgb=real(groundColor(vA.x,vW.xz,gD),vA.x,vW.xz,gD); vec3 gShine=vec3(0.); diffuseColor.a*=gAlpha; { vec3 V=normalize(cameraPosition-vW); float fr=pow(1.-clamp(V.y,0.,1.),5.), hard=(vA.x==3.||vA.x==4.||vA.x==8.||vA.x==9.||vA.x==11.||vA.x==15.)?.12:1., pool=uWet*hard*(.55+.6*smoothstep(.5,.7,tx(vW.xz*.03).g)); diffuseColor.rgb*=1.-.42*uWet; gShine=skyAt(reflect(-V,vec3(0.,1.,0.)))*(.035*fr+(.03+.42*fr)*pool*mix(1.,.45,smoothstep(12.,90.,gD)))*(1.-uAbove*.6)+sunGlint(normalize(reflect(-V,vec3(0.,1.,0.))),90.)*(.05+.5*fr)*pool; }`)
      .replace('#include <opaque_fragment>', 'outgoingLight+=gShine;\n#include <opaque_fragment>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nif(gBump!=0.&&gD<30.) normal=bumpN(normal,gBump*1.6,-vViewPosition);`);
  };
  m.customProgramCacheKey = () => 'ground3'; return m;
}

/** Open ocean. Reflects the real sky colour and carries a true glitter path under the sun. */
export function waterMaterial() {
  const m = new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]), uSky: U.uSky, uSunDir: U.uSunDir, uHaze: U.uHaze, uSunCol: U.uSunCol, uCover: U.uCover, uNight: U.uNight, uWindV: U.uWindV }, fog: true,
    vertexShader: `varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `varying vec3 vW; uniform float uTime,uNight; uniform vec2 uWindV;\n#include <common>\n#include <fog_pars_fragment>\n${NOISE}\n${SKYDEF}\n${SKYREF}
vec2 wave(vec2 p,float d){ float t=uTime, w=clamp(length(uWindV)/8.,.35,1.6); vec2 g=vec2(0.); float f=.045,a=.9; vec2 q=p; for(int i=0;i<6;i++){ float k=clamp(1.6-d*f*.02,0.,1.); if(k<=0.) break; vec2 o=vec2(t*(.18+.05*float(i)),t*(.11-.03*float(i)))*sqrt(f)*3.; float n=vn(q*f+o), e=.35; g+=vec2(vn((q+vec2(e/f*.5,0.))*f+o)-n,vn((q+vec2(0.,e/f*.5))*f+o)-n)*a*k; q=mat2(.8,.6,-.6,.8)*q; f*=2.1; a*=.80; } return g*w; }
void main(){ vec2 p=vW.xz; vec3 E=cameraPosition-vW; float d=length(E); vec3 V=E/d; vec2 g=wave(p,d); vec3 n=normalize(vec3(-g.x*.55,1.,-g.y*.55)); float c0=max(dot(n,V),0.), f=.02+.98*pow(1.-c0,5.)*mix(1.,.55,smoothstep(0.,3000.,d)); vec3 R=reflect(-V,n); R.y=abs(R.y)+.02; R=normalize(R);
 float lit=dot(uHaze,vec3(.33)); vec3 body=vec3(.012,.060,.072)*(lit*1.7+.004)+vec3(.02,.07,.06)*lit*smoothstep(.1,.5,g.x+g.y);
 vec3 c=mix(body,skyAt(R),clamp(f,0.,1.)); float sh=mix(420.,60.,smoothstep(50.,2500.,d)); c+=uSunCol*pow(max(dot(R,uSunDir),0.),sh)*(1.-uCover)*mix(1.2,.07,smoothstep(50.,2500.,d)); gl_FragColor=vec4(c,1.);\n#include <fog_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  return m;
}
