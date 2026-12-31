import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { loadWorld } from '../qa/load'; import { TILE, PART } from '../src/world/format'; import type { CollisionWorld } from '../src/world/collide';
import { HERO_AT } from '../src/heroes/hidden'; import { HERO_INFO } from '../src/heroes/info'; import { DATA } from '../src/heroes/data'; import { SPECS } from '../src/heroes/specs'; import { build } from '../src/heroes/facade'; import type { B } from '../src/heroes/geo';

let world: CollisionWorld; const made: Record<string, B> = {}; beforeAll(() => { world = loadWorld().world; for (const k in DATA) made[k] = build(DATA[k], SPECS[k]); }, 90000);
const inRing = (f: number[], x: number, z: number) => { let c = false; for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) if (f[i + 1] > z !== f[j + 1] > z && x < (f[j] - f[i]) * (z - f[i + 1]) / (f[j + 1] - f[i + 1]) + f[i]) c = !c; return c; };
const toRing = (f: number[], x: number, z: number) => { let d = 1e9; for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) { const ax = f[j], az = f[j + 1], bx = f[i] - ax, bz = f[i + 1] - az, t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))); d = Math.min(d, Math.hypot(ax + bx * t - x, az + bz * t - z)); } return d; };
/** Mapped footprints that contain a world point, from the shipped tiles. */
const at = (X: number, Z: number) => { const out: { ring: number[]; hero: boolean }[] = []; for (const L of world.tiles.values()) { const r = L.raw, ox = r.tx * TILE, oz = r.tz * TILE; if (X < ox - 300 || X > ox + 560 || Z < oz - 300 || Z > oz + 560) continue; const seen = new Set<number>(); for (let p = 0; p < r.bpart.length; p += 9) { if (r.bpart[p + 7] & PART.UPPER || seen.has(r.bpart[p + 8])) continue; seen.add(r.bpart[p + 8]); const s = r.bring[r.bpart[p] * 2], n = r.bring[r.bpart[p] * 2 + 1], f: number[] = []; for (let i = 0; i < n; i++) f.push(ox + r.bpts[(s + i) * 2] / 50, oz + r.bpts[(s + i) * 2 + 1] / 50); if (inRing(f, X, Z)) out.push({ ring: f, hero: !!(r.bpart[p + 7] & PART.HERO) }); } } return out; };

describe('hero buildings', () => {
  it('has a design and an accuracy record for every surveyed building', () => { expect(Object.keys(SPECS).sort()).toEqual(Object.keys(DATA).sort()); expect(HERO_INFO.length).toBe(Object.keys(DATA).length); expect(Object.keys(DATA).length).toBeGreaterThanOrEqual(30); for (const i of HERO_INFO) expect(i.name && i.basis && i.note).toBeTruthy(); });
  it('hides exactly one generic building per point', () => { for (const [x, z] of HERO_AT) { const b = at(x, z); expect(b.length, `${x},${z}`).toBe(1); expect(b[0].hero).toBe(true); } });
  it('follows the source footprint within 0.5 m', () => {
    for (const k in DATA) { const d = DATA[k]; for (const [x, z] of d.hits) { const src = at(x, z)[0].ring.map((v, i) => v - (i % 2 ? d.z : d.x)); for (let i = 0; i < src.length; i += 2) { const joined = d.hits.length > 1 && inRing(d.ring[0], src[i], src[i + 1]); if (!joined) expect(Math.min(...d.ring.map(r => toRing(r, src[i], src[i + 1]))), `${k} source corner ${i / 2}`).toBeLessThan(.5); }
      if (d.hits.length === 1) for (let i = 0; i < d.ring[0].length; i += 2) expect(toRing(src, d.ring[0][i], d.ring[0][i + 1]), `${k} model corner`).toBeLessThan(.5); } } });
  it('builds walls on the outline and keeps street level clear', () => {
    for (const k in made) { const d = DATA[k], b = made[k]; for (const r of b.runs) if (r.kind === 0) for (const p of r.p) expect(Math.min(...d.ring.map(q => toRing(q, p[0], p[1]))), k).toBeLessThan(.5);
      // each wall knows the ground beside it; nothing within 2.3 m of that ground may stick out more than 0.35 m
      let worst = 0; for (let i = 0; i < b.pos.length; i += 3) { const [x, y, z] = [b.pos[i], b.pos[i + 1], b.pos[i + 2]]; if (y > d.g + 6 || inRing(d.ring[0], x, z) && !d.ring.slice(1).some(r => inRing(r, x, z))) continue; const o = Math.min(...d.ring.map(q => toRing(q, x, z))); if (o < .35) continue; let g = -1e9, best = 1e9; for (const w of d.walls) if (w[8] === 0) { const e = toRing([w[0], w[1], w[2], w[3]], x, z); if (e < best) { best = e; g = w[9]; } } if (y < g + 2.3) worst = Math.max(worst, o); } expect(worst, `${k} overhang`).toBeLessThanOrEqual(.36); } });
  it('has roofs within 1 m of raw lidar', () => {
    // Every raw cell on an even grid counts, rooftop plant and ragged edges included. The typical error of each building must stay under 1 m, and most of its roof must match.
    const down = new THREE.Vector3(0, -1, 0), rows: [string, number, number][] = [];
    for (const k in made) { const b = made[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setIndex(b.idx); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), e: number[] = [];
      for (const [x, z, y] of DATA[k].chk) { const h = new THREE.Raycaster(new THREE.Vector3(x + .013, 400, z + .017), down).intersectObject(m); e.push(h.length ? Math.abs(h[0].point.y - y) : 99); }
      e.sort((p, q) => p - q); expect(e.length, k).toBeGreaterThan(15); rows.push([k, e[e.length >> 1], e.filter(v => v < 1).length / e.length]); }
    if (process.env.HERO_REPORT) console.log(rows.sort((a, b) => a[2] - b[2]).map(r => `${r[0]} median ${r[1].toFixed(2)} within ${(r[2] * 100).toFixed(0)}%`).join('\n'));
    expect(rows.filter(r => r[1] >= 1 || r[2] < .55).map(r => r.join(' '))).toEqual([]); });
  it('has clean geometry inside the triangle budget', () => { const n: [number, number, number][] = []; for (const k in made) { const b = made[k], t = (b.idx.length + b.li.length) / 3; n.push([b.d.x, b.d.z, t]); expect(t, k).toBeLessThan(20000); for (const a of [b.pos, b.nor, b.col, b.lp]) expect(a.every(Number.isFinite), k).toBe(true); expect(Math.max(...b.idx.slice(0, 50000))).toBeLessThan(b.pos.length / 3); } for (const [x, z] of n) expect(n.reduce((s, q) => s + (Math.hypot(q[0] - x, q[1] - z) < 1500 ? q[2] : 0), 0), 'models within 1.5 km of each other').toBeLessThan(350000); });
});
