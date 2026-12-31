/** Routing graph built from OSM/Overture topology. */
export const EF = { BIKE: 1, WALK: 2, ONEWAY: 4, BRIDGE: 8, TUNNEL: 16, BIKELANE: 32, PRIVATE: 64, INDOOR: 128, CAR: 256, ONEWAY_CAR: 512 } as const;
export type NavMode = 'bike' | 'walk' | 'car';
/** Directed edge id used for cars: edge * 2, plus 1 when travelled from b to a. */
export type Leg = { e: number; fwd: boolean };
export interface Edge { a: number; b: number; cls: string; name: string; fl: number; len: number; w: number; pts: Float32Array }
export interface NavJson { cls: string[]; names: string[]; nodes: number[][]; edges: any[][]; turns?: number[][]; cut?: number[] }

export class Nav {
  nodes: number[][]; edges: Edge[]; adj: { e: number; to: number; fwd: boolean }[][]; private grid = new Map<string, number[]>();
  /** Prohibited manoeuvres (sequences of directed edges) and nodes where the study boundary cuts a car road. */
  turns: number[][]; cut: Set<number>; private firstBan = new Map<number, number[]>(); private scc: CarParts | null = null;
  constructor(j: NavJson) {
    this.turns = j.turns ?? []; this.cut = new Set(j.cut ?? []); this.turns.forEach((t, i) => { const l = this.firstBan.get(t[0]); l ? l.push(i) : this.firstBan.set(t[0], [i]); });
    this.nodes = j.nodes; this.adj = j.nodes.map(() => []);
    this.edges = j.edges.map((r, i) => {
      const d = r[6], pts = new Float32Array(d.length); let x = 0, z = 0;
      for (let k = 0; k < d.length; k += 2) { x += d[k]; z += d[k + 1]; pts[k] = x / 10; pts[k + 1] = z / 10; }
      const e: Edge = { a: r[0], b: r[1], cls: j.cls[r[2]], name: j.names[r[3]], fl: r[4], len: r[5], w: r[7], pts };
      this.adj[e.a].push({ e: i, to: e.b, fwd: true }); this.adj[e.b].push({ e: i, to: e.a, fwd: false });
      for (let k = 0; k + 3 < pts.length; k += 2) { const n = Math.ceil(Math.hypot(pts[k + 2] - pts[k], pts[k + 3] - pts[k + 1]) / 32) || 1; for (let q = 0; q <= n; q++) { const g = `${Math.floor((pts[k] + (pts[k + 2] - pts[k]) * q / n) / 64)},${Math.floor((pts[k + 1] + (pts[k + 3] - pts[k + 1]) * q / n) / 64)}`; let c = this.grid.get(g); if (!c) this.grid.set(g, c = []); if (c[c.length - 1] !== i) c.push(i); } }
      return e;
    });
  }
  /** Cars use their own rule bits: private roads never carry CAR, tunnels and garage interiors are legal but have no modelled geometry. */
  static allowed(e: Edge, mode: NavMode, fwd = true) { if (mode === 'car') return !!(e.fl & EF.CAR) && !(e.fl & (EF.TUNNEL | EF.INDOOR)) && (fwd || !(e.fl & EF.ONEWAY_CAR)); return !(e.fl & (EF.TUNNEL | EF.PRIVATE | EF.INDOOR)) && !!(e.fl & (mode === 'bike' ? EF.BIKE : EF.WALK)) && (mode === 'walk' || fwd || !(e.fl & EF.ONEWAY)); }
  /** Pieces the test robots could not get through (see qa/blocked.ts): [edge, 1 bike | 2 walk | 4 car, x, z of its start]. The position guards against stale lists. */
  block(list: number[][]) { let n = 0; for (const [i, b, x, z] of list) { const e = this.edges[i]; if (!e || Math.abs(e.pts[0] - x) > 1 || Math.abs(e.pts[1] - z) > 1) continue; e.fl &= ~((b & 1 ? EF.BIKE : 0) | (b & 2 ? EF.WALK : 0) | (b & 4 ? EF.CAR : 0)); n++; } return n; }
  nearest(x: number, z: number, ok: (e: Edge) => boolean = () => true, rings = 3) {
    let best = -1, bd = 1e9, bx = 0, bz = 0, bk = 0; const cx = Math.floor(x / 64), cz = Math.floor(z / 64), seen = new Set<number>();
    for (let r = 0; r <= rings && (best < 0 || r <= Math.ceil(bd / 64)); r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      for (const ei of this.grid.get(`${cx + i},${cz + j}`) ?? []) { if (seen.has(ei)) continue; seen.add(ei); const e = this.edges[ei]; if (!ok(e)) continue; const p = e.pts;
        for (let k = 0; k + 3 < p.length; k += 2) { const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], t = Math.max(0, Math.min(1, ((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1))), qx = p[k] + dx * t, qz = p[k + 1] + dz * t, d = Math.hypot(x - qx, z - qz); if (d < bd) { bd = d; best = ei; bx = qx; bz = qz; bk = k; } } } }
    return best < 0 ? null : { e: best, d: bd, x: bx, z: bz, seg: bk };
  }
  /** A* over legal edges. Bikes prefer lanes and quiet streets. */
  route(from: number, to: number, mode: NavMode) {
    if (mode === 'car') { if (from === to) return { edges: [] as Leg[], len: 0, pts: [] as number[][] }; const legs = this.carSearch(this.adj[from].filter(q => Nav.allowed(this.edges[q.e], 'car', q.fwd)).map(q => ({ d: q.e * 2 + (q.fwd ? 0 : 1), c: 0 })), d => this.head(d) === to ? 0 : -1, this.nodes[to][0], this.nodes[to][1]); return legs && { edges: legs, len: legs.reduce((s, q) => s + this.edges[q.e].len, 0), pts: this.polyline(legs) }; }
    const n = this.nodes, g = new Map<number, number>([[from, 0]]), prev = new Map<number, [number, number]>(), heap: [number, number][] = [[0, from]], done = new Set<number>(), h = (i: number) => Math.hypot(n[i][0] - n[to][0], n[i][1] - n[to][1]) * .8;
    const push = (v: [number, number]) => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= v[0]) break; heap[i] = heap[p]; i = p; } heap[i] = v; };
    const pop = () => { const t = heap[0], v = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= v[0]) break; heap[i] = heap[c]; i = c; } heap[i] = v; } return t; };
    while (heap.length) {
      const [, u] = pop(); if (u === to) break; if (done.has(u)) continue; done.add(u);
      for (const { e: ei, to: v, fwd } of this.adj[u]) { const e = this.edges[ei]; if (!Nav.allowed(e, mode, fwd)) continue;
        const k = mode === 'bike' ? (e.fl & EF.BIKELANE ? .8 : e.cls === 'primary' ? 1.6 : e.cls === 'secondary' ? 1.25 : e.cls.startsWith('service') || e.cls === 'path' ? 1.3 : 1) : e.cls.startsWith('service') ? 1.2 : e.cls.startsWith('footway') || e.cls === 'pedestrian' ? .85 : 1.1, c = g.get(u)! + e.len * k;
        if (c < (g.get(v) ?? 1e12)) { g.set(v, c); prev.set(v, [u, ei]); push([c + h(v), v]); } }
    }
    if (!prev.has(to) && from !== to) return null;
    const edges: { e: number; fwd: boolean }[] = []; let c = to; while (c !== from) { const [u, e] = prev.get(c)!; edges.unshift({ e, fwd: this.edges[e].a === u && this.edges[e].b === c }); c = u; }
    return { edges, len: edges.reduce((s, q) => s + this.edges[q.e].len, 0), pts: this.polyline(edges) };
  }
  head(d: number) { const e = this.edges[d >> 1]; return d & 1 ? e.a : e.b; }
  tail(d: number) { const e = this.edges[d >> 1]; return d & 1 ? e.b : e.a; }
  private bearing(d: number, end: boolean) { const p = this.edges[d >> 1].pts, n = p.length, at = end !== !!(d & 1) ? n - 4 : 0, r = Math.atan2(-(p[at + 2] - p[at]), -(p[at + 3] - p[at + 1])); return d & 1 ? r + Math.PI : r; }
  /** Legal continuations of directed edge `d`. `on` lists turn bans in progress as ban * 16 + position. U-turns only where nothing else is legal. */
  carNext(d: number, on: number[] = []): { d: number; on: number[] }[] {
    const live = [...on, ...(this.firstBan.get(d) ?? []).map(b => b * 16)], out: { d: number; on: number[] }[] = []; let back = false;
    for (const q of this.adj[this.head(d)]) { if (!Nav.allowed(this.edges[q.e], 'car', q.fwd)) continue; const n = q.e * 2 + (q.fwd ? 0 : 1), keep: number[] = []; let no = false;
      for (const k of live) { const t = this.turns[k >> 4], i = (k & 15) + 1; if (t[i] !== n) continue; if (i === t.length - 1) no = true; else keep.push(k + 1); }
      if (n === (d ^ 1)) { back = true; continue; } if (!no) out.push({ d: n, on: keep }); }
    if (!out.length && back) out.push({ d: d ^ 1, on: [] }); return out;
  }
  /** A* over directed edges so one-ways, turn bans (including via-way bans) and "no U-turn except at a dead end" all hold. */
  carSearch(starts: { d: number; c: number }[], goal: (d: number) => number, tx: number, tz: number): Leg[] | null {
    const W: Record<string, number> = { motorway: .65, trunk: .7, primary: .8, secondary: .85, tertiary: .95, unclassified: 1.1, residential: 1.15 }, cost = (e: Edge) => e.len * (W[e.cls] ?? 2);
    const st: { d: number; on: number[]; g: number; p: number }[] = [], id = new Map<string | number, number>(), heap: [number, number][] = [], done = new Set<number>();
    const push = (v: [number, number]) => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= v[0]) break; heap[i] = heap[p]; i = p; } heap[i] = v; };
    const pop = () => { const t = heap[0], v = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= v[0]) break; heap[i] = heap[c]; i = c; } heap[i] = v; } return t; };
    const add = (d: number, on: number[], g: number, p: number) => { const k = on.length ? `${d}|${on}` : d; let i = id.get(k); if (i !== undefined && st[i].g <= g) return; if (i === undefined) { i = st.length; id.set(k, i); st.push({ d, on, g, p }); } else { st[i].g = g; st[i].p = p; } const n = this.nodes[this.head(d)]; push([g + Math.hypot(n[0] - tx, n[1] - tz) * .65, i]); };
    for (const s of starts) add(s.d, [], s.c + cost(this.edges[s.d >> 1]), -1);
    let best = -1, bc = Infinity;
    while (heap.length) { const [f, i] = pop(); if (f >= bc) break; if (done.has(i)) continue; done.add(i); const s = st[i], q = goal(s.d); if (q >= 0 && s.g + q < bc) { bc = s.g + q; best = i; }
      for (const n of this.carNext(s.d, s.on)) { const t = Math.abs(Math.atan2(Math.sin(this.bearing(n.d, false) - this.bearing(s.d, true)), Math.cos(this.bearing(n.d, false) - this.bearing(s.d, true)))); add(n.d, n.on, s.g + cost(this.edges[n.d >> 1]) + (n.d === (s.d ^ 1) ? 120 : t > .8 ? 18 : 0), i); } }
    if (best < 0) return null; const o: Leg[] = []; for (let i = best; i >= 0; i = st[i].p) o.unshift({ e: st[i].d >> 1, fwd: !(st[i].d & 1) }); return o;
  }
  /** Strongly connected parts of the legal, modelled car network. main/from/to are flags per directed edge: in the largest part, reachable from it, able to reach it. */
  carParts(): CarParts {
    if (this.scc) return this.scc; const S: { d: number; on: number[] }[] = [], id = new Map<string | number, number>(), adj: number[][] = [], get = (d: number, on: number[]) => { const k = on.length ? `${d}|${on}` : d; let i = id.get(k); if (i === undefined) { i = S.length; id.set(k, i); S.push({ d, on }); } return i; };
    this.edges.forEach((e, i) => { for (const f of [true, false]) if (Nav.allowed(e, 'car', f)) get(i * 2 + (f ? 0 : 1), []); }); for (let i = 0; i < S.length; i++) adj[i] = this.carNext(S[i].d, S[i].on).map(n => get(n.d, n.on));
    const n = S.length, ix = new Int32Array(n).fill(-1), low = new Int32Array(n), comp = new Int32Array(n).fill(-1), stack: number[] = [], size: number[] = []; let t = 0;
    for (let r = 0; r < n; r++) { if (ix[r] >= 0) continue; const call: [number, number][] = [[r, 0]]; ix[r] = low[r] = t++; stack.push(r);
      while (call.length) { const f = call[call.length - 1], u = f[0]; if (f[1] < adj[u].length) { const v = adj[u][f[1]++]; if (ix[v] < 0) { ix[v] = low[v] = t++; stack.push(v); call.push([v, 0]); } else if (comp[v] < 0) low[u] = Math.min(low[u], ix[v]); } else { call.pop(); if (call.length) { const p = call[call.length - 1][0]; low[p] = Math.min(low[p], low[u]); } if (low[u] === ix[u]) { let v; size.push(0); do { v = stack.pop()!; comp[v] = size.length - 1; size[size.length - 1]++; } while (v !== u); } } } }
    const big = size.indexOf(Math.max(...size)), N = this.edges.length * 2, main = new Uint8Array(N), from = new Uint8Array(N), to = new Uint8Array(N), rev: number[][] = S.map(() => []); adj.forEach((a, i) => { for (const v of a) rev[v].push(i); });
    const flood = (g: number[][], out: Uint8Array) => { const Q: number[] = [], seen = new Uint8Array(n); for (let i = 0; i < n; i++) if (comp[i] === big) { Q.push(i); seen[i] = 1; } for (let h = 0; h < Q.length; h++) { out[S[Q[h]].d] = 1; for (const v of g[Q[h]]) if (!seen[v]) { seen[v] = 1; Q.push(v); } } };
    for (let i = 0; i < n; i++) if (comp[i] === big) main[S[i].d] = 1; flood(adj, from); flood(rev, to); return this.scc = { main, from, to, parts: size.length };
  }
  /** Nearest car road that connects both ways to the main network. */
  nearestCar(x: number, z: number, rings = 12, main = true) { const m = this.carParts().main, ok = new Set<Edge>(); return this.nearest(x, z, e => { if (!Nav.allowed(e, 'car')) return false; if (!main) return true; if (!ok.size) this.edges.forEach((q, i) => { if (m[i * 2] || m[i * 2 + 1]) ok.add(q); }); return ok.has(e); }, rings); }
  /** Distance along an edge (a to b) of a nearest() hit. */
  along(h: { e: number; seg: number; x: number; z: number }) { const p = this.edges[h.e].pts; let s = 0; for (let k = 0; k < h.seg; k += 2) s += Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]); return s + Math.hypot(h.x - p[h.seg], h.z - p[h.seg + 1]); }
  /** Legal drive between two points on the map. skip/cut are metres to drop from the first and last leg. */
  carPlan(x: number, z: number, yaw: number, tx: number, tz: number): { legs: Leg[]; skip: number; cut: number; len: number } | null {
    const a = this.nearestCar(x, z), b = this.nearestCar(tx, tz); if (!a || !b) return null; const A = this.edges[a.e], B = this.edges[b.e], sa = this.along(a), sb = this.along(b), starts: { d: number; c: number }[] = [], m = this.carParts().main;
    const L = (e: Edge) => { let s = 0; for (let k = 0; k + 3 < e.pts.length; k += 2) s += Math.hypot(e.pts[k + 2] - e.pts[k], e.pts[k + 3] - e.pts[k + 1]); return s; }, la = L(A), lb = L(B);
    for (const f of [true, false]) { const d = a.e * 2 + (f ? 0 : 1); if (!Nav.allowed(A, 'car', f) || !m[d]) continue; const p = A.pts, h = Math.atan2(-(p[a.seg + 2] - p[a.seg]), -(p[a.seg + 3] - p[a.seg + 1])) + (f ? 0 : Math.PI), away = Math.cos(h - yaw) < -.2; if (a.e === b.e && (f ? sb >= sa : sa >= sb)) return { legs: [{ e: a.e, fwd: f }], skip: f ? sa : la - sa, cut: f ? lb - sb : sb, len: Math.abs(sb - sa) }; starts.push({ d, c: (away ? 150 : 0) - (f ? sa : la - sa) }); }
    const legs = this.carSearch(starts, d => d >> 1 === b.e ? 0 : -1, tx, tz); if (!legs) return null; const s0 = legs[0], e0 = legs[legs.length - 1], skip = s0.fwd ? sa : la - sa, cut = e0.fwd ? lb - sb : sb; return { legs, skip, cut, len: legs.reduce((s, q) => s + this.edges[q.e].len, 0) - skip - cut };
  }
  polyline(edges: { e: number; fwd: boolean }[]) { const o: number[][] = []; for (const { e, fwd } of edges) { const p = this.edges[e].pts, n = p.length / 2; for (let i = 0; i < n; i++) { const k = (fwd ? i : n - 1 - i) * 2, l = o[o.length - 1]; if (!l || Math.hypot(l[0] - p[k], l[1] - p[k + 1]) > .05) o.push([p[k], p[k + 1]]); } } return o; }
}
export interface CarParts { main: Uint8Array; from: Uint8Array; to: Uint8Array; parts: number }
