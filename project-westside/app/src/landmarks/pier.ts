/** Santa Monica Pier: entrance arch, Pacific Park rides, Looff Hippodrome trim, Route 66 sign. */
import * as THREE from 'three';
import { Kit, bulbs, face, lit, plate, type V3 } from './kit';
import { tint } from '../world/props';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface Model { kit: Kit; tick?: (dt: number, t: number, night: number) => void }
const WHITE = 0xf1efe8, YEL = 0xf2b90f, RED = 0xc62f2b, BLUE = 0x1d5fa8, SEA = 0x2f8f95;
/** Pier axes: u runs seaward, v runs across the deck towards the south-east. */
const uv = (u: number, v: number): [number, number] => [(v - u) * Math.SQRT1_2, (u + v) * Math.SQRT1_2];
/** Mapped footpaths through the park. Nothing solid goes within a metre and a bit of these. */
const PATHS = [[-353, 782, -325, 755, -262, 759], [-255, 783, -228, 812, -235, 818, -235, 834, -236, 835, -219, 854, -215, 859, -308, 944, -334, 917, -365, 884, -336, 858, -255, 783], [-336, 858, -315, 881, -308, 882, -303, 888, -297, 896, -291, 895, -265, 876, -249, 860, -244, 843, -239, 836, -236, 835], [-303, 888, -326, 907, -334, 917]];
const pathDist = (x: number, z: number) => { let d = 1e9; for (const p of PATHS) for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], q = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x - p[i] - dx * q, z - p[i + 1] - dz * q)); } return d; };

export function arch(y: (x: number, z: number) => number): Model {
  // Posts sit clear of the ramp road and the footpath beside it, so the span is a little off the road centreline.
  const L = [-48, 575], R = [-38.9, 584.5], cx = (L[0] + R[0]) / 2, cz = (L[1] + R[1]) / 2, y0 = Math.min(y(L[0], L[1]), y(R[0], R[1])), k = new Kit(cx, y0, cz, face(.722, -.692)), hw = 6.58;
  for (const s of [-1, 1]) { k.cyl(.17, .2, 6.6, s * hw, -.3, 0, 0x2b5f9c, 10).cyl(.34, .4, .9, s * hw, -.3, 0, 0x8f8a80, 10).solid(s * hw, 0, .35); k.bar([s * hw, 4.2, 0], [s * (hw - 1.5), 5.6, 0], .07, 0x2b5f9c); }
  const top = (x: number) => 6.5 + 3.7 * Math.sqrt(Math.max(0, 1 - (x / 7.6) ** 2)) - .6, bot = (x: number) => 5.15 + .75 * (1 - (x / 6.9) ** 2);
  const sh = new THREE.Shape(); for (let i = 0; i <= 24; i++) { const x = -6.9 + 13.8 * i / 24; i ? sh.lineTo(x, top(x)) : sh.moveTo(x, top(x)); } for (let i = 24; i >= 0; i--) { const x = -6.9 + 13.8 * i / 24; sh.lineTo(x, bot(x)); }
  k.add(new THREE.ExtrudeGeometry(sh, { depth: .3, bevelEnabled: false }), 0x2467ae, 0, 0, -.15);
  for (const z of [-.17, .17]) for (let i = 0; i < 24; i++) { const a = -6.9 + 13.8 * i / 24, b = a + 13.8 / 24; k.bar([a, top(a), z], [b, top(b), z], .055, WHITE); k.bar([a, bot(a), z], [b, bot(b), z], .055, WHITE); }
  const draw = (c: CanvasRenderingContext2D, W: number, H: number) => {
    const u = W / 13.8, Y = (m: number) => H - (m - 5) * u; c.fillStyle = c.strokeStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const line = (s: string, size: number, span: number, yy: (x: number) => number) => { c.font = `800 ${size * u}px "Arial Narrow", Arial, sans-serif`; const n = s.length; for (let i = 0; i < n; i++) { const x = (-.5 + (i + .5) / n) * span, sl = (yy(x + .05) - yy(x - .05)) / .1; c.save(); c.translate(W / 2 + x * u, Y(yy(x))); c.rotate(-Math.atan(sl)); c.fillText(s[i], 0, 0); c.restore(); } };
line('SANTA MONICA', 1.08, 10.8, x => top(x) - .78); line('YACHT HARBOR', .62, 7.2, x => top(x) - 1.68); line('SPORT FISHING * BOATING', .46, 8.2, x => 6.78 + .16 * (1 - (x / 4.1) ** 2)); line('CAFES', .42, 2, () => 6.34);
  };
  k.panel(13.8, 5, 0, 7.5, .165, draw, 0, 140).panel(13.8, 5, 0, 7.5, -.165, draw, Math.PI, 140);
  return { kit: k };
}

