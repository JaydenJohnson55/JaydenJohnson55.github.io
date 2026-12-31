/**
 * One material for walls, roofs and all facade parts. Colours, patterns, glazing and rooms behind glass are procedural and invented;
 * the window grid is not computed here, it arrives per vertex from layout.ts (u, v, bay width, storey height, bay count, kind).
 * `cell()` mirrors `opening()` in layout.ts: same integer hash, same numbers. Change both together.
 */
import * as THREE from 'three';
import { NOISE, U } from '../world/materials';
import { PHOTO, SKYDEF, SKYREF } from '../world/shade';

const GLSL = /* glsl */`
float glow;
int ih(int a,int b,int c){ return (a*73+b*151+c*199+(a*b+c)*31+17)%251; }
vec3 pal(int f,int s){ int k=s%8;
  if(f==2){ k=s%4; return k==0?vec3(.42,.19,.125):k==1?vec3(.50,.27,.18):k==2?vec3(.56,.41,.29):vec3(.34,.155,.115); }
  if(f==3){ k=s%4; return k==0?vec3(.34,.20,.115):k==1?vec3(.42,.27,.16):k==2?vec3(.22,.145,.10):vec3(.44,.36,.28); }
  if(f==4){ k=s%4; return k==0?vec3(.50,.52,.52):k==1?vec3(.60,.59,.55):k==2?vec3(.34,.42,.46):vec3(.62,.62,.60); }
  if(f==5){ k=s%5; return k==0?vec3(.56,.55,.52):k==1?vec3(.40,.41,.42):k==2?vec3(.67,.65,.61):k==3?vec3(.27,.29,.31):vec3(.58,.53,.46); }
  if(f==6) return s%2==0?vec3(.47,.42,.36):vec3(.38,.37,.355);
  if(f==1||f==7) return k==0?vec3(.80,.79,.75):k==1?vec3(.42,.49,.40):k==2?vec3(.36,.45,.53):k==3?vec3(.77,.69,.50):k==4?vec3(.50,.44,.37):k==5?vec3(.25,.28,.30):k==6?vec3(.63,.65,.64):vec3(.36,.24,.17);
  return k==0?vec3(.80,.77,.70):k==1?vec3(.76,.68,.55):k==2?vec3(.82,.81,.78):k==3?vec3(.62,.52,.41):k==4?vec3(.66,.65,.61):k==5?vec3(.50,.53,.52):k==6?vec3(.79,.69,.58):vec3(.70,.55,.44); }
vec3 trimc(int s){ int k=(s/8)%8; return k<4?vec3(.80,.79,.75):k==4?vec3(.17,.16,.15):k==5?vec3(.33,.23,.15):k==6?vec3(.72,.67,.57):vec3(.28,.33,.33); }
vec3 metalc(int s){ int k=(s/4)%4; return k==0?vec3(.07,.07,.075):k==1?vec3(.15,.125,.10):k==2?vec3(.40,.41,.42):vec3(.10,.11,.12); }
/* repeating line, fading out before it aliases */
float ln(float x,float p,float w){ float a=fwidth(x/p)+1e-5, d=abs(fract(x/p+.5)-.5)*p; return (1.-smoothstep(w,w+a*p,d))*clamp(1.-a*2.2,0.,1.); }
float bx(vec2 p,vec2 lo,vec2 hi,vec2 aa){ vec2 q=smoothstep(lo-aa,lo+aa,p)*(1.-smoothstep(hi-aa,hi+aa,p)); return q.x*q.y; }
vec3 finish(int f,vec3 c,vec2 q){
  float n=vn(q*vec2(.9,.6)+c.xy*40.), px=max(fwidth(q.x),fwidth(q.y)), near=clamp(1.-px*22.,0.,1.); c*=.93+.12*n;
  if(f==0){ c*=1.+near*.16*(vn(q*34.)-.5); return c*(1.-.045*smoothstep(.55,.95,vn(q*vec2(1.7,.35)))); }
  if(f==1){ float r=fract(q.y/.16); return c*(1.-.42*ln(q.y,.16,.012))*(1.+near*.1*(r-.5)); }
  if(f==2){ float row=floor(q.y/.076), o=mod(row,2.)*.105, k=h21(vec2(floor((q.x+o)/.21),row)); float m=max(ln(q.y,.076,.006),ln(q.x+o,.21,.006)); return mix(c*mix(1.,.72+.5*k,clamp(1.-px*9.,0.,1.)),vec3(.55,.51,.45),m*.75); }
  if(f==3){ float k=h21(vec2(floor(q.x/.14),3.)); return c*(1.-.5*ln(q.x,.14,.007))*mix(1.,.8+.35*k,clamp(1.-px*7.,0.,1.))*(1.+near*.25*(vn(q*vec2(60.,2.5))-.5)); }
  if(f==4){ float a=clamp(1.-px*9.,0.,1.); return c*(1.+a*.22*sin(q.x*31.4))*(1.-.15*ln(q.y,2.4,.02)); }
  if(f==5){ return c*(1.-.38*max(ln(q.x,1.5,.009),ln(q.y,1.2,.009))); }
  if(f==6){ float row=floor(q.y/.24), o=h21(vec2(row,1.))*.4, w=.42, k=h21(vec2(floor((q.x+o)/w),row)); return c*mix(1.,.65+.6*k,clamp(1.-px*4.,0.,1.))*(1.-.5*max(ln(q.y,.24,.012),ln(q.x+o,w,.012))); }
  float row=floor(q.y/.18), k=h21(vec2(floor((q.x+h21(vec2(row,5.))*.2)/.17),row)); return c*mix(1.,.76+.42*k,clamp(1.-px*7.,0.,1.))*(1.-.45*ln(q.y,.18,.012)); }
vec4 mid(float bw,float fh,float w,float a,float b){ return vec4((bw-w)*.5,a,(bw+w)*.5,min(b,fh-.3)); }
bool isDoor(int s,int c,int nb){ return nb<3?c==(s&1)%nb:(c+s)%3==1; }
/* x0,y0,x1,y1 of the opening in metres; zero size = solid */
vec4 cell(int k,int s,int c,int r,int nb,float bw,float fh){
  int h=ih(s,c,r), hc=ih(s,c,0); vec4 none=vec4(9.,9.,-9.,-9.);
  if(k==1) return h%9==0?none:mid(bw,fh,min(1.5,bw*.52),min(.9,fh*.3),2.3);
  if(k==2) return (c+s)%2==0?mid(bw,fh,min(2.5,bw*.74),.1,2.25):mid(bw,fh,min(1.5,bw*.5),.9,2.25);
  if(k==3) return vec4(.16,isDoor(s,c,nb)?.06:.55,bw-.16,min(3.,fh-.3));
  if(k==4) return vec4(0.,.95,bw,fh-.55);
  if(k==5) return vec4(.22,r==0?.1:1.1,bw-.22,min(r==0?2.35:2.6,fh-.3));
  if(k==6){ int m=hc%4; return (hc+r)%7==0?none:mid(bw,fh,min(m==0?.9:m==1?1.5:m==2?1.9:1.2,bw*.72),hc%5==0?1.35:.85,2.15); }
  if(k==7) return h%3==0?none:mid(bw,fh,bw*.66,fh*.62,min(fh*.84,fh-.3));
  if(k==8) return vec4(min(.25,bw*.06),.04,bw-min(.25,bw*.06),fh>4.?3.6:min(2.2,fh-.15));
  if(k==9) return vec4(.05,.06,bw-.05,fh-.06);
  if(k==10) return c==(nb>>1)?none:mid(bw,fh,min((s&8)!=0?2.2:1.7,bw*.76),.75,2.15);
  if(k==11) return c==(nb>>1)?mid(bw,fh,min(2.4,bw*.8),.05,2.4):mid(bw,fh,min(1.5,bw*.52),.9,2.3);
  return none; }
/* What a pane mirrors: the real sky above, a dim street below. Reflected light is added on top of the lit wall, so it does not darken in shade. */
vec3 mirror=vec3(0.);
vec3 skyref(vec3 R){ float h=R.y+.10*vn(vec2(atan(R.x,R.z)*9.,3.)); return mix(uHaze*.20,skyAt(R),smoothstep(.06,.14,h)); }
vec3 glassy(vec3 V,vec3 N,vec3 inside){ float f=clamp(.16+.72*pow(1.-abs(dot(V,N)),4.),0.,1.); vec3 R=reflect(V,N); mirror=skyref(R)*f+min(sunGlint(R,700.)*2.2,vec3(9.)); return inside*(1.-f); }
/* a box-shaped room behind the pane; gives storefronts and offices depth without geometry */
vec3 room(vec2 q,vec2 size,float D,vec3 rd,int h,bool shop){
  vec3 t=vec3((rd.x>0.?size.x-q.x:-q.x)/(abs(rd.x)<1e-4?1e-4:rd.x),(rd.y>0.?size.y-q.y:-q.y)/(abs(rd.y)<1e-4?1e-4:rd.y),D/max(rd.z,1e-3)); float m=min(t.x,min(t.y,t.z)); vec3 p=vec3(q,0.)+rd*m; float fade=1.-.62*clamp(p.z/D,0.,1.);
  float k=float(h)/251.; int mode=h%5; vec3 w=mix(vec3(.34,.32,.28),mix(vec3(.22,.25,.25),vec3(.31,.225,.16),fract(k*7.)),fract(k*3.)), c;
  if(m==t.y) c=rd.y>0.?vec3(.34)+.9*step(.42,abs(fract(p.z*.6)-.5))*step(abs(p.x-size.x*.5),size.x*.3)*(shop?1.:.5):vec3(.20,.165,.13)*(.85+.25*step(.5,fract(p.x*2.)));
  else {
    c=w; vec2 g=m==t.z?p.xy:vec2(p.z,p.y);
    if(shop){
      if(mode<2&&g.y<2.05){ vec2 id=floor(vec2(g.x/.13,g.y/.42)); float r=h21(id+k*91.), up=fract(g.y/.42); vec3 it=mix(vec3(.40,.34,.27),mix(vec3(.16,.19,.21),vec3(.46,.40,.33),r),.8); c=mix(c*.42,it,step(.1,up)*step(up,.45+.45*r)*step(.18,r)); }      // stocked shelves
      else if(mode==2){ vec2 z=vec2(fract(g.x/1.3)-.5,g.y-1.65); c=mix(c,vec3(.13,.12,.11),step(abs(z.x),.31)*step(abs(z.y),.36)); c=mix(c,mix(vec3(.45,.34,.24),vec3(.24,.33,.36),h21(vec2(floor(g.x/1.3),k))),step(abs(z.x),.27)*step(abs(z.y),.32)); if(g.y<.95) c=vec3(.17,.12,.085); }  // counter and pictures
      else if(mode==3){ if(g.y<1.1) c=vec3(.24,.16,.10)*(.8+.3*step(.5,fract(g.x*3.))); }                                                   // panelled dado
    } else if(g.y<1.05+.5*fract(k*13.)) c*=.5;
  }
  if(shop&&rd.z>.05){ float tz=(1.1+.8*fract(k*5.))/rd.z; vec2 d=q+rd.xy*tz; if(tz<m){ float x=fract(d.x/1.45+k)-.5, id=floor(d.x/1.45+k); float r=h21(vec2(id,k*31.));                                 // window display: tables, plinths, dress forms
    vec3 dc=mix(vec3(.42,.36,.29),vec3(.13,.15,.18),step(.5,fract(r*7.))); if(mode==1||mode==4){ float yy=d.y, bw=yy<.75?.05:yy<1.05?.16:yy<1.45?.14:yy<1.55?.05:yy<1.75?.075:0.; if(r<.6&&abs(x)*1.45<bw){ c=mix(dc,vec3(.40,.12,.10),step(.8,fract(r*13.))); fade=.9; } } else if(d.y<.78&&abs(x)<.36&&r<.75&&(d.y>.70||abs(abs(x)-.32)<.03)){ c=vec3(.23,.155,.10); fade=.85; } else if(d.y>=.78&&d.y<.78+.28*fract(r*17.)&&abs(x)<.2&&r<.75){ c=dc; fade=.9; } } }
  return c*fade*(shop?1.:.55); }
vec3 facade(){
  int ax=int(vA.x+.5), s=int(vA.y+.5), az=int(vA.z+.5), nb=max(1,int(vA.w+.5)), sty=ax&15, kind=ax>>4, surf=az&15, f=az>>4; glow=0.;
  vec3 N=normalize(vNw), V=normalize(vW-cameraPosition); float dist=distance(vW,cameraPosition), big=vn(vW.xz*.2+vW.y*.13);
  if(surf==1){ vec2 p=vW.xz; vec3 c=f==5?vec3(.60,.59,.56):f==6?vec3(.42,.40,.36)*(.9+.2*h21(floor(p*9.))):vec3(.33,.325,.315); c*=.80+.22*big+.16*vn(p*.7); return c*(1.-.16*smoothstep(.62,.8,vn(p*.28+9.)))*(1.-.12*ln(p.x*.8+p.y*.6,1.05,.02)); }
  if(surf==2){ float k=(s/3)%3==0?1.:(s/3)%3==1?.86:1.12;
    if(f==0){ float px=fwidth(vF.x), a=clamp(1.-px*5.,0.,1.), row=floor(vF.y/.36), r=h21(vec2(floor(vF.x/.26),row)); vec3 c=mix(vec3(.46,.20,.115),vec3(.56,.30,.18),r*a+.5*(1.-a))*k; return c*(.86+.2*big)*(1.-a*.55*pow(abs(cos(vF.x/.26*3.1416)),3.))*(1.-.45*ln(vF.y,.36,.022)); }
    vec3 c=f==1?vec3(.135,.13,.128):f==2?vec3(.235,.185,.145):f==3?vec3(.30,.295,.285):vec3(.38,.40,.40); if(f==4) return c*(1.-.4*ln(vF.x,.42,.016));
    float row=floor(vF.y/.15), r=h21(vec2(floor(vF.x/.3+h21(vec2(row,2.))),row)); return c*k*(.86+.24*big)*mix(1.,.74+.5*r,clamp(1.-fwidth(vF.x)*4.,0.,1.))*(1.-.5*ln(vF.y,.15,.010)); }
  if(surf==3) return vec3(.36,.35,.33);
  vec3 wall=pal(f,s);
  if(surf==4) return finish(f==5?5:f==2?2:0,wall*(f==5?1.:.97),abs(N.y)>.5?vW.xz:vec2(dot(vW.xz,vec2(N.z,-N.x)),vW.y));
  if(surf==5) return trimc(s)*(.93+.1*big);
  if(surf==7){ int k=(s/16)%6; vec3 c=k==0?vec3(.06,.17,.14):k==1?vec3(.40,.085,.07):k==2?vec3(.06,.10,.21):k==3?vec3(.075,.075,.08):k==4?vec3(.52,.36,.12):vec3(.55,.52,.45); if(f==1) c=mix(c,vec3(.74,.72,.66),step(.5,fract(vF.x/.42))); return c*(.92+.12*big); }
  if(surf==8) return f==1?vec3(.62,.48,.20):metalc(s)*(.95+.1*big);
  if(surf==9) return finish(3,vec3(.25,.155,.09),vF.yx);
  if(surf==10) return vec3(.47,.455,.43)*(.88+.16*vn(vW.xz*3.+vW.y*5.)+.06*big);
  if(surf==11){ int k=(s/2)%8; vec3 c=k==0?vec3(.36,.07,.055):k==1?vec3(.06,.23,.25):k==2?vec3(.07,.11,.21):k==3?vec3(.33,.18,.09):k==4?vec3(.055,.055,.06):k==5?vec3(.12,.21,.13):k==6?vec3(.58,.41,.12):vec3(.70,.69,.65); if(f==1){ return c*(1.-.45*ln(vF.y,.3,.008)); }
    vec2 p=vF; float a=.5*fwidth(p.x)+.002; float pn=0.; for(int i=0;i<4;i++){ vec2 lo=vec2(i%2==0?.13:.54,i<2?.22:1.12); vec2 hi=lo+vec2(.29,i<2?.70:.74); pn+=bx(p,lo,hi,vec2(a))-bx(p,lo+.025,hi-.025,vec2(a)); } return c*(1.-.45*pn)*(1.-.0*a)+vec3(.35,.28,.12)*(1.-smoothstep(.03,.03+a,distance(p,vec2(.88,1.0)))); }
  if(surf==12){ if(f==1) return glassy(V,N,vec3(.24,.30,.31)); float px=max(fwidth(vF.x),1e-4); if(px<.055){ bool bar=fract(vF.x/.115)<.17||vF.y<.05||fract(vF.x/1.5)<.03; if(!bar) discard; } else if((int(gl_FragCoord.x)+int(gl_FragCoord.y)*2)%4!=0) discard; return metalc(s); }
  if(surf==13){ if(f==2){ glow=uNight*1.6; return vec3(.55,.50,.40); } if(f==1) return vec3(.42,.42,.41); return vec3(.60,.60,.57)*(1.-.5*ln(vF.y,.09,.02)*step(.12,vF.x)*step(.14,vF.y))*(.9+.14*big); }
  if(surf==14) return finish(f,wall,vec2(dot(vW.xz,vec2(N.z,-N.x)),vW.y));
  if(surf==15){ vec3 c=glassy(V,N,vec3(.018,.028,.062)); return mix(c,vec3(.35,.36,.38),max(ln(vF.x,1.,.018),ln(vF.y,1.,.012))); }
  // ---- walls
  float bw=vS.x, fh=vS.y, u=vF.x, v=vF.y; vec2 uv=vec2(u,v); vec3 T=vec3(N.z,0.,-N.x), rd=vec3(dot(V,T),V.y,max(.12,-dot(V,N)));
  bool shopk=kind==3; vec3 bare=sty==5&&f==5?vec3(.55,.54,.51):wall; vec3 col=finish(f,bare,uv);
  if(v<.32&&sty!=3&&!shopk) col=mix(col,vec3(.40,.385,.36)*(.85+.2*big),sty==0||sty==1?.75:.4); col*=mix(.80,1.,smoothstep(-.1,1.1,v+.35*vn(vec2(u*.7,1.))));
  if(kind==0||bw<.01||v<0.) return col;
  int c=int(clamp(floor(u/bw),0.,float(nb-1))), r=int(max(0.,floor(v/fh+1e-4))); vec2 p=vec2(u-float(c)*bw,v-float(r)*fh); vec4 o=cell(kind,s,c,r,nb,bw,fh); if(o.z<=o.x||o.w-o.y<.35) return col;
  vec2 aa=clamp(fwidth(uv)*.6,vec2(.002),vec2(.5)); float w=bx(p,o.xy,o.zw,aa); if(w<=0.) return col;
  int h=ih(s,c,r); vec3 fr=sty==0||sty==1?((s/8)%8<5?vec3(.74,.73,.70):vec3(.10,.095,.09)):metalc(s), g;
  if(kind==5){ float D=9.; vec3 rr=rd; vec2 q=p; float ty=(rr.y>0.?fh-.1-q.y:-(q.y+.0))/(abs(rr.y)<1e-3?1e-3:rr.y), m=min(ty,D/rr.z); float z=rr.z*m/D; g=mix(rr.y>0.?vec3(.23,.225,.21):vec3(.15,.148,.145),vec3(.035),clamp(z*1.35,0.,1.)); g*=.6+.4*step(.18,fract((u+rr.x*m)/2.7)); glow=uNight*.28*w; return mix(col,g,w); }
  if(kind==8){ float hgt=o.w-o.y; vec2 q=p-o.xy; vec3 dc=(s/8)%3==0?vec3(.70,.69,.66):(s/8)%3==1?vec3(.36,.25,.165):wall*.72; if(sty==5) dc=vec3(.46,.47,.47); float P=sty==5?.12:hgt/4.; g=dc*(1.-.4*ln(q.y,P,.008)); if(sty!=5){ float a=.6*fwidth(q.x)+.002; vec2 z=vec2(fract(q.x/.62)*.62,fract(q.y/P)*P); g*=1.-.22*(bx(z,vec2(.07),vec2(.55,P-.07),vec2(a))-bx(z,vec2(.095),vec2(.525,P-.095),vec2(a))); if((s&4)!=0&&q.y>P*3.){ float gl=bx(z,vec2(.09),vec2(.53,P-.1),vec2(a)); g=mix(g,glassy(V,N,vec3(.05)),gl); } } return mix(col,g*mix(.55,1.,smoothstep(0.,.10,o.w-p.y)),w); }
  // recess: slide the sample along the view ray to the back of the reveal
  float R=shopk?.22:kind==9||kind==4?.03:.13; vec2 q=p+rd.xy/rd.z*R*step(dist,140.); bool hitX=q.x<o.x||q.x>o.z, hitY=q.y<o.y||q.y>o.w;
  if(hitX||hitY){ g=kind==9?fr:(hitY&&q.y<o.y?col*.95:hitY?col*.38:col*.62); return mix(col,g,w); }
  bool home=sty<=1; float lit=ih(s+c*3,r+7,c)%100<(shopk?82:46)?1.:0.; vec3 in3; vec2 hs=vec2(bw,fh);
  if(dist<130.&&uDetail>.5){ in3=room(q,hs,shopk?6.5:home?3.6:5.5,rd,h,shopk); } else in3=vec3(.055,.06,.065)*(.8+.5*float(h)/251.)*(shopk?1.6:1.);
  float cover=0.;
  if(home&&kind!=3){ int b=ih(s,c+9,r+3)%6; vec3 cl=mix(vec3(.62,.59,.52),vec3(.50,.49,.47),float(h%5)/4.); float t=(o.w-q.y)/(o.w-o.y), e=min(q.x-o.x,o.z-q.x)/(o.z-o.x); cover=b==0?1.:b<3?step(t,.30+.09*float(h%5)):b==3?step(e,.17):0.; float fold=b==3?.8+.2*sin(q.x*46.):1.-.28*ln(q.y,.055,.008); in3=mix(in3,cl*fold*.75,cover); }
  if(sty==3||sty==4){ float t=(o.w-q.y)/(o.w-o.y); cover=step(t,float(ih(s,c,r+11)%7)*.10-.1); in3=mix(in3,vec3(.44,.43,.40)*(1.-.2*ln(q.y,.05,.007)),cover*.8); }
  g=glassy(V,N,in3); if(kind==9){ float sp=1.-smoothstep(.70,.72,q.y); vec3 tint=s%3==0?vec3(.05,.11,.13):s%3==1?vec3(.05,.07,.10):vec3(.09,.085,.07); vec3 R=reflect(V,N); float f=mix(.36,.14,sp)+.5*pow(1.-abs(dot(V,N)),4.); mirror=skyref(R)*f+min(sunGlint(R,700.)*3.,vec3(12.)); g=mix(in3*.5+tint*.6,tint*.9,sp)*(1.-f); lit*=1.-sp; }
  // sash
  float wd=o.z-o.x, ht=o.w-o.y, a=.6*max(fwidth(p.x),fwidth(p.y))+.001, ew=shopk?.05:kind==9||kind==4?.03:.055, m=1.-bx(q,o.xy+ew,o.zw-ew,vec2(a)); float mx=o.x+wd*.5;
  if(kind==4) m=max(m,1.-smoothstep(.03,.03+a,min(abs(q.x-bw*.5),min(q.x,bw-q.x)))); else if(shopk) m=max(m,1.-smoothstep(.03,.03+a,abs(q.y-(o.w-.53)))); else if(kind!=9){ if(wd>1.05) m=max(m,1.-smoothstep(.028,.028+a,abs(q.x-mx))); if(home&&(s&64)==0&&ht<1.7) m=max(m,1.-smoothstep(.022,.022+a,abs(q.y-(o.y+ht*.52)))); if(home&&(s&192)==0){ vec2 z=(q-o.xy)/vec2(wd/max(2.,floor(wd/.33)),ht/4.); vec2 d=abs(fract(z+.5)-.5)*vec2(wd/max(2.,floor(wd/.33)),ht/4.); m=max(m,(1.-smoothstep(.011,.011+a,min(d.x,d.y)))*clamp(1.-a*14.,0.,1.)); } }
  g=mix(g,fr,m); mirror*=w*(1.-m); g*=mix(.62,1.,smoothstep(0.,.16,o.w-q.y)); glow=lit*uNight*w*(1.-m)*(shopk?.62:.42)*(.55+1.1*dot(in3,vec3(.5)))*(1.-.35*cover); return mix(col,g,w);
}`;

