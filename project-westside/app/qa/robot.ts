/**
 * Autonomous rider/walker. Covers every legal edge of the routing graph in long continuous trips using the same
 * Controller, collision world and inputs a player has. It respawns only after a logged failure or to reach an
 * unconnected part of the network. No randomness: identical data gives an identical log.
 *   tsx qa/robot.ts --mode bike|walk --shard 0/4 [--edge id]
 */
import fs from 'node:fs';
import { Autopilot } from '../src/player/autopilot'; import { Controller, DT } from '../src/player/controller'; import { Nav } from '../src/world/nav'; import { TILE } from '../src/world/format'; import { QA_OUT, json, loadNav, loadWorld } from './load';

const arg = (k: string, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, mode = arg('mode', 'bike') as 'bike' | 'walk', [si, sn] = arg('shard', '0/1').split('/').map(Number), only = arg('edge');
const t0 = Date.now(), nav = loadNav(), xs = json('manifest.json').tiles.map((t: number[]) => t[0]).sort((a: number, b: number) => a - b), q = (f: number) => f <= 0 ? -1e9 : f >= 1 ? 1e9 : xs[Math.floor(xs.length * f)], lo = q(si / sn), hi = q((si + 1) / sn), { world, n: nt } = loadWorld(x => x >= lo - 2 && x < hi + 2);
const mine = (e: number) => { const p = nav.edges[e].pts, k = (p.length >> 2) * 2, tx = Math.floor(p[k] / TILE); return tx >= lo && tx < hi; };
const todo = new Set<number>(); nav.edges.forEach((e, i) => { if (Nav.allowed(e, mode) && e.len > .8 && mine(i) && (!only || +only === i)) todo.add(i); });
const total = todo.size, fails: any[] = [], c = new Controller(world); c.mode = mode; let km = 0, respawns = 0, sim = 0, fall = 0, maxOff = 0; const cls: Record<string, [number, number]> = {};

/** Breadth-first hop to the nearest node that still has untested edges. */
function hop(from: number): { e: number; fwd: boolean }[] | null {
  const prev = new Map<number, [number, number, boolean]>(), Q = [from], seen = new Set([from]);
  for (let h = 0; h < Q.length && h < 600; h++) { const u = Q[h]; for (const a of nav.adj[u]) { if (!Nav.allowed(nav.edges[a.e], mode, a.fwd) || bad.has(a.e)) continue; if (todo.has(a.e)) { const path = [{ e: a.e, fwd: a.fwd }]; let v = u; while (v !== from) { const [p, e, f] = prev.get(v)!; path.unshift({ e, fwd: f }); v = p; } return path; } if (!seen.has(a.to)) { seen.add(a.to); prev.set(a.to, [u, a.e, a.fwd]); Q.push(a.to); } } } return null;
}
const bad = new Set<number>();
function ride(legs: { e: number; fwd: boolean }[]): boolean {
  for (const { e, fwd } of legs) {
    const E = nav.edges[e], pts = nav.polyline([{ e, fwd }]), ap = new Autopilot(pts, mode === 'bike' ? 6.5 : 4.6), lim = E.len / 1.1 + 14; let t = 0, y0 = c.y, high = 0, on = 0;
    while (!ap.done && t < lim) { c.step(ap.step(c, DT), DT); t += DT; if (c.frozen) break; if (ap.off < 1e6) maxOff = Math.max(maxOff, ap.off); const g = world.terrain(c.x, c.z); if (g !== null && c.y < g - .5) { fall++; break; } if (!Number.isFinite(c.x + c.y + c.z)) break; if (E.fl & 8 && E.cls !== 'steps') { const hi = world.surface(c.x, c.z, c.y, 9)!; if (hi.deck && hi.y - g! > 1.5) { high++; if (Math.abs(hi.y - c.y) < .3) on++; } } }
    sim += t; km += ap.s / 1000; const first = todo.delete(e), k = cls[E.cls] ??= [0, 0]; if (first) k[1]++;
    const g = world.terrain(c.x, c.z), under = g !== null && c.y < g - .5, missed = high > 40 && on < high * .8;
    if (!ap.done || under || missed) { bad.add(e); if (first) fails.push({ edge: e, mode, cls: E.cls, name: E.name, fl: E.fl, len: E.len, fwd, reason: c.frozen ? 'left loaded area' : under ? 'below terrain' : !ap.done ? 'stuck' : 'went under the bridge', at: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)], progress: +(ap.s / ap.total).toFixed(2), off: +ap.off.toFixed(2), slope: +(world.surface(c.x, c.z, c.y, .5)?.sx ?? 0).toFixed(2), y0: +y0.toFixed(2) }); return false; }
    if (first) k[0]++;
  } return true;
}
while (todo.size) {
  const e = todo.values().next().value!, E = nav.edges[e], n = nav.nodes[E.a]; respawns++;
  const p = E.pts; c.mode = mode; if (!c.spawn(p[0], p[1], Math.atan2(-(p[2] - p[0]), -(p[3] - p[1])), n[2] + .3)) { todo.delete(e); fails.push({ edge: e, mode, cls: E.cls, name: E.name, reason: 'no ground at start', at: n }); continue; }
  let at = E.a, legs: { e: number; fwd: boolean }[] | null = [{ e, fwd: true }];
  while (legs) { if (!ride(legs)) break; for (const l of legs) at = l.fwd ? nav.edges[l.e].b : nav.edges[l.e].a; legs = hop(at); }
}
const out = { mode, shard: `${si}/${sn}`, tiles: nt, edges: total, passed: total - fails.length, km: +km.toFixed(1), simHours: +(sim / 3600).toFixed(1), respawns, belowTerrain: fall, maxOffPath: +maxOff.toFixed(2), wallSeconds: +((Date.now() - t0) / 1000).toFixed(0), byClass: cls, fails };
if (!only) { fs.mkdirSync(QA_OUT, { recursive: true }); fs.writeFileSync(`${QA_OUT}/robot-${mode}-${si}of${sn}.json`, JSON.stringify(out)); } console.log(JSON.stringify({ ...out, byClass: undefined, fails: only ? fails : fails.length }));