export function wheel(deck: number): Model {
  const k = new Kit(-298.5, deck, 912.5), R = 11.5, H = 14.4;                          // wheel plane is north-south, axle east-west
  k.box(5, 2.2, 25.6, 0, 0, 0, 0xd8d2c2).box(5.3, .15, 26, 0, 2.2, 0, 0x8a6b4c).block(5, 25.6, 0, 0, 3.4);
  for (const s of [-1, 1]) { for (const e of [-1, 1]) k.bar([s * 2.3, 2.2, e * 6.4], [s * 1.75, H, 0], .24, WHITE, 6).bar([s * 2.1, 6.2, e * 4.2], [s * 2.1, 6.2, 0], .1, WHITE); k.box(.12, 1, 25, s * 2.5, 2.3, 0, BLUE); }
  k.add(new THREE.CylinderGeometry(.42, .42, 4, 10), RED, 0, H, 0, 0, 0, Math.PI / 2);
  const rot = new Kit(0, 0, 0), led: THREE.BufferGeometry[] = [], P = (i: number, r: number, x: number): V3 => [x, Math.cos(i * Math.PI / 10) * r, Math.sin(i * Math.PI / 10) * r];
  for (const x of [-1.15, 1.15]) {
    rot.ring(R, .11, x, 0, 0, WHITE, 40, 0, Math.PI / 2).ring(8.2, .08, x, 0, 0, WHITE, 40, 0, Math.PI / 2).ring(1.5, .16, x, 0, 0, YEL, 20, 0, Math.PI / 2);
    for (let i = 0; i < 20; i++) { rot.bar(P(i, 1.2, x), P(i, R, x), .055, WHITE, 3).bar(P(i, 8.2, x), P(i + 1, R, x), .04, WHITE, 3); const a = P(i, 1.5, x * 1.1), b = P(i, R, x * 1.1), l = new Kit(0, 0, 0); l.bar(a, b, .12, 0xffffff, 3).bar(P(i, R, x * 1.1), P(i + 1, R, x * 1.1), .16, 0xffffff, 3).bar(P(i, 8.2, x * 1.1), P(i + 1, 8.2, x * 1.1), .09, 0xffffff, 3).bar(P(i, 8.2, x * 1.1), P(i + 1, R, x * 1.1), .06, 0xffffff, 3); led.push(...l.parts); }
  }
  for (let i = 0; i < 20; i++) rot.bar(P(i, R, -1.15), P(i, R, 1.15), .07, WHITE).bar(P(i, 8.2, -1.15), P(i, 8.2, 1.15), .05, WHITE, 3);
  const spin = rot.finish(); spin.position.y = H; k.extra.push(spin);
  const lm = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, n: { value: 0 } }, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 p; uniform float t,n; vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.); } void main(){ float r=length(p.yz)/11.5, a=atan(p.z,p.y)/6.2832, k=floor(mod(t/7.,3.)); float h= k<1. ? r*.9-t*.25 : k<2. ? a*2.+t*.15 : floor(r*4.)*.25+t*.08; float b= k<1. ? 1. : .55+.45*sin(a*62.83+t*3.); gl_FragColor=vec4(mix(hue(h),vec3(1.),.12)*b*2.6*n,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const lm2 = new THREE.Mesh(mergeGeometries(led)!, lm); spin.add(lm2); led.forEach(g => g.dispose());
  const c = new Kit(0, 0, 0), T = 0xffffff; c.cyl(.95, .72, .85, 0, -2.05, 0, T, 10).cyl(.08, 1.12, .5, 0, -.35, 0, T, 10).cyl(.98, .98, .08, 0, -1.22, 0, 0xdddddd, 10); for (const s of [-1, 1]) c.bar([0, -1.2, s * .85], [0, -.3, s * .85], .04, 0xcccccc, 3); c.bar([0, 0, 0], [0, -2, 0], .05, 0xcccccc, 3); c.bar([-1.1, 0, 0], [1.1, 0, 0], .06, 0xcccccc, 3);
  const cars = new THREE.InstancedMesh(mergeGeometries(c.parts)!, lit, 20); cars.frustumCulled = false; cars.castShadow = true; for (let i = 0; i < 20; i++) cars.setColorAt(i, new THREE.Color(i % 2 ? YEL : RED)); k.extra.push(cars);
  const m = new THREE.Matrix4(); let ang = 0;
  const tick = (dt: number, t: number, night: number) => { ang += dt * .22; spin.rotation.x = ang; for (let i = 0; i < 20; i++) { const a = ang + i * Math.PI / 10; cars.setMatrixAt(i, m.makeTranslation(0, H + Math.cos(a) * R, Math.sin(a) * R)); } cars.instanceMatrix.needsUpdate = true; lm.uniforms.t.value = t % 420; lm.uniforms.n.value = night; lm2.visible = night > .2; };
  tick(0, 0, 0); return { kit: k, tick };
}

/** Track centreline as [u, v, height above deck]. Shape is approximate; the circuit, height and station follow the mapped footprint and lidar returns. */
const TRACK = [[856, 445.5, 3.2], [845, 445.5, 3], [834, 445, 3], [825, 443, 3.6], [812, 438.5, 7.4], [799, 436.5, 11.2], [787, 438.5, 14.8], [778, 441, 16.8], [769, 441.5, 16.6], [760, 436.5, 14], [757.5, 428, 11.6], [762.5, 419.5, 10], [772, 417, 9.6], [781, 421, 9.4], [784.5, 429.5, 8.6], [779.5, 437, 7.2], [770, 439, 6.2], [762.5, 433, 5.8], [762, 424, 6], [768.5, 415.5, 6.6], [781, 411.5, 7.4], [797, 409.5, 11.2], [813, 408, 11.8], [829, 406.5, 7.6], [845, 408, 9.3], [860, 411.5, 12.6], [873, 419, 13.4], [879, 430, 11], [878, 440, 7], [869, 445.5, 4]];
export function coaster(deck: number, others: number[][]): Model {
  const o = [-285, 885], k = new Kit(o[0], deck, o[1]), curve = new THREE.CatmullRomCurve3(TRACK.map(([u, v, h]) => { const [x, z] = uv(u, v); return new THREE.Vector3(x - o[0], h, z - o[1]); }), true, 'centripetal'), N = 300, len = curve.getLength();
  curve.arcLengthDivisions = 600; curve.updateArcLengths();
  const pts = curve.getSpacedPoints(N).slice(0, N), tan = pts.map((_, i) => pts[(i + 1) % N].clone().sub(pts[(i + N - 1) % N]).normalize()), side: THREE.Vector3[] = [], up: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) { const bend = new THREE.Vector3(); for (let j = -5; j <= 5; j++) bend.add(tan[(i + j + 1 + N) % N].clone().sub(tan[(i + j + N) % N])); bend.y = 0; const u = new THREE.Vector3(0, 1, 0).addScaledVector(bend, .9); const s = new THREE.Vector3().crossVectors(tan[i], u).normalize(); side.push(s); up.push(new THREE.Vector3().crossVectors(s, tan[i]).normalize()); }
  const tube = (off: number, dy: number, r: number, seg: number, hex: number) => { const P: number[] = [], I: number[] = []; for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, q = pts[i].clone().addScaledVector(side[i], off + Math.cos(a) * r).addScaledVector(up[i], dy + Math.sin(a) * r); P.push(q.x, q.y, q.z); const n = (i + 1) % N, e = (j + 1) % seg; I.push(i * seg + j, i * seg + e, n * seg + j, n * seg + j, i * seg + e, n * seg + e); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); const f = g.toNonIndexed(); f.computeVertexNormals(); k.add(f, hex); };
  tube(-.55, 0, .085, 4, YEL); tube(.55, 0, .085, 4, YEL); tube(0, -.5, .17, 5, YEL);
  for (let i = 0; i < N; i += 2) { const a = pts[i].clone().addScaledVector(side[i], -.55), b = pts[i].clone().addScaledVector(side[i], .55), c = pts[i].clone().addScaledVector(up[i], -.45); k.bar(a.toArray() as V3, c.toArray() as V3, .045, YEL, 3).bar(b.toArray() as V3, c.toArray() as V3, .045, YEL, 3); }
  { const p: number[] = []; for (let i = 0; i < N; i++) for (const e of [-.62, .62]) { const q = pts[i].clone().addScaledVector(side[i], e); p.push(q.x, q.y + .12, q.z); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const m = new THREE.Points(g, bulbs); m.userData.night = true; k.extra.push(m); }
  // Supports about every 7 m. A foot that would land on a path, a ride or lower track is nudged sideways, then dropped.
  const low = (x: number, z: number, h: number) => pts.some(p => p.y < h - 1.4 && Math.hypot(p.x + o[0] - x, p.z + o[1] - z) < 1.1);
  const free = (x: number, z: number, h: number) => pathDist(x, z) > 1.5 && !low(x, z, h) && !others.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2]) && x + z < 634;
  for (let i = 0; i < N; i += 5) { const p = pts[i]; if (p.y < 2.8) continue; for (const s of [0, 1.4, -1.4, 2.6, -2.6, 4, -4]) { const x = p.x + side[i].x * s, z = p.z + side[i].z * s; if (!free(x + o[0], z + o[1], p.y)) continue; const t = p.clone().addScaledVector(up[i], -.6); k.bar([x, 0, z], [x, t.y - Math.abs(s) * .6, z], .16, WHITE, 6); if (s) k.bar([x, t.y - Math.abs(s) * .6, z], t.toArray() as V3, .13, WHITE, 5); k.cyl(.3, .36, .3, x, 0, z, 0x8f8a80, 8).solid(x, z, .3); break; } }
  // Station: raised platform and canopy, axis along the pier.
  const st = uv(845, 445.4), sx = st[0] - o[0], sz = st[1] - o[1], ry = Math.PI / 4, S = (a: number, b: number): [number, number] => [sx - a * Math.SQRT1_2 + b * Math.SQRT1_2, sz + a * Math.SQRT1_2 + b * Math.SQRT1_2];
  for (const b of [-2.6, 2.6]) { const [x, z] = S(0, b); k.box(21, 2.9, 3.2, x, 0, z, b < 0 ? 0xe9e2cf : 0xdfd8c6, ry).box(21, .12, 3.3, x, 2.9, z, 0x86684a, ry); for (const a of [-9.6, -3.2, 3.2, 9.6]) { const [px, pz] = S(a, b * 1.45); k.cyl(.09, .09, 3.6, px, 2.9, pz, BLUE, 6); } }
  { const [x, z] = S(0, 0); k.add(new THREE.CylinderGeometry(4.6, 5.6, 1, 4, 1).rotateY(Math.PI / 4).scale(2.85, 1, 1), BLUE, x, 7, z, 0, ry).box(22.6, .3, 9, x, 6.35, z, YEL, ry); const c = [[-10.5, -4.2], [10.5, -4.2], [10.5, 4.2], [-10.5, 4.2]].map(q => S(q[0], q[1])); k.wall(c, 6); }
  { const [x, z] = S(0, -4.6); k.panel(9, 1.1, x, 6.6, z, plate([['WEST COASTER', .8]], '#ffffff', '#c62f2b', .05), face(-1, -1)); }
  const cg = new Kit(0, 0, 0); cg.box(1.25, .55, 1.9, 0, .15, 0, 0xffffff).box(1.2, .5, .25, 0, .7, .8, 0x333333).box(1.2, .5, .25, 0, .7, -.05, 0x333333).add(new THREE.CylinderGeometry(.62, .62, .5, 8, 1, false, 0, Math.PI), 0xffffff, 0, .42, -.95, 0, 0, Math.PI / 2);
  const train = new THREE.InstancedMesh(mergeGeometries(cg.parts)!, lit, 6); train.frustumCulled = false; train.castShadow = true; for (let i = 0; i < 6; i++) train.setColorAt(i, new THREE.Color(i ? (i % 2 ? RED : BLUE) : YEL)); k.extra.push(train);
  const near = (u: number, v: number) => { const [x, z] = uv(u, v); let b = 0, d = 1e9; pts.forEach((p, i) => { if (Math.abs(p.y - 17) > 2 && u < 800) return; const q = Math.hypot(p.x + o[0] - x, p.z + o[1] - z); if (q < d) { d = q; b = i; } }); return b / N * len; };
  const stop = near(840, 445.4), top = near(775, 441.5); let s = stop, v = 0, wait = 6; const mx = new THREE.Matrix4();
  const tick = (dt: number) => {
    const d = (s - stop + len) % len, lift = (top - stop + len) % len, h = pts[Math.floor(s / len * N) % N].y;
    if (wait > 0) { wait -= dt; v = 0; } else if (d < lift) v = Math.min(3.4, v + dt * 1.5); else if (len - d < 24) v = Math.max(1.6, v - dt * 5); else v = Math.max(4, Math.sqrt(16 + 2 * 9.81 * .82 * Math.max(0, 17 - h)));
    const nd = d + v * dt; if (nd >= len) { s = stop; wait = 8; } else s = (stop + nd) % len;
    for (let i = 0; i < 6; i++) { const f = ((s - i * 2.15 + len) % len) / len * N, a = Math.floor(f) % N, b = (a + 1) % N, w = f - Math.floor(f), X = side[a].clone().lerp(side[b], w), U = up[a].clone().lerp(up[b], w), P = pts[a].clone().lerp(pts[b], w); mx.makeBasis(X, U, new THREE.Vector3().crossVectors(X, U)).setPosition(P); train.setMatrixAt(i, mx); } train.instanceMatrix.needsUpdate = true;
  };
  tick(0); return { kit: k, tick };
}

