/** Station platforms: where they stand follows the surveyed tracks and ground. Width, canopies, benches and signs are this project's own plain design. */
import * as THREE from 'three';
import { Kit, plate } from '../landmarks/kit';
import { tint } from '../world/props';
import { CLS } from '../world/format';
import type { CollisionWorld } from '../world/collide';
import { LEN, type Line } from './metro';

/** Platform top above the rail, level with the train floor, and the gap from the track's middle to the platform edge. */
export const TOP_Y = .9, EDGE = 1.45, SIDE = 2.8;
const SPAN = 4;
/** One cross-section: middle, top height, unit vector across, half width. */
export interface Cut { x: number; z: number; y: number; rx: number; rz: number; h: number }
/** `track` is the side its train stops on, for a platform with one track. */
export interface Platform { kind: 'centre' | 'side'; track?: number; cuts: Cut[]; ways: { kind: 'ramp' | 'stairs'; cuts: Cut[] }[] }
export interface Station { name: string; x: number; z: number; platforms: Platform[] }

/** Null when the ground around the station is not loaded yet. The ground is NaN past the edge of the map, where no way up is built. */
export function plan(line: Line, pair: number, name: string, ground: (x: number, z: number) => number | null): Station | null {
  const run = line.runs[pair], q = run.stops.find(s => s.name === name), O = line.tracks[pair + 1]; if (!q || !O) return null;
  /** Cross-sections along one track of the pair, with the other track beside them. */
  const along = (k: number) => { const V = k === pair ? O : line.tracks[pair], stop = line.runs[k].stops.find(e => e.name === name)!; const near = (x: number, z: number) => { let b = 0, d = 1e9; for (let i = 0; i < V.p.length; i += 3) { const e = Math.hypot(V.p[i] - x, V.p[i + 1] - z); if (e < d) { d = e; b = i; } } return [V.p[b], V.p[b + 1], V.p[b + 2]]; };
  const A: { p: number[]; o: number[]; rx: number; rz: number; gap: number }[] = [];
  for (let s = stop.s - LEN; s <= stop.s + .1; s += LEN / Math.round(LEN / SPAN)) { const p = line.at(k, s), a = line.at(k, s - 6), b = line.at(k, s + 6), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, rx = -(b[2] - a[2]) / l, rz = (b[0] - a[0]) / l, n = near(p[0], p[2]), gap = (n[0] - p[0]) * rx + (n[1] - p[2]) * rz; A.push({ p: [p[0], p[2], p[1]], o: n, rx, rz, gap }); } return A; };
  const A = along(pair);
  const mid = [...A].map(a => a.gap).sort((a, b) => a - b)[A.length >> 1], wide = Math.abs(mid) > 7, P: Platform[] = [];
  const make = (kind: Platform['kind'], cuts: Cut[], track?: number) => {
    // Heights are eased along the platform so no step is left in it.
    const y = cuts.map(c => c.y); cuts.forEach((c, i) => c.y = (y[Math.max(0, i - 1)] + y[i] + y[Math.min(y.length - 1, i + 1)]) / 3); const ways: Platform['ways'] = [], ends = [0, 1].map(e => { const c = e ? cuts.at(-1)! : cuts[0], d = e ? cuts.at(-2)! : cuts[1], l = Math.hypot(c.x - d.x, c.z - d.z) || 1, ux = (c.x - d.x) / l, uz = (c.z - d.z) / l; return { c, ux, uz, g: ground(c.x + ux * 8, c.z + uz * 8) }; });
    if (ends.some(e => e.g === null) || ends.every(e => Number.isNaN(e.g))) return false; const high = ends.map(e => Number.isNaN(e.g) ? -1e3 : e.c.y - e.g!), up = Math.max(...high) > 2.2;
    ends.forEach((e, i) => { if (high[i] < -999 || up && high[i] < Math.max(...high) - .01) return; const h = Math.min(e.c.h, up ? 1.5 : 1.6), steep = up ? .58 : .09; let L = up ? 2 : 3, g = 0; for (; L < 40; L += .5) { const t = ground(e.c.x + e.ux * L, e.c.z + e.uz * L); if (t === null) return; g = t + .03; if (Math.abs(e.c.y - g) / L <= steep) break; } const n = Math.max(2, Math.ceil(L / 2)); ways.push({ kind: up ? 'stairs' : 'ramp', cuts: Array.from({ length: n + 1 }, (_, k) => ({ x: e.c.x + e.ux * L * k / n, z: e.c.z + e.uz * L * k / n, y: e.c.y + (g - e.c.y) * k / n, rx: e.c.rx, rz: e.c.rz, h })) }); });
    P.push({ kind, track, cuts, ways }); return true;
  };
  if (wide) { if (!make('centre', A.map(a => ({ x: (a.p[0] + a.o[0]) / 2, z: (a.p[1] + a.o[1]) / 2, y: Math.max(a.p[2], a.o[2]) + TOP_Y, rx: a.rx, rz: a.rz, h: Math.max(1.2, Math.min(4.2, Math.abs(a.gap) / 2 - EDGE)) })))) return null; }
  // Side platforms stand where their own train stops, which at some stations is across the junction from the other one.
  else for (const k of [pair, pair + 1]) if (!make('side', along(k).map(a => { const t = -Math.sign(a.gap) * (EDGE + SIDE / 2); return { x: a.p[0] + a.rx * t, z: a.p[1] + a.rz * t, y: a.p[2] + TOP_Y, rx: a.rx, rz: a.rz, h: SIDE / 2 }; }), Math.sign(along(k)[10].gap))) return null;
  const c = A[A.length >> 1]; return { name, x: (c.p[0] + c.o[0]) / 2, z: (c.p[1] + c.o[1]) / 2, platforms: P };
}
const corner = (c: Cut, s: number): [number, number, number] => [c.x + c.rx * c.h * s, c.y, c.z + c.rz * c.h * s];
/** Walkable triangles as x, z, y triples. */
export const floors = (S: Station) => S.platforms.flatMap(p => [p.cuts, ...p.ways.map(w => w.cuts)]).flatMap(L => L.slice(1).flatMap((b, i) => { const a = L[i], [p, q, r, s] = [corner(a, -1), corner(a, 1), corner(b, -1), corner(b, 1)]; return [[p, q, r], [q, s, r]].map(t => t.flatMap(v => [v[0], v[2], v[1]])); }));
/** Handrails beside stairs: line ends and heights. */
const rails = (S: Station) => S.platforms.flatMap(p => p.ways.filter(w => w.kind === 'stairs').flatMap(w => w.cuts.slice(1).flatMap((b, i) => [-1, 1].map(s => [corner(w.cuts[i], s), corner(b, s)] as const))));

