/** Instanced vegetation and street furniture. Positions come from data; shapes are original low-poly models. */
import * as THREE from 'three';
import { U } from './materials';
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
/** Date and feather palms: stout trunk, dense arching fronds that droop at the tips. */
function feather(n: number, seg: number) {
  const parts: G[] = [tint(at(new THREE.CylinderGeometry(.085, .11, .84, seg), 0, .42, 0), 0x7d6a52), tint(at(new THREE.SphereGeometry(.15, seg, 3).scale(1, .22, 1), 0, .85, 0), 0x8a6b3c)];
  for (let i = 0; i < n; i++) { const a = i * 2.399, up = .16 - .2 * (i / n), c = Math.cos(a), s = Math.sin(a), w = .1, px = -s * w, pz = c * w, y0 = .87, y1 = y0 + up * .85, y2 = y0 + up * .4 - .1, m = .55, A = [0, y0, 0], B = [c * m + px, y1, s * m + pz], C = [c * m - px, y1, s * m - pz], D = [c * 1.05, y2, s * 1.05], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...B, ...C, ...B, ...D, ...C, ...A, ...C, ...B, ...B, ...C, ...D], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(12).fill([c * .4, .9, s * .4]).flat(), 3)); parts.push(tint(g, i % 4 === 3 ? 0x8f8a55 : 0x86a35c)); }
  return M(parts);
}
const cone = (n: number, seg: number) => M([tint(at(new THREE.CylinderGeometry(.03, .07, .3, 5), 0, .15, 0), 0x5b4a3a), ...Array.from({ length: n }, (_, i) => { const f = i / n, g = new THREE.ConeGeometry(1 - f * .82, .95 / n + .16, seg, 1, false), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const q = 1 + .13 * Math.sin(k * 5.3 + i * 2.1); p.setX(k, p.getX(k) * q); p.setZ(k, p.getZ(k) * q); } return tint(at(g, 0, .16 + f * .84 + (.95 / n) * .35, 0, 0, i * .7), i % 2 ? 0xa5bb8c : 0xb6c99b, .05); })]);
const limb = (x: number, y: number, z: number, y0 = .36, r = .03) => { const d = new THREE.Vector3(x, y - y0, z), l = d.length(), g = new THREE.CylinderGeometry(r * .55, r, l, 4); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return tint(at(g, x / 2, y0 + (y - y0) / 2, z / 2), 0x66564a); };
const umbrella = (hi: boolean) => { const b: [number, number, number, number][] = hi ? [[0, .87, 0, .62], [.5, .82, .16, .46], [-.46, .84, .22, .48], [.05, .8, -.52, .46]] : [[0, .85, 0, .95]]; return M([tint(at(new THREE.CylinderGeometry(.035, .06, .74, 5), 0, .37, 0), 0x6d5140), ...(hi ? b.slice(1).map(q => limb(q[0], q[1] - .04, q[2], .55)) : []), ...b.map(([x, y, z, r], i) => tint(blob(hi ? 1 : 0, r, .11, x, y, z, i + 4), 0xaebf90, .06))]); };
const column = (hi: boolean) => M([tint(at(new THREE.CylinderGeometry(.05, .07, .3, 5), 0, .15, 0), 0x6a5a4a), tint(blob(hi ? 2 : 0, .92, .42, 0, .57, 0, 6), 0xb3c795, .06), ...(hi ? [tint(blob(1, .6, .22, .2, .36, .12, 7), 0xa6bb88, .06), tint(blob(1, .5, .2, -.14, .8, -.06, 8), 0xbed1a0, .06)] : [])]);
/** Jacaranda, sycamore, eucalyptus: visible branches holding separate clumps. */
const open = (hi: boolean) => { const b: [number, number, number, number, number][] = hi ? [[.02, .86, 0, .5, .15], [.55, .72, .2, .42, .14], [-.5, .74, .3, .42, .14], [-.22, .68, -.55, .44, .14], [.36, .64, -.44, .38, .12]] : [[0, .78, 0, .9, .22]]; return M([tint(at(new THREE.CylinderGeometry(.045, .075, .42, 6), 0, .21, 0), 0x8b7f70), ...(hi ? b.map(q => limb(q[0] * .85, q[1] - .03, q[2] * .85, .34, .035)) : [tint(at(new THREE.CylinderGeometry(.03, .045, .35, 3), 0, .55, 0), 0x8b7f70)]), ...b.map(([x, y, z, r, v], i) => tint(blob(hi ? 1 : 0, r, v, x, y, z, i + 9), i % 2 ? 0xb9cb98 : 0xaabf88, .07))]); };
/** Indexed by shape (bits 1-3 of the tree kind): [close, far]. */
export const TREES = [[broadHi(), broadLo()], [palm(17, 7), palm(6, 3)], [feather(34, 8), feather(9, 4)], [cone(7, 9), cone(3, 5)], [umbrella(true), umbrella(false)], [column(true), column(false)], [open(true), open(false)]];
/** Foliage colours (bits 4-6): green, dark, grey-green, jacaranda, purple leaf, pink bloom, olive. */
export const LEAF = [[0x9db37a, 0x8aa870, 0xb0bd80, 0x93a97f], [0x6f8a5e, 0x64805a, 0x7a9166], [0x9fae98, 0xa9b69f, 0x93a592], [0xa58fc0, 0x9c8fb0, 0x97a583], [0x7d4a55, 0x8a5560], [0xc78fa0, 0xa7b083, 0xbf8496], [0x97a068, 0x8b9660]].map(l => l.map(h => new THREE.Color(h).multiplyScalar(1.1)));
export const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Crowns lean and sway with the wind; trunks stay put. */
treeMat.onBeforeCompile = s => { Object.assign(s.uniforms, { uTime: U.uTime, uWindV: U.uWindV }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uWindV;').replace('#include <project_vertex>', `#ifdef USE_INSTANCING
{ float w=length(uWindV), k=smoothstep(.3,1.,position.y), ph=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; vec2 d=(uWindV/(w+.01))*k*k*min(w,16.)*(.012+.014*sin(uTime*(1.1+w*.05)+ph)+.006*sin(uTime*2.7+ph*3.+position.x*4.)); transformed.xz+=(inverse(mat3(instanceMatrix))*vec3(d.x,0.,d.y)).xz; }
#endif
#include <project_vertex>`); };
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
  M([cyl(.03, .03, 1.05, 0, 0, 0, 0x6f777a, 6), box(.13, .3, .18, 0, 1.2, 0, 0x41505a), cyl(.09, .09, .1, 0, 1.33, 0, 0x41505a, 8), box(.02, .1, .1, .07, 1.25, 0, 0xb9c6c8)]),
];
