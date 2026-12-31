/** The view from above: a camera you can drag, turn and zoom, over the 3D city near you and an aerial photo of everything else. */
import * as THREE from 'three';
import { TILE } from '../world/format';
import type { Manifest } from '../ui/mapview';
export class Above {
  on = false; x = 0; y = 0; z = 0; yaw = 0; tilt = .85; dist = 420; group = new THREE.Group(); private want = 420; private mask: Uint8Array; private mt: THREE.DataTexture; private box: number[]; private mesh?: THREE.Mesh; private seen = ''; private uLift = { value: 0 };
  constructor(private man: Manifest, private base: string) { const xs = man.tiles.map(t => t[0]), zs = man.tiles.map(t => t[1]), x0 = Math.min(...xs), z0 = Math.min(...zs); this.box = [x0, z0, Math.max(...xs) - x0 + 1, Math.max(...zs) - z0 + 1]; this.mask = new Uint8Array(this.box[2] * this.box[3]); this.mt = new THREE.DataTexture(this.mask, this.box[2], this.box[3], THREE.RedFormat); this.mt.unpackAlignment = 1; this.mt.needsUpdate = true; }
  /** Photo-covered ground for the whole city, left out wherever detailed tiles are loaded. Heights come from the mountain backdrop grid. */
  async city(g: THREE.BufferGeometry, b: { x: number; z: number; step: number; w: number; h: number }) {
    const [x0, z0, x1, z1] = this.man.map, p = g.attributes.position, H = (x: number, z: number) => { const u = Math.max(0, Math.min(b.w - 1.001, (x - b.x) / b.step)), v = Math.max(0, Math.min(b.h - 1.001, (z - b.z) / b.step)), i = u | 0, j = v | 0, f = u - i, k = v - j, y = (a: number, c: number) => { const q = p.getY(c * b.w + a); return q > 8 ? q + 4 : (q + 16) / 1.1; }; return (y(i, j) * (1 - f) + y(i + 1, j) * f) * (1 - k) + (y(i, j + 1) * (1 - f) + y(i + 1, j + 1) * f) * k; };
    const nx = Math.ceil((x1 - x0) / 64), nz = Math.ceil((z1 - z0) / 64), q = new THREE.PlaneGeometry(1, 1, nx, nz), c = q.attributes.position; for (let i = 0; i < c.count; i++) { const x = x0 + (i % (nx + 1)) / nx * (x1 - x0), z = z0 + Math.floor(i / (nx + 1)) / nz * (z1 - z0); c.setXYZ(i, x, H(x, z) - 1.2, z); } q.computeVertexNormals();
    const t = await new THREE.TextureLoader().loadAsync(this.base + 'photo/city.webp'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshLambertMaterial({ map: t }), box = new THREE.Vector4(...this.box);
    m.onBeforeCompile = s => { Object.assign(s.uniforms, { uMask: { value: this.mt }, uBox: { value: box } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D uMask; uniform vec4 uBox;').replace('#include <map_fragment>', `if(texture2D(uMask,(floor(vG/${TILE.toFixed(1)})-uBox.xy+.5)/uBox.zw).r>.5) discard;\n#include <map_fragment>`); };
    this.mesh = new THREE.Mesh(q, m); this.mesh.receiveShadow = true; this.group.add(this.mesh);
  }
  toggle(x: number, y: number, z: number, yaw: number) { this.on = !this.on; if (this.on) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.dist = 25; this.want = 420; this.tilt = .8; } }
  zoom(k: number) { this.want = Math.max(70, Math.min(4200, this.want * k)); }
  /** Drag moves the map under your finger. With Shift or the right button it turns and tilts. */
  drag(dx: number, dy: number, turn: boolean) { if (turn) { this.yaw -= dx * .005; this.tilt = Math.max(.25, Math.min(1.5, this.tilt + dy * .004)); return; } const k = this.dist * .0016, s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = dy / Math.max(.4, Math.sin(this.tilt)); this.move((-dx * c - v * s) * k, (dx * s - v * c) * k); }
  private move(dx: number, dz: number) { const [x0, z0, x1, z1] = this.man.map; this.x = Math.max(x0, Math.min(x1, this.x + dx)); this.z = Math.max(z0, Math.min(z1, this.z + dz)); }
  step(cam: THREE.PerspectiveCamera, dt: number, fwd: number, turn: number, fast: boolean, ground: (x: number, z: number) => number | undefined) {
    const v = this.dist * dt * (fast ? 1.6 : .7) * fwd; this.move(-Math.sin(this.yaw) * v, -Math.cos(this.yaw) * v); this.yaw += turn * dt * 1.1; this.dist += (this.want - this.dist) * Math.min(1, dt * 3.5); const g = ground(this.x, this.z); if (g !== undefined) this.y += (g - this.y) * Math.min(1, dt * 3);
    const h = Math.cos(this.tilt) * this.dist, up = Math.sin(this.tilt) * this.dist; cam.position.set(this.x + Math.sin(this.yaw) * h, this.y + up, this.z + Math.cos(this.yaw) * h); cam.lookAt(this.x, this.y, this.z);
  }
  /** Keep the photo ground out from under loaded tiles. */
  live(l: Map<string, unknown>, amount: number) { void amount; void this.uLift; const k = [...l.keys()].join(); if (k === this.seen) return; this.seen = k; this.mask.fill(0); for (const id of l.keys()) { const [a, b] = id.split('_').map(Number), i = (b - this.box[1]) * this.box[2] + a - this.box[0]; if (i >= 0 && i < this.mask.length) this.mask[i] = 255; } this.mt.needsUpdate = true; }
}
