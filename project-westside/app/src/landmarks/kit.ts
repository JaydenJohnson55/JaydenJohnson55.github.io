/** Small modelling kit: every landmark merges into one lit mesh, plus optional night-glow and text meshes. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint } from '../world/props';

type G = THREE.BufferGeometry; export type V3 = [number, number, number];
export const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
/** Unlit, additive-looking bulbs. Hidden by day. */
export const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
export const bulbs = new THREE.PointsMaterial({ color: 0xffd9a0, size: .14, sizeAttenuation: true });
bulbs.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('void main() {', 'void main() { if(length(gl_PointCoord-.5)>.5) discard;'); };
/** Sign faces, lit from within after dark. */
export const signs = new Set<THREE.MeshLambertMaterial>();

/** Yaw that turns a model's local +z towards the world direction (dx, dz). */
export const face = (dx: number, dz: number) => Math.atan2(dx, dz);

export class Kit {
  parts: G[] = []; lights: G[] = []; extra: THREE.Object3D[] = []; solids: number[][] = []; private s: number; private c: number;
  constructor(public x: number, public y: number, public z: number, public yaw = 0) { this.s = Math.sin(yaw); this.c = Math.cos(yaw); }
  /** Local x,z to world. */
  w(lx: number, lz: number): [number, number] { return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c]; }
  add(g: G, hex: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, jit = 0) {
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)); this.parts.push(tint(g, hex, jit)); return this;
  }
  /** Box standing on y. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d), hex, x, y + h / 2, z, 0, ry); }
  /** Cylinder or cone standing on y; r0 is the top radius. */
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, hex: number, seg = 8, ry = 0) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), hex, x, y + h / 2, z, 0, ry); }
  dome(r: number, h: number, x: number, y: number, z: number, hex: number, seg = 10) { const g = new THREE.SphereGeometry(r, seg, 4, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, h / r, 1); return this.add(g, hex, x, y, z); }
  blob(sx: number, sy: number, sz: number, x: number, y: number, z: number, hex: number, rx = 0, ry = 0, rz = 0) { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = 1 + .07 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7) * Math.cos(p.getZ(i) * 8); p.setXYZ(i, p.getX(i) * sx * q, p.getY(i) * sy * q, p.getZ(i) * sz * q); } g.computeVertexNormals(); return this.add(g, hex, x, y, z, rx, ry, rz, .25); }
  ring(r: number, t: number, x: number, y: number, z: number, hex: number, seg = 32, rx = 0, ry = 0, tube = 4) { return this.add(new THREE.TorusGeometry(r, t, tube, seg), hex, x, y, z, rx, ry); }
  /** Bar between two points. */
  bar(a: V3, b: V3, r: number, hex: number, seg = 4, into: 'parts' | 'lights' = 'parts') {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), l = d.length(); if (l < 1e-3) return this;
    const g = new THREE.CylinderGeometry(r, r, l, seg, 1, true).applyMatrix4(new THREE.Matrix4().compose(p.add(q).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l)), new THREE.Vector3(1, 1, 1)));
    this[into].push(tint(g, hex)); return this;
  }
  light(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) { this.lights.push(tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex)); return this; }
  /** One post you can bump into. */
  solid(lx: number, lz: number, r: number, h = 3, y0 = -.5) { const [x, z] = this.w(lx, lz); this.solids.push([x, z, r, this.y + y0, this.y + h]); return this; }
  /** Outline of small posts. The collision grid files a post under one 8 m cell, so big radii would leak at cell edges. */
  wall(pts: number[][], h = 3, closed = true) {
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .55)); for (let k = 0; k < n; k++) this.solid(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, .3, h); } return this;
  }
  round(lx: number, lz: number, r: number, h = 3) { const n = Math.max(5, Math.ceil(2 * Math.PI * r / .55)), q = Math.max(.05, r - .3); return this.wall(Array.from({ length: n }, (_, i) => [lx + Math.cos(i / n * 6.2832) * q, lz + Math.sin(i / n * 6.2832) * q]), h); }
  block(w: number, d: number, lx: number, lz: number, h = 3) { const a = w / 2 - .3, b = d / 2 - .3; return this.wall([[lx - a, lz - b], [lx + a, lz - b], [lx + a, lz + b], [lx - a, lz + b]], h); }
  /** Text or artwork panel facing local +z (ry turns it). */
  panel(w: number, h: number, x: number, y: number, z: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void, ry = 0, px = 96) {
    const cv = document.createElement('canvas'); cv.width = Math.min(2048, Math.round(w * px)); cv.height = Math.round(cv.width * h / w); draw(cv.getContext('2d')!, cv.width, cv.height);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.MeshLambertMaterial({ map: t, transparent: true, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 }); signs.add(m);
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.y = ry; this.extra.push(o); return this;
  }
  finish(): THREE.Group {
    const g = new THREE.Group(); g.position.set(this.x, this.y, this.z); g.rotation.y = this.yaw;
    if (this.parts.length) { const m = new THREE.Mesh(mergeGeometries(this.parts)!, lit); m.castShadow = m.receiveShadow = true; g.add(m); }
    if (this.lights.length) { const m = new THREE.Mesh(mergeGeometries(this.lights)!, glow); m.userData.night = true; g.add(m); }
    for (const p of [...this.parts, ...this.lights]) p.dispose(); this.parts = []; this.lights = [];
    for (const o of this.extra) g.add(o); return g;
  }
}
/** Centred lines of text on a coloured plate. */
export const plate = (lines: [string, number][], fg: string, bg: string | null, border = 0) => (c: CanvasRenderingContext2D, W: number, H: number) => {
  if (bg) { c.fillStyle = bg; c.fillRect(0, 0, W, H); } if (border) { c.strokeStyle = fg; c.lineWidth = border * H; c.strokeRect(border * H, border * H, W - 2 * border * H, H - 2 * border * H); }
  c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; const total = lines.reduce((a, l) => a + l[1], 0); let y = H * (1 - total) / 2;
  for (const [t, f] of lines) { const h = f * H; c.font = `800 ${h * .82}px "Arial Narrow", Arial, sans-serif`; const w = c.measureText(t).width, k = Math.min(1, W * .9 / w); c.save(); c.translate(W / 2, y + h * .54); c.scale(k, 1); c.fillText(t, 0, 0); c.restore(); y += h; }
};
