/** Expands tile building records into render geometry (runs in the worker). */
import earcut from 'earcut';
import { PART, type TileRaw } from '../world/format';
import { Buf, type Geo } from '../world/geo';

export function buildings(r: TileRaw): Geo {
  const B = new Buf(), { bpart, bring, bpts } = r;
  const ringOf = (k: number) => { const s = bring[k * 2], c = bring[k * 2 + 1], o: number[][] = []; for (let i = 0; i < c; i++) o.push([bpts[(s + i) * 2] / 50, bpts[(s + i) * 2 + 1] / 50]); return o; };
  for (let p = 0; p < bpart.length; p += 9) {
    const [rs, rn, y0c, y1c, rc, sty, seed, fl] = bpart.subarray(p, p + 8), y0 = y0c / 100, y1 = y1c / 100, rise = rc / 100, ridge = fl & PART.RIDGE, rings = []; for (let i = 0; i < rn - (ridge ? 1 : 0); i++) rings.push(ringOf(rs + i));
    if (fl & (PART.HERO | PART.REMOVED)) continue;
    const wall = [sty, seed, 0, fl & 63], roof = [sty, seed, ridge ? 2 : 1, fl & 63], H = y1 - y0;
    if (!(fl & PART.OPEN)) for (const g of rings) { let u = 0;
      for (let i = 0; i < g.length; i++) {
        const [ax, az] = g[i], [bx, bz] = g[(i + 1) % g.length], l = Math.hypot(bx - ax, bz - az); if (l < .02) continue;
        const nx = -(bz - az) / l, nz = (bx - ax) / l, o = B.c;      // rings are counter-clockwise in map space
        B.v(ax, y0, az, nx, 0, nz, wall, [0, 0, l, H]); B.v(bx, y0, bz, nx, 0, nz, wall, [l, 0, l, H]); B.v(bx, y1, bz, nx, 0, nz, wall, [l, H, l, H]); B.v(ax, y1, az, nx, 0, nz, wall, [0, H, l, H]);
        B.i.push(o, o + 1, o + 2, o, o + 2, o + 3); u += l;
      } }
    else for (const [x, z] of rings[0]) { const o = B.c; for (const [dx, dz] of [[-.1, -.1], [.1, -.1], [.1, .1], [-.1, .1]]) { B.v(x + dx, y0, z + dz, dx * 7, 0, dz * 7, [sty, seed, 3, fl & 63], [0, 0, 1, 1]); B.v(x + dx, y1, z + dz, dx * 7, 0, dz * 7, [sty, seed, 3, fl & 63], [0, 0, 1, 1]); } for (let k = 0; k < 4; k++) { const a = o + k * 2, b = o + ((k + 1) % 4) * 2; B.i.push(a, a + 1, b, b, a + 1, b + 1); } }
    const cap = (rr: number[][][], ys: number[], nrm?: number[]) => {
      const f: number[] = [], holes: number[] = [], yy: number[] = []; rr.forEach((g, i) => { if (i) holes.push(f.length / 2); for (const [x, z] of g) { f.push(x, z); yy.push(ys[Math.min(i, ys.length - 1)]); } });
      const t = earcut(f, holes.length ? holes : undefined);
      if (nrm) { const o = B.c; for (let i = 0; i < yy.length; i++) B.v(f[i * 2], yy[i], f[i * 2 + 1], 0, 1, 0, roof, [0, 0, 0, 0]); for (let i = 0; i < t.length; i += 3) { const s = (f[t[i + 1] * 2] - f[t[i] * 2]) * (f[t[i + 2] * 2 + 1] - f[t[i] * 2 + 1]) - (f[t[i + 1] * 2 + 1] - f[t[i] * 2 + 1]) * (f[t[i + 2] * 2] - f[t[i] * 2]); s < 0 ? B.i.push(o + t[i], o + t[i + 1], o + t[i + 2]) : B.i.push(o + t[i], o + t[i + 2], o + t[i + 1]); } }
      else for (let i = 0; i < t.length; i += 3) {     // sloped faces get flat normals
        let a = [f[t[i] * 2], yy[t[i]], f[t[i] * 2 + 1]], b = [f[t[i + 1] * 2], yy[t[i + 1]], f[t[i + 1] * 2 + 1]], c = [f[t[i + 2] * 2], yy[t[i + 2]], f[t[i + 2] * 2 + 1]];
        let n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]; if (n[1] < 0) { [b, c] = [c, b]; n = n.map(q => -q); }
        const l = Math.hypot(n[0], n[1], n[2]) || 1, o = B.c; for (const q of [a, b, c]) B.v(q[0], q[1], q[2], n[0] / l, n[1] / l, n[2] / l, roof, [0, 0, 0, 0]); B.i.push(o, o + 1, o + 2);
      }
    };
    if (ridge) { const inner = ringOf(rs + rn - 1); cap([...rings, inner], [...rings.map(() => y1), y1 + rise]); cap([inner], [y1 + rise], [0, 1, 0]); }
    else { cap(rings, [y1], [0, 1, 0]);
      if (H > 5 && !(fl & PART.OPEN)) for (const g of rings) for (let i = 0; i < g.length; i++) {      // parapet lip
        const [ax, az] = g[i], [bx, bz] = g[(i + 1) % g.length], l = Math.hypot(bx - ax, bz - az); if (l < .3) continue; const nx = -(bz - az) / l, nz = (bx - ax) / l, t = .25, o = B.c, P = 0.55, m = [sty, seed, 4, fl & 63], q = [0, 0, 0, 0];
        B.v(ax, y1 - .02, az, nx, 0, nz, m, q); B.v(bx, y1 - .02, bz, nx, 0, nz, m, q); B.v(bx, y1 + P, bz, nx, 0, nz, m, q); B.v(ax, y1 + P, az, nx, 0, nz, m, q); B.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
        const w = B.c; B.v(ax, y1 + P, az, 0, 1, 0, m, q); B.v(bx, y1 + P, bz, 0, 1, 0, m, q); B.v(bx - nx * t, y1 + P, bz - nz * t, 0, 1, 0, m, q); B.v(ax - nx * t, y1 + P, az - nz * t, 0, 1, 0, m, q); B.i.push(w, w + 1, w + 2, w, w + 2, w + 3);
        const v = B.c; B.v(ax - nx * t, y1, az - nz * t, -nx, 0, -nz, m, q); B.v(bx - nx * t, y1, bz - nz * t, -nx, 0, -nz, m, q); B.v(bx - nx * t, y1 + P, bz - nz * t, -nx, 0, -nz, m, q); B.v(ax - nx * t, y1 + P, az - nz * t, -nx, 0, -nz, m, q); B.i.push(v, v + 2, v + 1, v, v + 3, v + 2);
      } }
  }
  return B.geo();
}
