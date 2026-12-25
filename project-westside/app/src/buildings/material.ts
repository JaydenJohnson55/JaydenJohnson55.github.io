/** Facade and roof shading for generic buildings. */
import * as THREE from 'three';
import { NOISE, U } from '../world/materials';

export function buildingMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 a; attribute vec4 b; flat varying vec4 vA; varying vec2 vF; flat varying vec2 vS; varying vec3 vW; varying vec3 vNw;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvA=a; vF=b.xy; vS=b.zw; vW=(modelMatrix*vec4(position,1.)).xyz; vNw=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying vec4 vA; varying vec2 vF; flat varying vec2 vS; varying vec3 vW; varying vec3 vNw; uniform float uNight,uDetail;\n${NOISE}
float glow;
vec3 stucco(float s){ float k=floor(s*9.); if(k<1.)return vec3(.74,.71,.65); if(k<2.)return vec3(.70,.62,.50); if(k<3.)return vec3(.78,.77,.74); if(k<4.)return vec3(.56,.47,.37); if(k<5.)return vec3(.62,.60,.56); if(k<6.)return vec3(.44,.47,.47); if(k<7.)return vec3(.75,.66,.55); if(k<8.)return vec3(.50,.33,.24); return vec3(.38,.43,.47); }
float bx(vec2 p,vec2 lo,vec2 hi,vec2 aa){ vec2 q=smoothstep(lo-aa,lo+aa,p)*(1.-smoothstep(hi-aa,hi+aa,p)); return q.x*q.y; }
vec3 facade(){
  float sty=vA.x, sd=vA.y/255., part=vA.z; glow=0.; float big=vn(vW.xz*.2+vW.y*.13);
  vec3 wall=stucco(sd);
  if(sty==3.) wall=mix(vec3(.45,.46,.46),stucco(fract(sd*7.)),.55);
  if(sty==4.) wall=mix(vec3(.70,.66,.58),stucco(fract(sd*5.)),.35);
  if(sty==5.) wall=mix(vec3(.48,.47,.45),stucco(fract(sd*3.)),.4);
  if(sty==6.) wall=vec3(.47,.455,.43);
  if(sty==7.) wall=mix(vec3(.70,.70,.68),vec3(.30,.44,.52),step(.6,sd));
  if(part==4.) return wall*.96;
  if(part==3.) return vec3(.42,.41,.39);
  if(part==1.) return (sty==3.||sty==2.?vec3(.52,.51,.49):vec3(.40,.385,.36))*(.8+.3*big);
  if(part==2.){ vec3 r=sd<.3?vec3(.40,.17,.095):sd<.65?vec3(.17,.155,.145):sd<.85?vec3(.24,.20,.17):vec3(.31,.30,.29); float near=clamp(1.-distance(vW,cameraPosition)/60.,0.,1.); return r*(.85+.25*big)*(1.-.25*near*smoothstep(.7,1.,fract(vW.y*4.))); }
  float L=vS.x,H=vS.y-.6,v=vF.y-.6,u=vF.x; wall*=.93+.1*big; if(v<.35) wall*=.72;
  if(L<1.6||H<2.) return wall;
  float fh=sty==3.?3.8:sty==2.?4.3:sty==4.?4.:sty==5.?5.:sty==6.?3.1:2.95, bw=sty==0.?3.2:sty==1.?3.4:sty==3.?1.7:sty==2.?3.8:sty==6.?5.:3.;
  float nf=max(1.,floor(H/fh+.25)); fh=H/nf; float nb=max(1.,floor(L/bw)); bw=L/nb; vec2 g=vec2(u/bw,v/fh), id=floor(g), f=fract(g), aa=clamp(fwidth(g),.002,.5);
  if(id.y>=nf) return wall;
  float r=h21(id+vec2(vA.y,floor(L*7.))), w=0., mull=0.; vec3 glass=vec3(.045,.065,.08);
  if(sty==8.) return wall*(L>2.2&&H<4.?1.-.18*step(.5,fract(v*3.)):1.);
  if(sty==6.){ float o=bx(f,vec2(.04,.36),vec2(.96,.86),aa); return mix(wall,vec3(.05),o*.9); }
  bool shop=id.y<1.&&(sty==2.||(sty==3.&&sd>.3)||(sty==1.&&sd>.85));
  if(shop){ w=bx(f,vec2(.06,.10),vec2(.94,.74),aa); mull=bx(f,vec2(.49,.1),vec2(.51,.74),aa); float aw=bx(f,vec2(.02,.75),vec2(.98,.86),aa)*step(.45,h21(vec2(vA.y,id.x*.37))); vec3 ac=h21(vec2(vA.y,2.))<.4?vec3(.10,.22,.24):h21(vec2(vA.y,2.))<.7?vec3(.35,.10,.08):vec3(.12,.13,.15); wall=mix(wall,ac,aw); }
  else if(sty==3.){ w=bx(f,vec2(.05,.22),vec2(.95,.93),aa); if(sd>.6) w=max(w,bx(f,vec2(-.1,.3),vec2(1.1,.9),aa)); }
  else if(sty==0.){ if(r<.78) w=bx(f,vec2(.24,.32),vec2(.76,.76),aa); mull=bx(f,vec2(.485,.32),vec2(.515,.76),aa); if(id.y<1.&&id.x==floor(nb*.5)&&h21(vec2(floor(L*13.),vA.y))<.4){ w=0.; wall=mix(wall,stucco(fract(sd*11.))*.45,bx(f,vec2(.34,.03),vec2(.64,.74),aa)); } }
  else if(sty==1.){ if(r<.4){ w=bx(f,vec2(.14,.04),vec2(.86,.80),aa); mull=bx(f,vec2(.49,.04),vec2(.51,.8),aa); wall=mix(wall,wall*.5,bx(f,vec2(.06,.0),vec2(.94,.34),aa)*step(1.,id.y)*.0); } else if(r<.92){ w=bx(f,vec2(.26,.34),vec2(.74,.78),aa); mull=bx(f,vec2(.485,.34),vec2(.515,.78),aa);} }
  else if(sty==5.){ if(r<.45) w=bx(f,vec2(.15,.55),vec2(.85,.82),aa); }
  else { if(r<.88) w=bx(f,vec2(.2,.28),vec2(.8,.8),aa); mull=bx(f,vec2(.49,.28),vec2(.51,.8),aa); }
  vec3 V=normalize(vW-cameraPosition), Rf=reflect(V,normalize(vNw)); float fr=.12+.6*pow(1.-abs(dot(V,normalize(vNw))),3.);
  vec3 sky=mix(vec3(.42,.47,.50),vec3(.16,.30,.50),clamp(Rf.y*1.6+.1,0.,1.))*(1.-uNight*.93); glass=mix(glass*(.7+.8*r),sky,fr);
  float lit=step(.52,h21(id*1.7+vec2(vA.y,floor(L*3.))))*w*(1.-mull); glow=lit*uNight*(shop?1.1:.6);
  vec3 c=mix(wall,glass,w); return mix(c,wall*.9,mull*w);
}`).replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb=facade();`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.72,.42)*glow;`);
  };
  m.customProgramCacheKey = () => 'bld'; return m;
}
