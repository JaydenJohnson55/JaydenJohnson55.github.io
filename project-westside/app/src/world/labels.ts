/** Everything that names a place: storefront signs, street blades at corners, floating building names, and the click-to-identify card.
 *  Names come from Overture/OSM. Which wall a sign is on, and its lettering and colour, are approximations: no real logos are used. */
import * as THREE from 'three';
import type { CollisionWorld } from './collide';
import { PART, TILE, heightAt, isLow, type TileRaw } from './format';
import type { Nav } from './nav';
import type { Streamer } from './streamer';
import { LANDMARK_INFO } from '../landmarks';
import { HERO_INFO } from '../heroes/info';
import { inside } from './zones';
import { FURNITURE, propMat } from './props';
import { far } from '../ui/around';

export interface LabelData { groups: string[]; signs: [number, number, number, number, number, number, string, number][]; biz: [number, number, string, number, string, string?][]; buildings: [number, number, number, string, string, number, number][]; addr: [number, number, string][] }
export interface Found { title: string; kind: string; address: string; height: number; measured: boolean; floors: number; tenants: string[]; ring: number[][]; y0: number; y1: number }
type Style = { bg: string; fg: string; font: string };
const F = ['800 {}px Overpass', '700 {}px Georgia, serif', '600 {}px Overpass'], STREET: Style = { bg: '#1d4e7a', fg: '#ffffff', font: F[0] };
/** Board and lettering pairs per business group, muted like painted or enamel shop signs. */
const PAL: [string, string][][] = [
  [['#7c2f26', '#fbf3e4'], ['#22392f', '#f2e9d3'], ['#f4eddd', '#3b2a20'], ['#c98a2b', '#241a10'], ['#26313a', '#f6f1e6'], ['#f7f7f4', '#a03226']],
  [['#1e2226', '#e5c27a'], ['#3c2030', '#f3e3d4'], ['#1c3033', '#e8e2cf']], [['#f6f3ea', '#25333d'], ['#28465a', '#ffffff']],
  [['#f8f8f5', '#1f2529'], ['#23282d', '#ffffff'], ['#35566b', '#ffffff'], ['#e9e2d2', '#4a3527'], ['#5b6b4c', '#fbfaf2']],
  [['#1f4e79', '#ffffff'], ['#f7f8f8', '#1f4e79'], ['#8f2d2a', '#ffffff'], ['#2c3b40', '#eef3f3']], [['#ece7dc', '#2b2b2b'], ['#2d2a33', '#f3eee4']], [['#e8e4d8', '#33424a'], ['#345064', '#ffffff']]];
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = h * 31 + s.charCodeAt(i) >>> 0; return h; };
const KIND = ['House', 'Apartment building', 'Shop building', 'Office building', 'Civic building', 'Industrial building', 'Parking structure', 'Pier building', 'Shed or garage'];