export function buildingMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 a; attribute vec4 b; flat varying vec4 vA; varying vec2 vF; flat varying vec2 vS; varying vec3 vW; varying vec3 vNw;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvA=a; vF=b.xy; vS=b.zw; vW=(modelMatrix*vec4(position,1.)).xyz; vNw=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying vec4 vA; varying vec2 vF; flat varying vec2 vS; varying vec3 vW; varying vec3 vNw; uniform float uNight,uDetail,uAbove;\n${NOISE}\n${SKYDEF}\n${SKYREF}\n${PHOTO}\n${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb=facade(); { int sf=int(vA.z+.5)&15; if((sf==1||sf==2)&&vNw.y>.3){ vec4 h=photo(vW.xz,0.); if(h.a>.5){ float lc=dot(diffuseColor.rgb,vec3(.33)), k=sf==1?.80:.62; diffuseColor.rgb=mix(diffuseColor.rgb,h.rgb*mix(1.,clamp(lc/.26,.7,1.25),.35*(1.-uAbove)),max(k,uAbove)); } } } if(vNw.y<-.4) diffuseColor.rgb=min(diffuseColor.rgb*1.9+.03,vec3(.9));   /* light bounced off the pavement */`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.72,.42)*glow+mirror;`);
  };
  m.customProgramCacheKey = () => 'bld4'; return m;
}
