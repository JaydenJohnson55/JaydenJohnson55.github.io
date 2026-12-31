/** Original low-poly vehicles, people and bicycles, merged for instancing. Models face -z (north at yaw 0), origin on the ground. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from '../world/materials';

type G = THREE.BufferGeometry;
/** `tag`: x = which instance colour tints this vertex (0 none), y = lamp kind (1 head, 2 tail), z = limb swing sign, w = pivot height. */
function part(g: G, hex: number, tag = [0, 0, 0, 0]): G { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.computeVertexNormals(); const n = g.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3), t = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a.set([c.r, c.g, c.b], i * 3); t.set(tag, i * 4); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('tag', new THREE.BufferAttribute(t, 4)); return g; }
const put = (g: G, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, tag?: number[], rx = 0) => part(put(new THREE.BoxGeometry(w, h, d), x, y, z, rx), hex, tag);
const rod = (a: number[], b: number[], r0: number, r1: number, hex: number, tag?: number[], seg = 6) => { const A = new THREE.Vector3(...a as [number, number, number]), B = new THREE.Vector3(...b as [number, number, number]), g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return part(g, hex, tag); };
/** Skin through cross-sections along z. Each ring lists points for the right half from bottom to top; the left half mirrors it. */
function loft(rings: { z: number; p: number[][] }[], hex: number, tag?: number[]) {
  const v: number[] = [], full = rings.map(r => [...r.p.map(q => [q[0], q[1], r.z]), ...r.p.slice().reverse().map(q => [-q[0], q[1], r.z])]), tri = (a: number[], b: number[], c: number[]) => v.push(...a, ...b, ...c);
  for (let i = 0; i + 1 < full.length; i++) { const A = full[i], B = full[i + 1], n = A.length; for (let k = 0; k < n; k++) { const m = (k + 1) % n; tri(A[k], A[m], B[m]); tri(A[k], B[m], B[k]); } }
  const F = full[0], L = full[full.length - 1]; for (let k = 1; k + 1 < F.length; k++) { tri(F[0], F[k + 1], F[k]); tri(L[0], L[k], L[k + 1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return part(g, hex, tag);
}
const PAINT = [1, 0, 0, 0], GLASS = 0x1b242b, TYRE = 0x17181a, TRIM = 0x24272a;
const wheels = (r: number, x: number, zs: number[], w = .22) => zs.flatMap(z => [-1, 1].flatMap(s => [part(put(new THREE.CylinderGeometry(r * 1.17, r * 1.17, .06, 14), s * (x - .035), r * 1.02, z, 0, 0, Math.PI / 2), 0x101113), part(put(new THREE.CylinderGeometry(r, r, w, 14), s * (x - w / 2 + .03), r, z, 0, 0, Math.PI / 2), TYRE), part(put(new THREE.CylinderGeometry(r * .62, r * .62, .02, 8), s * (x + .035), r, z, 0, 0, Math.PI / 2), 0x9a9fa3)]));

interface Shape { w: number; body: [number, number, number][]; roof: { z0: number; z1: number; t0: number; t1: number; base: number; top: number; wt: number }; r: number; axles: [number, number]; head: number; tail: number; nose: number; back: number; pillars: number[] }
function car(s: Shape) {
  const hw = s.w / 2, gs: G[] = [loft(s.body.map(([z, y, k]) => ({ z, p: [[hw * k * .9, .2], [hw * k * .98, .34], [hw * k, .34 + (y - .34) * .55], [hw * k * .94, y - .03], [hw * k * .8, y]] })), 0xffffff, PAINT)];
  const { z0, z1, t0, t1, base, top, wt } = s.roof, W = wt / 2, B = hw * .9;
  // glasshouse, then a painted roof skin and pillars laid just outside it
  gs.push(loft([{ z: z0, p: [[B, base - .06], [B * .98, base]] }, { z: t0, p: [[B, base - .06], [W, top - .04]] }, { z: t1, p: [[B, base - .06], [W, top - .04]] }, { z: z1, p: [[B, base - .06], [B * .98, base]] }], GLASS));
  gs.push(loft([{ z: t0 - .06, p: [[W + .02, top - .06], [W * .9, top - .02]] }, { z: t0 + .25, p: [[W + .03, top - .06], [W * .86, top + .02]] }, { z: t1 - .25, p: [[W + .03, top - .06], [W * .86, top + .02]] }, { z: t1 + .06, p: [[W + .02, top - .06], [W * .9, top - .02]] }], 0xffffff, PAINT));
  for (const m of [-1, 1]) { const P = (z: number, zt: number, r = .04) => gs.push(rod([m * (B + .005), base - .03, z], [m * (W + .015), top - .04, zt], r, r * .9, 0xffffff, PAINT, 4)); P(z0 + .04, t0, .035); P(z1 - .04, t1, .06); for (const p of s.pillars) P(p, p, .045); }
  const f = s.body[0], b = s.body[s.body.length - 1], hy = s.head, ty = s.tail;
  for (const m of [-1, 1]) gs.push(box(.4, .13, .1, m * (hw * f[2] - .26), hy, s.nose - .005, 0xe9eef0, [0, 1, 0, 0]), box(.34, .15, .1, m * (hw * b[2] - .24), ty, s.back + .005, 0x8c1414, [0, 2, 0, 0]), box(.16, .12, .2, m * (hw + .07), base + .06, z0 + .42, 0xffffff, PAINT));
  gs.push(box(s.w * .5, .16, .06, 0, hy - .12, s.nose - .012, TRIM), box(s.w * .86, .14, .1, 0, .31, s.nose + .01, TRIM), box(s.w * .84, .16, .1, 0, .33, s.back - .01, TRIM), box(.42, .13, .03, 0, ty - .14, s.back + .045, 0xe8e6da));
  gs.push(...wheels(s.r, hw, s.axles)); return mergeGeometries(gs)!;
}
export const sedan = () => car({ w: 1.84, r: .33, axles: [-1.4, 1.36], head: .62, tail: .8, nose: -2.33, back: 2.33, pillars: [.22], body: [[-2.33, .62, .82], [-2.18, .74, .92], [-1.5, .84, .99], [-.85, .93, 1], [1.5, .98, 1], [2.1, .97, .95], [2.33, .86, .87]], roof: { z0: -1.02, z1: 1.8, t0: -.2, t1: 1.02, base: .93, top: 1.45, wt: 1.24 } });
export const suv = () => car({ w: 1.94, r: .38, axles: [-1.46, 1.46], head: .84, tail: 1.02, nose: -2.4, back: 2.42, pillars: [.2, 1.25], body: [[-2.4, .82, .86], [-2.24, .98, .94], [-1.5, 1.06, 1], [-.9, 1.12, 1], [1.8, 1.14, 1], [2.3, 1.12, .96], [2.42, 1, .92]], roof: { z0: -1.12, z1: 2.32, t0: -.42, t1: 1.98, base: 1.1, top: 1.72, wt: 1.42 } });
export function van() {
  const w = 2.04, h = w / 2, s = (z: number, y: number, k: number, kt = k) => ({ z, p: [[h * k * .94, .26], [h * k, .45], [h * k, 1.15], [h * kt * .95, y - .1], [h * kt * .84, y]] }), gs: G[] = [loft([s(-2.88, .95, .86), s(-2.7, 1.14, .95), s(-2.1, 1.28, 1), s(-1.3, 2.3, 1, .9), s(-1, 2.42, 1, .92), s(2.8, 2.44, 1, .93), s(2.9, 2.36, .97, .9)], 0xffffff, PAINT)];
  gs.push(box(1.62, .98, .03, 0, 1.79, -1.735, GLASS, undefined, .665)); for (const m of [-1, 1]) gs.push(box(.03, .5, .95, m * (h * .985), 1.52, -1.0, GLASS, undefined), box(.36, .2, .08, m * .72, .82, -2.86, 0xe9eef0, [0, 1, 0, 0]), box(.12, .5, .08, m * .9, 1.15, 2.88, 0x8c1414, [0, 2, 0, 0]), box(.14, .28, .18, m * (h + .1), 1.38, -1.62, TRIM));
  gs.push(box(1.1, .2, .06, 0, .7, -2.89, TRIM), box(1.9, .18, .14, 0, .4, -2.84, TRIM), box(1.9, .18, .1, 0, .42, 2.92, TRIM), box(1.4, .5, .03, 0, 1.75, 2.895, GLASS), box(.02, 1.7, .03, 0, 1.4, 2.91, TRIM), ...wheels(.37, h, [-1.85, 1.75])); return mergeGeometries(gs)!;
}
export function bus() {
  const w = 2.5, h = w / 2, gs: G[] = [], r = (z: number, k: number) => ({ z, p: [[h * k, .32], [h * k, 2.75], [h * k * .93, 2.95], [h * k * .8, 3.02]] });
  gs.push(loft([r(-5.78, .94), r(-5.6, 1), r(5.6, 1), r(5.78, .95)], 0xffffff, PAINT), box(w * .84, .22, 8, 0, 3.08, 1, 0xd9dcdc));
  for (const m of [-1, 1]) { gs.push(box(.03, .95, 10.4, m * (h + .005), 2.05, .1, GLASS), box(.03, .2, 11, m * (h + .008), .95, 0, 0xe8ebec), box(.42, .18, .06, m * .9, .78, -5.79, 0xe9eef0, [0, 1, 0, 0]), box(.2, .36, .06, m * 1.05, 1.1, 5.79, 0x8c1414, [0, 2, 0, 0]), box(.12, .4, .2, m * (h + .16), 2.25, -5.75, TRIM)); for (let z = -4.6; z < 5; z += 1.55) gs.push(box(.035, .95, .08, m * (h + .008), 2.05, z, TRIM)); }
  gs.push(box(.035, 2.1, 1.15, h + .012, 1.45, -4.95, 0x2a3338), box(.035, 2.1, 1.15, h + .012, 1.45, .6, 0x2a3338), box(2.15, 1.35, .04, 0, 1.85, -5.79, GLASS), box(1.7, .26, .05, 0, 2.7, -5.8, 0xffb648, [0, 1, 0, 0]), box(2, .5, .04, 0, 2.2, 5.79, GLASS), box(2.3, .2, .12, 0, .45, -5.78, TRIM), box(2.3, .2, .12, 0, .45, 5.78, TRIM), ...wheels(.48, h, [-3.05, 3.15], .28)); return mergeGeometries(gs)!;
}
/** Tag x for people: 1 skin, 2 shirt, 3 trousers, 4 hair. Limb verts carry a swing sign and pivot height. */
export function person() {
  const gs: G[] = [], S = [2, 0, 0, 0], K = [1, 0, 0, 0];
  gs.push(loft([{ z: -.1, p: [[.1, .9], [.13, 1.05], [.16, 1.32], [.13, 1.43]] }, { z: -.02, p: [[.155, .88], [.15, 1.05], [.205, 1.34], [.15, 1.46]] }, { z: .1, p: [[.12, .9], [.13, 1.05], [.17, 1.32], [.12, 1.44]] }], 0xffffff, S), box(.3, .12, .2, 0, .9, 0, 0xffffff, [3, 0, 0, 0]));
  gs.push(rod([0, 1.42, 0], [0, 1.53, -.01], .05, .048, 0xffffff, K)); const hd = new THREE.IcosahedronGeometry(.105, 1); hd.scale(.88, 1.14, 1); gs.push(part(put(hd, 0, 1.62, -.012), 0xffffff, K)); const hr = new THREE.IcosahedronGeometry(.115, 1); hr.scale(.92, 1.02, 1.02); gs.push(part(put(hr, 0, 1.665, .022), 0xffffff, [4, 0, 0, 0]));
  for (const m of [-1, 1]) { const L = [3, 0, m, .9], A = [0, 0, -m * .8, 1.4], sk = [1, A[1], A[2], A[3]]; gs.push(rod([m * .08, .92, 0], [m * .085, .48, 0], .082, .058, 0xffffff, L), rod([m * .085, .49, 0], [m * .085, .07, .01], .056, .04, 0xffffff, L), box(.085, .07, .25, m * .085, .035, -.045, 0x2b2a2c, [0, 0, m, .9])); gs.push(rod([m * .2, 1.4, 0], [m * .235, 1.14, .02], .05, .043, 0xffffff, [2, 0, A[2], A[3]]), rod([m * .235, 1.15, .02], [m * .24, .86, -.05], .036, .03, 0xffffff, sk, 5)); }
  // Umbrella, tag 5: folded away to a point unless it rains.
  const um = new THREE.ConeGeometry(.52, .2, 10, 1, true); gs.push(part(put(um, .1, 2.02, -.06), 0xffffff, [5, 0, 0, 0]), rod([.12, 1.05, -.1], [.1, 2.1, -.06], .011, .011, 0xffffff, [5, 0, 0, 0], 4));
  return mergeGeometries(gs)!;
}
/** Bicycle and rider; tag x as for people plus 5 for the frame colour (shares the shirt colour). */
export function cyclist() {
  const gs: G[] = []; for (const z of [-.53, .52]) gs.push(part(put(new THREE.TorusGeometry(.325, .022, 4, 14), 0, .345, z, 0, Math.PI / 2), TYRE), part(put(new THREE.CylinderGeometry(.05, .05, .06, 6), 0, .345, z, 0, 0, Math.PI / 2), 0x9a9fa3));
  const F = 0x3c5f78; for (const [a, b, r] of [[[0, .29, .1], [0, .86, .26], .018], [[0, .29, .1], [0, .72, -.4], .02], [[0, .78, .24], [0, .84, -.38], .018], [[0, .34, .52], [0, .29, .1], .012], [[0, .34, .52], [0, .76, .24], .011], [[0, .345, -.53], [0, 1, -.36], .016]] as [number[], number[], number][]) gs.push(rod(a, b, r, r, F, undefined, 5));
  gs.push(box(.15, .05, .26, 0, .93, .27, TYRE), rod([-.29, 1.0, -.36], [.29, 1.0, -.36], .014, .014, TYRE, undefined, 5), box(.06, .06, .04, 0, .92, -.44, 0xe9eef0, [0, 1, 0, 0]), box(.05, .05, .04, 0, .8, .32, 0x8c1414, [0, 2, 0, 0]));
  gs.push(rod([0, .97, .24], [0, 1.4, -.04], .13, .16, 0xffffff, [2, 0, 0, 0], 7), rod([0, 1.4, -.04], [0, 1.54, -.1], .05, .05, 0xffffff, [1, 0, 0, 0])); const hd = new THREE.IcosahedronGeometry(.105, 1); gs.push(part(put(hd, 0, 1.6, -.13), 0xffffff, [1, 0, 0, 0])); const hm = new THREE.IcosahedronGeometry(.135, 1); hm.scale(.95, .72, 1.2); gs.push(part(put(hm, 0, 1.68, -.11), 0xe8e8e2));
  for (const m of [-1, 1]) { const T = [3, 0, m * .55, .95]; gs.push(rod([m * .17, 1.37, -.03], [m * .24, 1.16, -.18], .048, .04, 0xffffff, [2, 0, 0, 0]), rod([m * .24, 1.16, -.18], [m * .25, 1.01, -.35], .035, .03, 0xffffff, [1, 0, 0, 0], 5), rod([m * .1, .95, .22], [m * .11, .64, -.14], .08, .058, 0xffffff, T), rod([m * .11, .65, -.14], [m * .11, .27, .06], .052, .036, 0xffffff, [1, 0, m * .55, .95]), box(.08, .06, .24, m * .11, .24, .02, 0x2b2a2c, [0, 0, m * .55, .95])); }
  return mergeGeometries(gs)!;
}

/** Vehicle paint: instanceColor tints tagged vertices only. iFx.x = brake lights. */
export function vehicleMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .08, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.uNight = U.uNight; s.uniforms.uCold = U.uCold; s.uniforms.uBrolly = U.uBrolly; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tag; attribute vec3 iPaint; attribute float iBrake; varying vec2 vLamp;').replace('#include <color_vertex>', 'vColor = vec4(color, 1.); if (tag.x > .5) vColor.rgb *= iPaint; vLamp = vec2(tag.y, iBrake);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying vec2 vLamp;').replace('#include <emissivemap_fragment>', 'if (vLamp.x > 1.5) totalEmissiveRadiance += vec3(1., .04, .03) * (uNight * .9 + vLamp.y * (1.1 + uNight)); else if (vLamp.x > .5) totalEmissiveRadiance += vec3(1., .94, .8) * uNight * 3.;'); };
  return m;
}
/** People: four instance colours and a limb swing about each part's pivot. iAnim = (phase, amplitude). */
export function personMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.uNight = U.uNight; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCold, uBrolly; attribute vec4 tag; attribute vec3 iSkin, iShirt, iPants, iHair; attribute vec2 iAnim; varying float vLamp;').replace('#include <color_vertex>', 'float who = fract(dot(iShirt + iPants, vec3(37.1, 91.7, 53.3))); bool coat = who < uCold; vec3 top = coat ? mix(iShirt * .45, vec3(.035, .045, .07), .45) : iShirt; bool arm = tag.x > .5 && tag.x < 1.5 && tag.w > 1.3;\nvColor = vec4(color, 1.); vColor.rgb *= tag.x > 4.5 ? mix(vec3(.03), iShirt * .5, step(.6, who)) : coat && arm ? top : tag.x > 3.5 ? iHair : tag.x > 2.5 ? iPants : tag.x > 1.5 ? top : tag.x > .5 ? iSkin : vec3(1.); vLamp = tag.y;')
    .replace('#include <begin_vertex>', `vec3 transformed = position; if (who < uCold && (tag.x > 1.5 && tag.x < 2.5 || tag.x < 1.5 && tag.x > .5 && tag.w > 1.3)) transformed += normal * .016; if (tag.x > 4.5 && (uBrolly < .5 || fract(who * 7.3) > .7)) transformed = vec3(0., 1.2, 0.); if (abs(tag.z) > .01) { float q = sin(iAnim.x) * iAnim.y * tag.z * .52; if (tag.w < 1. && position.y < .48) { float k = -max(0., -cos(iAnim.x) * sign(tag.z)) * iAnim.y * .7, y = transformed.y - .48; transformed.yz = vec2(.48 + y * cos(k) - transformed.z * sin(k), y * sin(k) + transformed.z * cos(k)); }
      float y = transformed.y - tag.w; transformed.yz = vec2(tag.w + y * cos(q) - transformed.z * sin(q), y * sin(q) + transformed.z * cos(q)); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying float vLamp;').replace('#include <emissivemap_fragment>', 'if (vLamp > 1.5) totalEmissiveRadiance += vec3(1., .05, .03) * uNight * 2.; else if (vLamp > .5) totalEmissiveRadiance += vec3(1.) * uNight * 3.;'); };
  return m;
}
