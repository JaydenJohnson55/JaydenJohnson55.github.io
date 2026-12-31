/**
 * Deterministic traffic, cyclists and pedestrians. Renderer-free: runs the same in the browser and in Node.
 *
 * Fixed 30 Hz step, one seeded generator, no wall clock. The only outside inputs are the focus point, the night
 * factor, the density, and which map tiles are loaded (agents are dropped where the ground is unknown).
 */
import { EF, type Edge, type Nav } from '../world/nav';
import type { CollisionWorld } from '../world/collide';
import { Roads, hash, laneOffset, type Seg } from './roads';

export const H = 1 / 30, CARS = 140, PEOPLE = 200, BIKES = 25;
const DROP = 420, SPAWN0 = 180, SPAWN1 = 400, PDROP = 330, PSPAWN1 = 310;
export function mulberry32(a: number) { const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return Object.assign(f, { state: () => a >>> 0 }); }

export const enum Body { Sedan, Suv, Van, Bus, Bike }
export const BODY = [{ len: 4.7, wid: 1.84, axle: 1.4, a: 1.9 }, { len: 4.9, wid: 1.96, axle: 1.45, a: 1.7 }, { len: 5.8, wid: 2.06, axle: 1.8, a: 1.4 }, { len: 11.6, wid: 2.5, axle: 3.1, a: 1.0 }, { len: 1.8, wid: .6, axle: .5, a: 1.1 }];
/** Paint, weighted toward the white/black/grey/silver mix seen on Los Angeles streets. */
export const PAINT = [0xeceeed, 0xeceeed, 0xe4e5e2, 0x17191b, 0x17191b, 0x202326, 0x5b6064, 0x74797d, 0xa9aeb1, 0xb9bdbf, 0x1f3f70, 0x2f5f94, 0x8f1f1f, 0x6b1b20, 0x7a7465, 0x31493c];
const SKIN = [0xf0c8a6, 0xe0ac82, 0xc68a5e, 0xa56b43, 0x7d4e30, 0x553423], SHIRT = [0xf2f0ea, 0x2b2f36, 0x3f6d9c, 0xb8453c, 0xe0b04a, 0x5c8a64, 0x9b9ea3, 0xd98f78, 0x6a5287, 0x87b4c9, 0x1f3550, 0xc9bda6], PANTS = [0x2c3a52, 0x3e5573, 0x22252a, 0x8a7a5f, 0x5b5f66, 0xcfc8b8, 0x46503f], HAIR = [0x1c1613, 0x2b1d14, 0x4a3020, 0x7a5532, 0xb08c55, 0x8e8b86];

interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; px: number; py: number; pz: number; pyaw: number; ppitch: number; dead: boolean; id: number }
export interface Car extends Pose { body: Body; seg: Seg; s: number; v: number; acc: number; v0: number; plan: Seg[]; trail: Seg[]; grants: { conn: Seg; at: number }[]; odo: number; stuck: number; wait: number; limit: number; brake: boolean; paint: number; look: number[]; byPlayer: boolean; side: number; want: number; block: number; steer: number; why: string }
export interface Walker extends Pose { bike: boolean; e: number; dir: 1 | -1; s: number; lat: number; v0: number; v: number; phase: number; wait: number; next: { e: number; dir: 1 | -1 } | null; look: number[]; scale: number }
interface Path { cum: Float32Array; y: Float64Array; ds: number }
interface XInfo { signal: ReturnType<Roads['clusterOf']['get']> | null; x: number; z: number }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export class Traffic {
  cars: Car[] = []; people: Walker[] = []; roads: Roads; density = 0; time = 0; steps = 0; version = 0; dropped = 0; acc = 0;
  private rng; private nid = 1; private fx = 1e9; private fz = 1e9; private fy = 0; private fvx = 0; private fvz = 0; private cx = 1e9; private cz = 1e9; private filling = 0; private laneC: { s: Seg; w: number }[] = []; private laneW = 0; private walkC: { e: number; w: number }[] = []; private walkW = 0; private cycC: { e: number; w: number }[] = []; private cycW = 0; private paths = new Map<number, Path>(); private xinfo = new Map<number, XInfo>(); private kind: Uint8Array; private wgt: Float32Array; private crossers: { x: number; y: number; z: number }[] = []; /** Trains on and near level crossings. */ hazards: { x: number; y: number; z: number }[] = []; private night = 0;