const ONE = { bg: '#15181a', fg: '#f4f4f0', font: '800 {}px Overpass, Arial, sans-serif' }, RED = { bg: '#b3161b', fg: '#f6f6f2', font: '800 {}px Overpass, Arial, sans-serif' };
const LIMIT = { bg: '#f5f5f2', fg: '#15181a', font: '800 {}px Overpass, Arial, sans-serif' };
class Boards {
  cv = document.createElement('canvas'); g = this.cv.getContext('2d')!; pos: number[] = []; nor: number[] = []; uv: number[] = []; idx: number[] = []; private x = 2; private y = 2; private row = 0; private todo: { x: number; y: number; w: number; h: number; t: string; s: Style; edge: boolean }[] = [];
  constructor(private W = 2048) {}
  /** Centre x,y,z; (nx,nz) faces the viewer; the text runs along the wall from the viewer's left to right. */
  board(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, d: number, t: string, s: Style, back = false) {
    const ph = t.includes('\n') ? 128 : h > .5 ? 60 : 48, pw = Math.min(this.W - 4, Math.round(w * ph / h)); if (this.x + pw + 2 > this.W) { this.x = 2; this.y += this.row + 2; this.row = 0; } const px = this.x, py = this.y; this.x += pw + 2; this.row = Math.max(this.row, ph); this.todo.push({ x: px, y: py, w: pw, h: ph, t, s, edge: h > .5 && !t.includes('\n') });
    const rx = nz, rz = -nx, c = (a: number, b: number, e: number): number[] => [x + rx * a * w / 2 + nx * e * d / 2, y + b * h / 2, z + rz * a * w / 2 + nz * e * d / 2];
    const quad = (P: number[][], n: number[], uvs: number[]) => { const o = this.pos.length / 3; for (const p of P) this.pos.push(...p); for (let i = 0; i < 4; i++) this.nor.push(...n); this.uv.push(...uvs); this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const u = [px, py + ph, px + pw, py + ph, px + pw, py, px, py], e = Array.from({ length: 4 }, () => [px + 2, py + 2]).flat();
    quad([c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], [nx, 0, nz], u); if (back) quad([c(1, -1, -1), c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1)], [-nx, 0, -nz], u);
    quad([c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1), c(-1, 1, -1)], [0, 1, 0], e); quad([c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)], [0, -1, 0], e);
    quad([c(1, -1, 1), c(1, -1, -1), c(1, 1, -1), c(1, 1, 1)], [rx, 0, rz], e); quad([c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], [-rx, 0, -rz], e);
  }
  post(x: number, y0: number, y1: number, z: number) { const r = .035, i = this.todo[this.todo.length - 1], e = Array.from({ length: 4 }, () => [i.x + 2, i.y + 2]).flat(); for (const [nx, nz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const tx = nz * r, tz = -nx * r, o = this.pos.length / 3; this.pos.push(x + nx * r - tx, y0, z + nz * r - tz, x + nx * r + tx, y0, z + nz * r + tz, x + nx * r + tx, y1, z + nz * r + tz, x + nx * r - tx, y1, z + nz * r - tz); for (let k = 0; k < 4; k++) this.nor.push(nx, 0, nz); this.uv.push(...e); this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); } }
  mesh(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null {
    if (!this.todo.length) return null; const H = Math.min(4096, this.y + this.row + 2), c = this.g; this.cv.width = this.W; this.cv.height = H;
    for (const b of this.todo) { c.fillStyle = b.s.bg; c.fillRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2); if (!b.edge) { c.strokeStyle = b.s.fg; c.lineWidth = 2; c.strokeRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6); } c.fillStyle = b.s.fg; c.textAlign = 'center'; c.textBaseline = 'middle'; let f = b.h * .62; c.font = b.s.font.replace('{}', String(f)); const tw = c.measureText(b.t).width, m = b.w - 18; if (tw > m) { f = Math.max(b.h * .3, f * m / tw); c.font = b.s.font.replace('{}', String(f)); } if (b.t.includes('\n')) { const L = b.t.split('\n'), u = L.map(q => /^\d+$/.test(q) ? 2.3 : 1), all = u.reduce((p, q) => p + q, 0) + .5; let y = b.y + b.h * .25 / all; L.forEach((q, i) => { const lh = b.h * u[i] / all; c.font = b.s.font.replace('{}', String(Math.min(lh * .92, b.h * .5))); c.fillText(q, b.x + b.w / 2, y + lh * .56, b.w - 10); y += lh; }); } else c.fillText(b.t, b.x + b.w / 2, b.y + b.h * .54, m); }
    const t = new THREE.CanvasTexture(this.cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv.map((v, i) => i & 1 ? 1 - v / H : v / this.W), 2)); g.setIndex(this.idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0 })); m.matrixAutoUpdate = false; return m;
  }
}

/** Index of the building (tile-local id) whose footprint contains the point, or -1. */
export function buildingAt(r: TileRaw, x: number, z: number): number {
  const X = (x - r.tx * TILE) * 50, Z = (z - r.tz * TILE) * 50, P = r.bpart;
  for (let p = 0; p < P.length; p += 9) { if (P[p + 7] & (PART.UPPER | PART.REMOVED)) continue; const s = r.bring[P[p] * 2], n = r.bring[P[p] * 2 + 1]; let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const ax = r.bpts[(s + i) * 2], az = r.bpts[(s + i) * 2 + 1], bx = r.bpts[(s + j) * 2], bz = r.bpts[(s + j) * 2 + 1]; if (az > Z !== bz > Z && X < (bx - ax) * (Z - az) / (bz - az) + ax) c = !c; } if (c) return P[p + 8]; }
  return -1;
}

