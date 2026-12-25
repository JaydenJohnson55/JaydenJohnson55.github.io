/** Instanced vegetation and street furniture. Positions come from data; shapes are original low-poly models. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type G = THREE.BufferGeometry;
export function tint(g: G, hex: number, jitter = 0): G {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) { const j = 1 + (Math.sin(i * 12.9898) * .5) * jitter; for (let k = 0; k < 3; k++) { a[(i + k) * 3] = c.r * j; a[(i + k) * 3 + 1] = c.g * j; a[(i + k) * 3 + 2] = c.b * j; } }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const at = (g: G, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, hex: number, seg = 6) => tint(at(new THREE.CylinderGeometry(r0, r1, h, seg), x, y + h / 2, z), hex);
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0) => tint(at(new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry), hex);
const M = (gs: G[]) => mergeGeometries(gs)!;

function blob(det: number, sx: number, sy: number, x: number, y: number, z: number, seed: number) { const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), q = 1 + .18 * Math.sin(v.x * 5 + seed) * Math.cos(v.z * 4 + v.y * 3 + seed); p.setXYZ(i, v.x * sx * q, v.y * sy * q, v.z * sx * q); } { const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.x /= sx; v.z /= sx; v.y = v.y / sy + .25; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } } return at(g, x, y, z); }
/** Unit tree: height 1, crown radius 1 (scaled separately on y and xz). */
const broadHi = () => M([tint(at(new THREE.CylinderGeometry(.035, .06, .5, 5), 0, .25, 0), 0x5b4a3a), tint(blob(2, .78, .27, 0, .72, 0, 1), 0xc4d3a0, .06), tint(blob(1, .55, .2, .38, .58, .2, 2), 0xa7bb84, .06), tint(blob(1, .52, .2, -.36, .6, -.22, 3), 0xb4c790, .06)]);
const broadLo = () => M([tint(at(new THREE.CylinderGeometry(.04, .06, .5, 3), 0, .25, 0), 0x5b4a3a), tint(blob(0, .95, .33, 0, .67, 0, 1), 0xb9ca95, .08)]);
function palm(n: number, seg: number) {
  const parts: G[] = [tint(at(new THREE.CylinderGeometry(.06, .1, .95, seg), 0, .475, 0), 0x8a7863)];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + (i % 2) * .2, dr = i % 3 === 0 ? .02 : i % 3 === 1 ? -.05 : -.11, w = .13, c = Math.cos(a), s = Math.sin(a), px = -s * w, pz = c * w, P = [[0, .94, 0], [c * .55 + px, .975 + dr * .4, s * .55 + pz], [c * .55 - px, .975 + dr * .4, s * .55 - pz], [c, .95 + dr, s]]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...P[0], ...P[1], ...P[2], ...P[1], ...P[3], ...P[2], ...P[0], ...P[2], ...P[1], ...P[1], ...P[2], ...P[3]], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(12).fill([c * .3, .95, s * .3]).flat(), 3)); parts.push(tint(g, i % 3 === 2 ? 0x9c9560 : 0x8fae62)); }
  return M(parts);
}
export const TREES = [[broadHi(), broadLo()], [palm(15, 6), palm(6, 3)]];
export const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export const propMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export const lampMat = new THREE.MeshBasicMaterial({ color: 0xffdca0 });

const POLE = 0x3d4a4c, STEEL = 0x8c9396;
/** Local +x faces the road. Index = furniture kind in the tile file. */
export const FURNITURE: G[] = [
  M([cyl(.06, .1, 7.2, 0, 0, 0, POLE), box(2, .08, .08, 1, 7.2, 0, POLE), box(.6, .12, .25, 2, 7.15, 0, 0xd8d3c4)]),                             // street lamp
  M([cyl(.08, .12, 5.6, 0, 0, 0, POLE), box(4.6, .1, .1, 2.3, 5.5, 0, POLE), box(.32, .95, .3, 4.4, 5.2, 0, 0x191b1c), box(.32, .95, .3, .22, 3.1, 0, 0x191b1c)]),
  M([cyl(.03, .03, 2.2, 0, 0, 0, STEEL), tint(at(new THREE.CylinderGeometry(.38, .38, .03, 8), 0, 2.25, 0, Math.PI / 2, Math.PI / 8, 0).rotateY(0), 0xa81d1d)]),
  M([cyl(.04, .04, 2.6, 0, 0, 0, STEEL), box(.04, .6, .45, 0, 2.4, .2, 0x1f5fa5)]),
  M([box(.45, .06, 1.7, 0, .45, 0, 0x7b5a3c), box(.06, .4, 1.7, -.22, .7, 0, 0x7b5a3c), box(.4, .44, .07, 0, .22, .65, POLE), box(.4, .44, .07, 0, .22, -.65, POLE)]),
  M([-.8, 0, .8].map(z => tint(at(new THREE.TorusGeometry(.38, .025, 4, 10, Math.PI), 0, .42, z), STEEL)).concat([-.8, 0, .8].flatMap(z => [cyl(.025, .025, .42, .38, 0, z, STEEL, 4), cyl(.025, .025, .42, -.38, 0, z, STEEL, 4)]))),
  M([box(.7, 1.3, .5, 0, .65, -1.6, 0x3c4a50), ...[-.8, 0, .8, 1.6].map(z => box(.5, .8, .12, 0, .4, z, 0x4a5a60))]),
  M([cyl(.11, .13, .6, 0, 0, 0, 0xc9a227, 8), cyl(.03, .11, .14, 0, .6, 0, 0xc9a227, 8), box(.12, .12, .36, 0, .42, 0, 0xc9a227)]),
  box(.5, 1.2, .5, 0, .6, 0, 0x24487e), cyl(.27, .22, .9, 0, 0, 0, 0x4e5a52, 8), M([cyl(.13, .16, .85, 0, 0, 0, 0x7f8a8c, 8), cyl(.2, .14, .12, 0, .85, 0, 0x9aa4a6, 8)]),
  cyl(.08, .09, .95, 0, 0, 0, 0x5b6365, 8), M([cyl(.12, .17, 10.5, 0, 0, 0, 0x5d4937), box(.1, .12, 2.4, 0, 9.8, 0, 0x5d4937), box(.1, .1, 1.8, 0, 9.1, 0, 0x5d4937)]),
  M([cyl(.9, .9, .5, 0, 0, 0, 0x9a948a, 14), cyl(.2, .25, 1, 0, .4, 0, 0x9a948a, 8)]),
];
