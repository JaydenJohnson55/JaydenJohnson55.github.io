/** Draws the traffic simulation. All behaviour lives in traffic.ts; this file only turns agent poses into instances. */
import * as THREE from 'three';
import type { CollisionWorld } from '../world/collide';
import type { Nav } from '../world/nav';
import { BIKES, Body, CARS, H, PEOPLE, Traffic, type Car, type Walker } from './traffic';
import { bus, cyclist, person, personMaterial, sedan, suv, van, vehicleMaterial } from './models';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), RGB = new Map<number, THREE.Color>(), rgb = (h: number) => { let c = RGB.get(h); if (!c) RGB.set(h, c = new THREE.Color(h)); return c; };
class Batch {
  mesh: THREE.InstancedMesh; at: Record<string, THREE.InstancedBufferAttribute> = {}; n = 0;
  constructor(g: THREE.BufferGeometry, m: THREE.Material, public cap: number, extra: Record<string, number>) { for (const [k, w] of Object.entries(extra)) { const a = this.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * w), w); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } this.mesh = new THREE.InstancedMesh(g, m, cap); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.count = 0; this.mesh.visible = false; }
  col(k: string, h: number) { const c = rgb(h), a = this.at[k].array as Float32Array, o = this.n * 3; a[o] = c.r; a[o + 1] = c.g; a[o + 2] = c.b; }
  flush(colours: boolean) { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (!this.n) return; this.mesh.instanceMatrix.needsUpdate = true; for (const k in this.at) if (colours || k === 'iAnim' || k === 'iBrake') this.at[k].needsUpdate = true; }
}

export class CityLife {
  group = new THREE.Group(); sim: Traffic; private veh: Batch[]; private people: Batch; private bikes: Batch; private glow: THREE.InstancedMesh; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1); private seen = -1;
  constructor(public nav: Nav, public world: CollisionWorld, public seed: number) {
    this.sim = new Traffic(nav, world, seed); this.group.visible = false; const vm = vehicleMaterial(), pm = personMaterial(), X = { iSkin: 3, iShirt: 3, iPants: 3, iHair: 3, iAnim: 2 };
    this.veh = [sedan(), suv(), van(), bus()].map(g => new Batch(g, vm, CARS + 8, { iPaint: 3, iBrake: 1 })); this.people = new Batch(person(), pm, PEOPLE + 8, X); this.bikes = new Batch(cyclist(), pm, BIKES + 8, X);
    // Pool of light on the road ahead of each vehicle, night only.
    const g = new THREE.PlaneGeometry(4.4, 11, 1, 1).rotateX(-Math.PI / 2).translate(0, .09, -8.2), gm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float k; void main(){ float x=abs(u.x-.5)*2., a=smoothstep(1.,.1,x)*smoothstep(0.,.12,u.y)*pow(1.-u.y,1.5); gl_FragColor=vec4(vec3(1.,.9,.7)*a*k*.34,1.); }' });
    this.glow = new THREE.InstancedMesh(g, gm, CARS + 8); this.glow.frustumCulled = false; this.glow.visible = false; this.glow.renderOrder = 3; this.group.add(...this.veh.map(v => v.mesh), this.people.mesh, this.bikes.mesh, this.glow);
  }
  /** 0 removes every agent and stops the simulation; 1 is about 140 cars, 200 people and 25 cyclists. */
  setDensity(d: number) { this.sim.setDensity(d); this.group.visible = this.sim.density > 0; this.seen = -1; }
  stateHash() { return this.sim.stateHash(); }
  private set(k: Car | Walker, f: number, b: Batch, pitch: number) { this.p.set(k.px + (k.x - k.px) * f, k.py + (k.y - k.py) * f, k.pz + (k.z - k.pz) * f); this.e.set(pitch, k.pyaw + wrap(k.yaw - k.pyaw) * f, 0); this.q.setFromEuler(this.e); this.m.compose(this.p, this.q, this.s); b.mesh.setMatrixAt(b.n, this.m); }
  update(dt: number, focus: THREE.Vector3, night: number) {
    const S = this.sim; if (!S.density) return; S.update(dt, focus.x, focus.y, focus.z, night);
    const f = Math.min(1, S.acc / H), all = S.version !== this.seen; this.seen = S.version; for (const b of this.veh) b.n = 0; this.people.n = this.bikes.n = 0; let g = 0; const lit = night > .25;
    this.s.setScalar(1); for (const c of S.cars) { const b = c.body === Body.Bike ? this.bikes : this.veh[c.body]; if (b.n >= b.cap) continue; this.set(c, f, b, c.ppitch + (c.pitch - c.ppitch) * f); if (c.body === Body.Bike) { this.dress(b, c.look, c.odo * 1.4, Math.min(1, c.v / 2), all); } else { if (all) b.col('iPaint', c.paint); b.at.iBrake.array[b.n] = c.brake ? 1 : 0; if (lit && g < CARS) this.glow.setMatrixAt(g++, this.m); } b.n++; }
    for (const w of S.people) { const b = w.bike ? this.bikes : this.people; if (b.n >= b.cap) continue; this.s.setScalar(w.bike ? 1 : w.scale); this.set(w, f, b, 0); this.dress(b, w.look, w.phase, w.pitch, all); b.n++; }
    for (const b of this.veh) b.flush(all); this.people.flush(all); this.bikes.flush(all); this.glow.count = g; this.glow.visible = g > 0; if (g) { this.glow.instanceMatrix.needsUpdate = true; (this.glow.material as THREE.ShaderMaterial).uniforms.k.value = night; }
  }
  private dress(b: Batch, l: number[], phase: number, amp: number, all: boolean) { const a = b.at.iAnim.array; a[b.n * 2] = phase % (Math.PI * 2); a[b.n * 2 + 1] = amp; if (all) { b.col('iSkin', l[0]); b.col('iShirt', l[1]); b.col('iPants', l[2]); b.col('iHair', l[3]); } }
}
