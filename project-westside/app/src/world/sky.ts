/** Sun, sky dome, fog, water plane, mountain backdrop. Solar position is computed for Santa Monica's latitude. */
import * as THREE from 'three';
import { MSL, gunzip } from './format';
import { U, waterMaterial } from './materials';

const LAT = 34.013 * Math.PI / 180;
export class Sky {
  group = new THREE.Group(); sun = new THREE.DirectionalLight(0xffffff, 3); hemi = new THREE.HemisphereLight(0xbcd3e6, 0x8a7d66, 1.4); dir = new THREE.Vector3(); hour = 15.5; day = 1; private water = waterMaterial(); private dome: THREE.ShaderMaterial; fog = new THREE.Fog(0xc5d3da, 200, 900); private wm: THREE.Mesh; private dm: THREE.Mesh; doy = 172;
  constructor() {
    this.dome = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: this.dir }, top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, day: { value: 1 } }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 sun,top,hor; uniform float day; float h(vec3 p){return fract(sin(dot(floor(p),vec3(12.98,78.2,37.7)))*43758.5);} void main(){ vec3 n=normalize(d); float s=max(dot(n,sun),0.); vec3 c=mix(hor,top,pow(clamp(n.y,0.,1.),.52)); c+=vec3(1.,.62,.3)*pow(s,7.)*.32*(1.-clamp(sun.y*2.2,0.,1.))*day; c+=vec3(1.,.93,.8)*(pow(s,900.)*6.+pow(s,60.)*.16)*day; c+=vec3(.8)*step(.9985,h(n*420.))*(1.-day)*clamp(n.y*3.,0.,1.); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    this.dm = new THREE.Mesh(new THREE.SphereGeometry(12000, 32, 20), this.dome); this.dm.renderOrder = -10; this.dm.frustumCulled = false;
    this.wm = new THREE.Mesh(new THREE.PlaneGeometry(26000, 26000).rotateX(-Math.PI / 2), this.water); this.wm.position.y = MSL; this.sun.castShadow = true; this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .06; this.group.add(this.dm, this.wm, this.sun, this.sun.target, this.hemi);
  }
  shadows(size: number) { this.sun.castShadow = size > 0; if (size) { const s = this.sun.shadow; if (s.map && s.mapSize.x !== size) { s.map.dispose(); (s as any).map = null; } s.mapSize.set(size, size); const c = s.camera, r = size > 1500 ? 130 : 90; c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 900; c.updateProjectionMatrix(); } }
  async backdrop(base: string, m: { x: number; z: number; step: number; w: number; h: number }) {
    const a = new Int16Array(await gunzip(await (await fetch(base + 'backdrop.bin')).arrayBuffer())), g = new THREE.PlaneGeometry(1, 1, m.w - 1, m.h - 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = a[i] / 10; p.setXYZ(i, m.x + (i % m.w) * m.step, y - 4 - Math.max(0, 12 - y * .1), m.z + Math.floor(i / m.w) * m.step); } g.computeVertexNormals();
    const mt = new THREE.MeshLambertMaterial({ color: 0x5d6b4a, fog: true }); mt.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', 'float hz=clamp(1.-exp(-vFogDepth/9500.),0.,1.); gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*.93,hz);'); }; const me = new THREE.Mesh(g, mt); this.group.add(me); this.bd = me;
  }
  private bd?: THREE.Mesh;
  update(cam: THREE.Camera, focus: THREE.Vector3, t: number, far: number) {
    const dec = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (this.doy - 81) / 365), H = (this.hour - 12.9) * Math.PI / 12, sy = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H), ea = -Math.cos(dec) * Math.sin(H), no = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(H);
    this.dir.set(ea, sy, -no).normalize(); const d = this.day = THREE.MathUtils.smoothstep(sy, -.12, .16), low = 1 - THREE.MathUtils.smoothstep(sy, .02, .42); U.uNight.value = 1 - d; U.uTime.value = t;
    const moon = d < .06; this.sun.intensity = moon ? 1.05 : 3.5 * THREE.MathUtils.smoothstep(sy, -.02, .22); this.sun.color.set(moon ? 0x9db6de : 0xfff3e2).lerp(new THREE.Color(0xffa564), moon ? 0 : low * .75); this.hemi.intensity = 1.0 + .79 * d; this.hemi.color.set(0x7186ad).lerp(new THREE.Color(0xc4d8ea), d);
    const L = moon ? new THREE.Vector3(.35, .8, .3).normalize() : this.dir, st = 2; const fx = Math.round(focus.x / st) * st, fz = Math.round(focus.z / st) * st; this.sun.target.position.set(fx, focus.y, fz); this.sun.position.copy(this.sun.target.position).addScaledVector(L, 420);
    const u = this.dome.uniforms; u.top.value.set(0x0b1328).lerp(new THREE.Color(0x3f7fc0), d); u.hor.value.set(0x2b3449).lerp(new THREE.Color(0xc4d6e0), d).lerp(new THREE.Color(0xf0b184), low * d * .75); u.day.value = d; this.fog.color.copy(u.hor.value); this.fog.near = far * .45; this.fog.far = far * 1.02;
    this.water.uniforms.sun.value.copy(this.dir); this.water.uniforms.uTime.value = t; this.water.uniforms.uDay.value = d; this.dm.position.copy(cam.position); this.wm.position.x = Math.round(cam.position.x / 50) * 50; this.wm.position.z = Math.round(cam.position.z / 50) * 50;
  }
}
