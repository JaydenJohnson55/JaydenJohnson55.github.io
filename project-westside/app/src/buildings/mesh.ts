/**
 * Expands tile building records into render geometry (runs in the worker).
 * `buildings` is the always-visible mesh: measured walls, roofs, steps and parapets, with windows painted by the shader.
 * `buildingDetail` is the near-only mesh laid over it; both use the same material and the same layout.
 */
import earcut from 'earcut';
import { PART, type TileRaw } from '../world/format';
import type { Geo } from '../world/geo';
import { Mesh } from './buf';
import { detail } from './detail';
import { FIN, KIND, LOOK, STY, SURF, layout, type Bld, type P2 } from './layout';
import { hull } from './roof';

/** Parapet height above the measured roof deck (estimated). */
export const parapet = (b: Bld) => b.sty === STY.SHED ? .08 : b.pitched ? .14 : b.sty === STY.HOUSE || b.sty === STY.APARTMENT ? (b.look === LOOK.MODERN ? .5 : .4) : b.look === LOOK.DECO || b.look === LOOK.BRICK ? .95 : b.sty === STY.GARAGE ? 1.0 : .7;

function cap(M: Mesh, rings: P2[][], y: number, inner?: { g: P2[]; y: number }) {
  const f: number[] = [], holes: number[] = [], Y: number[] = [], add = (g: P2[], h: number) => { for (const [x, z] of g) { f.push(x, z); Y.push(h); } }; rings.forEach((g, i) => { if (i) holes.push(f.length / 2); add(g, y); }); if (inner) { holes.push(f.length / 2); add(inner.g, inner.y); }
  const t = earcut(f, holes.length ? holes : undefined), up = (a: number, b: number, c: number) => (f[b * 2 + 1] - f[a * 2 + 1]) * (f[c * 2] - f[a * 2]) - (f[b * 2] - f[a * 2]) * (f[c * 2 + 1] - f[a * 2 + 1]) > 0;
  if (!inner) { const o = M.c; for (let i = 0; i < Y.length; i++) M.v(f[i * 2], Y[i], f[i * 2 + 1], 0, 1, 0); for (let i = 0; i < t.length; i += 3) up(t[i], t[i + 1], t[i + 2]) ? M.t(o + t[i], o + t[i + 1], o + t[i + 2]) : M.t(o + t[i], o + t[i + 2], o + t[i + 1]); return; }
  for (let i = 0; i < t.length; i += 3) { const k = up(t[i], t[i + 1], t[i + 2]) ? [t[i], t[i + 1], t[i + 2]] : [t[i], t[i + 2], t[i + 1]]; M.poly(k.map(q => [f[q * 2], Y[q], f[q * 2 + 1]])); }
}

export function buildings(r: TileRaw): Geo {
  const M = new Mesh();
  for (const b of layout(r).blds) {
    const { sty, seed } = b, base = b.parts[0];
    if (b.fl & PART.OPEN) { // carports and canopies: roof on posts, with a visible deck edge
      M.mat(sty, seed, SURF.DARK, 0); for (const [x, z] of base.rings[0]) for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) M.poly([[x + ax * .09, base.y0, z + az * .09], [x + bx * .09, base.y0, z + bz * .09], [x + bx * .09, base.y1, z + bz * .09], [x + ax * .09, base.y1, z + az * .09]]);
      M.mat(sty, seed, SURF.CAP, 0); for (const g of base.rings) g.forEach(([ax, az], i) => { const [bx, bz] = g[(i + 1) % g.length]; M.poly([[ax, base.y1 - .22, az], [bx, base.y1 - .22, bz], [bx, base.y1, bz], [ax, base.y1, az]]); });
    } else for (const w of b.walls) {
      for (const p of w.panels) { M.mat(sty, seed, SURF.WALL, p.fin, p.kind, p.nb); const u0 = p.t0, u1 = p.t1; M.face(w, u0, u1, p.v0, p.v1, 0, p.bw, p.fh, p.o); }
      if (w.flat && !w.bulk && w.L > .3) { const h = parapet(b), t = Math.min(.25, w.L); M.mat(sty, seed, SURF.CAP, b.fin); M.face(w, 0, w.L, w.y1, w.y1 + h, 0); M.box(w, 0, w.L, w.y1 + h - .001, w.y1 + h, -t, 0, 2);
        const X = (u: number) => w.ax + w.tx * u - w.nx * t, Z = (u: number) => w.az + w.tz * u - w.nz * t; M.poly([[X(w.L), w.y1, Z(w.L)], [X(0), w.y1, Z(0)], [X(0), w.y1 + h, Z(0)], [X(w.L), w.y1 + h, Z(w.L)]]); }
    }
    for (const p of b.parts) {
      if (p.roof) {
        const H = hull(p.roof); M.mat(sty, seed, SURF.PITCH, b.roofing); for (const s of H.slopes) M.poly(s.p, s.p.length === 4 ? [[0, 0], [s.len, 0], [s.len - .3, s.run], [.3, s.run]] : [[0, 0], [s.len, 0], [s.len / 2, s.run]]);
        M.mat(sty, seed, SURF.GABLE, b.look === LOOK.CRAFTSMAN ? FIN.SHINGLE : b.fin); for (const g of H.gables) M.poly(g, g.length === 4 ? [[0, 0], [9, 0], [9, p.rise], [0, p.rise]] : [[0, 0], [9, 0], [4.5, p.rise]]);
      } else if (p.inset) { M.mat(sty, seed, SURF.PITCH, b.roofing); cap(M, p.rings, p.y1, { g: p.inset, y: p.y1 + p.rise }); cap(M, [p.inset], p.y1 + p.rise); }
      else { M.mat(sty, seed, SURF.ROOF, b.roofing); cap(M, p.rings, p.y1); }
    }
    // a wall carried up to a pitched roof that starts slightly inside the wall line: close the ledge between them
    M.mat(sty, seed, SURF.ROOF, b.roofing); for (const [ax, az, bx, bz, y, ix, iz] of b.strips) M.poly([[ax, y, az], [bx, y, bz], [bx + ix, y, bz + iz], [ax + ix, y, az + iz]]);
  }
  return M.geo();
}

/** Real facade relief for tiles near the player. Same attributes and material as `buildings`; draw both together. */
export function buildingDetail(r: TileRaw): Geo { return detail(layout(r)).geo(); }
export { KIND };
