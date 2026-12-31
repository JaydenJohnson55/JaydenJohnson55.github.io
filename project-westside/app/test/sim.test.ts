import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { Nav } from '../src/world/nav';
import { CollisionWorld } from '../src/world/collide';
import { CLS, TILE, decodeTile } from '../src/world/format';
import { BODY, Body, H, Traffic } from '../src/sim/traffic';
import { RANK } from '../src/sim/roads';

const DATA = new URL('../public/data/', import.meta.url), X = -24, Z = 560;
let nav: Nav, world: CollisionWorld;
beforeAll(() => {
  nav = new Nav(JSON.parse(gunzipSync(readFileSync(new URL('nav.json.gz', DATA))).toString())); world = new CollisionWorld();
  const R = 640; for (let i = Math.floor((X - R) / TILE); i <= Math.floor((X + R) / TILE); i++) for (let j = Math.floor((Z - R) / TILE); j <= Math.floor((Z + R) / TILE); j++) { const f = new URL(`tiles/${i}_${j}.bin`, DATA); if (!existsSync(f)) continue; const b = gunzipSync(readFileSync(f)); world.add(decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)); }
}, 30000);
const run = (t: Traffic, s: number, each?: (k: number) => void, path = (_k: number) => [X, Z]) => { for (let k = 0; k < s / H; k++) { const [x, z] = path(k); t.update(H, x, 20, z, 0); each?.(k); } };
const onRoad = (x: number, z: number) => { const e = nav.nearest(x, z, q => RANK[q.cls] > 0); if (!e) return 99; const r = e.d - nav.edges[e.e].w / 2; if (r <= 1.5) return r;
  // the nearest centreline can belong to a narrow slip road while the car is on a wide road beside it
  let b = r; for (const q of nav.edges) { if (!(RANK[q.cls] > 0) || Math.abs(q.pts[0] - x) > 300 || Math.abs(q.pts[1] - z) > 300) continue; const p = q.pts; for (let k = 0; k + 3 < p.length; k += 2) { const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], t = Math.max(0, Math.min(1, ((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1))); b = Math.min(b, Math.hypot(x - p[k] - dx * t, z - p[k + 1] - dz * t) - q.w / 2); } } return b; };