  constructor(public nav: Nav, public world: CollisionWorld, public seed: number) {
    this.rng = mulberry32(seed); this.roads = new Roads(nav, seed);
    // Busy-ness of nearby streets decides how many people use an unnamed pavement.
    const busy = new Map<number, number>(), cell = (x: number, z: number) => (Math.floor(x / 32) + 4096) * 8192 + Math.floor(z / 32) + 4096;
    for (const l of this.roads.links) for (let i = 0; i + 3 < l.pts.length; i += 2) { const n = Math.ceil(Math.hypot(l.pts[i + 2] - l.pts[i], l.pts[i + 3] - l.pts[i + 1]) / 16) || 1; for (let k = 0; k <= n; k++) { const c = cell(l.pts[i] + (l.pts[i + 2] - l.pts[i]) * k / n, l.pts[i + 1] + (l.pts[i + 3] - l.pts[i + 1]) * k / n); if ((busy.get(c) ?? 0) < l.rank) busy.set(c, l.rank); } }
    this.kind = new Uint8Array(nav.edges.length); this.wgt = new Float32Array(nav.edges.length);
    nav.edges.forEach((e, i) => { if (e.fl & (EF.TUNNEL | EF.PRIVATE) || e.len < .3 || e.a === e.b) return; const pier = e.name === 'Santa Monica Pier', m = (e.pts.length >> 2) * 2;
      if (e.cls === 'cycleway') { this.kind[i] = 2; this.wgt[i] = e.len; }
      else if (e.fl & EF.WALK && (pier || e.cls === 'footway' || e.cls === 'footway:sidewalk' || e.cls === 'footway:crosswalk' || e.cls === 'pedestrian' || e.cls === 'path' || e.cls === 'steps')) { this.kind[i] = e.cls === 'footway:crosswalk' ? 3 : 1;
        const b = busy.get(cell(e.pts[m], e.pts[m + 1])) ?? 1; let w = b >= 3 ? 1.1 : b === 2 ? .8 : .22; if (e.name === '3rd Street Promenade') w = 26; else if (pier) w = 12; else if (e.name === 'Ocean Front Walk') w = 7; else if (e.cls === 'pedestrian') w = 5; else if (Math.hypot(e.pts[m] + 230, e.pts[m + 1] - 560) < 200) w = Math.max(w, 3); if (e.cls === 'path' || e.cls === 'steps') w *= .4; this.wgt[i] = this.kind[i] === 3 ? 0 : w * e.len; } });
  }

  setDensity(d: number) { this.density = Math.max(0, Math.min(1, d || 0)); if (!this.density) { this.clear(); return; } const [c, b, p] = this.targets(); this.trim(this.cars, k => k.body !== Body.Bike, c); this.trim(this.cars, k => k.body === Body.Bike, b); this.trim(this.people, k => !k.bike, p); this.sweep(); }
  private targets() { const d = this.density; return [Math.round(CARS * d * (1 - .35 * this.night)), Math.round(BIKES * d * (1 - .6 * this.night)), Math.round(PEOPLE * d * (1 - .65 * this.night))]; }
  private trim<T extends Pose>(a: T[], f: (k: T) => boolean, n: number, min = 0) { let q = a.filter(k => f(k) && !k.dead); if (q.length <= n) return; const d = (k: T) => Math.hypot(k.x - this.fx, k.z - this.fz); q = q.sort((x, y) => d(y) - d(x) || x.id - y.id).slice(0, q.length - n); for (const k of q) if (d(k) >= min) k.dead = true; }
  clear() { for (const c of this.cars) c.dead = true; for (const p of this.people) p.dead = true; this.sweep(); this.acc = 0; this.cx = 1e9; }

  update(dt: number, x: number, y: number, z: number, night = 0) {
    if (!this.density) return; this.night = Math.max(0, Math.min(1, night)); this.acc = Math.min(this.acc + dt, .15);
    const n = Math.floor(this.acc / H + 1e-6); if (!n) return;
    const jump = Math.hypot(x - this.fx, z - this.fz), vx = (x - this.fx) / (n * H), vz = (z - this.fz) / (n * H);
    if (jump > 150) { this.filling = 240; this.fvx = this.fvz = 0; } else if (Math.hypot(vx, vz) < 25) { this.fvx += (vx - this.fvx) * .4; this.fvz += (vz - this.fvz) * .4; }
    this.fx = x; this.fy = y; this.fz = z; for (let i = 0; i < n; i++) { this.acc -= H; this.step(); } if (this.acc < 0) this.acc = 0;
  }

  private step() {
    this.time += H; this.steps++;
    if (Math.hypot(this.fx - this.cx, this.fz - this.cz) > 40) this.candidates();
    const hr = this.steps % 45 === 0; if (hr) { const [c, b, p] = this.targets(); this.trim(this.cars, k => k.body !== Body.Bike, c, SPAWN0); this.trim(this.cars, k => k.body === Body.Bike, b, SPAWN0); this.trim(this.people, k => !k.bike, p, SPAWN0); }
    this.populate();
    this.crossers.length = 0; for (const h of this.hazards) this.crossers.push(h); for (const p of this.people) if (this.kind[p.e] === 3) this.crossers.push(p);
    for (const c of this.cars) this.think(c); for (const c of this.cars) this.drive(c);
    for (const p of this.people) this.walk(p);
    this.sweep();
  }

