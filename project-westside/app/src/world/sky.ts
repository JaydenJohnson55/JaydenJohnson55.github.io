/** Sun, moon, sky dome, haze, ocean and mountain backdrop, all driven by one moment in time and one set of weather conditions. */
import * as THREE from 'three';
import { MSL, gunzip } from './format';
import { U, waterMaterial } from './materials';
import { moonAt, skyRadiance, sunAt, sunlight } from './sun';

const AZ = 48, EL = 40, R = Math.PI / 180, S = THREE.MathUtils.smoothstep, C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b);
/** Rows of the sky table bunch up near the horizon, where colour changes fastest. */
const elev = (v: number) => 90 * v * v;
export class Sky {
  group = new THREE.Group(); sun = new THREE.DirectionalLight(0xffffff, 3); far = new THREE.DirectionalLight(0x000000, 1); hemi = new THREE.HemisphereLight(0xbcd3e6, 0x8a7d66, 1.4); dir = new THREE.Vector3(); moon = new THREE.Vector3(); hour = 15.5; day = 1; exposure = 1.2; private water = waterMaterial(); private dome: THREE.ShaderMaterial; fog = new THREE.Fog(0xc5d3da, 200, 900); private wm: THREE.Mesh; private dm: THREE.Mesh; year = 2026; doy = 172; utcOffset = -7; wx = { cover: .06, fog: 0, rain: 0 };
  sunAlt = 0; moonLit = 0; private tab = new Uint16Array(AZ * EL * 4); private tex = new THREE.DataTexture(this.tab, AZ, EL, THREE.RGBAFormat, THREE.HalfFloatType); private done = 1e9; private zen = C(0, 0, 0); private rim = C(0, 0, 0); private avg = C(0, 0, 0); private farKey = ''; private farSize = 0;
  constructor() {
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping; U.uSky.value = this.tex; U.uSunDir.value = this.dir;
    this.dome = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sky: U.uSky, sun: { value: this.dir }, moon: { value: this.moon }, lit: { value: 0 }, day: { value: 1 }, cover: { value: 0 }, mist: { value: 0 }, haze: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, amb: { value: new THREE.Color() }, t: { value: 0 }, fine: { value: 6 }, wind: U.uWindV }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 sun,moon,haze,sunCol,amb; uniform sampler2D sky; uniform float day,cover,t,mist,lit; uniform vec2 wind;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
uniform float fine; float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ if(float(i)>=fine) break; s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
float h(vec3 p){ return fract(sin(dot(floor(p),vec3(12.98,78.2,37.7)))*43758.5); }
vec3 clear(vec3 n){ float a=acos(clamp(dot(normalize(n.xz+1e-5),normalize(sun.xz+1e-5)),-1.,1.))/3.14159265; return texture2D(sky,vec2(a,sqrt(clamp(asin(clamp(n.y,0.,1.))/1.5707963,0.,1.)))).rgb; }
void main(){ vec3 n=normalize(d); float s=max(dot(n,sun),0.), up=clamp(n.y,0.,1.), hide=smoothstep(.25,1.,cover); vec3 c=clear(n);
  c+=sunCol*(smoothstep(.999962,.999975,s)*30.+pow(s,2600.)*2.5+pow(s,180.)*.10)*smoothstep(-.006,.004,n.y);
  float dark=1.-smoothstep(0.,.35,day); vec3 q=n*420.; float st=h(q); c+=vec3(.75,.82,1.)*step(.9984,st)*(.3+.7*fract(st*7919.))*dark*clamp(n.y*4.,0.,1.);
  c+=mix(vec3(.026,.027,.034),vec3(.0045,.0068,.0145),pow(up,.45))*dark;                                                     // glow of the city on the night air
  float md=dot(n,moon); if(md>.9999&&lit>.01){ vec3 r=normalize(cross(moon,vec3(0,1,0))), u=cross(r,moon); vec2 p=vec2(dot(n,r),dot(n,u))/.0098; float rr=dot(p,p); if(rr<1.){ vec3 nn=normalize(r*p.x+u*p.y-moon*sqrt(1.-rr)); float l=max(dot(nn,sun),0.); c+=vec3(1.,.96,.88)*(l*1.5*(.82+.3*vn(p*3.+4.))+.006)*mix(.45,1.,dark); } } c+=vec3(.55,.62,.8)*pow(max(md,0.),900.)*.10*lit*dark;
  if(n.y>.004&&cover>.02){ vec2 p=n.xz/(n.y+.12)*1.7+wind*t*.0016; float w=fb(p*.35+7.), f=fb(p+.6*w), thick=smoothstep(.72-cover*.62,1.02-cover*.42,f+.10*cover);
    float to=fine<4.?f:fb(p+.6*w+normalize(sun.xz+1e-4)*.16*(1.-abs(sun.y)*.5)), edge=clamp(.62+(f-to)*3.2,0.,1.35), a=thick*smoothstep(.004,.09,n.y); a=mix(a,max(a,.97),smoothstep(.88,1.,cover)*smoothstep(0.,.07,n.y));
    float body=mix(1.,.42,cover*cover*thick)*(.75+.5*f); vec3 k=(amb*1.25+sunCol*.30*edge*(1.-.80*hide)+sunCol*pow(s,24.)*.8*(1.-thick)*(1.-hide))*body+vec3(.024,.025,.031)*dark; c=mix(c,k,a*(1.-mist)); }
  c=mix(haze,c,mix(1.,smoothstep(-.01,.10,n.y),.55+.45*mist)); c=mix(c,haze*mix(1.,1.12,up),mist); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    this.dm = new THREE.Mesh(new THREE.SphereGeometry(13000, 48, 32), this.dome); this.dm.renderOrder = -10; this.dm.frustumCulled = false;
    this.wm = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), this.water); this.wm.position.y = MSL; for (const l of [this.sun, this.far]) { l.castShadow = true; l.shadow.bias = -.0004; l.shadow.normalBias = .06; } this.far.shadow.normalBias = .35; this.far.shadow.bias = -.0012; this.far.shadow.autoUpdate = this.sun.shadow.autoUpdate = false; this.group.add(this.dm, this.wm, this.sun, this.sun.target, this.far, this.far.target, this.hemi);
  }
  /** Two shadow maps: a sharp one around the player and a wide one for the city beyond it, redrawn only when needed. */
  shadows(size: number) {
    this.sun.castShadow = this.far.castShadow = size > 0; this.farSize = size; this.dome.uniforms.fine.value = size ? 6 : 3; if (!size) return; const set = (l: THREE.DirectionalLight, n: number, r: number) => { const s = l.shadow; if (s.map && s.mapSize.x !== n) { s.map.dispose(); (s as any).map = null; } s.mapSize.set(n, n); const c = s.camera; c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 2600; c.updateProjectionMatrix(); }; set(this.sun, size, size > 1500 ? 95 : 80); set(this.far, Math.max(2048, size), size > 1500 ? 760 : 520); this.farKey = '';
  }
  async backdrop(base: string, m: { x: number; z: number; step: number; w: number; h: number }) {
    const a = new Int16Array(await gunzip(await (await fetch(base + 'backdrop.bin')).arrayBuffer())), g = new THREE.PlaneGeometry(1, 1, m.w - 1, m.h - 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = a[i] / 10; p.setXYZ(i, m.x + (i % m.w) * m.step, y - 4 - Math.max(0, 12 - y * .1), m.z + Math.floor(i / m.w) * m.step); } g.computeVertexNormals();
    const tex = await new THREE.TextureLoader().loadAsync(base + 'photo/wide.webp').catch(() => null); if (tex) { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; }
    const mt = new THREE.MeshLambertMaterial({ color: tex ? 0xffffff : 0x5d6b4a, map: tex, fog: true }); const me = new THREE.Mesh(g, mt); this.group.add(me); this.bd = me;
  }
  bd?: THREE.Mesh;
  /** The moment shown, as real time. */
  get when() { return Date.UTC(this.year, 0, this.doy) + (this.hour - this.utcOffset) * 36e5; }
  private table(alt: number) {
    const f = THREE.DataUtils.toHalfFloat, z = [0, 0, 0], av = [0, 0, 0], ri = [0, 0, 0]; let w = 0;
    for (let j = 0; j < EL; j++) { const e = elev(j / (EL - 1)); for (let i = 0; i < AZ; i++) { const c = skyRadiance(alt, e, 180 * i / (AZ - 1)), o = (j * AZ + i) * 4; for (let k = 0; k < 3; k++) { this.tab[o + k] = f(Math.min(60, c[k])); av[k] += c[k] * Math.sin(e * R) * Math.cos(e * R) * (j + .5); if (j === EL - 1) z[k] += c[k] / AZ; if (j >= 5 && j < 9) ri[k] += c[k] / (AZ * 4); } this.tab[o + 3] = f(1); w += Math.sin(e * R) * Math.cos(e * R) * (j + .5); } }
    this.tex.needsUpdate = true; this.zen.setRGB(z[0], z[1], z[2]); this.rim.setRGB(ri[0], ri[1], ri[2]); this.avg.setRGB(av[0] / w, av[1] / w, av[2] / w);
  }
  update(cam: THREE.Camera, focus: THREE.Vector3, t: number, far: number) {
    const now = this.when, s = sunAt(now), m = moonAt(now), put = (v: THREE.Vector3, b: { alt: number; az: number }) => v.set(Math.cos(b.alt * R) * Math.sin(b.az * R), Math.sin(b.alt * R), -Math.cos(b.alt * R) * Math.cos(b.az * R)); put(this.dir, s); put(this.moon, m); this.sunAlt = s.alt; this.moonLit = m.lit;
    if (Math.abs(s.alt - this.done) > (Math.abs(s.alt) < 8 ? .04 : .25)) { this.done = s.alt; this.table(Math.max(-18, s.alt)); }
    const w = this.wx, d = this.day = S(s.alt, -7, 4), T = sunlight(s.alt), top = Math.max(...T, 1e-4), hide = S(w.cover, .35, 1), solar = s.alt > -.6; U.uNight.value = 1 - S(s.alt, -5.5, .5); U.uTime.value = t;
    // Direct light: the sun while it is up, then the moon, as bright as its phase allows. Cloud and haze take most of it away.
    const moonUp = !solar && m.alt > 1, beam = 1 - .94 * hide - .5 * w.fog * (1 - hide); if (solar) { this.sun.color.setRGB(T[0] / top, T[1] / top, T[2] / top); this.sun.intensity = 4.3 * top * Math.max(.04, beam); } else { this.sun.color.setRGB(.62, .74, 1); this.sun.intensity = moonUp ? .30 * Math.pow(m.lit, 1.6) * S(m.alt, 1, 20) * beam : 0; }
    // Light from the whole sky. Overcast skies are grey and nearly as bright overall as the blue part of a clear one.
    const over = .34 * S(s.alt, -5, 35) + .10 * S(s.alt, -7, 3), sky = this.avg.clone().lerp(C(over, over * 1.03, over * 1.08), hide), floor = C(.030, .034, .046).add(C(.165, .172, .20).multiplyScalar(U.uNight.value)); sky.multiplyScalar(1 - .35 * w.rain); { const g = sky.r * .3 + sky.g * .5 + sky.b * .2; sky.lerp(C(g, g, g), .5 * S(s.alt, -4, 8)); } this.hemi.color.copy(sky).multiplyScalar(4.1).add(floor).add(C(.02, .026, .04).multiplyScalar(moonUp ? m.lit : 0)); const bounce = Math.max(0, this.dir.y) * this.sun.intensity * .15; this.hemi.groundColor.setRGB(sky.r * .95 + bounce * T[0] + .016, sky.g * .90 + bounce * .92 * T[1] + .015, sky.b * .82 + bounce * .78 * T[2] + .014); this.hemi.intensity = 1;
    const light = this.sun.intensity * Math.max(.12, this.dir.y) + (this.hemi.color.r + this.hemi.color.g + this.hemi.color.b) / 2; this.exposure = Math.min(2.5, 1.16 * Math.pow(2.75 / Math.max(light, .02), .42));
    const L = solar ? this.dir.clone() : this.moon.clone(); if (L.y < .05) { L.y = .05; L.normalize(); }
    const aim = (l: THREE.DirectionalLight, st: number, back: number) => { const fx = Math.round(focus.x / st) * st, fz = Math.round(focus.z / st) * st; l.target.position.set(fx, focus.y, fz); l.position.copy(l.target.position).addScaledVector(L, back); }; this.beat = !this.beat; if (this.farSize > 2048 || this.beat) { aim(this.sun, 2, 900); this.sun.shadow.needsUpdate = true; }
    if (this.farSize) { const k = `${Math.round(focus.x / 60)},${Math.round(focus.z / 60)},${L.toArray().map(v => Math.round(v * 220))},${this.farTick}`; if (k !== this.farKey && performance.now() - this.farAt > 700) { this.farAt = performance.now(); this.farKey = k; aim(this.far, 60, 1500); this.far.shadow.needsUpdate = true; } }
    const u = this.dome.uniforms, haze = this.fog.color; haze.copy(this.rim).lerp(C(over * 1.05, over * 1.08, over * 1.12), Math.max(hide * .92, w.fog)).add(C(.022, .0232, .0295).multiplyScalar(1 - d)); u.haze.value.copy(haze); u.sunCol.value.copy(this.sun.color).multiplyScalar(solar ? this.sun.intensity / Math.max(.06, beam) * .62 * (1 - .9 * hide) : 0); u.amb.value.copy(sky).multiplyScalar(1.5); u.lit.value = m.lit * (1 - hide); u.day.value = d; u.cover.value = w.cover; u.mist.value = S(w.fog, .3, .75); u.t.value = t;
    /* Low sun skims the ground, so shadows need more room before they count, or the road stripes itself. */ const skim = 1 / Math.max(.09, L.y); this.sun.shadow.normalBias = Math.min(.30, .035 * skim + .03); this.far.shadow.normalBias = Math.min(1.6, .2 * skim + .15); U.uCover.value = hide; U.uHaze.value.copy(haze); U.uSunCol.value.copy(this.sun.color).multiplyScalar(solar ? this.sun.intensity : 0);
    const reach = Math.min(far, 16000 * Math.pow(.006, w.fog)); this.fog.near = reach * (.5 - .45 * w.fog); this.fog.far = reach * 1.02; U.uAir.value = 1 / (1500 + 11000 * Math.pow(1 - w.fog, 3));
    this.water.uniforms.uTime.value = t; this.dm.position.copy(cam.position); this.wm.position.x = Math.round(cam.position.x / 50) * 50; this.wm.position.z = Math.round(cam.position.z / 50) * 50;
  }
  /** Bumped when new buildings arrive, so distant shadows include them. */
  farTick = 0; private farAt = -1e9; private beat = false;
}
