import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PART, TILE, decodeTile, heightAt, type TileRaw } from '../src/world/format'; import { applyOverrides } from '../src/world/overrides'; import type { Geo } from '../src/world/geo';
import { buildingDetail, buildings } from '../src/buildings/mesh'; import { STY, layout, opening } from '../src/buildings/layout'; import { OVERHANG, hull } from '../src/buildings/roof';

// Downtown, Ocean Avenue, Main Street, Sunset Park, Mar Vista, Venice Boulevard, Montana Avenue. WESTSIDE_TILES tests another build.
const DIR = process.env.WESTSIDE_TILES ?? path.resolve(__dirname, '../public/data/tiles'), IDS = ['-1_0', '0_0', '-2_1', '4_6', '11_3', '21_2', '22_5', '0_-8'];
const load = (id: string): TileRaw => { const b = zlib.gunzipSync(fs.readFileSync(path.join(DIR, `${id}.bin`))); return applyOverrides(decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)); };
const tiles = IDS.map(id => [id, load(id)] as const);
const check = (g: Geo) => {
  let nan = 0, normal = 0, winding = 0, range = 0; const n = g.pos.length / 3; for (const v of g.pos) if (!Number.isFinite(v)) nan++; for (const v of g.b!) if (!Number.isFinite(v)) nan++;
  for (let i = 0; i < g.nor.length; i += 4) if (Math.abs(Math.hypot(g.nor[i], g.nor[i + 1], g.nor[i + 2]) / 127 - 1) > .02) normal++;
  for (let i = 0; i < g.idx.length; i += 3) { const [a, b, c] = [g.idx[i], g.idx[i + 1], g.idx[i + 2]]; if (Math.max(a, b, c) >= n) { range++; continue; } const p = g.pos, e = [0, 1, 2].map(k => p[b * 3 + k] - p[a * 3 + k]), f = [0, 1, 2].map(k => p[c * 3 + k] - p[a * 3 + k]), m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; if (Math.hypot(...m) > 1e-3 && m[0] * g.nor[a * 4] + m[1] * g.nor[a * 4 + 1] + m[2] * g.nor[a * 4 + 2] <= 0) winding++; }
  return { nan, normal, winding, range, tris: g.idx.length / 3 };
};
describe.each(tiles)('buildings in tile %s', (_id, r) => {
  const base = buildings(r), det = buildingDetail(r);
  it('has finite vertices, unit normals and faces wound with their normals', () => { for (const g of [base, det]) expect(check(g)).toMatchObject({ nan: 0, normal: 0, winding: 0, range: 0 }); });
  it('stays inside the triangle budgets', () => { expect(base.idx.length / 3).toBeLessThan(16000); expect(det.idx.length / 3).toBeLessThan(45000); });
  it('is deterministic', () => { const again = buildingDetail({ ...r }); expect(again.pos).toEqual(det.pos); expect(again.idx).toEqual(det.idx); });
  it('points ground-floor walls away from the footprint', () => { let bad = 0, n = 0; for (const b of layout(r).blds) for (const w of b.walls) { if (!w.ground || w.L < 1) continue; const g = b.parts[0].rings, x = (w.ax + w.bx) / 2 + w.nx * .06, z = (w.az + w.bz) / 2 + w.nz * .06; let c = false; for (const q of g) for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z !== q[j][1] > z && x < (q[j][0] - q[i][0]) * (z - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; n++; if (c) bad++; } expect(n).toBeGreaterThan(20); expect(bad / n).toBeLessThan(.005); });
  it('never reaches more than 0.35 m past a wall below 2.3 m', () => {
    const segs: number[][] = []; for (const b of layout(r).blds) for (const g of b.parts[0].rings) g.forEach((p, i) => { const q = g[(i + 1) % g.length]; segs.push([p[0], p[1], q[0], q[1]]); });
    const cell = new Map<number, number[][]>(); for (const s of segs) for (let i = Math.floor((Math.min(s[0], s[2]) - 1) / 8); i <= Math.floor((Math.max(s[0], s[2]) + 1) / 8); i++) for (let j = Math.floor((Math.min(s[1], s[3]) - 1) / 8); j <= Math.floor((Math.max(s[1], s[3]) + 1) / 8); j++) { const k = i * 1000 + j; cell.has(k) ? cell.get(k)!.push(s) : cell.set(k, [s]); }
    const L = layout(r).blds, within = (x: number, z: number) => L.some(b => { const B = b.parts[0].box; if (x < B[0] || x > B[2] || z < B[1] || z > B[3]) return false; let c = false; for (const q of b.parts[0].rings) for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z !== q[j][1] > z && x < (q[j][0] - q[i][0]) * (z - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; });
    const reach = (x: number, y: number, z: number) => { if (x < 0 || z < 0 || x > TILE || z > TILE || y > heightAt(r.height, x, z) + 2.3) return 0; let d = 9; for (const [ax, az, bx, bz] of cell.get(Math.floor(x / 8) * 1000 + Math.floor(z / 8)) ?? []) { const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); } return d > .35 && !within(x, z) ? d : 0; };
    let worst = 0; const bary = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [.75, .25, 0], [.25, .75, 0], [0, .75, .25], [0, .25, .75], [.75, 0, .25], [.25, 0, .75], [.33, .33, .34]];      // points across each face, not only its corners
    for (const g of [det, base]) for (let i = 0; i < g.idx.length; i += 3) { const s = g.a[g.idx[i] * 4 + 2] & 15; if (g === base && s !== 2 && s !== 14) continue; for (const w of bary) { const p = [0, 1, 2].map(k => w[0] * g.pos[g.idx[i] * 3 + k] + w[1] * g.pos[g.idx[i + 1] * 3 + k] + w[2] * g.pos[g.idx[i + 2] * 3 + k]); worst = Math.max(worst, reach(p[0], p[1], p[2])); } }
    expect(worst).toBeLessThanOrEqual(.35);
  });
});
describe('roofs and layout', () => {
  const quad: [number, number][] = [[0, 0], [0, 8], [12, 8], [12, 0]];          // counter-clockwise in map space (z is south)
  it('builds a gable when the ridge touches both short walls and a hip when it is inset', () => { const g = hull({ quad, r0: [0, 4], r1: [12, 4], y: 3, rise: 2 }), h = hull({ quad, r0: [4, 4], r1: [8, 4], y: 3, rise: 2 }); expect([g.slopes.length, g.gables.length]).toEqual([2, 2]); expect([h.slopes.length, h.gables.length]).toEqual([4, 0]); });
  it('keeps the measured eave plane when it adds the overhang', () => { const { slopes } = hull({ quad, r0: [0, 4], r1: [12, 4], y: 3, rise: 2 }), [a, , c] = slopes[0].p; const run = Math.abs(a[2] - c[2]); expect(run).toBeCloseTo(4 + OVERHANG, 5); expect((c[1] - a[1]) / run).toBeCloseTo(.5, 5); });
  it('leaves hidden and removed buildings out', () => { const r = tiles[0][1]; const c = { ...r, bpart: r.bpart.slice() }; for (let p = 0; p < c.bpart.length; p += 9) c.bpart[p + 7] |= PART.HERO; expect(buildings(c).idx.length + buildingDetail(c).idx.length).toBe(0); });
  it('keeps openings inside their bay and storey', () => { for (let kind = 0; kind < 12; kind++) for (let s = 0; s < 256; s += 5) for (let c = 0; c < 5; c++) for (const bw of [1.6, 3, 4.6]) for (const fh of [2.6, 3, 4.5]) { const o = opening(kind, s, c, 1, 5, bw, fh); if (!o || o[3] - o[1] < .35) continue; expect(o[0]).toBeGreaterThanOrEqual(0); expect(o[2]).toBeLessThanOrEqual(bw + 1e-6); expect(o[3]).toBeLessThanOrEqual(fh); } });
  it('finds storefronts on the Promenade', () => expect(layout(tiles.find(t => t[0] === '-1_0')![1]).blds.filter(b => b.sty === STY.RETAIL && b.walls.some(w => w.panels.some(p => p.kind === 3))).length).toBeGreaterThan(10));
});