export function ship(deck: number): Model {
  const k = new Kit(-281, deck, 899, face(-1, 1)), H = 9.5; for (const s of [-1, 1]) for (const e of [-1, 1]) k.bar([s * 2.4, 0, e * 3.4], [s * 1.9, H, 0], .2, SEA, 6).solid(s * 2.4, e * 3.4, .3); k.add(new THREE.CylinderGeometry(.2, .2, 4.4, 8), 0xb8b2a4, 0, H, 0, 0, 0, Math.PI / 2).box(4.6, .5, 11, 0, 0, 0, 0x7a6248).block(4.6, 11, 0, 0, 1.4);
  const b = new Kit(0, 0, 0), hull = new THREE.CylinderGeometry(1.25, .55, 1.5, 8, 1).scale(1, 1, 3.9); b.add(hull, 0x2f9a6b, 0, -7.4, 0).box(2.3, .16, 8, 0, -6.7, 0, YEL); for (const z of [-2.6, -1.3, 0, 1.3, 2.6]) b.box(2, .5, .2, 0, -6.6, z, RED);
  const neck: V3[] = [[0, -7, 4.2], [0, -5.6, 5.2], [0, -4.5, 5], [0, -4.1, 5.7]]; for (let i = 0; i < 3; i++) b.bar(neck[i], neck[i + 1], .42 - i * .07, 0x2f9a6b, 7); b.blob(.45, .42, .8, 0, -4, 6, 0x2f9a6b).cyl(0, .16, .6, .22, -3.7, 5.6, YEL, 5).cyl(0, .16, .6, -.22, -3.7, 5.6, YEL, 5).bar([0, -7, -4.2], [0, -5.4, -5.4], .3, 0x2f9a6b, 6).bar([0, -5.4, -5.4], [0, -4.6, -4.8], .16, YEL, 5);
  for (const x of [-1.1, 1.1]) for (const z of [-3, 3]) b.bar([x, -6.7, z], [x * 1.2, 0, 0], .08, WHITE, 5);
  const g = b.finish(); g.position.y = H; k.extra.push(g); return { kit: k, tick: (_, t) => { const c = t % 60; g.rotation.x = c < 44 ? Math.sin(t * 1.15) * .85 * Math.sin(Math.PI * c / 44) : 0; } };
}