describe('city life', () => {
  it('is deterministic for a seed and focus path', () => {
    const go = (seed: number) => { const t = new Traffic(nav, world, seed); t.setDensity(.6); run(t, 40, undefined, k => [X + k * .12, Z - k * .05]); return t.stateHash(); };
    const a = go(7); expect(go(7)).toBe(a); expect(go(8)).not.toBe(a);
  }, 60000);
  it('density 0 yields no agents and no work', () => {
    const t = new Traffic(nav, world, 1); run(t, 2); expect([t.cars.length, t.people.length, t.steps]).toEqual([0, 0, 0]);
    t.setDensity(1); run(t, 3); expect(t.cars.length).toBeGreaterThan(20); t.setDensity(0); expect([t.cars.length, t.people.length]).toEqual([0, 0]);
    expect(t.roads.lanes.every(l => l.cars.length === 0) && t.roads.clusters.every(c => c.active.length === 0)).toBe(true);
  });
  it('five minutes at full density: on the road, spaced, moving, finite', () => {
    const t = new Traffic(nav, world, 1337); t.setDensity(1); const still = new Map<number, { x: number; z: number; t: number }>(); let worstRoad = -99, minGap = 99, worstStill = 0, maxC = 0, maxP = 0, n = 0, moving = 0, turn = 0, worstY = 0, overlap = 0; const where: string[] = [], px = new Map<number, number>(); let ms = 0;
    for (let k = 0; k < 300 / H; k++) {
      const t0 = performance.now(); t.update(H, X, 20, Z, 0); ms += performance.now() - t0; maxC = Math.max(maxC, t.cars.length); maxP = Math.max(maxP, t.people.length);
      for (const c of t.cars) { if (!Number.isFinite(c.x + c.y + c.z + c.yaw + c.pitch + c.v + c.s)) throw new Error(`NaN car ${c.id}`); const s = still.get(c.id); if (!s || Math.hypot(s.x - c.x, s.z - c.z) > 1) still.set(c.id, { x: c.x, z: c.z, t: t.time }); else worstStill = Math.max(worstStill, t.time - s.t); const y = px.get(c.id); if (y !== undefined) turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(c.yaw - y), Math.cos(c.yaw - y)))); px.set(c.id, c.yaw); }
      for (const p of t.people) if (!Number.isFinite(p.x + p.y + p.z + p.yaw)) throw new Error(`NaN walker ${p.id}`);
      if (k % 15) continue;
      for (const c of t.cars) { n++; if (c.v > .5) moving++; const o = onRoad(c.x, c.z), r = o > 1.5 && c.seg.isConn && world.classAt(c.x, c.z) === CLS.ROAD ? 1.5 : o; if (r > worstRoad) { worstRoad = r; if (r > 1.5) where.push(`${c.body} ${c.x.toFixed(0)},${c.z.toFixed(0)} ${r.toFixed(1)} conn=${c.seg.isConn} ${c.seg.link?.w}`); } if (!c.seg.deck.includes(1) && !c.trail.at(-1)?.deck.includes(1) && !c.plan[0]?.deck.includes(1)) worstY = Math.max(worstY, Math.abs(c.y - (world.surface(c.x, c.z, c.y, 1)?.y ?? 99))); const q = c.seg.cars, i = q.indexOf(c); if (i > 0) minGap = Math.min(minGap, (q[i - 1].s - c.s) - (BODY[c.body].len + BODY[q[i - 1].body].len) / 2); }
      const v = t.cars.filter(c => c.body !== Body.Bike); for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (Math.abs(v[i].x - v[j].x) < 2.2 && Math.hypot(v[i].x - v[j].x, v[i].z - v[j].z) < 1.9) { overlap++; }
    }
    console.log(JSON.stringify({ worstRoad: +worstRoad.toFixed(2), minBumperGap: +minGap.toFixed(2), worstStill: +worstStill.toFixed(1), maxC, maxP, moving: +(moving / n).toFixed(2), maxYawStep: +turn.toFixed(3), worstY: +worstY.toFixed(2), overlapShare: +(overlap / n).toFixed(4), dropped: t.dropped, msPerStep: +(ms / t.steps).toFixed(3) }), where.slice(-6));
    expect(worstRoad).toBeLessThanOrEqual(1.5); expect(minGap).toBeGreaterThan(0); expect(worstStill).toBeLessThan(90); expect(maxC).toBeGreaterThan(100); expect(maxP).toBeGreaterThan(150); expect(moving / n).toBeGreaterThan(.3); expect(worstY).toBeLessThan(.7); expect(overlap / n).toBeLessThan(.005);
  }, 60000);
  it('cars stop for a player standing in the lane', () => {
    const t = new Traffic(nav, world, 5); t.setDensity(1); run(t, 20); let hits = 0, stops = 0, tries = 0;
    // stand 18 m ahead of a moving car on a long straight lane, five times over
    for (let look = 0; look < 80 && tries < 5; look++) { const c = t.cars.find(q => q.body !== Body.Bike && q.v > 6 && q.v < 12 && q.seg.link && q.seg.len - q.s > 60 && Math.hypot(q.x - X, q.z - Z) < 260 && q.seg.cars[0] === q); if (!c) { run(t, 3); continue; } tries++; const d = c.v * c.v / 5 + 14, k = Math.round((c.s + d) / c.seg.ds), x = c.seg.x[k], z = c.seg.z[k], y = c.seg.height(k, world); for (let i = 0; i < 8 / H; i++) { t.update(H, x, y, z, 0); if (!c.dead && Math.hypot(c.x - x, c.z - z) < BODY[c.body].len / 2) hits++; } if (c.v < .3) stops++; run(t, 12); }
    expect(hits).toBe(0); expect(tries).toBe(5); expect(stops).toBe(5);
  }, 30000);
  it('average update stays under 2 ms at half density', () => {
    const t = new Traffic(nav, world, 3); t.setDensity(.5); run(t, 10); const t0 = performance.now(); run(t, 30); const ms = (performance.now() - t0) / (30 / H); console.log(`half density: ${ms.toFixed(3)} ms per step`); expect(ms).toBeLessThan(2);
  }, 30000);
});
