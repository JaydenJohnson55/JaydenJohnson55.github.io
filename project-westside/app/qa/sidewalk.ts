/**
 * Sidewalk inspector. A pedestrian using the player's own physics walks every mapped sidewalk, crosswalk and footpath, and checks the
 * ground every 25 cm: is it paved, is there a trip step, is there room for a wheelchair (0.92 m, the ADA minimum), and does each
 * crosswalk have a curb ramp at both ends? Crossing a driveway or side street is allowed: 9 m of roadway in a row for a sidewalk, 18 m for
 * a footpath, since footpaths cross streets without always being tagged as crosswalks.   tsx qa/sidewalk.ts --shard 0/4
 */
import fs from 'node:fs';
import { Autopilot } from '../src/player/autopilot'; import { Controller, DT } from '../src/player/controller'; import { Nav } from '../src/world/nav'; import { CLS, TILE } from '../src/world/format'; import { json, loadNav, loadWorld } from './load';
const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, [si, sn] = arg('shard', '0/1').split('/').map(Number), t0 = Date.now(), nav = loadNav();
const xs = json('manifest.json').tiles.map((t: number[]) => t[0]).sort((a: number, b: number) => a - b), q = (f: number) => f <= 0 ? -1e9 : f >= 1 ? 1e9 : xs[Math.floor(xs.length * f)], lo = q(si / sn), hi = q((si + 1) / sn), { world } = loadWorld(x => x >= lo - 1 && x < hi + 1), c = new Controller(world); c.mode = 'walk';
const LOOSE = new Set<number>([CLS.GRASS, CLS.YARD, CLS.SCRUB, CLS.SAND]);
interface Issue { edge: number; kind: string; street: string; at: number[]; size: number }
const T: Record<string, { edges: number; clean: number; km: number }> = {}, issues: Issue[] = []; let excluded = 0;
nav.edges.forEach((E, id) => {
  if (!/^footway|^pedestrian/.test(E.cls) || E.len < 1.5) return; const p = E.pts, m = (p.length >> 2) * 2, tx = Math.floor(p[m] / TILE); if (tx < lo || tx >= hi) return; if (!Nav.allowed(E, 'walk')) { excluded++; return; }
  const kind = E.cls === 'footway:sidewalk' ? 'sidewalk' : E.cls === 'footway:crosswalk' ? 'crosswalk' : 'footpath', t = T[kind] ??= { edges: 0, clean: 0, km: 0 }, found = new Map<string, Issue>();
  const say = (k: string, x: number, z: number, size: number) => { const o = found.get(k); if (!o || size > o.size) found.set(k, { edge: id, kind: `${kind}: ${k}`, street: '', at: [+x.toFixed(1), +z.toFixed(1)], size: +size.toFixed(2) }); };
  const pts = nav.polyline([{ e: id, fwd: true }]); t.edges++; t.km += E.len / 1000;
  // 1. walk it
  if (!c.spawn(pts[0][0], pts[0][1], Math.atan2(-(pts[1][0] - pts[0][0]), -(pts[1][1] - pts[0][1])), nav.nodes[E.a][2] + .3)) say('no ground', pts[0][0], pts[0][1], 1);
  else { const ap = new Autopilot(pts, 1.6); let s = 0; const lim = E.len / .8 + 10; while (!ap.done && s < lim) { c.step(ap.step(c, DT), DT); s += DT; } if (!ap.done) say('walker got stuck', c.x, c.z, 1); }
  // 2. inspect the surface along the mapped line
  let y = nav.nodes[E.a][2] + .3, road = 0, loose = 0, tight = 0; const total = E.len;
  let run = 0; for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / .25)); for (let k = 0; k < n; k++) {
    const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, s = world.surface(x, z, y, .62), d = run + L * k / n, d2 = Math.min(d, total - d), st = L / n; if (!s) continue; const dy = Math.abs(s.y - y); if (d > .5 && dy > .24) say('trip step', x, z, dy); y = s.y;
    if (!s.deck) { road = kind !== 'crosswalk' && s.cls === CLS.ROAD && d2 > 1.5 ? road + st : 0; if (road > (kind === 'sidewalk' ? 9 : 18)) say('runs in the roadway', x, z, road); loose = kind !== 'footpath' && LOOSE.has(s.cls) ? loose + st : 0; if (loose > 1) say('unpaved', x, z, loose); }
    tight = world.resolve(x, z, s.y, .46, 1.9).hit ? tight + st : 0; if (tight > .2) say('narrower than 0.92 m', x, z, tight); } run += L; }
  // At every place a crosswalk steps between roadway and pavement there must be a ramp or driveway within 1.6 m.
  if (kind === 'crosswalk') { const N = Math.ceil(total / .2), C = Array.from({ length: N + 1 }, (_, k) => { const [x, z] = along(pts, total * k / N), s = world.surface(x, z, y, .62); return s?.deck ? -2 : world.classAt(x, z); }), ok = (v: number) => v === CLS.RAMP || v === CLS.RAMP_TOP || v === CLS.ALLEY;
    for (let k = 0; k < N; k++) { const A = C[k] === CLS.ROAD, B = C[k + 1] === CLS.ROAD; if (A === B || C[k] < 0 || C[k + 1] < 0) continue; if (!C.slice(Math.max(0, k - 8), k + 10).some(ok)) say('no curb ramp', ...along(pts, total * k / N), 1); } }
  if (!found.size) t.clean++; else for (const f of found.values()) { const n = nav.nearest(f.at[0], f.at[1], e => !!e.name && !e.cls.startsWith('footway'), 2); f.street = n ? nav.edges[n.e].name : ''; issues.push(f); }
});
function along(p: number[][], d: number): [number, number] { for (let i = 0; i + 1 < p.length; i++) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); if (d <= l || i + 2 === p.length) { const f = Math.min(1, d / (l || 1)); return [p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f]; } d -= l; } return [p[0][0], p[0][1]]; }
fs.mkdirSync('qa/out', { recursive: true }); fs.writeFileSync(`qa/out/sidewalk-${si}of${sn}.json`, JSON.stringify({ totals: T, excluded, issues })); console.log(si, JSON.stringify(T), issues.length, 'issues', ((Date.now() - t0) / 1000).toFixed(0) + 's');
