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
// ---- foliage: small cards that show leaves or a palm frond, cut out by a texture drawn here in code.
/** 512 x 256: left half a spray of leaves, right half one frond; a solid block in the corner serves bark and other plain parts. */
function leafTexture() {
  const W = 512, H = 256, d = new Uint8Array(W * H * 4); let s = 77; const rnd = () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const px = (x: number, y: number, v: number) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255; };
  for (let i = 0; i < W * H; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 165; }
  const leaf = (x: number, y: number, a: number, l: number, w: number, v: number, x1: number) => { const c = Math.cos(a), q = Math.sin(a); for (let t = -l; t <= l; t += .5) { const b = w * Math.sqrt(Math.max(0, 1 - (t / l) ** 2)); for (let k = -b; k <= b; k += .5) { const X = x + c * t - q * k, Y = y + q * t + c * k; if (X >= x1 && X < x1 + 254) px(X, Y, Math.max(70, Math.min(255, v + (Math.abs(k) < .6 ? 22 : 0) - (k > 0 ? 16 : 0)))); } } };
  for (let i = 0; i < 780; i++) { const a = rnd() * 6.28, R = Math.sqrt(rnd()) * (78 + 12 * Math.sin(a * 5 + 1)), x = 130 + Math.cos(a) * R, y = 130 + Math.sin(a) * R; if (x < 30 && y < 30) continue; leaf(x, y, a + (rnd() - .5) * 2.2, 5 + rnd() * 5, 2 + rnd() * 1.7, 150 + rnd() * 90, 2); }
  for (let i = 0; i < 62; i++) { const t = i / 61, x = 262 + t * 226, L = 22 + 92 * Math.pow(Math.sin(Math.min(1, t * 1.04 + .1) * 3.0), .7); for (const q of [-1, 1]) for (let k = 0; k < L; k += .4) { const w = 2.4 * (1 - k / L) + .7; for (let m = -w; m < w; m += .5) px(x + k * .55 + m, 128 + q * (k * .98 + 1), 150 + 70 * (1 - k / L) + 24 * ((i * 7 + (q > 0 ? 3 : 0)) % 5) / 5); } } for (let x = 258; x < 504; x++) for (let y = -2; y <= 2; y++) px(x, 128 + y, 205);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) px(x, y, 255);
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const PLAIN = [.02, .04]; const plain = (g: G) => { const n = g.attributes.position.count, u = new Float32Array(n * 2); for (let i = 0; i < n; i++) { u[i * 2] = PLAIN[0]; u[i * 2 + 1] = PLAIN[1]; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; };
/** Leaf sprays scattered over crown clumps [x, y, z, radius, half height]. Unit trees are taller than wide, so cards are squeezed vertically to stay square on the real tree. */
function sprays(clumps: number[][], per: number, size: number, aspect: number, seed = 1): G {
  const P: number[] = [], N: number[] = [], C: number[] = [], T: number[] = []; let s = seed * 7919 + 13; const rnd = () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296, v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), o = new THREE.Vector3();
  for (const [cx, cy, cz, rx, ry] of clumps) for (let i = 0, n = Math.round(per * rx * rx * 2.2) + 5; i < n; i++) {
    const y = 1 - 1.72 * (i + .5) / n, th = i * 2.39996 + rnd(), q = Math.sqrt(1 - y * y), k = .64 + .28 * rnd(); v.set(Math.cos(th) * q, y, Math.sin(th) * q); o.set(cx + v.x * rx * k, cy + v.y * ry * k, cz + v.z * rx * k);
    a.set(rnd() - .5, (rnd() - .5) * .8, rnd() - .5).cross(v).normalize(); b.copy(v).multiplyScalar(.75).add(new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5)).cross(a).normalize(); const z = size * (.75 + .5 * rnd()), sh = (.52 + .48 * Math.max(0, Math.min(1, (v.y * k + 1) / 1.7))) * (.82 + .3 * rnd()) * (.72 + .28 * k);
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([m, w]) => [o.x + (a.x * m + b.x * w) * z, o.y + (a.y * m + b.y * w) * z / aspect, o.z + (a.z * m + b.z * w) * z]), t = [[.058, .115], [.45, .115], [.45, .90], [.058, .90]], nn = [v.x * .9, v.y * .75 + .45, v.z * .9], l = Math.hypot(...nn); for (const j of [0, 1, 2, 0, 2, 3]) { P.push(...c[j]); T.push(...t[j]); N.push(nn[0] / l, nn[1] / l, nn[2] / l); C.push(sh, sh, sh); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); return g;
}
/** Palm crown: curved fronds, three segments each. `rows` = [count, upward angle, droop, length, shade]. */
function fronds(rows: number[][], y0: number, aspect: number, width: number): G {
  const P: number[] = [], N: number[] = [], C: number[] = [], T: number[] = []; let id = 0;
  for (const [n, up, droop, len, sh] of rows) for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + id++ * .61, c = Math.cos(a), s = Math.sin(a), L = len * (.88 + .24 * ((id * 37) % 11) / 11), tw = .35 * Math.sin(id * 4.1); let pr: number[][] | null = null;
    for (let k = 0; k <= 3; k++) { const t = k / 3, x = L * (Math.sin(Math.min(1.5, t * 1.1)) / Math.sin(1.1)) * Math.cos(up * (1 - t)), y = y0 + (L * t * Math.sin(up) - droop * t * t) / aspect, w = width; const e = [[-1], [1]].map(([m]) => [c * x - s * w * m, y + (Math.abs(w) * .30 * -1 + tw * w * m) / aspect, s * x + c * w * m]), u = .505 + .485 * t; if (pr) { const q = [[pr[0], u - .1617, .02], [pr[1], u - .1617, .98], [e[1], u, .98], [e[0], u, .02]] as [number[], number, number][]; for (const j of [0, 1, 2, 0, 2, 3]) { P.push(...q[j][0]); T.push(q[j][1], q[j][2]); const nl = Math.hypot(.45, .85); N.push(c * .45 / nl, .85 / nl, s * .45 / nl); const v = sh * (.8 + .25 * t); C.push(v, v, v * (sh < .62 ? .88 : 1)); } } pr = e; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); return g;
}
const cone = (n: number, seg: number) => M([tint(at(new THREE.CylinderGeometry(.03, .07, .3, 5), 0, .15, 0), 0x5b4a3a), ...Array.from({ length: n }, (_, i) => { const f = i / n, g = new THREE.ConeGeometry(1 - f * .82, .95 / n + .16, seg, 1, false), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const q = 1 + .13 * Math.sin(k * 5.3 + i * 2.1); p.setX(k, p.getX(k) * q); p.setZ(k, p.getZ(k) * q); } return tint(at(g, 0, .16 + f * .84 + (.95 / n) * .35, 0, 0, i * .7), i % 2 ? 0xa5bb8c : 0xb6c99b, .05); })]);
const limb = (x: number, y: number, z: number, y0 = .36, r = .03) => { const d = new THREE.Vector3(x, y - y0, z), l = d.length(), g = new THREE.CylinderGeometry(r * .55, r, l, 4); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return tint(at(g, x / 2, y0 + (y - y0) / 2, z / 2), 0x66564a); };
/** Dark, shrunken clumps behind the leaves, so crowns are not see-through. */
const cores = (clumps: number[][], k = .74) => clumps.map(([x, y, z, rx, ry], i) => plain(tint(blob(1, rx * k, ry * k, x, y, z, i + 2), 0x7d8a64, .05)));
const F = (solid: G[], leaves: G) => M([...solid.map(g => plain(g)), leaves]);
const BROAD = [[0, .72, 0, .78, .25], [.40, .60, .20, .55, .20], [-.38, .62, -.22, .52, .20], [.05, .58, -.46, .46, .17], [-.12, .56, .48, .46, .17]], UMB = [[0, .87, 0, .62, .11], [.5, .82, .16, .46, .10], [-.46, .84, .22, .48, .10], [.05, .8, -.52, .46, .10]], COL = [[0, .50, 0, .88, .34], [.18, .34, .12, .62, .22], [-.12, .78, -.06, .55, .20]], OPEN = [[.02, .86, 0, .5, .13], [.55, .72, .2, .42, .12], [-.5, .74, .3, .42, .12], [-.22, .68, -.55, .44, .12], [.36, .64, -.44, .38, .10], [.1, .66, .55, .34, .09]];
const trunkOf = (r0: number, r1: number, h: number, hex: number, seg = 7) => tint(at(new THREE.CylinderGeometry(r0, r1, h, seg), 0, h / 2, 0), hex);
const near = () => [
  F([trunkOf(.035, .06, .52, 0x6a5847), limb(.36, .55, .18, .3), limb(-.34, .57, -.2, .32), ...cores(BROAD)], sprays(BROAD, 92, .245, 2.3, 1)),
  F([trunkOf(.05, .10, .95, 0x8f7f6b), ...[0].map(() => tint(at(new THREE.CylinderGeometry(.16, .07, .07, 8), 0, .915, 0), 0x86704c))], fronds([[9, .95, .25, .92, .92], [11, .42, .42, 1.0, .85], [11, -.05, .55, .95, .72], [9, -.55, .5, .72, .5]], .945, 7.5, .27)),
  F([trunkOf(.085, .11, .84, 0x7d6a52, 9), tint(at(new THREE.SphereGeometry(.17, 9, 4).scale(1, .2, 1), 0, .85, 0), 0x8a6b3c)], fronds([[9, 1.1, .42, 1.0, .95], [13, .62, .72, 1.12, .9], [14, .18, .85, 1.1, .8], [12, -.25, .8, .95, .64]], .87, 3.2, .24)),
  F([trunkOf(.03, .07, .3, 0x5b4a3a, 6), ...Array.from({ length: 6 }, (_, i) => { const f = i / 6; return plain(tint(at(new THREE.ConeGeometry((1 - f * .84) * .72, .30, 8), 0, .2 + f * .74, 0, 0, i), 0x73806a, .05)); })], sprays(Array.from({ length: 7 }, (_, i) => { const f = i / 7; return [0, .2 + f * .76, 0, 1 - f * .86, .085]; }), 62, .23, 3.2, 4)),
  F([trunkOf(.035, .06, .74, 0x6d5140), ...UMB.slice(1).map(q => limb(q[0], q[1] - .04, q[2], .55)), ...cores(UMB, .8)], sprays(UMB, 110, .175, 2.2, 5)),
  F([trunkOf(.05, .07, .3, 0x6a5a4a), ...cores(COL)], sprays(COL, 96, .21, 3.0, 6)),
  F([trunkOf(.045, .075, .42, 0x9a8d7d), ...OPEN.map(q => limb(q[0] * .85, q[1] - .03, q[2] * .85, .34, .035)), ...cores(OPEN, .55)], sprays(OPEN, 130, .185, 2.4, 7)),
];
/** Indexed by shape (bits 1-3 of the tree kind): [close, far]. */
/** The same trees for the middle distance: a few large sprays over a plain core. */
const away = () => { const t = (h: number, r = .06) => trunkOf(r * .6, r, h, 0x6a5847, 3), low = (c: number[][], z: number, asp: number, s: number) => F([t(.5), plain(tint(blob(0, .74, (c[0][4] + .06), 0, c[0][1] - .04, 0, 1), 0x7d8a64, .05))], sprays(c, 9, z, asp, s)); return [low(BROAD, .40, 2.3, 1), F([trunkOf(.05, .1, .95, 0x8f7f6b, 4)], fronds([[6, .7, .3, .95, .9], [7, .05, .5, .95, .74]], .945, 7.5, .34)), F([trunkOf(.085, .11, .84, 0x7d6a52, 4)], fronds([[6, .95, .5, 1.05, .93], [8, .25, .8, 1.1, .78]], .87, 3.2, .34)), plain(cone(5, 7)), low(UMB, .30, 2.2, 5), low(COL, .38, 3, 6), low(OPEN, .32, 2.4, 7)]; };
const NEAR = near(), AWAY = away(); export const TREES = NEAR.map((g, i) => [g, AWAY[i]]);
/** Foliage colours (bits 4-6): green, dark, grey-green, jacaranda, purple leaf, pink bloom, olive. */
export const LEAF = [[0x9db37a, 0x8aa870, 0xb0bd80, 0x93a97f], [0x6f8a5e, 0x64805a, 0x7a9166], [0x9fae98, 0xa9b69f, 0x93a592], [0xa58fc0, 0x9c8fb0, 0x97a583], [0x7d4a55, 0x8a5560], [0xc78fa0, 0xa7b083, 0xbf8496], [0x97a068, 0x8b9660]].map(l => l.map(h => { const c = new THREE.Color(h), g = c.r * .35 + c.g * .5 + c.b * .15; return c.lerp(new THREE.Color(g, g, g), .30).multiplyScalar(.80); }));
export const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTexture(), alphaTest: .42, side: THREE.DoubleSide });
/** Crowns lean and sway with the wind; trunks stay put. */
treeMat.onBeforeCompile = s => { Object.assign(s.uniforms, { uTime: U.uTime, uWindV: U.uWindV }); s.fragmentShader = s.fragmentShader.replace('float faceDirection', 'float faceDirectionUnused').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uWindV;').replace('#include <project_vertex>', `#ifdef USE_INSTANCING
{ float w=length(uWindV), k=smoothstep(.3,1.,position.y), ph=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; vec2 d=(uWindV/(w+.01))*k*k*min(w,16.)*(.012+.014*sin(uTime*(1.1+w*.05)+ph)+.006*sin(uTime*2.7+ph*3.+position.x*4.)); transformed.xz+=(inverse(mat3(instanceMatrix))*vec3(d.x,0.,d.y)).xz; }
#endif
#include <project_vertex>`); };
export const propMat = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Traffic signals. Lamp colours above 5 mark the lenses; `sig` holds the timing of the junction, so a light shows what the simulated cars obey. */
export const sigMat = new THREE.MeshLambertMaterial({ vertexColors: true });
sigMat.onBeforeCompile = s => { s.uniforms.uSig = U.uSig; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 sig; uniform float uSig; varying vec3 vLens;').replace('#include <color_vertex>', `#include <color_vertex>
vLens=vec3(0.); if(max(max(color.r,color.g),color.b)>5.){ float Y=3.2, R=1.8, q=mod(uSig+sig.z,max(1.,sig.x+sig.y+2.*(Y+R))), t=sig.w>.5?q-sig.x-Y-R:q, g=sig.w>.5?sig.y:sig.x; int st=(t<0.||t>=g+Y)?0:t<g?1:2; bool on=sig.x>.5&&(color.r>5.&&color.g<1.?st==0:color.r>5.?st==2:st==1); vec3 c=color.r>5.&&color.g<1.?vec3(1.,.05,.03):color.r>5.?vec3(1.,.55,.05):vec3(.05,1.,.45); vLens=on?c*c*1.25:vec3(0.); vColor.rgb=c*.10; }`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vLens;'); };
const lens = (x: number, y: number) => [-1, 1].flatMap(f => [0, 1, 2].map(i => { const g = tint(at(new THREE.CircleGeometry(.115, 12), x, y + .3 - i * .3, f * .158, 0, f < 0 ? Math.PI : 0), 0xffffff), c = g.attributes.color as THREE.BufferAttribute, v = [[9, 0, 0], [9, 9, 0], [0, 9, 0]][i]; for (let k = 0; k < c.count; k++) c.setXYZ(k, v[0], v[1], v[2]); return g; }));
export const lampMat = new THREE.MeshBasicMaterial({ color: 0xffdca0 });

const POLE = 0x3d4a4c, STEEL = 0x8c9396;
/** Local +x faces the road. Index = furniture kind in the tile file. */
/** Block letters on a 3 x 5 grid, facing +z. */
const GLYPH: Record<string, string> = { S: '111100111001111', T: '111010010010010', O: '111101101101111', P: '111101111100100' };
const word = (t: string, y: number, h: number, z: number) => { const c = h / 5, w = c * 3, gap = c * 1.1, all = t.length * w + (t.length - 1) * gap, o: G[] = []; [...t].forEach((l, i) => { for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (GLYPH[l][r * 3 + k] === '1') o.push(tint(at(new THREE.PlaneGeometry(c * 1.02, c * 1.02), -all / 2 + i * (w + gap) + (k + .5) * c, y + h / 2 - (r + .5) * c, z), 0xf4f4f0)); }); return o; };
export const FURNITURE: G[] = [
  M([cyl(.06, .1, 7.2, 0, 0, 0, POLE), box(2, .08, .08, 1, 7.2, 0, POLE), box(.6, .12, .25, 2, 7.15, 0, 0xd8d3c4)]),                             // street lamp
  M([cyl(.08, .12, 5.6, 0, 0, 0, POLE), box(4.6, .1, .1, 2.3, 5.5, 0, POLE), box(.34, .98, .3, 4.4, 5.2, 0, 0x191b1c), box(.34, .98, .3, .22, 3.1, 0, 0x191b1c), ...lens(4.4, 5.2), ...lens(.22, 3.1)]),
  M([cyl(.03, .03, 2.2, 0, 0, 0, STEEL), tint(at(new THREE.CylinderGeometry(.4, .4, .024, 8), 0, 2.25, 0, Math.PI / 2, Math.PI / 8, 0), 0xf2f2ee), tint(at(new THREE.CylinderGeometry(.37, .37, .034, 8), 0, 2.25, 0, Math.PI / 2, Math.PI / 8, 0), 0xb3161b), ...word('STOP', 2.25, .24, .019), tint(at(new THREE.CylinderGeometry(.395, .395, .01, 8), 0, 2.25, -.018, Math.PI / 2, Math.PI / 8, 0), 0x8d9396)]),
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