export function scrambler(deck: number): Model {
  const k = new Kit(-318, deck, 915); k.cyl(5.9, 5.9, .35, 0, 0, 0, 0x5c4a7d, 20).cyl(.7, 1.1, 3.4, 0, .3, 0, 0x3d2f66, 10).cyl(.05, 1.6, 1.1, 0, 3.7, 0, YEL, 10).round(0, 0, 5.9, 1.3); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, b = a + Math.PI / 8; k.bar([Math.cos(a) * 5.8, 1.2, Math.sin(a) * 5.8], [Math.cos(b) * 5.8, 1.2, Math.sin(b) * 5.8], .04, WHITE, 3).bar([Math.cos(a) * 5.8, .3, Math.sin(a) * 5.8], [Math.cos(a) * 5.8, 1.2, Math.sin(a) * 5.8], .04, WHITE, 3); }
  const hub = new Kit(0, 0, 0), arms: THREE.Group[] = []; for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; hub.bar([0, 3, 0], [Math.cos(a) * 3, 2.8, Math.sin(a) * 3], .14, 0x9b86d0, 5); }
  const h = hub.finish(); for (let i = 0; i < 3; i++) { const q = new Kit(0, 0, 0); q.cyl(.12, .12, 1.8, 0, -1, 0, 0x9b86d0, 6); for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2; q.bar([0, -.6, 0], [Math.cos(a) * 1.9, -1.1, Math.sin(a) * 1.9], .07, 0x9b86d0, 4).box(.95, .7, .8, Math.cos(a) * 2, -2, Math.sin(a) * 2, [0xe0572f, 0x35a7c4, YEL, 0x6bb04a][j], -a); } const g = q.finish(), a = i * Math.PI * 2 / 3; g.position.set(Math.cos(a) * 3, 2.8, Math.sin(a) * 3); arms.push(g); h.add(g); }
  k.extra.push(h); return { kit: k, tick: (_, t) => { h.rotation.y = t * .8; for (const a of arms) a.rotation.y = -t * 2.1; } };
}

