/**
 * Lane graph for traffic, derived from the routing graph. Renderer-free.
 *
 * The source graph is cut at every kerb crossing and driveway, so edges are first chained into links that run from
 * junction to junction. Nearby junction nodes (divided roads) are grouped into one cluster, and cars cross a cluster
 * on a single curved connector. Lane offsets follow the same lane rules the road-marking generator uses.
 */
import { EF, type Nav } from '../world/nav';
import type { CollisionWorld } from '../world/collide';

export const RANK: Record<string, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, unclassified: 1, residential: 1 };
const SPEED = [0, 11, 12.5, 14, 15, 22, 27];
export const hash = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x6d2b79f5, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };

export interface Link { id: number; pts: number[]; yv: number[]; deck: boolean[]; len: number; w: number; rank: number; one: boolean; bike: boolean; nl: number; na: number; nb: number; ca: Cluster; cb: Cluster; inner: boolean; ta: number; tb: number; x0: number; z0: number; x1: number; z1: number }
/** Link end seen from its junction; dx,dz point away from the junction. */
interface End { link: Link; atB: boolean; node: number; dx: number; dz: number }
export interface Cluster { id: number; nodes: number[]; ends: End[]; inner: Link[]; signal: boolean; refx: number; refz: number; g: [number, number]; offset: number; active: { who: object; conn: Seg }[]; claim: { who: object; conn: Seg } | null; inbound: Seg[]; maxRank: number }

/** One drivable path: a lane between junctions, or a connector across a junction. */
export class Seg {
  n = 0; ds = 3; len = 0; x!: Float64Array; z!: Float64Array; y!: Float64Array; yg!: Float64Array; cap!: Float64Array; deck!: Uint8Array;
  cars: any[] = []; outs: Seg[] | null = null; from: Seg | null = null; to: Seg | null = null; turn = 0; cluster!: Cluster; start!: Cluster; built = false; private hits = new Map<number, boolean>();
  constructor(public id: number, public link: Link | null, public dir: 0 | 1, public lane: number, public bike: boolean, public vmax: number) {}
  get isConn() { return !this.link; }
  set(p: number[][], ds: number) {
    let L = 0; const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const n = Math.max(3, Math.round(L / ds) + 1), X = new Float64Array(n), Z = new Float64Array(n), G = new Float64Array(n), D = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++) { const s = L * i / (n - 1); while (k < p.length - 2 && cum[k + 1] < s) k++; const f = Math.min(1, (s - cum[k]) / (cum[k + 1] - cum[k] || 1)), a = p[k], b = p[k + 1]; X[i] = a[0] + (b[0] - a[0]) * f; Z[i] = a[1] + (b[1] - a[1]) * f; D[i] = a[3] && b[3] ? 1 : 0; G[i] = a[2] + (b[2] - a[2]) * f; }
    if (this.link) for (let r = 0; r < 3; r++) for (const A of [X, Z]) { let q = A[0]; for (let i = 1; i < n - 1; i++) { const c = A[i]; A[i] = (q + 2 * c + A[i + 1]) / 4; q = c; } }
    L = 0; for (let i = 1; i < n; i++) L += Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
    this.n = n; this.len = Math.max(.5, L); this.ds = this.len / (n - 1); this.x = X; this.z = Z; this.yg = G; this.deck = D; this.y = new Float64Array(n).fill(NaN);
    const c = this.cap = new Float64Array(n).fill(this.vmax);
    for (let i = 1; i < n - 1; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), h0 = Math.atan2(Z[i] - Z[a], X[i] - X[a]), h1 = Math.atan2(Z[b] - Z[i], X[b] - X[i]), t = Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0))), R = Math.hypot(X[b] - X[a], Z[b] - Z[a]) / 2 / Math.max(1e-4, t); c[i] = Math.min(c[i], Math.max(3, Math.sqrt(2.4 * R))); }
    c[0] = Math.min(c[0], c[1]); c[n - 1] = Math.min(c[n - 1], c[n - 2]);
    for (let i = n - 2; i >= 0; i--) c[i] = Math.min(c[i], Math.sqrt(c[i + 1] ** 2 + 3.6 * this.ds));
    this.built = true;
  }
  /** Road height at sample i, looked up once and kept. NaN while the tile is not loaded. */
  height(i: number, w: CollisionWorld) {
    const v = this.y[i]; if (v === v) return v;
    const g = this.yg[i], br = this.deck[i], s = w.surface(this.x[i], this.z[i], g, br ? 4 : 1.5); if (!s) return NaN; if (s.deck) return this.y[i] = s.y;
    // Terrain can fall away just before a bridge deck starts; hold the road level across that gap.
    const t = w.terrain(this.x[i], this.z[i])!; return this.y[i] = br && g - t > 2.2 && g - t < 9 ? g : t;
  }
  dirAt(end: boolean) { const i = end ? this.n - 2 : 0, dx = this.x[i + 1] - this.x[i], dz = this.z[i + 1] - this.z[i], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  capAt(s: number) { return this.cap[Math.max(0, Math.min(this.n - 1, Math.floor(s / this.ds)))]; }
  /** Do two connectors in the same junction get in each other's way? */
  conflicts(o: Seg) {
    if (o === this || o.from === this.from) return false; if (o.to === this.to) return true;
    let h = this.hits.get(o.id); if (h !== undefined) return h; const r = (this.bike || o.bike ? 1.7 : 2.5) ** 2; h = false;
    for (let i = 0; i < this.n && !h; i++) for (let j = 0; j < o.n; j++) if ((this.x[i] - o.x[j]) ** 2 + (this.z[i] - o.z[j]) ** 2 < r) { h = true; break; }
    this.hits.set(o.id, h); o.hits.set(this.id, h); return h;
  }
}

