/** Turns the robots' failures into data the router obeys: a piece of path nobody could get through is never offered as a route.
 *  Robots themselves always test the unfiltered map, so a fixed spot comes back by itself.   tsx qa/blocked.ts */
import fs from 'node:fs'; import { gzipSync } from 'node:zlib'; import { DATA, QA_OUT, loadNav } from './load';
const nav = loadNav(), bad = new Map<number, number>(), add = (e: number, b: number) => bad.set(e, (bad.get(e) ?? 0) | b), J = (f: string) => JSON.parse(fs.readFileSync(QA_OUT + '/' + f, 'utf8')), car = new Map<number, number>();
for (const f of fs.readdirSync(QA_OUT)) { if (/^robot-.*of12\.json$/.test(f)) for (const q of J(f).fails) add(q.edge, q.mode === 'bike' ? 1 : 2); if (/^drive-edges/.test(f)) for (const q of J(f).fails) car.set(q.edge, (car.get(q.edge) ?? 0) | (q.dir === 'a>b' ? 1 : 2)); }
for (const [e, d] of car) if (d === 3 || nav.edges[e].fl & 512) add(e, 4);
const out = [...bad].sort((a, b) => a[0] - b[0]).map(([e, b]) => { const p = nav.edges[e].pts; return [e, b, Math.round(p[0]), Math.round(p[1])]; }), c = (b: number) => out.filter(q => q[1] & b).length;
fs.writeFileSync(DATA + '/blocked.json.gz', gzipSync(JSON.stringify(out), { level: 9 })); console.log(`${out.length} pieces: ${c(1)} bike, ${c(2)} walk, ${c(4)} car, of ${nav.edges.length}`);