export function drop(deck: number): Model {
  const k = new Kit(-250.5, deck, 882.5, Math.PI / 4), H = 20, C = [0xf4b6c2, 0xa8d8ea, 0xfff1b5, 0xb8e0c8]; for (let i = 0; i < 8; i++) k.box(1.3, H / 8 - .12, 1.3, 0, i * H / 8, 0, C[i % 4]).box(1.4, .12, 1.4, 0, (i + 1) * H / 8 - .12, 0, WHITE);
  k.cyl(.2, 1.5, 1.4, 0, H, 0, 0xf4b6c2, 10).cyl(.05, .05, 1.4, 0, H + 1.3, 0, WHITE, 5).cyl(2.7, 2.7, .3, 0, 0, 0, 0xd8d2c2, 14).round(0, 0, 2.7, 2); for (let i = 0; i < 8; i++) k.light(1.42, .14, 1.42, 0, (i + 1) * H / 8 - .06, 0, C[i % 4]);
  const c = new Kit(0, 0, 0); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; c.box(2.5, .16, .8, Math.sin(a) * 1.15, .4, Math.cos(a) * 1.15, 0x4b6fb3, a).box(2.5, 1.1, .16, Math.sin(a) * .78, .5, Math.cos(a) * .78, 0x4b6fb3, a); for (const s of [-.8, 0, .8]) c.box(.5, .8, .12, Math.sin(a) * .95 + Math.cos(a) * s, .6, Math.cos(a) * .95 - Math.sin(a) * s, YEL, a); }
  const g = c.finish(); k.extra.push(g); return { kit: k, tick: (_, t) => { const p = t % 24; g.position.y = p < 9 ? p / 9 * 16.5 : p < 12 ? 16.5 : p < 13.6 ? 16.5 - 14 * ((p - 12) / 1.6) ** 2 : p < 16 ? 2.5 + 3 * Math.sin((p - 13.6) * 1.3) : Math.max(0, 2.6 - (p - 16)); } };
}