function ribbon(L: Cut[], y0: number, y1: number, a: number, b: number): THREE.BufferGeometry {
  const P: number[] = [], quad = (p: number[], q: number[], r: number[], s: number[]) => P.push(...p, ...q, ...r, ...q, ...s, ...r), at = (c: Cut, o: number, y: number) => [c.x + c.rx * o, c.y + y, c.z + c.rz * o];
  L.slice(1).forEach((d, i) => { const c = L[i]; quad(at(c, a, y1), at(c, b, y1), at(d, a, y1), at(d, b, y1)); for (const o of [a, b]) quad(at(c, o, y0), at(c, o, y1), at(d, o, y0), at(d, o, y1)); }); for (const c of [L[0], L.at(-1)!]) quad(at(c, a, y0), at(c, b, y0), at(c, a, y1), at(c, b, y1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.computeVertexNormals(); return g;
}
function model(S: Station): THREE.Group {
  const k = new Kit(0, 0, 0), o = { x: S.x, z: S.z }, shift = (c: Cut): Cut => ({ ...c, x: c.x - o.x, z: c.z - o.z }), part = (g: THREE.BufferGeometry, hex: number) => k.parts.push(tint(g, hex));
  for (const p of S.platforms) {
    const L = p.cuts.map(shift), n = L.length, h = L[n >> 1].h, at = (f: number) => L[Math.round(f * (n - 1))], along = (c: Cut) => Math.atan2(c.rz, -c.rx), deep = p.ways.some(w => w.kind === 'stairs') ? -1.5 : -1.1; part(ribbon(L, deep, 0, -h, h), 0xb9b4aa);
    // Warning strip along every edge where a train stops.
    const inner = (c: Cut) => p.track ?? (Math.sign(-(c.x * c.rx + c.z * c.rz)) || 1); for (const s of p.kind === 'centre' ? [-1, 1] : [inner(at(.5))]) part(ribbon(L, 0, .012, s * (h - .1), s * (h - .65)), 0xd9b23a);
    for (const w of p.ways) { const W = w.cuts.map(shift), a = W[0], b = W.at(-1)!, H = a.y - b.y; if (w.kind === 'ramp') part(ribbon(W, -.5, 0, -a.h, a.h), 0xaaa59b); else { const m = Math.ceil(H / .17); for (let i = 0; i < m; i++) { const f = (i + .5) / m, r = Math.hypot(b.x - a.x, b.z - a.z) / m; k.add(new THREE.BoxGeometry(a.h * 2, .17, r + .04), i % 2 ? 0xb3aea4 : 0xa8a399, a.x + (b.x - a.x) * f, a.y - H * f, a.z + (b.z - a.z) * f, 0, along(a)); } part(ribbon(W, -.5, -.14, -a.h, a.h), 0x8f8b83); }
      for (const s of [-1, 1]) for (let i = 1; i < W.length; i++) { const c = W[i - 1], d = W[i], e = s * (a.h - .05); k.bar([c.x + c.rx * e, c.y + 1, c.z + c.rz * e], [d.x + d.rx * e, d.y + 1, d.z + d.rz * e], .035, 0x5b646a, 6).bar([c.x + c.rx * e, c.y, c.z + c.rz * e], [c.x + c.rx * e, c.y + 1, c.z + c.rz * e], .03, 0x5b646a, 6); } }
    // Canopies, benches and names. The open edge of a side platform stays clear.
    const back = p.kind === 'centre' ? 0 : -inner(at(.5)) * (h - .45);
    for (const f of [.26, .74]) { const c = at(f), r = along(c), ux = -c.rz, uz = c.rx, put = (u: number, v: number): [number, number] => [c.x + ux * u + c.rx * v, c.z + uz * u + c.rz * v]; const rw = Math.min(h * 2 - .4, 5), rc = p.kind === 'centre' ? 0 : back * .25, [cx, cz] = put(0, rc); k.add(new THREE.BoxGeometry(rw, .14, 18), 0x3f5a68, cx, c.y + 3.5, cz, 0, r); k.add(new THREE.BoxGeometry(rw - .5, .1, 17.4), 0xe6e3da, cx, c.y + 3.38, cz, 0, r);
      for (const u of [-7.5, -2.5, 2.5, 7.5]) { const [x, z] = put(u, back); k.cyl(.09, .11, 3.35, x, c.y, z, 0x4a555b, 8); k.solids.push([x + o.x, z + o.z, .12, c.y - .2, c.y + 3]); }
      for (const u of [-5, 5]) { const [x, z] = put(u, back); k.add(new THREE.BoxGeometry(.5, .08, 1.9), 0x7d5f43, x, c.y + .47, z, 0, r).add(new THREE.BoxGeometry(.3, .43, .12), 0x4a555b, x, c.y + .22, z, 0, r); k.solids.push([x + o.x, z + o.z, .35, c.y - .2, c.y + .6]); k.lights.push(tint(new THREE.BoxGeometry(.3, .05, 1.6).rotateY(r).translate(x, c.y + 3.3, z), 0xfff0d2)); }
      const [x, z] = put(0, back); for (const s of [0, Math.PI]) k.panel(3.4, .62, x + Math.sin(r + Math.PI / 2 + s) * .05, c.y + 2.75, z + Math.cos(r + Math.PI / 2 + s) * .05, plate([[S.name, .72]], '#ffffff', '#1f4b78'), r + Math.PI / 2 + s); }
    const e = L[1], r = along(e), x = e.x + e.rx * back, z = e.z + e.rz * back; k.add(new THREE.BoxGeometry(.7, 1.75, .5), 0x35506b, x, e.y + .87, z, 0, r).add(new THREE.BoxGeometry(.5, .35, .52), 0xbfd4dc, x, e.y + 1.35, z, 0, r); k.solids.push([x + o.x, z + o.z, .4, e.y - .2, e.y + 1.8]);
  }
  const g = k.finish(); g.position.set(o.x, 0, o.z); g.userData.solids = k.solids; return g;
}
const home = (x: number, z: number) => `${Math.floor(x / 256)}_${Math.floor(z / 256)}`;
export class Stations {
  group = new THREE.Group(); built = new Map<string, { s: Station; g: THREE.Group }>(); private todo: [number, string][] = []; private night: THREE.Object3D[] = []; onReady?: (s: Station) => void;
  constructor(private line: Line, private world: CollisionWorld, private outside: (id: string) => boolean) { for (let i = 0; i < line.runs.length; i += 2) for (const q of line.runs[i].stops) this.todo.push([i, q.name]); for (const id of world.tiles.keys()) this.tile(id); }
  tile(id: string) {
    for (const b of this.built.values()) this.lay(b.s, b.g, id);
    this.todo = this.todo.filter(([i, n]) => { const s = plan(this.line, i, n, (x, z) => this.world.terrain(x, z) === null ? this.outside(home(x, z)) ? NaN : null : this.world.surface(x, z, 1e3, 0)!.deck ? this.world.terrain(x, z)! + .14 : this.world.surface(x, z, 1e3, 0)!.y); if (!s) return true; const g = model(s); this.group.add(g); g.updateMatrixWorld(true); g.traverse(o => { if (o.userData.night) this.night.push(o); }); this.built.set(n, { s, g }); for (const t of this.world.tiles.keys()) this.lay(s, g, t); this.onReady?.(s); return false; });
  }
  private lay(s: Station, g: THREE.Group, id: string) {
    for (const a of floors(s)) if (home((a[0] + a[3] + a[6]) / 3, (a[1] + a[4] + a[7]) / 3) === id) this.world.floor(id, a, CLS.PLAZA);
    for (const [a, b] of rails(s)) if (home(a[0], a[2]) === id) this.world.fence(id, a[0], a[2], b[0], b[2], Math.min(a[1], b[1]), Math.max(a[1], b[1]) + 1);
    for (const [x, z, r, y0, y1] of g.userData.solids) if (home(x, z) === id) this.world.solid(id, x, z, r, y0, y1);
  }
  update(x: number, z: number, dark: number) { for (const b of this.built.values()) b.g.visible = Math.hypot(b.s.x - x, b.s.z - z) < 900; for (const o of this.night) o.visible = dark > .25; }
  /** A spot to stand on, as close as possible to a point, facing the tracks. */
  stand(name: string, x?: number, z?: number): { x: number; y: number; z: number; yaw: number } | null {
    const s = this.built.get(name)?.s; if (!s) return null; let best: { c: Cut; p: Platform } | null = null, d = 1e9; for (const p of s.platforms) p.cuts.forEach((c, i) => { if (i < 2 || i > p.cuts.length - 3) return; const e = Math.hypot(c.x - (x ?? s.x), c.z - (z ?? s.z)); if (e < d) { d = e; best = { c, p }; } }); if (!best) return null; const { c, p } = best as { c: Cut; p: Platform };
    const t = p.track ?? 1, o = p.kind === 'centre' ? t * Math.min(1, c.h * .45) : t * .25; return { x: c.x + c.rx * o, y: c.y, z: c.z + c.rz * o, yaw: Math.atan2(c.rz, -c.rx) };
  }
}
