/** Landmarks on land: promenade, Palisades Park, Civic Center, beach, and a few eastern markers. */
import { BOWL } from './bowl';
import * as THREE from 'three';
import { Kit, bulbs, face, plate, type V3 } from './kit';
import type { Model } from './pier';
import { BLUFF_FENCE, PROMENADE, TREE_LIGHTS } from './placements';

type Y = (x: number, z: number) => number;
const WHITE = 0xf1efe8, GREEN = 0x4f7a35, GREEN2 = 0x628c40, WOOD = 0x7a5f45, STONE = 0xcfc8b8;

/** Promenade furniture that falls inside one tile. */
export function promenade(tx: number, tz: number, y: Y): Model | null {
  const has = (x: number, z: number) => Math.floor(x / 256) === tx && Math.floor(z / 256) === tz, it = PROMENADE.filter(p => has(p[1], p[2])), tr = TREE_LIGHTS.filter(p => has(p[0], p[1])); if (!it.length && !tr.length) return null;
  const k = new Kit(tx * 256 + 128, 0, tz * 256 + 128), along = Math.atan2(-402, 380);
  it.forEach(([kind, wx, wz, side], i) => {
    const x = wx - k.x, z = wz - k.z, h = y(wx, wz), post = (r: number, top: number) => k.solids.push([wx, wz, r, h - .5, h + top]);
    if (kind === 0) { const c = [0x2f5d50, 0x7b3b2e, 0x2c4c6e][i % 3]; k.cyl(1.35, 1.35, 1, x, h, z, c, 8, .39).cyl(1.25, 1.25, 1.3, x, h + 1, z, 0x41382f, 8, .39).cyl(1.42, 1.42, .08, x, h + 1, z, 0xd9cfb8, 8, .39).cyl(.12, 1.9, 1, x, h + 2.6, z, c, 8, .39).cyl(1.9, 1.9, .28, x, h + 2.35, z, 0xe9dfc6, 8, .39).cyl(.03, .1, .7, x, h + 3.5, z, 0xd9b75c, 5); for (let j = 0; j < 4; j++) { const a = j * 1.5708 + .3; k.box(.8, .55, .1, x + Math.sin(a) * 1.25, h + 1.2, z + Math.cos(a) * 1.25, [0xd96a4a, 0xe4c04d, 0x5fa3a8, 0xdadada][j], a); } k.round(x, z, 1.4, h + 3); }
    else if (kind === 1) { const a = along + (side ? 0 : Math.PI), s = Math.sin(a), c = Math.cos(a), L = (p: number, q: number): [number, number] => [x + p * c + q * s, z - p * s + q * c]; for (const [w, hh, d, p, yy, q, col] of [[1.8, .07, .48, 0, .43, 0, WOOD], [1.8, .4, .06, 0, .56, .24, WOOD], [.08, .43, .44, -.7, 0, 0, 0x34403f], [.08, .43, .44, .7, 0, 0, 0x34403f]]) { const [px, pz] = L(p, q); k.box(w, hh, d, px, h + yy, pz, col, a); } for (const p of [-.6, 0, .6]) { const [px, pz] = L(p, 0), [gx, gz] = k.w(px, pz); k.solids.push([gx, gz, .28, h - .5, h + .9]); } }
    else if (kind === 2) { k.cyl(.78, .62, .62, x, h, z, i % 2 ? 0xb5653f : 0x9aa5a0, 10).blob(.72, .5, .72, x, h + .85, z, i % 3 ? GREEN2 : 0x7f9a4a); if (i % 3 === 0) k.blob(.35, .3, .35, x + .25, h + 1.15, z - .1, [0xc9486a, 0xe2a53a, 0xb05fb8][i % 9 / 3 | 0]); post(.7, 1.4); }
    else { k.cyl(.1, .12, .85, x, h, z, 0x2f3b3a, 8).dome(.12, .1, x, h + .85, z, 0xb9b2a0, 8); post(.13, 1); }
  });
  if (tr.length) { const p: number[] = []; tr.forEach(([x, z, h, r], n) => { const g = y(x, z); for (let i = 0; i < 60; i++) { const f = i / 60, a = i * 2.399 + n, trunk = i < 18, rr = trunk ? .2 : r * 1.08 * Math.sqrt(1 - (2 * (i - 18) / 42 - 1) ** 2 * .85); p.push(x - k.x + Math.cos(a) * rr, g + (trunk ? .6 + h * .45 * i / 18 : h * (.5 + .45 * (f - .3) / .7)), z - k.z + Math.sin(a) * rr); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const m = new THREE.Points(g, bulbs); m.userData.night = true; k.extra.push(m); }
  return { kit: k };
}

function basin(k: Kit, r: number) { k.cyl(r, r, .55, 0, 0, 0, 0xb9a88e, 18).cyl(r + .1, r + .1, .1, 0, .5, 0, STONE, 18).cyl(r - .35, r - .35, .03, 0, .61, 0, 0x3f8c9a, 18).cyl(r * .55, r * .62, .8, 0, .2, 0, 0x8d8168, 10); k.round(0, 0, r, 1.2); }
export function stegosaurus(y: number): Model {
  const k = new Kit(-16, y, 209, Math.atan2(380, 402) + Math.PI); basin(k, 2.7);
  k.blob(.75, .95, 1.55, 0, 2.35, 0, GREEN).blob(.5, .6, .9, 0, 1.95, 1.4, GREEN, .45).blob(.27, .27, .55, 0, 1.4, 2.25, GREEN2, .2).blob(.4, .42, 1.1, 0, 2.1, -1.6, GREEN, .35).blob(.18, .2, .8, 0, 1.75, -2.6, GREEN2, .25);
  for (const s of [-1, 1]) k.bar([s * .5, 1, -.75], [s * .5, 2.2, -.6], .25, GREEN, 7).bar([s * .45, 1, .95], [s * .45, 1.9, .95], .2, GREEN, 7).cyl(0, .06, .45, s * .16, 1.85, -3, 0xb87a45, 5).cyl(0, .06, .45, s * .16, 1.9, -2.7, 0xb87a45, 5);
  for (let i = 0; i < 8; i++) { const z = 1.7 - i * .52, h = .45 + .55 * Math.sin((i + .6) / 8 * Math.PI), b = 2.95 - .3 * ((z + .1) / 1.5) ** 2; k.add(new THREE.CylinderGeometry(.02, .36, h * 1.3, 4).scale(.25, 1, 1), 0x8a9f45, i % 2 ? .14 : -.14, b + h * .45, z); }
  for (const s of [-1, 1]) k.cyl(.02, .05, .7, s * 1.9, .6, 1, 0xcfe8ee, 5); return { kit: k };
}
export function triceratops(y: number): Model {
  const k = new Kit(1, y, 227, Math.atan2(380, 402) + Math.PI); basin(k, 2.7);
  k.blob(.85, .9, 1.5, 0, 2.15, -.2, GREEN).blob(.55, .6, .8, 0, 2.05, 1.2, GREEN).blob(.38, .38, .62, 0, 1.85, 2.15, GREEN2, .3).blob(.38, .4, 1, 0, 1.85, -1.7, GREEN, .3).blob(.18, .18, .6, 0, 1.5, -2.5, GREEN2, .35);
  k.add(new THREE.CylinderGeometry(.95, .55, .22, 12, 1).rotateX(Math.PI / 2), 0x7d9444, 0, 2.55, 1.5, -.45); for (const s of [-1, 1]) k.bar([s * .28, 2.2, 2.05], [s * .36, 2.75, 3], .07, 0xd8cda8, 5).bar([s * .5, 1, -.95], [s * .5, 2, -.8], .27, GREEN, 7).bar([s * .5, 1, .7], [s * .5, 1.9, .7], .23, GREEN, 7); k.cyl(0, .08, .35, 0, 2.05, 2.6, 0xd8cda8, 5); return { kit: k };
}

/** Rustic concrete rail along the bluff, one post run at a time. */
export function bluff(tx: number, tz: number, y: Y): Model | null {
  const k = new Kit(tx * 256 + 128, 0, tz * 256 + 128), C = 0xa89a86; let n = 0;
  for (const run of BLUFF_FENCE) for (let i = 0; i < run.length; i += 2) { const x = run[i], z = run[i + 1]; if (Math.floor(x / 256) !== tx || Math.floor(z / 256) !== tz) continue; n++; const h = y(x, z), a = x - k.x, b = z - k.z; k.cyl(.09, .11, 1.25, a, h - .1, b, C, 5); k.solids.push([x, z, .13, h - .5, h + 1.1]); if (i + 3 < run.length && Math.floor(run[i + 2] / 256) === tx && Math.floor(run[i + 3] / 256) === tz) { const h2 = y(run[i + 2], run[i + 3]); for (const q of [.55, 1]) k.bar([a, h + q, b], [run[i + 2] - k.x, h2 + q, run[i + 3] - k.z], .055, C, 4); } }
  return n ? { kit: k } : null;
}
export function statue(y: number): Model {
  const k = new Kit(-612, y, -27, face(.72, -.69)), W = 0xf4f2ea; k.cyl(1.5, 1.6, .35, 0, -.05, 0, STONE, 12).cyl(1.05, 1.15, .4, 0, .3, 0, 0xddd8ca, 12).cyl(.72, .85, 1.1, 0, .7, 0, 0xe6e1d4, 12).round(0, 0, 1.5, 3);
  const prof = [[.62, 0], [.66, .15], [.56, .9], [.5, 1.7], [.47, 2.2], [.52, 2.6], [.5, 2.85], [.22, 3.05], [.13, 3.12], [.13, 3.2]].map(p => new THREE.Vector2(p[0], p[1])); k.add(new THREE.LatheGeometry(prof, 12).scale(1, 1, .78), W, 0, 1.8, 0);
  k.blob(.19, .25, .21, 0, 5.18, .02, W); const hood = new THREE.SphereGeometry(.29, 10, 6, Math.PI * .5 + .95, Math.PI * 2 - 1.9, 0, Math.PI * .8).scale(1, 1.15, 1); k.add(hood, W, 0, 5.18, -.02);
  for (const s of [-1, 1]) k.bar([s * .5, 4.55, 0], [s * .52, 4, .22], .13, W, 7).bar([s * .52, 4, .22], [s * .08, 4.2, .48], .1, W, 7).bar([s * .3, 1.95, .4], [s * .2, 3.9, .33], .035, 0xe2dfd4, 4); return { kit: k };
}
export function pergola(y: Y): Model {
  const cx = -528, cz = 79.6, k = new Kit(cx, y(cx, cz), cz, face(-.694, .72)); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const x = -7.5 + i * 3, [wx, wz] = k.w(x, s * 1.7), g = y(wx, wz) - k.y; k.cyl(.13, .17, 2.9 - g, x, g, s * 1.7, WOOD, 6).solid(x, s * 1.7, .2).bar([x, 2, s * 1.7], [x + .8, 2.75, s * 1.7], .06, WOOD); }
  for (const s of [-1, 1]) k.bar([-8.4, 2.85, s * 1.7], [8.4, 2.95, s * 1.7], .12, 0x6b523b, 6); for (let i = 0; i < 17; i++) k.bar([-8 + i, 3.05, -2.5], [-8 + i + .1 * Math.sin(i * 4), 3.08, 2.5], .07, i % 3 ? WOOD : 0x8a6d50, 5); for (let i = 0; i < 5; i++) k.blob(1.1, .22, .8, -6.5 + i * 3.2, 3.2, Math.sin(i * 5) * 1.2, i % 2 ? GREEN2 : 0x7a8c45); return { kit: k };
}
export function obscura(y: number): Model {
  const k = new Kit(-219, y, 408, face(.77, -.64)); k.cyl(1.5, 1.6, 5.8, 0, 2, 0, 0xe8e0cc, 8).cyl(1.75, 1.75, .2, 0, 7.8, 0, 0x5a8a8c, 8).cyl(.35, 1.6, .9, 0, 8, 0, 0x5a8a8c, 8).cyl(.35, .35, .8, 0, 8.7, 0, 0xd0c8b4, 8).box(.6, .5, .7, 0, 9.4, .1, 0x3a4a4c); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; k.box(.7, .9, .08, Math.sin(a) * 1.5, 6.4, Math.cos(a) * 1.5, 0x37505a, a); }
  k.panel(5.2, .75, 1.4, 2.72, 9.2, plate([['CAMERA OBSCURA', .8]], '#234a4e', '#efe6cf', .06)); return { kit: k };
}

/** Shell-shaped steel lattice overlook on slender legs. */
export function overlook(cx: number, cz: number, y: Y, scale: number): Model {
  const top = y(cx, cz), k = new Kit(cx, top, cz, face(-.75, .66)), a = 5.4 * scale, b = 3.1 * scale, c = 3.6 * scale, base = 1.1;
  // Ellipsoid ribs, cut open towards the street so it reads as a shell.
  const P = (i: number, j: number): V3 => { const th = -.32 * Math.PI + i / 12 * 1.64 * Math.PI, ph = j / 8 * Math.PI, r = Math.sin(ph); return [Math.cos(ph) * a, base + c + Math.sin(th + Math.PI * .5 + .6) * r * c, -Math.cos(th + Math.PI * .5 + .6) * r * b]; };
  for (let i = 0; i <= 12; i++) for (let j = 0; j < 8; j++) { k.bar(P(i, j), P(i, j + 1), .075, WHITE, 4); if (i < 12) { k.bar(P(i, j), P(i + 1, j + 1), .045, WHITE, 3); k.bar(P(i + 1, j), P(i, j + 1), .045, WHITE, 3); if (j) k.bar(P(i, j), P(i + 1, j), .055, WHITE, 3); } }
  k.add(new THREE.CylinderGeometry(1, 1, .14, 18).scale(a * .8, 1, b * .72), 0x9b8468, 0, base + .7, 0);
  for (const [x, z] of [[-2.6, -1.4], [2.6, -1.4], [2.6, 1.4], [-2.6, 1.4]]) { const X = x * scale, Z = z * scale, [wx, wz] = k.w(X, Z), g = y(wx, wz) - top; k.bar([X, g - .3, Z], [X * .85, base + .7, Z * .8], .11, WHITE, 6).solid(X, Z, .25); } return { kit: k };
}

export function cityHall(y: number): Model {
  const k = new Kit(280.5, y, 531.1, face(-.72, .69)), C = 0xf0ebdd, D = 0x3c4c56, T = [0x1f6f9f, 0xe0a83a, 0x2d8a80, 0xb5482f], z0 = -4.6, f = .75;
  k.box(14, 18, 10.6, 0, -.3, z0, C).box(11, 2.6, 8, 0, 17.7, z0, C).box(8, 1.5, 6, 0, 20.3, z0, 0xe6dfcc).box(14.5, .35, 11.1, 0, 17.5, z0, 0xddd5c0).box(11.4, .25, 8.4, 0, 20.1, z0, 0xddd5c0).cyl(.05, .08, 6, 0, 21.8, z0, 0xc9c9c9, 6).box(1.6, .9, .04, .85, 26.8, z0, 0x5d8fc4);
  for (const x of [-4.6, -2.3, 0, 2.3, 4.6]) { k.box(1.1, 8.6, .1, x, 7.6, f, D); for (let i = 0; i < 4; i++) k.box(1.1, .5, .14, x, 9.2 + i * 2, f, 0xbfb9a8); } for (const x of [-5.75, -3.45, -1.15, 1.15, 3.45, 5.75]) k.box(.5, 9.4, .4, x, 7.4, f + .05, 0xf8f4e8);
  for (const s of [-1, 1]) for (const z of [-2, 2]) k.box(.1, 8.6, 1.2, s * 7.02, 7.6, z0 + z, D);
  // Glazed tile surround: stepped bands of colour around a recessed doorway.
  k.box(8.4, 6.6, .3, 0, 0, f, T[0]).box(7.4, 6, .36, 0, 0, f, T[1]).box(6.8, 5.6, .42, 0, 0, f, T[2]).box(5.6, 4.9, .48, 0, 0, f, 0xefe6cc).box(4.6, 4.2, .54, 0, 0, f, 0x24323a); for (let i = 0; i < 14; i++) k.box(.36, .36, .4, -3.9 + i * .6, 6.05, f, T[(i * 3 + 1) % 4]); for (const s of [-1, 1]) for (let i = 0; i < 10; i++) k.box(.36, .36, .4, s * 3.9, .3 + i * .58, f, T[(i + 1) % 4]); for (const x of [-1.5, 0, 1.5]) k.box(.08, 3.2, .6, x, 0, f, 0xb79a5a);
  k.box(4.6, .1, .6, 0, 3.2, f, 0xb79a5a).box(10, .25, 2.4, 0, -.15, 1.8, STONE).panel(6.4, .55, 0, 6.95, f + .12, plate([['SANTA MONICA CITY HALL', .85]], '#3a3a34', null)); return { kit: k };
}
export function chainReaction(y: number): Model {
  const k = new Kit(420, y, 752), C = [0x5c5a45, 0x6d6a4e, 0x4d5646]; k.cyl(2.2, 2.4, .5, 0, -.1, 0, 0xb9b3a4, 16).round(0, 0, 2.3, 2); const link = (r: number, h: number, t: number, n: number, i: number) => { for (let j = 0; j < n; j++) { const a = (j + (i % 2) * .5) / n * Math.PI * 2; k.ring(t, t * .3, Math.cos(a) * r, h, Math.sin(a) * r, C[(i + j) % 3], 8, i % 2 ? .5 : 0, -a + (j % 2 ? 0 : Math.PI / 2), 3); } };
  for (let i = 0; i < 13; i++) link(.62 + .5 * ((i - 6) / 6) ** 2, .55 + i * .35, .26, 9, i); k.cyl(.55, .8, 4.4, 0, .4, 0, 0x3f3e33, 9);
  k.blob(2.1, 1.25, 2.1, 0, 6.3, 0, 0x3f3e33); for (let i = 0; i < 8; i++) { const a = -.62 + i * .29, r = Math.cos(a) * 2.35; link(r, 6.35 + Math.sin(a) * 1.55, .3, Math.max(4, Math.round(r * 8)), i); } link(1.5, 5, .28, 14, 1); return { kit: k };
}
/** Stepped crown and clock stage on top of the lidar-height tower. */
export function clockTower(roof: number): Model {
  const k = new Kit(-182.8, roof, 107.2, face(-.72, .69)), C = 0xe9dfc8, D = 0xd6c8a8, w = 9; k.box(12.4, 1.6, 12.4, 0, -.2, 0, C).box(w, 6, w, 0, 1.4, 0, C).box(w + .5, .35, w + .5, 0, 7.3, 0, D).box(6.6, 1.7, 6.6, 0, 7.6, 0, C).box(4.4, 1.4, 4.4, 0, 9.3, 0, D).box(2.2, 1.1, 2.2, 0, 10.7, 0, C).cyl(.05, .1, 4, 0, 11.8, 0, 0x8a8f90, 5);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box(1.1, 7, 1.1, x * w / 2, 1.4, z * w / 2, D).box(.7, 1, .7, x * w / 2, 8.4, z * w / 2, C);
  const dial = (c: CanvasRenderingContext2D, W: number) => { const R = W / 2; c.translate(R, R); c.fillStyle = '#2a2a28'; c.beginPath(); c.arc(0, 0, R * .99, 0, 7); c.fill(); c.fillStyle = '#f8f3e2'; c.beginPath(); c.arc(0, 0, R * .9, 0, 7); c.fill(); c.strokeStyle = '#20201e'; c.lineCap = 'butt'; for (let i = 0; i < 12; i++) { c.lineWidth = R * .07; c.beginPath(); c.moveTo(0, -R * .84); c.lineTo(0, -R * .66); c.stroke(); c.rotate(Math.PI / 6); } c.save(); c.rotate(4.17 / 12 * Math.PI * 2); c.lineWidth = R * .1; c.beginPath(); c.moveTo(0, R * .1); c.lineTo(0, -R * .48); c.stroke(); c.restore(); c.rotate(10 / 60 * Math.PI * 2); c.lineWidth = R * .06; c.beginPath(); c.moveTo(0, R * .12); c.lineTo(0, -R * .76); c.stroke(); };
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.panel(4.6, 4.6, Math.sin(a) * (w / 2 + .06), 4.4, Math.cos(a) * (w / 2 + .06), dial, a, 80); } return { kit: k };
}
export function lifeguard(x: number, z: number, y: number): Model {
  const k = new Kit(x, y, z, face(-.694, .72)), B = 0x9cc7dd, L = 0xc7e2ee, F = 1.55; for (const p of [-1.15, 1.15]) for (const q of [-1.15, 1.15]) k.bar([p * 1.12, -.3, q * 1.12], [p, F, q], .09, L, 5).solid(p * 1.1, q * 1.1, .18);
  k.box(4, .14, 4, 0, F, 0, 0xb9c7cb).box(2.6, 1.05, 2.6, 0, F + .14, -.3, B).box(2.45, 1, 2.45, 0, F + 1.15, -.3, 0x2f4650).box(3.9, .16, 3.9, 0, F + 2.2, -.1, L).box(2.7, .12, 2.7, 0, F + 2.12, -.3, B); for (const p of [-1.25, 1.25]) for (const q of [-1.55, .95]) k.box(.14, 1.1, .14, p, F + 1.1, q, B);
  for (const s of [-1, 1]) { k.bar([s * 1.95, F + 1.1, -1.9], [s * 1.95, F + 1.1, 1.95], .035, L, 4).bar([s * 1.95, F + .1, 1.95], [s * 1.95, F + 1.1, 1.95], .035, L, 4).bar([s * 1.95, F + .1, 0], [s * 1.95, F + 1.1, 0], .035, L, 4); } k.bar([-1.95, F + 1.1, 1.95], [1.95, F + 1.1, 1.95], .035, L, 4);
  k.bar([1.4, F + .05, 2], [1.4, -.1, 5.4], .07, B).bar([.4, F + .05, 2], [.4, -.1, 5.4], .07, B); k.add(new THREE.BoxGeometry(1.1, .06, 3.8), 0xb9c7cb, .9, (F - .05) / 2 + .02, 3.7, Math.atan2(F + .15, 3.4)).box(.9, 1.5, .06, -1, F + .9, 1.02, 0xd9483b).cyl(.03, .03, 2.2, 1.5, F + 2.3, -1.6, L, 4).box(.7, .45, .03, 1.86, F + 4, -1.6, 0xe7c93e); return { kit: k };
}
/** The Coliseum's outer wall and entrance arches. The bowl itself is measured ground, so you can walk down to the field. The oval, field and rim heights come from lidar; arches and colours are approximate. */
export function coliseum(): Model {
  const k = new Kit(19071, 55.2, 531, 0), tan = 0xd6cbb4, pale = 0xe4dbc8, A = 149.5, B = 124.5, rim = (a: number) => 11.5 + 9 * Math.min(1, Math.abs(Math.sin(a)) * 1.5 + (Math.cos(a) < 0 ? .85 : 0)), n = 132, P = (a: number, o = 0): [number, number] => [Math.cos(a) * (A + o), Math.sin(a) * (B + o)];
  // Open at the east end, where the arches stand.
  for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI * 2, c = Math.cos(a), u = i / n * Math.PI * 2, v = (i + 1) / n * Math.PI * 2; if (c > .93) continue; const [x0, z0] = P(u), [x1, z1] = P(v), l = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0), [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2], h = rim(a);
    k.box(l + .1, h - 5.4, .8, x, 5.4, z, tan, ry).box(l + .1, .7, 1.2, x, h - .2, z, pale, ry).box(l + .1, .5, 1.1, x, 5.2, z, pale, ry); if (i % 3 === 0) k.box(1.5, 5.4, 1.4, x0, 0, z0, tan, ry); k.box(l + .1, 5.2, .3, x - Math.cos(a) * 1.6, 0, z - Math.sin(a) * 1.6, 0x4a463f, ry); }
  // Peristyle: a tall middle arch with seven lower ones each side, on a gentle curve.
  const arch = (t: number, w: number, h: number) => { const a = t / 118, x = Math.cos(a) * 143, z = Math.sin(a) * 118, ry = Math.PI / 2 - a; for (const s of [-1, 1]) { const lx = Math.cos(ry) * s * w / 2, lz = -Math.sin(ry) * s * w / 2; k.box(1.5, h, 3.2, x + lx, 0, z + lz, tan, ry); k.solid(x + lx, z + lz, .8, h); } k.box(w + 1.5, 2.2, 3.2, x, h, z, tan, ry).box(w + 2, .5, 3.8, x, h + 2.2, z, pale, ry); for (let q = 0; q < 6; q++) { const g = Math.PI * (q + .5) / 6, r = w / 2 - .75; k.box(r * .62, .5, 3, x + Math.cos(ry) * Math.cos(g) * r, h - 1.2 + (Math.sin(g) - 1) * r * .55, z - Math.sin(ry) * Math.cos(g) * r, pale, ry); } };
  arch(0, 11, 17); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) arch(s * (9.5 + i * 6.2), 6.2, 9.5);
  k.cyl(1.6, .7, 2.2, 143, 20, 0, 0xa98d4f, 12);
  // Rows of seats follow the measured slope, with an aisle every few blocks.
  const at = (r: number, a: number) => { const u = ((a / (Math.PI * 2)) * 24 + 24) % 24, i = Math.floor(u), f = u - i, v = Math.max(0, Math.min(38.99, r * 40 - .5)), j = Math.floor(v), g = v - j, q = (q: number) => BOWL[q % 24][j] * (1 - g) + BOWL[q % 24][j + 1] * g; return q(i) * (1 - f) + q(i + 1) * f - 55.2; };
  for (let r = .47, row = 0; r < .97; r += .0135, row++) { const N = 84; for (let i = 0; i < N; i++) { if (i % 7 === 0) continue; const a = (i + .5) / N * Math.PI * 2, rise = at(r + .02, a) - at(r - .02, a); if (rise < .35) continue; const x = Math.cos(a) * 147 * r, z = Math.sin(a) * 122 * r, l = Math.hypot(Math.sin(a) * 147, Math.cos(a) * 122) * r * Math.PI * 2 / N * 1.03, ry = Math.atan2(-Math.cos(a) * 122, -Math.sin(a) * 147); k.box(l, .42, .55, x, at(r, a) + .02, z, row % 9 === 8 ? 0xc9c0ac : row < 12 ? 0x7d2b2c : 0x8f3a38, ry); } }
  // Playing field: 100 by 53 yards with its end zones, lines every five yards.
  const fx = 12, y = 43 - 55.2 + .07, L = 109.7, W = 48.8, white = 0xe9ece4; for (let i = 0; i <= 20; i++) k.box(.14, .03, W, fx - 45.72 + i * 4.572, y, 0, white); for (const s of [-1, 1]) { k.box(L, .03, .18, fx, y, s * W / 2, white).box(.18, .03, W, fx + s * L / 2, y, 0, white); k.box(9, .02, W - .3, fx + s * 50.3, y - .01, 0, 0x7d2b2c); for (let i = 1; i < 100; i++) if (i % 5) k.box(.1, .03, .6, fx - 45.72 + i * .9144, y, s * 9.5, white); const gx = fx + s * (L / 2 + 1); k.cyl(.12, .14, 3, gx, y, 0, 0xe8c23a).box(.14, .14, 5.6, gx, y + 3, 0, 0xe8c23a); for (const q of [-1, 1]) k.cyl(.07, .07, 7.5, gx, y + 3, q * 2.8, 0xe8c23a, 6); }
  return { kit: k };
}
/** 1931 cinema tower in Westwood Village. Height and place are measured; the shape, colours and plain lettering are this project's own. */
export function villageTower(y: number): Model {
  const k = new Kit(4452, y, -5060, 0), w = 0xf1ece0, b = 0x2d5f86, g = 0xc9a24a; k.box(8.5, 24, 8.5, 0, 0, 0, w).box(9.4, .8, 9.4, 0, 23.6, 0, g).box(6.4, 8, 6.4, 0, 24.4, 0, w).box(7.2, .6, 7.2, 0, 32, 0, g);
  for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) { k.box(.9, 15, .2, i * 2.5, 6, s * 4.3, 0x33424a).box(.2, 15, .9, s * 4.3, 6, i * 2.5, 0x33424a).box(.9, 5, .2, i * 1.8, 25.5, s * 3.25, b).box(.2, 5, .9, s * 3.25, 25.5, i * 1.8, b); } k.cyl(1.2, 2.6, 4, 0, 32.6, 0, b, 8).cyl(.1, .5, 9, 0, 36.6, 0, g, 8);
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) k.panel(6, 1.5, Math.sin(r) * 3.4, 30.9, Math.cos(r) * 3.4, plate([['VILLAGE', .8]], '#ffffff', '#2d5f86'), r); return { kit: k };
}
/** Corner canopies of the Village's two cinemas. */
export function canopy(x: number, z: number, dx: number, dz: number, name: string, y: number): Model {
  const k = new Kit(x, y, z, face(dx, dz)), W = 9, D = 3, n = 9; for (let i = 0; i < n; i++) { const a = Math.PI * (i + .5) / n, px = Math.cos(a) * W / 2, pz = Math.sin(a) * D; k.box(W / n * 1.9, 1.5, .25, px, 3.3, pz, 0xf0e9d8, Math.atan2(Math.cos(a) * W / 2, Math.sin(a) * D) * .8); } k.box(W * .96, .2, D * 1.4, 0, 3.2, D * .35, 0x2a3b46).box(W * .96, .2, D * 1.4, 0, 4.75, D * .35, 0x2a3b46).panel(6.6, 1.1, 0, 4.05, D + .25, plate([[name, .7]], '#1c2a33', '#f4efe2')).panel(6.6, 1.1, 0, 6.1, .35, plate([[name, .8]], '#f4efe2', '#8c2f2b')); for (let i = -3; i <= 3; i++) k.light(.14, .05, .14, i * 1.1, 3.16, D * .5, 0xffe2b0); return { kit: k };
}
/** A fountain that falls inward: a ring of stone, water sliding to the middle. */
export function inverted(y: number): Model { const k = new Kit(5067, y, -5870, 0); k.ring(7.4, .35, 0, .25, 0, 0x9c958a, 36, Math.PI / 2); for (let i = 0; i < 4; i++) k.cyl(7.1 - i * 1.5, 7.1 - i * 1.5, .06, 0, .34 - i * .08, 0, [0x6f8f98, 0x648790, 0x587c87, 0x3b5a66][i], 30); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 3 + (i * 7 % 10) * .4; k.blob(.35, .16, .3, Math.cos(a) * r, .4, Math.sin(a) * r, 0x7f8a8a); } k.round(0, 0, 7.4, .7); return { kit: k }; }
/** Meeting-point statues on their plinths. Plain figures of this project's own, not copies of the sculptures. */
export function bear(y: number): Model { const k = new Kit(4678, y, -5972, 1.2), c = 0x5b4630; k.box(3.6, .9, 2, 0, 0, 0, 0x8c8378).blob(.62, .58, 1.15, 0, 2.0, 0, c).blob(.4, .4, .5, 0, 2.35, 1.25, c).blob(.2, .18, .28, 0, 2.25, 1.7, c); for (const s of [-1, 1]) { k.blob(.11, .13, .08, s * .25, 2.75, 1.2, c); for (const z of [-.75, .75]) k.cyl(.2, .17, 1.1, s * .36, .9, z + (s * z > 0 ? .15 : -.1), c, 7); } k.block(3.6, 2, 0, 0, 2); return { kit: k }; }
export function trojan(y: number): Model { const k = new Kit(19334, y, -189, 1.1), c = 0x6a5336; k.box(2.6, .5, 2.6, 0, 0, 0, 0xb5ab98).box(1.7, 2, 1.7, 0, .5, 0, 0xc9bfac).cyl(.16, .2, .95, -.17, 2.5, 0, c, 7).cyl(.16, .2, .95, .17, 2.5, .12, c, 7).cyl(.34, .27, .85, 0, 3.4, .05, c, 8).blob(.18, .22, .2, 0, 4.5, .05, c).box(.08, .32, .5, 0, 4.66, 0, c); k.bar([.34, 4.1, .05], [.62, 3.5, .3], .09, c, 6).bar([-.34, 4.1, .05], [-.6, 3.5, .35], .09, c, 6).add(new THREE.CylinderGeometry(.46, .46, .07, 16), 0x7d6540, -.66, 3.5, .45, Math.PI / 2).bar([.64, 3.4, .35], [.9, 4.5, .9], .03, c, 4); k.block(2.6, 2.6, 0, 0, 2.5); return { kit: k }; }
/** Beds of roses round the fountain lawn. Colours and numbers of bushes are invented. */
export function roses(y: (x: number, z: number) => number): Model { const k = new Kit(19266, 0, 190, 0), hue = [0xb8323e, 0xd96a7c, 0xe8e0d2, 0xe2b04a, 0xc9506a, 0xe79a86]; for (let i = -9; i <= 9; i++) for (const j of [-38, -29, 29, 38]) { const x = i * 11.5, z = j, g = y(19266 + x, 190 + z); k.box(8.6, .12, 5, x, g, z, 0x5b4a38); for (let q = 0; q < 6; q++) { const bx = x - 3.3 + (q % 3) * 3.3, bz = z - 1.2 + Math.floor(q / 3) * 2.4, h = .55 + (q * 7 + i * 3) % 4 * .08; k.cyl(.55, .7, h, bx, g + .1, bz, 0x40613a, 6).cyl(.3, .6, .22, bx, g + h + .05, bz, hue[(i + 9 + (j > 0 ? 3 : 0) + (q > 2 ? 1 : 0)) % 6], 6); } } return { kit: k }; }
/** Neighborhood cinema front on Montana Avenue: canopy, lit letter boards and an upright. Shape and colours are this project's own approximation. */
export function aero(y: number): Model {
  const k = new Kit(-34.17, y, -1709.04, Math.atan2(-.692, -.722)), W = 8.6, D = 2.3, cream = 0xeee6d2, blue = 0x2c4a63;
  k.box(W + 1, 1.2, .3, 0, 4.7, .15, cream).box(W, .22, D, 0, 3.15, D / 2, blue).box(W, .18, D, 0, 4.6, D / 2, blue).box(W - .3, 1.3, D - .3, 0, 3.35, D / 2, cream);
  k.panel(W - .5, 1.15, 0, 3.98, D + .01, plate([['AERO THEATRE', .62]], '#22303a', '#f4efe2'));
  for (const s of [-1, 1]) k.panel(D - .4, 1.15, s * (W / 2 + .01), 3.98, D / 2, plate([['AERO', .55]], '#22303a', '#f4efe2'), s * Math.PI / 2);
  k.box(.5, 4.2, 1.1, 0, 5.2, .9, blue); for (const s of [-1, 1]) k.panel(.95, 3.9, s * .26, 7.3, .9, (c, w, h) => { c.fillStyle = '#f4efe2'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 ${h * .2}px Arial, sans-serif`; [...'AERO'].forEach((l, i) => c.fillText(l, w / 2, h * (.14 + i * .24))); }, s * Math.PI / 2);
  k.box(1.7, 2.3, .5, 0, 0, .3, blue).box(1.5, .9, .1, 0, 1.15, .58, 0x9fb4bb); for (let i = 0; i < 9; i++) k.light(.12, .04, .12, (i - 4) * .9, 3.1, D * .55, 0xffe2b0); return { kit: k };
}
export function collegeSign(y: number): Model {
  const k = new Kit(2354.2, y, 115.2, face(.55, .83)); k.box(7.6, 1.5, .5, 0, 0, 0, 0xc9bfa9).box(8, .16, .7, 0, 1.5, 0, 0x8f8672).box(8.4, .25, 1, 0, -.1, 0, 0x8f8672).panel(6.8, 1.05, 0, .82, .27, plate([['SANTA MONICA COLLEGE', .6], ['1900 PICO BOULEVARD', .26]], '#1f3e6e', '#eee8d8')); k.block(7.6, .8, 0, 0, 1.6); return { kit: k };
}
/** Barrel vault over the hangar footprint. Crown height is the lidar height. */
export function hangar(): Model {
  const k = new Kit(4167.4, 42.5, 252.3, face(.523, .852)), W = 65.6, L = 89.5, c = 9.7, R = (W * W / 4 + c * c) / (2 * c), a0 = Math.asin(W / 2 / R), n = 20, P: number[] = [], pt = (i: number): [number, number] => { const a = -a0 + 2 * a0 * i / n; return [Math.sin(a) * R, Math.cos(a) * R - (R - c)]; };
  for (let i = 0; i < n; i++) { const [x0, y0] = pt(i), [x1, y1] = pt(i + 1), z = L / 2; P.push(x0, y0, z, x1, y1, z, x0, y0, -z, x0, y0, -z, x1, y1, z, x1, y1, -z, x0, y0, z, x0, -.2, z, x1, -.2, z, x0, y0, z, x1, -.2, z, x1, y1, z, x0, y0, -z, x1, -.2, -z, x0, -.2, -z, x0, y0, -z, x1, y1, -z, x1, -.2, -z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); k.add(g, 0xb9bfbf); for (let j = 0; j <= 8; j++) for (let i = 0; i < n; i++) { const [x0, y0] = pt(i), [x1, y1] = pt(i + 1), z = -L / 2 + L * j / 8; k.bar([x0, y0 + .05, z], [x1, y1 + .05, z], .14, 0x9aa1a1, 3); }
  k.panel(26, 3.2, 0, 3, L / 2 + .12, plate([['BARKER HANGAR', .85]], '#24364a', null), 0, 40).panel(26, 3.2, 0, 3, -L / 2 - .12, plate([['BARKER HANGAR', .85]], '#24364a', null), Math.PI, 40); return { kit: k };
}
export function marVista(y: number): Model {
  const k = new Kit(5862, y, 1342.5, face(-.55, .83)); for (const s of [-1, 1]) k.cyl(.07, .08, 3.9, s * 1.55, 0, 0, 0x2f4a55, 7).cyl(.16, .2, .35, s * 1.55, 0, 0, 0x8f8a80, 8).solid(s * 1.55, 0, .15); k.box(3.3, 1.35, .1, 0, 2.45, 0, 0x17506e).bar([-1.7, 3.9, 0], [0, 4.3, 0], .05, 0x2f4a55).bar([1.7, 3.9, 0], [0, 4.3, 0], .05, 0x2f4a55);
  const d = plate([['MAR VISTA', .5], ['LOS ANGELES', .22]], '#ffffff', '#1b6388', .04); k.panel(3.1, 1.2, 0, 3.12, .09, d, 0, 200).panel(3.1, 1.2, 0, 3.12, -.09, d, Math.PI, 200); return { kit: k };
}
