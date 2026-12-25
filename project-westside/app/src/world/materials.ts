import * as THREE from 'three';

/** Shared uniforms, updated once per frame. */
export const U = { uNight: { value: 0 }, uTime: { value: 0 }, uDetail: { value: 1 } };

export const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float grid(vec2 p,float w){ vec2 d=abs(fract(p-.5)-.5), a=fwidth(p)+1e-5; vec2 g=1.-smoothstep(vec2(w),vec2(w)+a,d); return max(g.x,g.y)*clamp(1.-max(a.x,a.y)*1.6,0.,1.); }
`;

export function groundMaterial(marks = false) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: marks, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 a; flat varying float vC; varying vec3 vW;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvC=a.x; vW=(modelMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying float vC; varying vec3 vW; uniform float uDetail;\n${NOISE}
vec3 groundColor(float c, vec2 p, float dist){
  float near=clamp(1.-dist/26.,0.,1.)*uDetail, big=vn(p*.035), mid=vn(p*.35), fine=mix(.5,h21(floor(p*28.)),near);
  if(c==1.) return vec3(.088,.091,.097)*(.86+.24*big+.12*mid+.16*(fine-.5));
  if(c==12.) return vec3(.17,.17,.165)*(.85+.25*big+.12*(fine-.5));
  if(c==2.) return vec3(.42,.405,.38)*(.9+.14*big+.08*(fine-.5))*(1.-.28*grid(p/1.52,.006));
  if(c==3.) return mix(vec3(.082,.145,.035),vec3(.15,.19,.06),big)*(.78+.3*mid+.35*(fine-.5));
  if(c==4.) return vec3(.62,.51,.36)*(.88+.14*big+.06*sin(p.x*2.1+mid*7.)*near+.1*(fine-.5));
  if(c==5.) return vec3(.23,.225,.215)*(.9+.14*big+.12*(fine-.5));
  if(c==6.) return vec3(.125,.127,.132)*(.85+.25*big+.12*(fine-.5));
  if(c==7.) return mix(vec3(.43,.35,.28),vec3(.40,.375,.34),step(.5,fract((floor(p.x/3.)+floor(p.y/3.))*.5)))*(.92+.12*big)*(1.-.2*grid(p/.6,.012));
  if(c==8.) return mix(vec3(.10,.17,.05),vec3(.16,.21,.07),mid)*(.9+.2*(fine-.5));
  if(c==9.) return mix(vec3(.20,.17,.09),vec3(.14,.15,.06),mid)*(.8+.4*(fine-.2));
  if(c==10.) return vec3(.05,.27,.34)*(.9+.2*vn(p*2.));
  if(c==11.) return vec3(.34,.23,.14)*(.9+.2*mid);
  if(c==13.) return vec3(.19,.175,.16)*(.8+.5*(fine-.3));
  if(c==20.) { float k=p.x*.829+p.y*.559; float b=floor(k/.2); return vec3(.27,.205,.145)*(.72+.5*h21(vec2(b,floor((p.x*.559-p.y*.829)/4.+h21(vec2(b,3.))))))*(1.-.55*near*smoothstep(.42,.5,abs(fract(k/.2)-.5))); }
  if(c==21.) return vec3(.36,.345,.32)*(.9+.15*mid);
  if(c==22.) return vec3(.20,.24,.25);
  if(c==32.) return vec3(.62,.62,.59)*(.82+.2*mid);
  if(c==33.) return vec3(.62,.39,.05)*(.82+.2*mid);
  if(c==34.) return vec3(.07,.33,.17);
  if(c==35.) return vec3(.30,.30,.31);
  if(c==36.) return vec3(.36,.35,.335)*(.9+.1*mid);
if(c==15.) return mix(vec3(.27,.24,.17),vec3(.12,.17,.06),smoothstep(.3,.6,vn(p*.13+3.)))*(.85+.2*mid+.2*(fine-.5));
  return mix(vec3(.33,.32,.30),vec3(.24,.235,.225),smoothstep(.35,.7,vn(p*.06+3.)))*(.9+.14*mid+.1*(fine-.5))*(1.-.16*grid(p/4.6,.004));
}`).replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb=groundColor(vC,vW.xz,distance(vW,cameraPosition));`);
  };
  m.customProgramCacheKey = () => 'ground'; return m;
}

export function waterMaterial() {
  const m = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { sun: { value: new THREE.Vector3(0, 1, 0) }, uTime: { value: 0 }, uDay: { value: 1 } }]), fog: true,
    vertexShader: `varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `varying vec3 vW; uniform vec3 sun; uniform float uTime,uDay;\n#include <common>\n#include <fog_pars_fragment>\n${NOISE}
void main(){ vec2 p=vW.xz; float d=distance(vW,cameraPosition), k=exp(-d/500.); float t=uTime;
 float e=.25; float a=vn(p*.22+vec2(t*.35,t*.1))+.5*vn(p*.7-vec2(t*.5,0.))+.25*vn(p*2.1+t*.6); float ax=vn((p+vec2(e,0.))*.22+vec2(t*.35,t*.1))+.5*vn((p+vec2(e,0.))*.7-vec2(t*.5,0.)); float az=vn((p+vec2(0.,e))*.22+vec2(t*.35,t*.1))+.5*vn((p+vec2(0.,e))*.7-vec2(t*.5,0.)); float b=a-.25*vn(p*2.1+t*.6);
 vec3 n=normalize(vec3((b-ax)*(.3+k*1.),1.,(b-az)*(.3+k*1.))), V=normalize(cameraPosition-vW); float f=.03+.97*pow(1.-max(dot(n,V),0.),5.);
 vec3 c=mix(vec3(.012,.085,.105),vec3(.36,.47,.55),clamp(f,0.,1.)); c+=vec3(1.,.9,.7)*pow(max(dot(reflect(-V,n),sun),0.),140.)*1.4; c*=mix(.05,1.,uDay);
 gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` });
  return m;
}