export function booths(deck: number): Model {
  const k = new Kit(-270, deck, 868), col = [RED, BLUE, 0x3b9b6a, YEL], names = ['GAMES', 'TICKETS', 'CHURROS', 'PRIZES'];
  [[-311, 905], [-262, 884], [-242, 868], [-316, 930]].forEach(([wx, wz], i) => { const x = wx - k.x, z = wz - k.z, a = Math.PI / 4, c = col[i]; k.box(2.6, 1, 2.6, x, 0, z, 0xf0e8d6, a).box(2.4, 1.3, 2.4, x, 1, z, 0x4a3b2c, a); for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box(.14, 2.6, .14, x + (p + q) * .88, 0, z + (q - p) * .88, WHITE); k.add(new THREE.CylinderGeometry(.1, 2.5, 1.2, 4), c, x, 3.1, z).box(3.4, .28, 3.4, x, 2.35, z, c, a).box(2.7, .06, 2.7, x, 1, z, WHITE, a); k.block(2.6, 2.6, x, z, 3); k.panel(1.9, .42, x - 1.23, 1.9, z - 1.23, plate([[names[i], .85]], '#ffffff', '#20364f'), face(-1, -1)); });
  return { kit: k };
}

export function hippodrome(deck: number): Model {
  const k = new Kit(-139, deck, 708.7, face(-.724, .69)), CR = 0xf0e2bd, TR = 0x7d2f35, H = 7.75, wx = [-15.3, 15.3], wz = [-15.1, 15.1];
  const wall = (len: number, x: number, z: number, ry: number) => { const c = Math.cos(ry), s = Math.sin(ry), at = (a: number, out: number): [number, number] => [x + a * c + out * s, z - a * s + out * c]; const b = (w: number, h: number, d: number, a: number, y: number, o: number, hex: number) => { const [p, q] = at(a, o); k.box(w, h, d, p, y, q, hex, ry); };
    b(len, H, .12, 0, 0, 0, CR); b(len, .5, .5, 0, H - .1, .1, 0xe6d3a2); b(len, .22, .3, 0, 3.75, .1, TR); b(len, .7, .22, 0, 0, .08, TR);
    for (let i = -2; i <= 2; i++) { const a = i * len / 6.2, [p, q] = at(a, .1); b(2.7, 2.1, .12, a, .7, .1, 0x2c4a5c); k.add(new THREE.CylinderGeometry(1.35, 1.35, .12, 12, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(-Math.PI / 2 + Math.PI), 0x2c4a5c, p, 2.8, q, 0, ry); for (const e of [-.55, .55]) b(.7, 1.7, .12, a + e * 1.6, 4.6, .1, 0x2c4a5c); b(.09, 3.3, .16, a, .7, .13, CR); b(2.7, .1, .16, a, 2.75, .13, CR); } };
  wall(28, 0, wz[1], 0); wall(28, 0, wz[0], Math.PI); wall(28, wx[1], 0, Math.PI / 2); wall(28, wx[0], 0, -Math.PI / 2);
  const tower = (x: number, z: number, r: number, h: number, d: number) => { k.cyl(r, r * 1.04, h, x, 0, z, CR, 8, Math.PI / 8).cyl(r * 1.16, r * 1.05, .4, x, h, z, 0xe6d3a2, 8, Math.PI / 8).cyl(r * 1.06, r * 1.06, .25, x, h - 1.9, z, TR, 8, Math.PI / 8).dome(r * 1.02, d, x, h + .4, z, 0x9c3b33).cyl(.03, .12, 1.3, x, h + .3 + d, z, 0xe6c35a, 5); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k.box(r * .34, .95, .1, x + Math.sin(a) * r * .95, h - 1.35, z + Math.cos(a) * r * .95, 0x2c4a5c, a); } };
  for (const x of wx) for (const z of wz) { tower(x * .985, z * .985, 2.25, 9.6, 2.1); k.round(x * .985, z * .985, 2.3, 4); }
  for (const [x, z] of [[0, wz[0]], [0, wz[1]], [wx[0], 0], [wx[1], 0]]) { const e = Math.abs(x) > 1; k.box(e ? 1 : 5, 1.5, e ? 5 : 1, x * .985, H, z * .985, CR).dome(1.3, 1.1, x * .97, H + 1.5, z * .97, 0x9c3b33); }
  k.panel(9, .8, 0, 6.95, wz[0] - .42, plate([['LOOFF HIPPODROME', .82]], '#f7ecc9', '#7d2f35'), Math.PI).panel(9, .8, 0, 6.95, wz[1] + .42, plate([['CAROUSEL', .82]], '#f7ecc9', '#7d2f35'));
  return { kit: k };
}