  // ---------------------------------------------------------------- population
  private candidates() {
    const x = this.cx = this.fx, z = this.cz = this.fz, R = SPAWN1 + 40; this.laneC = []; this.laneW = 0;
    const W = [0, .3, .8, 1.2, 1.3, 1.5, 1.8];
    for (const s of this.roads.lanes) { const l = s.link!; if (l.x0 > x + R || l.x1 < x - R || l.z0 > z + R || l.z1 < z - R) continue; const w = Math.min(s.len, 500) * W[l.rank]; if (w <= 0) continue; this.laneW += w; this.laneC.push({ s, w: this.laneW }); }
    this.walkC = []; this.cycC = []; this.walkW = this.cycW = 0; const E = this.nav.edges;
    for (let i = 0; i < E.length; i++) { const w = this.wgt[i]; if (!w) continue; const p = E[i].pts, dx = p[0] - x, dz = p[1] - z; if (dx * dx + dz * dz > 360 * 360) continue; if (this.kind[i] === 2) this.cycC.push({ e: i, w: this.cycW += w }); else this.walkC.push({ e: i, w: this.walkW += w }); }
  }
  private pick<T extends { w: number }>(a: T[], total: number): T | null { if (!a.length) return null; const r = this.rng() * total; let lo = 0, hi = a.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; a[m].w < r ? lo = m + 1 : hi = m; } return a[lo]; }
  private populate() {
    const [nc, nb, np] = this.targets(); let c = 0, b = 0, p = 0; for (const k of this.cars) k.body === Body.Bike ? b++ : c++; for (const k of this.people) k.bike ? b++ : p++;
    const fill = this.filling > 0; if (fill) { this.filling--; if (c >= nc && b >= nb && p >= np) this.filling = 0; } const tries = fill ? 6 : 1;
    for (let i = 0; i < tries; i++) { if (c < nc && this.spawnCar(false, fill)) c++; if (b < nb && ((this.rng() < .5 && this.spawnWalker(true, fill)) || this.spawnCar(true, fill))) b++; if (p < np && this.spawnWalker(false, fill)) p++; }
  }
  private spawnCar(bike: boolean, fill: boolean) {
    const k = this.pick(this.laneC, this.laneW); if (!k || k.s.bike !== bike) return false; const s = this.roads.build(k.s), r = this.rng(), u = this.rng(), at = this.rng() * s.len, i = Math.round(at / s.ds), d = Math.hypot(s.x[i] - this.fx, s.z[i] - this.fz); if (d < (fill ? 22 : SPAWN0) || d > SPAWN1) return false;
    const body = bike ? Body.Bike : r < .5 ? Body.Sedan : r < .84 ? Body.Suv : r < .985 || s.link!.rank < 3 || s.link!.rank > 4 ? Body.Van : Body.Bus, L = BODY[body].len; if (s.len < L + 6 || at < L / 2 + 1 || at > s.len - L / 2 - 1.5 || !(s.height(i, this.world) > .9)) return false;
    if (s.cars.some((q: Car) => q.stuck > 6) || s.cluster.active.length > 5) return false;      // never feed a queue
    let j = 0; while (j < s.cars.length && s.cars[j].s > at) j++; const A: Car | undefined = s.cars[j - 1], B: Car | undefined = s.cars[j]; if (A && A.s - at < (A.v < 1 ? 0 : 8) + (BODY[A.body].len + L) / 2 + 3 || B && at - B.s < (BODY[B.body].len + L) / 2 + 4 + B.v * 1.8) return false;
    const vm = s.capAt(at), c: Car = { id: this.nid++, body, seg: s, s: at, v: bike ? 4 : vm * .7, acc: 0, v0: bike ? 4.2 + 2.4 * u : .86 + .24 * u, plan: [], trail: [], grants: [], odo: 0, stuck: 0, wait: 0, limit: 0, brake: false, paint: body === Body.Bus ? 0x2b62a8 : body === Body.Van && u < .6 ? 0xeceeed : PAINT[Math.floor(this.rng() * PAINT.length)], look: this.look(), byPlayer: false, side: 0, want: 0, block: 0, steer: 0, why: '', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, px: 0, py: 0, pz: 0, pyaw: 0, ppitch: 0, dead: false };
    if (!this.pose(c)) return false; c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw; c.ppitch = c.pitch; s.cars.splice(j, 0, c); this.cars.push(c); this.version++; return true;
  }
  private look() { const r = () => this.rng(); return [SKIN[Math.floor(r() * SKIN.length)], SHIRT[Math.floor(r() * SHIRT.length)], PANTS[Math.floor(r() * PANTS.length)], HAIR[Math.floor(r() * HAIR.length)]]; }
  private spawnWalker(bike: boolean, fill: boolean) {
    const k = bike ? this.pick(this.cycC, this.cycW) : this.pick(this.walkC, this.walkW); if (!k) return false; const e = this.nav.edges[k.e], dir = this.rng() < .5 ? 1 : -1 as 1 | -1, s = this.rng() * this.path(k.e).cum.at(-1)!, u = this.rng(), lat = this.latFor(e, bike);
    const w: Walker = { id: this.nid++, bike, e: k.e, dir, s, lat, v0: bike ? 4 + 2.2 * u : 1.1 + .5 * u, v: 0, phase: this.rng() * 6.28, wait: 0, next: null, look: this.look(), scale: .92 + .15 * this.rng(), x: 0, y: 0, z: 0, yaw: 0, pitch: 0, px: 0, py: 0, pz: 0, pyaw: 0, ppitch: 0, dead: false };
    const t = this.target(w); if (!t) return false; const d = Math.hypot(t[0] - this.fx, t[2] - this.fz); if (d < (fill ? 6 : SPAWN0) || d > (bike ? SPAWN1 : PSPAWN1)) return false;
    w.x = w.px = t[0]; w.y = w.py = t[1]; w.z = w.pz = t[2]; w.yaw = w.pyaw = Math.atan2(-t[3], -t[4]); w.v = w.v0; this.people.push(w); this.version++; return true;
  }
  private latFor(e: Edge, bike: boolean) { const r = this.rng(); if (bike) return .7 + .4 * r; const h = e.name === '3rd Street Promenade' ? 5.5 : e.name === 'Santa Monica Pier' ? 3.2 : e.cls === 'pedestrian' ? e.w / 2 - .8 : e.name === 'Ocean Front Walk' ? 1.4 : .55; return h > 1 ? (r * 2 - 1) * h : .1 + r * h; }
  private sweep() {
    if (!this.cars.some(c => c.dead) && !this.people.some(p => p.dead)) return; this.version++;
    for (const c of this.cars) if (c.dead) { const i = c.seg.cars.indexOf(c); if (i >= 0) c.seg.cars.splice(i, 1); for (const g of c.grants) this.release(c, g.conn); for (const p of c.plan) if (p.isConn && p.cluster.claim?.who === c) p.cluster.claim = null; }
    this.cars = this.cars.filter(c => !c.dead); this.people = this.people.filter(p => !p.dead);
  }

  // ---------------------------------------------------------------- driving
  private release(c: Car, conn: Seg) { const a = conn.cluster.active, i = a.findIndex(q => q.who === c && q.conn === conn); if (i >= 0) a.splice(i, 1); }
  private extend(c: Car) {
    const last = c.plan.length ? c.plan[c.plan.length - 1] : c.seg; if (last.isConn) { c.plan.push(last.to!); return true; } const o = this.roads.outs(last); if (!o.length) return false;
    let T = 0; const rk = last.link!.rank, w = o.map(k => { const l = k.to!.link!, t = Math.abs(k.turn); let q = t < .5 ? 6 : t < 1.9 ? 1.4 : .25; q *= Math.pow(c.body === Body.Bus ? .1 : .38, Math.max(0, rk - l.rank)); if (l.rank > 4 && rk < 5) q *= c.body === Body.Bike ? 0 : .5; if (c.body === Body.Bike && !k.to!.bike) q *= .15; const far = k.to!.cluster; if (far.ends.length < 2) q *= .06; T += q; return q; });
    if (T <= 0) return false; let r = this.rng() * T, i = 0; while (i < w.length - 1 && (r -= w[i]) > 0) i++; c.plan.push(o[i], o[i].to!); return true;
  }
  /** Sample the driven path at an arc length relative to the current segment, looking behind or ahead as needed. */
  private at(c: Car, s: number, out: number[]) {
    let g = c.seg, k = 0, b = c.trail.length; while (s < 0 && b > 0) { g = c.trail[--b]; s += g.len; } while (s > g.len) { const n = b < c.trail.length ? (++b < c.trail.length ? c.trail[b] : c.seg) : c.plan[k++]; if (!n) break; s -= g.len; g = n; }
    const f = s / g.ds, i = Math.max(0, Math.min(g.n - 2, Math.floor(f))), u = f - i, y0 = g.height(i, this.world), y1 = g.height(i + 1, this.world); out[0] = g.x[i] + (g.x[i + 1] - g.x[i]) * u; out[1] = y0 + (y1 - y0) * Math.max(0, Math.min(1, u)); out[2] = g.z[i] + (g.z[i + 1] - g.z[i]) * u; return out;
  }
  private A = [0, 0, 0]; private B = [0, 0, 0];
  private pose(c: Car) {
    const h = BODY[c.body].axle, a = this.at(c, c.s + h, this.A), b = this.at(c, c.s - h, this.B), dx = a[0] - b[0], dz = a[2] - b[2], y = (a[1] + b[1]) / 2; if (!(y === y)) return false;
    c.x = (a[0] + b[0]) / 2; c.z = (a[2] + b[2]) / 2; c.y = y; if (dx * dx + dz * dz > .01) { const l = Math.hypot(dx, dz), k = c.want - c.side; c.x += -dz / l * c.side; c.z += dx / l * c.side; c.steer += ((Math.abs(k) > .02 ? Math.sign(k) * Math.min(.3, Math.abs(k) * .4) * Math.min(1, c.v / 2) : 0) - c.steer) * .12; c.yaw = Math.atan2(-dx, -dz) - c.steer; c.pitch = Math.atan2(a[1] - b[1], Math.hypot(dx, dz)); } return true;
  }
  /** Distance along the planned path to a point obstacle, or -1. */
  private ahead(c: Car, x: number, z: number, y: number, reach: number, side: number) {
    const L = BODY[c.body].len / 2, dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > (reach + L + 3) ** 2 || Math.abs(y - c.y) > 3) return -1; const p = this.B, w = BODY[c.body].wid / 2 + side;
    for (let d = L * .6; d < L + reach; d += 1) { this.at(c, c.s + d, p); if ((p[0] - x) ** 2 + (p[2] - z) ** 2 < w * w) return Math.max(0, d - L - .4); } return -1;
  }
  /** Player's offset to the right of the path at the nearest path point ahead. */
  private lateral(c: Car) { const p = this.B; let b = 1e9, q = 0, x = c.x, z = c.z; for (let d = 1; d < 16; d++) { this.at(c, c.s + d, p); const l = Math.hypot(p[0] - x, p[2] - z) || 1, hx = (p[0] - x) / l, hz = (p[2] - z) / l, k = Math.hypot(this.fx - p[0], this.fz - p[2]); if (k < b) { b = k; q = -hz * (this.fx - p[0]) + hx * (this.fz - p[2]); } x = p[0]; z = p[2]; } return q; }
  private think(c: Car) {
    const B = BODY[c.body], hl = B.len / 2, v = c.v, look = v * v / 3.2 + 22; let D = c.seg.len - c.s, i = 0;
    while (D < look + 20 && c.plan.length < 12) { const n = c.plan.length; if (!this.extend(c)) break; for (let k = n; k < c.plan.length; k++) if (k >= i) D += c.plan[k].len; }
    const lim = (g: Seg, s: number) => Math.min(g.capAt(s) * (c.body === Body.Bike ? 1 : c.v0), c.body === Body.Bike ? c.v0 : 99);
    let v0 = lim(c.seg, c.s), gap = 1e9, lv = 0, s0 = 2.2, hard = 1e9; const see = (g: number, u: number, m: number) => { if (g < gap) { gap = g; lv = u; s0 = m; } };
    // Same-lane leader, then along the plan. Junctions without a grant act as a stop line.
    const own: Car[] = c.seg.cars, me = own.indexOf(c), L = me > 0 ? own[me - 1] : null; let blocked = false;
    if (L) { see(L.s - c.s - hl - BODY[L.body].len / 2, L.v, 2.2); hard = gap; }
    else {
      if (c.seg.isConn && c.s < 9) for (const o of c.seg.from!.outs!) if (o !== c.seg) for (const q of o.cars as Car[]) if (q.s > c.s && q.s < 10) { const g = q.s - c.s - hl - BODY[q.body].len / 2; see(g, q.v, 2.2); hard = Math.min(hard, g); }
      D = c.seg.len - c.s;
      for (let k = 0; k < c.plan.length && D < look + 8; k++) { const g = c.plan[k];
        if (g.isConn && !c.grants.some(q => q.conn === g)) { const line = D - hl; if (line < v * v / 3.4 + 7 && this.request(c, g, Math.max(0, line), c.plan[k + 1])) { c.grants.push({ conn: g, at: -1 }); g.cluster.active.push({ who: c, conn: g }); if (g.cluster.claim?.who === c) g.cluster.claim = null; c.wait = 0; } else { see(line, 0, .7); hard = Math.min(hard, line); blocked = line < 4; break; } }
        const e = lim(g, 0); if (e < v0 + 2) v0 = Math.min(v0, Math.sqrt(e * e + 3.4 * Math.max(0, D - 1)));
        if (g.isConn) for (const o of g.from!.outs!) if (o !== g) for (const q of o.cars as Car[]) if (q.s < 9) { const t = D + q.s - hl - BODY[q.body].len / 2; see(t, q.v, 2.2); hard = Math.min(hard, t); }
        if (g.cars.length) { const q: Car = g.cars[g.cars.length - 1], t = D + q.s - hl - BODY[q.body].len / 2; see(t, q.v, 2.2); hard = Math.min(hard, t); break; }
        D += g.len; }
      if (!c.plan.length && c.seg.link && c.seg.cluster.ends.length > 1) v0 = Math.max(2, v0);
    }
    // People and the player are obstacles too.
    c.byPlayer = false; const reach = v * v / 5 + 5, fd = (this.fx - c.x) ** 2 + (this.fz - c.z) ** 2;
    if (fd < 6400) { const fv = Math.hypot(this.fvx, this.fvz); let g = this.ahead(c, this.fx, this.fz, this.fy, reach, .7), u = 0; if (g < 0 && fv > .6) g = this.ahead(c, this.fx + this.fvx * .7, this.fz + this.fvz * .7, this.fy, reach, .4); if (g >= 0 && !c.want) { u = Math.max(0, -Math.sin(c.yaw) * this.fvx - Math.cos(c.yaw) * this.fvz); see(g, u, 4.2); c.byPlayer = true; }
      // Somebody standing in the road for a while is steered around at walking pace.
      if (c.byPlayer && v < .3 && fv < .3) c.block += H; else if (!c.want) c.block = 0;
      if (c.block > 7 && !c.want) { const q = this.lateral(c); const k = Math.abs(q), n = B.wid / 2 + 1.5, l = c.seg.link, room = l ? l.w / 2 - B.wid / 2 - laneOffset(l, c.seg.lane) : 9; c.want = q > 0 ? -Math.max(1.2, n - k) : Math.max(1.2, n - k) > room ? -(n + k) : Math.max(1.2, n - k); }
      if (c.want) { v0 = Math.min(v0, 2.2); const f = -Math.sin(c.yaw) * (this.fx - c.x) - Math.cos(c.yaw) * (this.fz - c.z), q = Math.cos(c.yaw) * (this.fx - c.x) - Math.sin(c.yaw) * (this.fz - c.z); if (f > 0 && f < hl + 1.6 && Math.abs(q) < B.wid / 2 + .4) see(0, 0, .6); if (f < -hl - 1 || fd > 900) c.want = 0; else if (v < .1 && c.stuck > 20) { c.dead = true; this.dropped++; } } } else c.want = 0;
    if (v > 0 || c.stuck < 25) for (const p of this.crossers) { if (Math.abs(p.x - c.x) > reach + 8 || Math.abs(p.z - c.z) > reach + 8) continue; const g = this.ahead(c, p.x, p.z, p.y, reach, .75); if (g >= 0) see(g, 0, 1.6); }
    c.wait = blocked ? c.wait + H : v > 1 ? 0 : c.wait;
    let a = v < v0 ? B.a * (1 - (v / Math.max(.1, v0)) ** 4) : Math.max(-4.5, -(v - v0) * 2);
    if (gap < 1e8) { const T = c.body === Body.Bike ? .8 : 1.25, st = s0 + Math.max(0, (lv === 0 && s0 < 1 ? v * .15 : v * T) + v * (v - lv) / (2 * Math.sqrt(B.a * 2.4))), g = Math.max(.15, gap), k = B.a * (1 - (v / Math.max(.1, v0)) ** 4 - (st / g) ** 2); a = Math.min(a, k); if (gap < s0 && v < .5) a = Math.min(a, -v / H); }
    c.acc = Math.max(-8, a); c.limit = Math.max(0, hard - .25);
  }
  /** May this car commit to a junction movement? `why` keeps the last refusal for diagnosis. */
  private request(c: Car, g: Seg, line: number, to: Seg | undefined) {
    const k = g.cluster, from = g.from!, eta = line / Math.max(c.v, 3), R = this.roads; let prio = (k.signal ? 0 : from.link!.rank * 10) + (Math.abs(g.turn) < .5 ? 2 : g.turn > 0 ? 1 : 0), grp = 0;
    if (k.signal) { const [dx, dz] = from.dirAt(true); grp = R.group(k, dx, dz); const l = R.light(k, grp, this.time); if (l.st === 0 || (l.st === 1 && eta > l.left + 2) || (l.st === 2 && line > .5 && line > c.v * c.v / 7)) { c.why = 'light'; return false; } if (l.st === 2 && c.v < 2) { c.why = 'amber'; return false; } }
    if (to) { const q: Car | undefined = to.cars[to.cars.length - 1]; let room = q ? q.s - BODY[q.body].len / 2 + q.v * 2 : to.len < BODY[c.body].len + 4 ? 1e9 : Math.max(to.len, 0), need = BODY[c.body].len + 2; for (const a of k.active) if (a.conn.to === to && (a.who as Car).seg !== to) need += BODY[(a.who as Car).body].len + 2.5; if (room < need) { c.why = 'room'; return false; } }
    for (const a of k.active) if (g.conflicts(a.conn)) { if (c.wait > 12 && !k.claim) k.claim = { who: c, conn: g }; { c.why = 'conflict'; return false; } }
    const cl = k.claim; if (cl && cl.who !== c) { if ((cl.who as Car).dead || (cl.who as Car).wait === 0) k.claim = null; else if (g.conflicts(cl.conn) && (!k.signal || R.light(k, R.group(k, ...(cl.conn.from!.dirAt(true) as [number, number])), this.time).st === 1)) { c.why = 'claim'; return false; } }
    if (cl?.who !== c) { const T = from.link!.rank > 4 ? 5.5 : 4;
      for (const s of k.inbound) { if (s === from || !s.cars.length) continue; let n = 0; for (const q of s.cars as Car[]) { if (n++ > 3) break; const p = q.plan[0]; if (!p || !p.isConn || !g.conflicts(p)) continue; const d = s.len - q.s - BODY[q.body].len / 2; if (d / Math.max(q.v, 2) > T + eta) break; if (q.v < 1.5 && d > 6) continue; if (k.signal) { const [dx, dz] = s.dirAt(true), gg = R.group(k, dx, dz); if (gg !== grp || R.light(k, gg, this.time).st === 0) continue; } else if (q.v < .6 && q.wait > c.wait + 1 === false) continue;
        const qp = (k.signal ? 0 : s.link!.rank * 10) + (Math.abs(p.turn) < .5 ? 2 : p.turn > 0 ? 1 : 0); if (qp > prio) { if (c.wait > 12 && !k.claim) k.claim = { who: c, conn: g }; { c.why = 'yield'; return false; } } } } }
    return true;
  }
  private drive(c: Car) {
    c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw; c.ppitch = c.pitch; c.v = Math.max(0, c.v + c.acc * H); let d = c.v * H; if (d > c.limit) { d = c.limit; c.v = d / H; } c.brake = c.acc < -.7 || c.v < .15; c.s += d; c.odo += d; if (c.want > 0 && c.seg.link) c.want = Math.min(c.want, Math.max(0, c.seg.link.w / 2 - BODY[c.body].wid / 2 - laneOffset(c.seg.link, c.seg.lane))); if (c.want !== c.side) { const m = c.want - c.side, q = d * .55; c.side = Math.abs(m) <= q ? c.want : c.side + Math.sign(m) * q; }
    while (c.s >= c.seg.len) { if (!c.plan.length && !this.extend(c)) { c.dead = true; return; } const n = c.plan.shift()!, i = c.seg.cars.indexOf(c); if (i >= 0) c.seg.cars.splice(i, 1); c.s -= c.seg.len; if (c.seg.isConn) { const g = c.grants.find(q => q.conn === c.seg && q.at < 0); if (g) g.at = c.odo - c.s; } c.trail.push(c.seg); if (c.trail.length > 5) c.trail.shift(); c.seg = n; n.cars.push(c); }
    for (let i = c.grants.length - 1; i >= 0; i--) { const g = c.grants[i]; if (g.at >= 0 && c.odo - g.at > BODY[c.body].len / 2 + .5) { this.release(c, g.conn); c.grants.splice(i, 1); } }
    const far = Math.hypot(c.x - this.fx, c.z - this.fz); if (far > DROP || !this.pose(c) || ((this.steps + c.id) % 32 === 0 && !this.world.has(c.x, c.z))) { c.dead = true; return; }
    // Gridlock breaker: pick another way first, then leave the road.
    if (c.v > .4) c.stuck = Math.max(0, c.stuck - H * 8); else if (!c.byPlayer) { c.stuck += H; if (c.stuck > 34 && c.stuck - H <= 34 && c.plan.length && c.plan[0].isConn && !c.grants.length) { if (c.plan[0].cluster.claim?.who === c) c.plan[0].cluster.claim = null; c.plan.length = 0; } if (c.stuck > 75 || (c.stuck > 50 && far > 150)) { c.dead = true; this.dropped++; } }
  }

  // ---------------------------------------------------------------- walking
  private path(i: number) { let p = this.paths.get(i); if (p) return p; const e = this.nav.edges[i], n = e.pts.length / 2, cum = new Float32Array(n); for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(e.pts[k * 2] - e.pts[k * 2 - 2], e.pts[k * 2 + 1] - e.pts[k * 2 - 1]); const m = Math.max(2, Math.ceil(cum[n - 1] / 2) + 1); this.paths.set(i, p = { cum, y: new Float64Array(m).fill(NaN), ds: cum[n - 1] / (m - 1) || 1 }); return p; }
  private point(i: number, s: number): [number, number, number, number] { const p = this.path(i), t = this.nav.edges[i].pts; let k = 0; const n = p.cum.length; while (k < n - 2 && p.cum[k + 1] < s) k++; const l = p.cum[k + 1] - p.cum[k] || 1, f = Math.max(0, Math.min(1, (s - p.cum[k]) / l)), dx = t[k * 2 + 2] - t[k * 2], dz = t[k * 2 + 3] - t[k * 2 + 1]; return [t[k * 2] + dx * f, t[k * 2 + 1] + dz * f, dx / l, dz / l]; }
  private heightOn(i: number, k: number) { const p = this.path(i); let y = p.y[k]; if (y === y) return y; const e = this.nav.edges[i], [x, z] = this.point(i, k * p.ds), a = this.nav.nodes[e.a][2], b = this.nav.nodes[e.b][2], g = e.fl & EF.BRIDGE || e.name === 'Santa Monica Pier' ? Math.max(a, b) + 1 : a + (b - a) * k / (p.y.length - 1), s = this.world.surface(x, z, g, 1.2); if (!s) return NaN; return p.y[k] = s.y; }
  private target(w: Walker): number[] | null { const p = this.path(w.e), [x, z, dx, dz] = this.point(w.e, w.s), hx = dx * w.dir, hz = dz * w.dir, f = Math.max(0, Math.min(p.y.length - 1 - 1e-6, w.s / p.ds)), i = Math.floor(f), a = this.heightOn(w.e, i), b = this.heightOn(w.e, i + 1), y = a + (b - a) * (f - i); if (!(y === y)) return null; return [x - hz * w.lat, y, z + hx * w.lat, hx, hz]; }
  private choose(w: Walker) {
    const e = this.nav.edges[w.e], n = w.dir > 0 ? e.b : e.a, L = this.path(w.e).cum.at(-1)!, h = this.point(w.e, w.dir > 0 ? L : 0), hx = h[2] * w.dir, hz = h[3] * w.dir, opt: { e: number; dir: 1 | -1; q: number }[] = []; let T = 0;
    for (const a of this.nav.adj[n]) { const k = this.kind[a.e]; if (a.e === w.e || (w.bike ? k !== 2 : k !== 1 && k !== 3)) continue; const p = this.point(a.e, a.fwd ? 0 : this.path(a.e).cum.at(-1)!), s = a.fwd ? 1 : -1, c = p[2] * s * hx + p[3] * s * hz, l = this.nav.edges[a.e].len, q = (c > .8 ? 5 : c > -.2 ? 1.5 : .15) * (k === 3 ? (this.kind[w.e] === 3 ? 12 : .5) : w.bike ? 1 : Math.min(6, .3 + this.wgt[a.e] / l * .4)); opt.push({ e: a.e, dir: s as 1 | -1, q }); T += q; }
    if (!opt.length) return { e: w.e, dir: -w.dir as 1 | -1 }; let r = this.rng() * T; for (const o of opt) if ((r -= o.q) <= 0) return o; return opt[opt.length - 1];
  }
  private mayCross(i: number, dir: number) {
    let x = this.xinfo.get(i); const e = this.nav.edges[i]; if (!x) { const [px, pz] = this.point(i, e.len / 2); let best = null as XInfo['signal'], bd = 45; for (const c of this.roads.clusters) { if (!c.signal) continue; for (const n of c.nodes) { const p = this.nav.nodes[n], d = Math.hypot(p[0] - px, p[1] - pz); if (d < bd) { bd = d; best = c; } } } this.xinfo.set(i, x = { signal: best, x: px, z: pz }); }
    if (x.signal) { const p = this.point(i, e.len / 2), l = this.roads.light(x.signal, this.roads.group(x.signal, p[2] * dir, p[3] * dir), this.time); return l.st === 1 && l.left > 6; }
    for (const c of this.cars) { const dx = x.x - c.x, dz = x.z - c.z, d = Math.hypot(dx, dz); if (d < 6) return false; if (c.v > 1 && d < c.v * 3 + 6 && (-Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz) / d > .75) return false; } return true;
  }
  private walk(w: Walker) {
    w.px = w.x; w.py = w.y; w.pz = w.z; w.pyaw = w.yaw; const L = this.path(w.e).cum.at(-1)!; let goal = w.v0;
    const dx = this.fx - w.x, dz = this.fz - w.z, d = Math.hypot(dx, dz); if (w.bike && d < 7 && (-Math.sin(w.yaw) * dx - Math.cos(w.yaw) * dz) / (d || 1) > .85) goal = Math.max(0, d - 2.5) * .6;
    if (d < 80 && w.v > 0) { const t = this.point(w.e, w.s), lag = Math.hypot(t[0] - t[3] * w.dir * w.lat - w.x, t[1] + t[2] * w.dir * w.lat - w.z); if (lag > 2.2) goal *= .35; }   // held up by a bench or kiosk
    const left = w.dir > 0 ? L - w.s : w.s; if (left < .3 + w.v * H) { w.next ??= this.choose(w); if (this.kind[w.next.e] === 3 && this.kind[w.e] !== 3 && !((this.steps + w.id) % 8 === 0 && this.mayCross(w.next.e, w.next.dir))) { goal = 0; w.v = 0; w.wait += H; if (w.wait > 40) { w.wait = 0; w.next = { e: w.e, dir: -w.dir as 1 | -1 }; } } }
    w.v += (goal - w.v) * Math.min(1, H * 4);
    if (w.v > 0) { w.s += w.dir * w.v * H; for (let q = 0; q < 6; q++) { const l = this.path(w.e).cum.at(-1)!, over = w.dir > 0 ? w.s - l : -w.s; if (over < 0) break; const n = w.next ?? this.choose(w); w.next = null; w.wait = 0; const wide = (e: Edge) => e.cls === 'pedestrian' || e.name === 'Santa Monica Pier'; if (n.e !== w.e && wide(this.nav.edges[n.e]) !== wide(this.nav.edges[w.e])) w.lat = this.latFor(this.nav.edges[n.e], w.bike); w.e = n.e; w.dir = n.dir; const m = this.path(n.e).cum.at(-1)!; w.s = n.dir > 0 ? Math.min(over, m) : Math.max(0, m - over); if (this.kind[w.e] === 3 || over < 1e-9) break; } }
    const t = this.target(w); if (!t || d > (w.bike ? DROP : PDROP)) { w.dead = true; return; }
    // Follow the target point with a little lag so corners and side offsets blend.
    let mx = (t[0] - w.x) * Math.min(1, H * 4), mz = (t[2] - w.z) * Math.min(1, H * 4); const m = Math.hypot(mx, mz), cap = w.v0 * 1.35 * H; if (m > cap) { mx *= cap / m; mz *= cap / m; } w.x += mx; w.z += mz; if (d < 80 && !w.bike) { const c = this.world.resolve(w.x, w.z, w.y, .24, 1.7); if (c.hit) { w.x = c.x; w.z = c.z; } } w.y += (t[1] - w.y) * Math.min(1, H * 10); const sp = Math.min(m, cap) / H;
    if (sp > .15) { w.yaw += wrap(Math.atan2(-mx, -mz) - w.yaw) * Math.min(1, H * 6); } w.phase += sp * H * (w.bike ? 1.4 : 4.4 / w.scale); w.pitch = Math.min(1, sp / 1.2);
  }

  /** Order-sensitive digest of every agent's exact state. */
  stateHash() { const f = new Float64Array(1), u = new Uint32Array(f.buffer); let h = hash(this.rng.state(), this.steps); const put = (v: number) => { f[0] = v; h = hash(h ^ u[0], u[1]); }; for (const c of this.cars) { put(c.id); put(c.x); put(c.y); put(c.z); put(c.yaw); put(c.v); put(c.s); } for (const p of this.people) { put(p.id); put(p.x); put(p.y); put(p.z); put(p.yaw); put(p.s); } return h.toString(16).padStart(8, '0'); }
}