export class Roads {
  links: Link[] = []; clusters: Cluster[] = []; lanes: Seg[] = []; clusterOf = new Map<number, Cluster>(); private byLink: Seg[][][] = []; private nextId = 0;
  constructor(public nav: Nav, seed: number) {
    const E = nav.edges, ok = E.map(e => RANK[e.cls] > 0 && !(e.fl & (EF.TUNNEL | EF.PRIVATE)) && e.a !== e.b && e.pts.length >= 4);
    const inc = new Map<number, number[]>(); E.forEach((e, i) => { if (ok[i]) for (const n of [e.a, e.b]) { const a = inc.get(n); a ? a.push(i) : inc.set(n, [i]); } });
    const sig = (i: number) => `${RANK[E[i].cls]},${E[i].fl & (EF.ONEWAY | EF.BIKELANE)},${lanesOf(E[i].w, RANK[E[i].cls], !!(E[i].fl & EF.ONEWAY), !!(E[i].fl & EF.BIKELANE))}`, sg = E.map((_, i) => ok[i] ? sig(i) : '');
    const joint = (n: number) => { const a = inc.get(n)!; if (a.length !== 2 || a[0] === a[1] || sg[a[0]] !== sg[a[1]]) return false; if (E[a[0]].fl & EF.ONEWAY) return (E[a[0]].b === n) !== (E[a[1]].b === n); return true; };
    const used = new Uint8Array(E.length);
    for (const [n0, list] of inc) { if (joint(n0)) continue;
      for (const e0 of list) { if (used[e0]) continue; const chain: [number, boolean][] = []; let n = n0, e = e0; for (;;) { used[e] = 1; const f = E[e].a === n; chain.push([e, f]); n = f ? E[e].b : E[e].a; if (!joint(n)) break; const a = inc.get(n)!; const q = a[0] === e ? a[1] : a[0]; if (used[q]) break; e = q; }
        if (E[e0].fl & EF.ONEWAY && !chain[0][1]) { chain.reverse(); for (const c of chain) c[1] = true; this.link(chain, n, n0); } else this.link(chain, n0, n); } }
    // Junction clusters
    const deg = new Map<number, number>(), par = new Map<number, number>(), box = new Map<number, number[]>(); for (const l of this.links) for (const n of [l.na, l.nb]) { deg.set(n, (deg.get(n) ?? 0) + 1); par.set(n, n); const p = nav.nodes[n]; box.set(n, [p[0], p[1], p[0], p[1]]); }
    const find = (n: number): number => { while (par.get(n) !== n) n = par.get(n)!; return n; };
    for (const l of [...this.links].filter(l => l.len < 32 && deg.get(l.na)! > 2 && deg.get(l.nb)! > 2).sort((a, b) => a.len - b.len || a.id - b.id)) { const a = find(l.na), b = find(l.nb); if (a === b) continue; const p = box.get(a)!, q = box.get(b)!, u = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]; if (Math.hypot(u[2] - u[0], u[3] - u[1]) > 46) continue; const r = Math.min(a, b), o = Math.max(a, b); par.set(o, r); box.set(r, u); }
    for (const n of deg.keys()) { const r = find(n); let c = this.clusterOf.get(r); if (!c) { c = { id: r, nodes: [], ends: [], inner: [], signal: false, refx: 1, refz: 0, g: [16, 16], offset: 0, active: [], claim: null, inbound: [], maxRank: 0 }; this.clusterOf.set(r, c); this.clusters.push(c); } c.nodes.push(n); this.clusterOf.set(n, c); }
    for (const l of this.links) { l.ca = this.clusterOf.get(l.na)!; l.cb = this.clusterOf.get(l.nb)!; l.inner = l.ca === l.cb && l.len < 50 && l.na !== l.nb; if (l.inner) { l.ca.inner.push(l); continue; } for (const atB of [false, true]) { const c = atB ? l.cb : l.ca, p = l.pts, n = p.length; let dx = 0, dz = 0; for (let k = 2; k < n; k += 2) { dx = atB ? p[n - 2 - k] - p[n - 2] : p[k] - p[0]; dz = atB ? p[n - 1 - k] - p[n - 1] : p[k + 1] - p[1]; if (Math.hypot(dx, dz) > 10) break; } const d = Math.hypot(dx, dz) || 1; c.ends.push({ link: l, atB, node: atB ? l.nb : l.na, dx: dx / d, dz: dz / d }); c.maxRank = Math.max(c.maxRank, l.rank); } }
    for (const c of this.clusters) {
      for (const e of c.ends) { let t = 2.5; const p = nav.nodes[e.node]; for (const o of c.ends) { if (o === e) continue; const q = nav.nodes[o.node], s = Math.abs(e.dx * o.dz - e.dz * o.dx), dot = e.dx * o.dx + e.dz * o.dz; if (s > .4) t = Math.max(t, (q[0] - p[0]) * e.dx + (q[1] - p[1]) * e.dz + o.link.w / 2 / s + 3.4); else if (dot > 0) t = Math.max(t, Math.min(32, (o.link.w + e.link.w) / 4 / Math.max(.1, s))); } t = Math.min(t, 34, e.link.len * .45); if (e.atB) e.link.tb = t; else e.link.ta = t; }
      const maj = c.ends.filter(e => e.link.rank >= 2 && e.link.rank <= 4); if (maj.length < 3) continue;
      const r = maj.reduce((a, b) => b.link.rank > a.link.rank ? b : a); c.refx = r.dx; c.refz = r.dz; if (new Set(maj.map(e => this.group(c, e.dx, e.dz))).size < 2) continue;
      const h = hash(c.id, seed); c.signal = true; c.g = [15 + h % 5, 11 + (h >>> 4) % 5]; c.offset = (h >>> 8) % 40;
    }
    for (const l of this.links) { const by: Seg[][] = [[], []]; this.byLink.push(by); if (l.inner) continue; for (const dir of [0, 1] as const) { if (l.one && dir) continue; for (let k = 0; k < l.nl + (l.bike ? 1 : 0); k++) { const b = k === l.nl, s = new Seg(this.nextId++, l, dir, k, b, SPEED[l.rank]); s.len = l.len - l.ta - l.tb; s.cluster = dir ? l.ca : l.cb; s.start = dir ? l.cb : l.ca; s.cluster.inbound.push(s); by[dir].push(s); this.lanes.push(s); } } }
  }
  private link(chain: [number, boolean][], na: number, nb: number) {
    const N = this.nav, pts: number[] = [], yv: number[] = [], deck: boolean[] = []; let len = 0, w = 0; const e0 = N.edges[chain[0][0]], rank = RANK[e0.cls];
    for (const [ei, f] of chain) { const e = N.edges[ei], n = e.pts.length / 2, ya = N.nodes[f ? e.a : e.b][2], yb = N.nodes[f ? e.b : e.a][2], br = !!(e.fl & EF.BRIDGE); let L = 0; const cum = [0]; for (let i = 1; i < n; i++) cum.push(L += Math.hypot(e.pts[i * 2] - e.pts[i * 2 - 2], e.pts[i * 2 + 1] - e.pts[i * 2 - 1])); w += e.w * L; len += L;
      for (let i = 0; i < n; i++) { const k = f ? i : n - 1 - i, x = e.pts[k * 2], z = e.pts[k * 2 + 1], m = pts.length; if (m && Math.hypot(pts[m - 2] - x, pts[m - 1] - z) < .05) { deck[deck.length - 1] ||= br; continue; } pts.push(x, z); yv.push(br ? Math.max(ya, yb) : ya + (yb - ya) * (f ? cum[k] : L - cum[k]) / (L || 1)); deck.push(br); } }
    if (pts.length < 4) return; w /= len || 1; const one = !!(e0.fl & EF.ONEWAY), bike = !!(e0.fl & EF.BIKELANE), xs = pts.filter((_, i) => !(i & 1)), zs = pts.filter((_, i) => i & 1);
    this.links.push({ id: this.links.length, pts, yv, deck, len, w, rank, one, bike, nl: lanesOf(e0.w, rank, one, bike), na, nb, ca: null!, cb: null!, inner: false, ta: 0, tb: 0, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) });
  }
  group(c: Cluster, dx: number, dz: number) { return Math.abs(dx * c.refx + dz * c.refz) > .707 ? 0 : 1; }
  /** Signal state for an approach group: 0 red, 1 green, 2 yellow; `left` is seconds of green remaining. */
  light(c: Cluster, group: number, t: number) { const Y = 3.2, R = 1.8, a = c.g[0], b = c.g[1], q = (t + c.offset) % (a + b + 2 * (Y + R)), s = group ? q - a - Y - R : q, g = group ? b : a; return s < 0 || s >= g + Y ? { st: 0, left: 0 } : s < g ? { st: 1, left: g - s } : { st: 2, left: 0 }; }

  build(s: Seg) {
    if (s.built) return s; const l = s.link!, n = l.yv.length, p: number[][] = []; for (let i = 0; i < n; i++) { const k = s.dir ? n - 1 - i : i; p.push([l.pts[k * 2], l.pts[k * 2 + 1], l.yv[k], l.deck[k] ? 1 : 0]); }
    const off = laneOffset(l, s.lane), o = p.map((v, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], u = unit(v[0] - a[0], v[1] - a[1]), w = unit(b[0] - v[0], b[1] - v[1]), q = i === 0 ? w : i === n - 1 ? u : unit(u[0] + w[0], u[1] + w[1]), m = i === 0 || i === n - 1 ? 1 : Math.min(1.5, 1 / Math.max(.5, q[0] * w[0] + q[1] * w[1])); return [v[0] - q[1] * off * m, v[1] + q[0] * off * m, v[2], v[3]]; });
    s.set(cut(o, s.dir ? l.tb : l.ta, s.dir ? l.ta : l.tb), 3); return s;
  }
  /** Connectors out of a lane, built on first use. */
  outs(s: Seg): Seg[] {
    if (s.outs) return s.outs; this.build(s); const l = s.link!, c = s.cluster, node = s.dir ? l.na : l.nb, seen = new Set([node]), q = [node]; s.outs = [];
    while (q.length) { const n = q.pop()!; for (const i of c.inner) { const t = i.na === n ? i.nb : i.nb === n && !i.one ? i.na : -1; if (t >= 0 && !seen.has(t)) { seen.add(t); q.push(t); } } }
    const [hx, hz] = s.dirAt(true), all: Seg[] = [];
    for (const e of c.ends) { if (!seen.has(e.node) || (e.atB && e.link.one) || (e.link === l && l.ca !== l.cb)) continue; const by = this.byLink[e.link.id][e.atB ? 1 : 0], t = Math.atan2(-e.dx * hz + e.dz * hx, e.dx * hx + e.dz * hz); if (Math.abs(t) > 2.65) continue; this.join(s, by, t, all); }
    if (!all.length) for (const e of c.ends) if (e.link === l && !l.one) this.join(s, this.byLink[l.id][e.atB ? 1 : 0], -Math.PI, all);
    if (all.some(k => Math.abs(k.turn) < 2.1)) for (let i = all.length; i--;) if (Math.abs(all[i].turn) >= 2.1) all.splice(i, 1);
    // Outer lanes do not turn across inner ones.
    let r = all; if (!s.bike && l.nl > 1) { const f = all.filter(k => k.turn > .5 ? s.lane === l.nl - 1 : k.turn < -.5 ? s.lane === 0 : true); if (f.length) r = f; }
    return s.outs = r;
  }
  private join(s: Seg, by: Seg[], t: number, all: Seg[]) {
    if (!by.length) return; const l = s.link!, cars = by.filter(b => !b.bike), bk = by.find(b => b.bike); let to: Seg[];
    if (s.bike) to = [bk ?? cars[cars.length - 1]]; else if (t > .5) to = [cars[cars.length - 1]]; else if (t < -.5) to = [cars[0]];
    else if (cars.length > l.nl) to = s.lane === l.nl - 1 ? cars.slice(s.lane) : [cars[s.lane]]; else to = [cars[Math.min(cars.length - 1, Math.max(0, s.lane - (l.one && s.lane > 0 ? l.nl - cars.length : 0)))]];
    for (const d of to) { if (!d) continue; this.build(d); const k = new Seg(this.nextId++, null, 0, 0, s.bike, Math.min(s.vmax, d.vmax)); k.from = s; k.to = d; k.cluster = s.cluster; k.turn = t;
      const [ax, az] = s.dirAt(true), [bx, bz] = d.dirAt(false), x0 = s.x[s.n - 1], z0 = s.z[s.n - 1], x3 = d.x[0], z3 = d.z[0], D = Math.hypot(x3 - x0, z3 - z0), th = Math.acos(Math.max(-1, Math.min(1, ax * bx + az * bz))), h = D * (2 / 3) / (1 + Math.cos(th / 2)), g0 = s.yg[s.n - 1], g3 = d.yg[0], dk = s.deck[s.n - 1] && d.deck[0], p: number[][] = [];
      // Turns run straight, then round a kerb-sized arc, so wide junctions are not cut across the corner.
      const cr = ax * bz - az * bx, u0 = ((x3 - x0) * bz - (z3 - z0) * bx) / (cr || 1), u1 = -((x0 - x3) * az - (z0 - z3) * ax) / (-cr || 1), rr = Math.min(t > 0 ? 8 : 12, u0, u1);
      if (Math.abs(cr) > .45 && rr > 2 && Math.abs(t) < 2 && u0 < 45 && u1 < 45) { const ix = x0 + ax * u0, iz = z0 + az * u0, y = (q: number) => g0 + (g3 - g0) * q, q0 = [ix - ax * rr, iz - az * rr], q3 = [ix + bx * rr, iz + bz * rr], c = .5523 * rr; p.push([x0, z0, g0, dk]); for (let i = 0; i <= 10; i++) { const u = i / 10, v = 1 - u, a = v * v * v, b = 3 * v * v * u, e = 3 * v * u * u, f = u * u * u; p.push([a * q0[0] + b * (q0[0] + ax * c) + e * (q3[0] - bx * c) + f * q3[0], a * q0[1] + b * (q0[1] + az * c) + e * (q3[1] - bz * c) + f * q3[1], y(.25 + u / 2), dk]); } p.push([x3, z3, g3, dk]); }
      else for (let i = 0; i <= 16; i++) { const u = i / 16, v = 1 - u, a = v * v * v, b = 3 * v * v * u, e = 3 * v * u * u, f = u * u * u; p.push([a * x0 + b * (x0 + ax * h) + e * (x3 - bx * h) + f * x3, a * z0 + b * (z0 + az * h) + e * (z3 - bz * h) + f * z3, g0 + (g3 - g0) * u, dk]); }
      k.set(p, 1.5); all.push(k); }
  }
}
const unit = (x: number, z: number) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
function cut(p: number[][], a: number, b: number) {
  const trim = (q: number[][], d: number) => { let i = 0; while (i < q.length - 2) { const l = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]); if (l > d) break; d -= l; i++; } const l = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]) || 1, f = Math.min(.95, d / l); return [q[i].map((v, k) => k === 3 ? v : v + (q[i + 1][k] - v) * f), ...q.slice(i + 1)]; };
  return trim(trim(p, a).reverse(), b).reverse();
}
/** Lanes per direction. Mirrors the pipeline's width model: 3.2 m lanes plus kerb parking and bike lanes. */
function lanesOf(w: number, rank: number, one: boolean, bike: boolean) {
  if (rank >= 5) return Math.max(1, Math.min(4, Math.round((one ? w - 3 : (w - 3) / 2) / 3.6)));
  if (one) return w === 8 && !bike ? 2 : Math.max(1, Math.min(4, Math.floor((w - 2.2 - (bike ? 1.7 : 0)) / 3.2)));
  return rank < 2 ? 1 : Math.max(1, Math.min(3, Math.floor((w / 2 - (bike ? 3.8 : 2.2)) / 3.1)));
}
/** Metres to the right of the centreline. Lane 0 is innermost; index nl is the bike lane. */
export function laneOffset(l: Link, k: number) {
  if (k === l.nl) return Math.max(1.2, l.w / 2 - 3);
  if (l.one) return (k - (l.nl - 1) / 2) * 3.3 - (l.bike && l.nl === 1 ? Math.min(1.2, l.w * .1) : 0);
  return l.nl > 1 ? 3.2 * (k + .5) : l.bike ? Math.max(1.6, Math.min(2, l.w / 2 - 5)) : Math.max(1.6, Math.min(2.4, l.w / 4));
}