export function route66(deck: number): Model {
  const k = new Kit(-235, deck, 766, face(1, -1)); k.cyl(.07, .09, 4.4, 0, 0, 0, 0x5b6365, 8).cyl(.28, .34, .3, 0, 0, 0, 0x8f8a80, 10).box(1.9, 1.98, .2, 0, 2.3, 0, 0x2a2a2a).solid(0, 0, .3);
  const d = (c: CanvasRenderingContext2D, W: number, H: number) => { c.fillStyle = '#f7f5ee'; c.fillRect(0, 0, W, H); c.strokeStyle = '#111'; c.lineWidth = W * .015; c.strokeRect(W * .03, H * .03, W * .94, H * .94); c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle'; const t = (s: string, y: number, f: number) => { c.font = `800 ${f * H}px Arial, sans-serif`; c.fillText(s, W / 2, y * H, W * .86); }; t('SANTA MONICA', .12, .1); t('End of the Trail', .91, .11);
    c.beginPath(); const X = (x: number) => W * (.5 + x * .32), Y = (y: number) => H * (.2 + y * .62); c.moveTo(X(-.8), Y(.04)); c.quadraticCurveTo(X(-.4), Y(.12), X(0), Y(0)); c.quadraticCurveTo(X(.4), Y(.12), X(.8), Y(.04)); c.quadraticCurveTo(X(.72), Y(.25), X(.92), Y(.45)); c.quadraticCurveTo(X(1), Y(.8), X(0), Y(1)); c.quadraticCurveTo(X(-1), Y(.8), X(-.92), Y(.45)); c.quadraticCurveTo(X(-.72), Y(.25), X(-.8), Y(.04)); c.lineWidth = W * .022; c.stroke(); t('ROUTE', .345, .08); t('66', .58, .34); };
  k.panel(1.8, 1.9, 0, 3.29, .11, d, 0, 280).panel(1.8, 1.9, 0, 3.29, -.11, d, Math.PI, 280); return { kit: k };
}