const VEH = /^(primary|secondary|tertiary|residential|unclassified|living_street|trunk)/;
interface Tag { kind?: string; x: number; y: number; z: number; t: string; sub: string; big: boolean; rank: number; far: number; nx?: number; nz?: number }
interface Pool { el: HTMLElement; tag: Tag | null }

export class Labels {
  group = new THREE.Group(); on = true; private by = new Map<string, LabelData['signs']>(); private meshes = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>>(); private corners = new Map<string, { n: number; a: string; b: string }[]>(); private tags: Tag[] = []; private pool: Pool[] = []; private t = 0; private v = new THREE.Vector3(); private outline: THREE.LineSegments; private nav: Nav | null = null; /** The place the player is in; its own buildings are named first. */ zone: number[][] | null = null; metric = false; /** Screen width taken by an open panel on the left. */ left = 0; private own = new WeakMap<Tag, number[][] | null>();
  private mine(t: Tag) { if (!this.zone) return false; if (this.own.get(t) === this.zone) return true; if (!inside(t.x, t.z, this.zone)) return false; this.own.set(t, this.zone); return true; }
  constructor(private world: CollisionWorld, private stream: Streamer, private data: LabelData, private host: HTMLElement) {
    for (const s of data.signs) { const k = `${Math.floor(s[0] / TILE)}_${Math.floor(s[1] / TILE)}`; let l = this.by.get(k); if (!l) this.by.set(k, l = []); l.push(s); }
    for (const [x, z, y, n, kind, , area] of data.buildings) if (n) this.tags.push({ kind, x, z, y: y + 2.5, t: n, sub: '', big: true, rank: /parking|kiosk|retail|industrial|apartments|residential/.test(kind) ? 14 : Math.sqrt(area) * .6 + 20, far: Math.min(650, 180 + Math.sqrt(area) * 6) });
    for (const h of HERO_INFO) { const k = this.tags.findIndex(t => Math.hypot(t.x - h.x, t.z - h.z) < 45 && (t.t.includes(h.name) || h.name.includes(t.t))); const old = k < 0 ? null : this.tags.splice(k, 1)[0]; this.tags.push({ x: h.x, z: h.z, y: old?.y ?? NaN, t: h.name, sub: '', kind: old?.kind, big: true, rank: /Parking/.test(h.name) ? 16 : 95, far: 600 }); }
    for (const l of LANDMARK_INFO) if (!/unmapped|furniture|rail|booths|overlook|crown|arch$|tower$/.test(l.name) && !this.tags.some(t => Math.hypot(t.x - l.x, t.z - l.z) < 40 && t.t.split(' ')[0] === l.name.split(' ')[0])) this.tags.push({ x: l.x, z: l.z, y: NaN, t: l.name, sub: 'landmark', big: true, rank: 90, far: 500 });
    for (const s of data.signs) this.tags.push({ x: s[0] + s[3] * .3, z: s[1] + s[4] * .3, y: s[2] + .75, t: s[6], sub: '', big: false, rank: 10, far: 48, nx: s[3], nz: s[4] });
    for (let i = 0; i < 14; i++) { const el = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); el.append(b, s); el.hidden = true; host.append(el); this.pool.push({ el, tag: null }); }
    this.outline = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc247 })); this.outline.frustumCulled = false; this.outline.visible = false; this.group.add(this.outline);
    for (const l of stream.live.values()) this.tile(l.raw);
  }
  private limits = new Map<string, any[][]>(); private real = new Map<string, any[][]>(); private stops = new Map<string, number[][]>(); private oneWay: number[][] = [];
  /** Signs from the pipeline: `real` and `stops` stand where the City of Los Angeles recorded them, `limits` where this project put them. */
  setSigns(d: { limits: number[][]; real: any[][]; stops: number[][] }) { const put = (m: Map<string, any[][]>, l: any[][]) => { for (const q of l) { const id = `${Math.floor(q[0] / TILE)}_${Math.floor(q[1] / TILE)}`, k = m.get(id); k ? k.push(q) : m.set(id, [q]); } }; put(this.limits, d.limits); put(this.real, d.real); put(this.stops, d.stops); this.oneWay = d.real.filter(q => /^one/.test(q[4])); for (const l of this.stream.live.values()) this.tile(l.raw); }
  /** Street blades need the road graph, which arrives separately. */
  setNav(nav: Nav) {
    this.nav = nav; const used = new Map<string, [number, number][]>();
    nav.nodes.forEach((p, i) => { const names = [...new Set(nav.adj[i].map(a => nav.edges[a.e]).filter(e => e.name && VEH.test(e.cls) && !(e.fl & 24)).map(e => e.name))]; if (names.length < 2) return; const k = names.slice(0, 2).sort().join('|'), u = used.get(k) ?? []; if (u.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 45)) return; u.push([p[0], p[1]]); used.set(k, u); const id = `${Math.floor(p[0] / TILE)}_${Math.floor(p[1] / TILE)}`; let c = this.corners.get(id); if (!c) this.corners.set(id, c = []); c.push({ n: i, a: names[0], b: names[1] }); });
    for (const l of this.stream.live.values()) this.tile(l.raw);
  }
  tile(raw: TileRaw) {
    const id = `${raw.tx}_${raw.tz}`, old = this.meshes.get(id); if (old) this.drop(id, old); const B = new Boards();
    for (const [x, z, y, nx, nz, w, t, g] of this.by.get(id) ?? []) { const h = hash(t), p = PAL[g][h % PAL[g].length]; B.board(x, y, z, nx, nz, w, .72, .16, t, { bg: p[0], fg: p[1], font: F[(h >>> 5) % 3] }); }
    // The city's points are a few metres loose, and some fall in the road. Those step out to the nearest kerb; no pole carries the same sign twice or more than three.
    const poles = new Map<string, { at: [number, number] | null; has: Set<string> }>();
    for (const [x0, z0, nx, nz, kind, text] of this.real.get(id) ?? []) { const key = `${Math.round(x0 / 1.5)},${Math.round(z0 / 1.5)}`; let p = poles.get(key); if (!p) poles.set(key, p = { at: this.kerb(x0, z0), has: new Set() }); if (!p.at || p.has.has(text) || p.has.size > 2) continue; const up = p.has.size, [x, z] = p.at; p.has.add(text); const y = heightAt(raw.height, x - raw.tx * TILE, z - raw.tz * TILE) + .14, one = /^one/.test(kind), red = /^(dne|wrong|red)$/.test(kind), h = one ? .31 : .76, top = y + 2.3 + up * .82; B.board(x + nx * .05, top, z + nz * .05, nx, nz, one ? .92 : red ? .76 : .61, h, .03, text, one ? ONE : red ? RED : LIMIT); if (!up) B.post(x, y, y + 2.62, z); }
    for (const [x, z, nx, nz, mph] of this.limits.get(id) ?? []) { if (this.world.resolve(x, z, 0, .25, 40).hit || isLow(this.world.classAt(x, z))) continue; const y = heightAt(raw.height, x - raw.tx * TILE, z - raw.tz * TILE) + .14; B.board(x, y + 2.3, z, nx, nz, .61, .76, .04, `SPEED\nLIMIT\n${mph}`, LIMIT); B.post(x - nx * .05, y, y + 2.6, z - nz * .05); }
    if (this.nav) for (const c of this.corners.get(id) ?? []) {
      const nv = this.nav, P = nv.nodes[c.n], dir = (n: string) => { const a = nv.adj[c.n].find(a => nv.edges[a.e].name === n && VEH.test(nv.edges[a.e].cls))!, e = nv.edges[a.e], q = e.pts, i = a.fwd ? 0 : q.length - 2, j = a.fwd ? 2 : q.length - 4, l = Math.hypot(q[j] - q[i], q[j + 1] - q[i + 1]) || 1; return [(q[j] - q[i]) / l, (q[j + 1] - q[i + 1]) / l, e.w]; };
      const a = dir(c.a), b = dir(c.b), cr = Math.abs(a[0] * b[1] - a[1] * b[0]); if (cr < .35) continue; let spot: number[] | null = null;
      for (const ex of [1, 2.2, 3.6, 5.5]) { for (const [s, t] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = P[0] + (a[0] * s * (b[2] / 2 + ex) + b[0] * t * (a[2] / 2 + ex)) / cr, z = P[1] + (a[1] * s * (b[2] / 2 + ex) + b[1] * t * (a[2] / 2 + ex)) / cr, k = this.world.has(x, z) ? this.world.classAt(x, z) : 1; if (this.world.has(x, z) && !isLow(k) && !this.world.resolve(x, z, 0, .3, 40).hit) { spot = [x, z]; break; } } if (spot) break; }
      if (!spot || Math.floor(spot[0] / TILE) !== raw.tx || Math.floor(spot[1] / TILE) !== raw.tz) continue; const y = heightAt(raw.height, spot[0] - raw.tx * TILE, spot[1] - raw.tz * TILE) + .14;
      // One-way signs come from the mapped traffic direction; which corner carries them is this project's choice.
      let low = 2.45; for (const n of [c.a, c.b]) { if (this.oneWay.some(q => Math.hypot(q[0] - P[0], q[1] - P[1]) < 60)) break; const E = nv.adj[c.n].map(q => ({ e: nv.edges[q.e], out: q.fwd })).filter(q => q.e.name === n && VEH.test(q.e.cls)); const w1 = E.find(q => q.out && q.e.fl & 512 && q.e.fl & 256); if (!w1 || E.some(q => !(q.e.fl & 512))) continue; const p = w1.e.pts, l = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1, ux = (p[2] - p[0]) / l, uz = (p[3] - p[1]) / l; for (const s of [1, -1]) { const nx = -uz * s, nz = ux * s, right = nz * ux - nx * uz > 0; B.board(spot[0], y + low, spot[1], nx, nz, .92, .31, .05, right ? 'ONE WAY →' : '← ONE WAY', { bg: '#15181a', fg: '#f4f4f0', font: '800 {}px Overpass, Arial, sans-serif' }); } low -= .36; }
      [[a, c.a], [b, c.b]].forEach(([d, n]: any, i) => { const w = Math.max(1.5, Math.min(3.4, .185 * short(n).length + .5)); B.board(spot![0], y + 3.0 + i * .54, spot![1], -d[1], d[0], w, .5, .04, short(n), STREET, true); }); B.post(spot[0], y, y + 3.85, spot[1]);
    }
    { const old = this.octs.get(id); if (old) { this.group.remove(old); old.dispose(); this.octs.delete(id); } const l = this.stops.get(id); if (l) { const o = new THREE.InstancedMesh(FURNITURE[2], propMat, l.length), M = new THREE.Matrix4(); l.forEach(([x0, z0, nx, nz], i) => { const [x, z] = this.kerb(x0, z0) ?? [x0, -1e5]; M.makeRotationY(Math.atan2(nx, nz)).setPosition(x, heightAt(raw.height, x - raw.tx * TILE, z - raw.tz * TILE) + .1, z); o.setMatrixAt(i, M); }); o.castShadow = true; o.computeBoundingSphere(); this.octs.set(id, o); this.group.add(o); } }
    const m = B.mesh(); if (m) { this.meshes.set(id, m); this.group.add(m); m.updateMatrixWorld(); }
  }
  /** The nearest spot off the road, or null when there is none within 13 m. */
  private kerb(x: number, z: number): [number, number] | null { const free = (a: number, b: number) => { const k = this.world.classAt(a, b); return k >= 0 && !isLow(k) && !this.world.resolve(a, b, 0, .12, 60).hit; }; if (free(x, z)) return [x, z]; for (let r = .8; r < 13; r += .8) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (free(u, v)) return [x + Math.cos(a) * (r + .5), z + Math.sin(a) * (r + .5)]; } return null; }
  private octs = new Map<string, THREE.InstancedMesh>();
  private drop(id: string, m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>) { this.group.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); this.meshes.delete(id); const o = this.octs.get(id); if (o) { this.group.remove(o); o.dispose(); this.octs.delete(id); } }
  private boxes = new WeakMap<TileRaw, Float32Array>();
  /** Per building: footprint bounds, full height including upper tiers, id. */
  private bounds(r: TileRaw) { let v = this.boxes.get(r); if (!v) { const m = new Map<number, number[]>(), P = r.bpart; for (let p = 0; p < P.length; p += 9) { const o = m.get(P[p + 8]) ?? [1e9, 1e9, -1e9, -1e9, -1e9]; m.set(P[p + 8], o); o[4] = Math.max(o[4], (P[p + 3] + P[p + 4]) / 100); if (P[p + 7] & PART.UPPER) continue; const s = r.bring[P[p] * 2], n = r.bring[P[p] * 2 + 1]; for (let i = s; i < s + n; i++) { const x = r.tx * TILE + r.bpts[i * 2] / 50, z = r.tz * TILE + r.bpts[i * 2 + 1] / 50; o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], z); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], z); } } v = Float32Array.from([...m].flatMap(([k, o]) => [...o, k])); this.boxes.set(r, v); } return v; }
  /** Is the tag in view, or is a building in the way? The tag's own building never hides it. */
  private clear(c: THREE.Vector3, t: Tag, y: number) {
    const L = Math.hypot(t.x - c.x, t.z - c.z), N = Math.ceil(L / 5); for (let i = 1; i < N; i++) { const f = i / N, x = c.x + (t.x - c.x) * f, z = c.z + (t.z - c.z) * f, h = c.y + (y - c.y) * f; for (const l of this.stream.live.values()) { if (Math.abs(x - (l.tx + .5) * TILE) > 200 || Math.abs(z - (l.tz + .5) * TILE) > 200) continue; const v = this.bounds(l.raw); for (let k = 0; k < v.length; k += 6) if (h < v[k + 4] && x > v[k] && x < v[k + 2] && z > v[k + 1] && z < v[k + 3] && !(t.x > v[k] && t.x < v[k + 2] && t.z > v[k + 1] && t.z < v[k + 3]) && buildingAt(l.raw, x, z) === v[k + 5]) return false; } } return true;
  }
  update(cam: THREE.PerspectiveCamera, w: number, h: number, now: number, night: number, show: boolean) {
    for (const [id, m] of this.meshes) { const l = this.stream.live.get(id); if (!l) { this.drop(id, m); continue; } m.visible = Math.hypot((l.tx + .5) * TILE - cam.position.x, (l.tz + .5) * TILE - cam.position.z) < this.stream.detailRadius + 180; m.material.emissiveIntensity = night * .75; }
    if (!this.on || !show) { for (const p of this.pool) { p.el.hidden = true; p.tag = null; } return; }
    const pr = (t: Tag) => { const c = cam.position, y = t.big ? Math.min(t.y, c.y + Math.max(5, Math.hypot(t.x - c.x, t.z - c.z) * .32)) : t.y, v = this.v.set(t.x, y, t.z).project(cam); const sy = (1 - v.y) * h / 2; return v.z > 1 ? null : [(v.x + 1) * w / 2, t.big && sy > -h && Math.hypot(t.x - c.x, t.z - c.z) < 200 ? Math.max(sy, 146) : sy]; };
    if (now - this.t > 220) {
      this.t = now; const c = cam.position, pick: { t: Tag; x: number; y: number; w: number }[] = [], cand: [number, Tag][] = [];
      for (const t of this.tags) { const d = Math.hypot(t.x - c.x, t.z - c.z); const mine = t.big && this.mine(t); if (d > (mine ? Math.max(t.far, 420) : t.far) || t.big && d < 9 || !this.world.has(t.x, t.z)) continue; if (Number.isNaN(t.y)) { const r = this.stream.live.get(`${Math.floor(t.x / TILE)}_${Math.floor(t.z / TILE)}`)?.raw, b = r ? [...this.near(r)].map(q => [q, buildingAt(q, t.x, t.z)] as const).find(q => q[1] >= 0) : undefined; t.y = b ? this.span(b[0], b[1])[1] + 2.5 : (this.world.surface(t.x, t.z, 1e3, 0)?.y ?? 0) + 12; } if (!t.big && d < 20 && ((c.x - t.x) * (t.nx ?? 0) + (c.z - t.z) * (t.nz ?? 0)) > d * .6) continue; cand.push([(t.big ? d / (t.rank * (mine ? 9 : 3)) + (this.zone && !mine ? 1.2 : 0) : .2 + d / 60) - (this.pool.some(p => p.tag === t) ? .15 : 0), t]); }
      cand.sort((a, b) => a[0] - b[0]); let big = 0, small = 0;
      for (const [, t] of cand) { if (t.big ? big >= 7 : small >= 6) continue; const p = pr(t); if (!p || p[0] - (t.t.length * (t.big ? 8.4 : 7) + 24) / 2 < Math.max(4, this.left) || p[0] + (t.t.length * (t.big ? 8.4 : 7) + 24) / 2 > w - 4 || p[0] > w - 40 || p[1] < (t.big ? 132 : 100) || p[1] > h - 60) continue; const tw = t.t.length * (t.big ? 8.4 : 7) + 24; if (pick.some(q => Math.abs(q.x - p[0]) < (q.w + tw) / 2 + 4 && Math.abs(q.y - p[1]) < 40) || !(t.big && this.mine(t) && Math.hypot(t.x - c.x, t.z - c.z) < 170) && !this.clear(c, t, t.y)) continue; pick.push({ t, x: p[0], y: p[1], w: tw }); t.big ? big++ : small++; if (big >= 7 && small >= 6) break; }
      for (const p of this.pool) if (p.tag && !pick.some(q => q.t === p.tag)) { p.tag = null; p.el.hidden = true; }
      for (const q of pick) if (!this.pool.some(p => p.tag === q.t)) { const p = this.pool.find(p => !p.tag); if (!p) break; p.tag = q.t; p.el.hidden = false; p.el.className = q.t.big ? 'big' : ''; p.el.children[0].textContent = q.t.t; p.el.children[1].textContent = q.t.sub; }
    }
    for (const p of this.pool) if (p.tag) { if (p.tag.big) { const s = far(Math.hypot(p.tag.x - cam.position.x, p.tag.z - cam.position.z), this.metric), e = p.el.children[1]; if (e.textContent !== s) e.textContent = s; } const q = pr(p.tag); if (!q) { p.el.hidden = true; p.tag = null; continue; } p.el.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) translate(-50%,-100%)`; }
  }
  /** What building is under a screen ray? Returns only public facts; homes are never given an address. */
  identify(ray: THREE.Ray): Found | null {
    let raw: TileRaw | undefined, id = -1;
    for (let d = .5, st = .4; d < 420; d += st) {
      st = d < 60 ? .3 : .8; const x = ray.origin.x + ray.direction.x * d, y = ray.origin.y + ray.direction.y * d, z = ray.origin.z + ray.direction.z * d; const r = this.stream.live.get(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`)?.raw; if (!r) break;
      for (const q of this.near(r)) { const b = buildingAt(q, x, z); if (b < 0) continue; const [y0, y1] = this.span(q, b); if (y >= y0 - 1 && y <= y1) { raw = q; id = b; break; } } if (raw) break; const g = this.world.terrain(x, z); if (g !== null && y < g - .3) break;
    }
    return this.describe(raw, id);
  }
  /** The same facts for the building at a point on the map. */
  at(x: number, z: number): Found | null { const r = this.stream.live.get(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`)?.raw; if (r) for (const q of this.near(r)) { const b = buildingAt(q, x, z); if (b >= 0) return this.describe(q, b); } return null; }
  private describe(raw: TileRaw | undefined, id: number): Found | null {
    if (!raw) { this.outline.visible = false; return null; }
    const P = raw.bpart, X = raw.tx * TILE, Z = raw.tz * TILE; let sty = 0, fl = 0, ring: number[][] = []; for (let p = 0; p < P.length; p += 9) if (P[p + 8] === id && !(P[p + 7] & PART.UPPER)) { sty = P[p + 5]; fl = P[p + 7]; const s = raw.bring[P[p] * 2], n = raw.bring[P[p] * 2 + 1]; ring = Array.from({ length: n }, (_, i) => [X + raw!.bpts[(s + i) * 2] / 50, Z + raw!.bpts[(s + i) * 2 + 1] / 50]); break; }
    const [y0, y1] = this.span(raw, id), inside = (x: number, z: number) => Math.abs(x - ring[0][0]) < 400 && Math.abs(z - ring[0][1]) < 400 && buildingAt(raw!, x, z) === id;
    const b = this.data.buildings.find(b => inside(b[0], b[1])), tn = this.data.biz.filter(b => inside(b[0], b[1])).map(b => b[2]), ad = this.data.addr.find(a => inside(a[0], a[1])), hero = HERO_INFO.find(l => inside(l.x, l.z)), lm = hero ?? LANDMARK_INFO.find(l => inside(l.x, l.z));
    const kind = b && b[4] !== 'building' ? b[4][0].toUpperCase() + b[4].slice(1) : KIND[sty] ?? 'Building', name = hero?.name || b?.[3] || lm?.name || (tn.length === 1 ? tn[0] : '');
    const v: number[] = []; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; for (const y of [y0 + .3, y1 + .15]) v.push(p[0], y, p[1], q[0], y, q[1]); v.push(p[0], y0 + .3, p[1], p[0], y1 + .15, p[1]); }); this.outline.geometry.dispose(); this.outline.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); this.outline.visible = true;
    const lived = sty === 0 || sty === 1 || sty === 8 || /resid|apart|house|dorm|terrace|detached/i.test(kind), safe = lived && /^\d+\s/.test(name) ? '' : name;   // homes never show an address
    return { title: safe || (!lived && ad?.[2]) || kind, kind, address: ad && name && !lived ? ad[2] : '', height: y1 - y0, measured: !(fl & PART.ESTIMATED), floors: b?.[5] ?? 0, tenants: tn.filter(t => t !== name), ring, y0, y1 };
  }
  deselect() { this.outline.visible = false; }
  /** A footprint can stick out past the tile that owns it. */
  private *near(r: TileRaw) { yield r; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = this.stream.live.get(`${r.tx + i}_${r.tz + j}`)?.raw; if (q) yield q; } }
  private span(r: TileRaw, id: number): [number, number] { const P = r.bpart; let a = 1e9, b = -1e9; for (let p = 0; p < P.length; p += 9) if (P[p + 8] === id) { a = Math.min(a, P[p + 2] / 100); b = Math.max(b, (P[p + 3] + P[p + 4]) / 100); } return [a, b]; }
}
const short = (n: string) => n.replace(/ Avenue$/, ' Ave').replace(/ Boulevard$/, ' Blvd').replace(/ Street$/, ' St').replace(/ Drive$/, ' Dr').replace(/ Place$/, ' Pl').replace(/ Court$/, ' Ct').replace(/ Road$/, ' Rd');

const SHOP = ['food and drink', 'bar', 'hotel', 'shop', 'service', 'arts and culture', 'public place'];
/** Extra search entries in the same shape as places.json: name, kind, x, z, confidence. */
export const searchable = (d: LabelData): [string, string, number, number, number][] => [...HERO_INFO.map(h => [h.name, 'building', h.x, h.z, 1] as [string, string, number, number, number]), ...LANDMARK_INFO.filter(l => !/unmapped|furniture|rail|booths|crown|entrance tower/.test(l.name)).map(l => [l.name, 'landmark', l.x, l.z, 1] as [string, string, number, number, number]), ...d.buildings.filter(b => b[3]).map(b => [b[3], b[4], b[0], b[1], .95] as [string, string, number, number, number]), ...d.addr.map(a => [a[2], 'address', a[0], a[1], .7] as [string, string, number, number, number]), ...d.biz.map(b => [b[2], b[5] || SHOP[b[3]], b[0], b[1], .8] as [string, string, number, number, number])];
