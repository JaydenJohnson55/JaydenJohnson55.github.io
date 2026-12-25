/** Routing graph built from OSM/Overture topology. */
export const EF = { BIKE: 1, WALK: 2, ONEWAY: 4, BRIDGE: 8, TUNNEL: 16, BIKELANE: 32, PRIVATE: 64, INDOOR: 128 } as const;
export interface Edge { a: number; b: number; cls: string; name: string; fl: number; len: number; w: number; pts: Float32Array }
export interface NavJson { cls: string[]; names: string[]; nodes: number[][]; edges: any[][] }

export class Nav {
  nodes: number[][]; edges: Edge[]; adj: { e: number; to: number; fwd: boolean }[][]; private grid = new Map<string, number[]>();
  constructor(j: NavJson) {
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
  static allowed(e: Edge, mode: 'bike' | 'walk', fwd = true) { return !(e.fl & (EF.TUNNEL | EF.PRIVATE | EF.INDOOR)) && !!(e.fl & (mode === 'bike' ? EF.BIKE : EF.WALK)) && (mode === 'walk' || fwd || !(e.fl & EF.ONEWAY)); }
  nearest(x: number, z: number, ok: (e: Edge) => boolean = () => true, rings = 3) {
    let best = -1, bd = 1e9, bx = 0, bz = 0, bk = 0; const cx = Math.floor(x / 64), cz = Math.floor(z / 64), seen = new Set<number>();
    for (let r = 0; r <= rings && (best < 0 || r <= Math.ceil(bd / 64)); r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      for (const ei of this.grid.get(`${cx + i},${cz + j}`) ?? []) { if (seen.has(ei)) continue; seen.add(ei); const e = this.edges[ei]; if (!ok(e)) continue; const p = e.pts;
        for (let k = 0; k + 3 < p.length; k += 2) { const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], t = Math.max(0, Math.min(1, ((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1))), qx = p[k] + dx * t, qz = p[k + 1] + dz * t, d = Math.hypot(x - qx, z - qz); if (d < bd) { bd = d; best = ei; bx = qx; bz = qz; bk = k; } } } }
    return best < 0 ? null : { e: best, d: bd, x: bx, z: bz, seg: bk };
  }
  /** A* over legal edges. Bikes prefer lanes and quiet streets. */
  route(from: number, to: number, mode: 'bike' | 'walk') {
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
  polyline(edges: { e: number; fwd: boolean }[]) { const o: number[][] = []; for (const { e, fwd } of edges) { const p = this.edges[e].pts, n = p.length / 2; for (let i = 0; i < n; i++) { const k = (fwd ? i : n - 1 - i) * 2, l = o[o.length - 1]; if (!l || Math.hypot(l[0] - p[k], l[1] - p[k + 1]) > .05) o.push([p[k], p[k + 1]]); } } return o; }
}
