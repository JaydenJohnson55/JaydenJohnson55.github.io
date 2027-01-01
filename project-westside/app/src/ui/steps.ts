/** Turn-by-turn directions from the pieces of a planned route. */
import type { Leg, Nav } from '../world/nav';
export interface Step { s: number; say: string; x: number; z: number }
const plain = (cls: string) => cls === 'cycleway' ? 'the bike path' : /^(footway|pedestrian|steps|path)/.test(cls) ? 'the walkway' : /^service/.test(cls) ? 'the alley or driveway' : 'the street';
/** Moves each instruction to where its turn really is on the line the traveller follows, which is not the street's centre line. */
export function onLine(list: Step[], line: number[][]): Step[] {
  const L = [0]; for (let i = 1; i < line.length; i++) L.push(L[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); let from = 0;
  const bare = (q: Step) => q.say.replace(/^.*? on /, '').replace(/^(North|South|East|West) /, ''), turn = (v: number) => v - Math.PI * 2 * Math.round(v / Math.PI / 2), at = (v: number) => { let i = 0; while (i < L.length - 1 && L[i] < v) i++; return line[i]; }, head = (u: number, v: number) => { const a = at(Math.max(0, u)), b = at(Math.min(L[L.length - 1], v)); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); };
  const placed = list.map((q, n) => { if (!n) return { ...q, s: 0 }; let b = from, d = 1e9; for (let i = from; i < line.length && L[i] < L[from] + Math.max(400, (q.s - list[n - 1].s) * 1.6 + 120); i++) { const e = Math.hypot(line[i][0] - q.x, line[i][1] - q.z); if (e < d - .01) { d = e; b = i; } } from = b; return { ...q, s: L[b] }; });
  // Left or right is read from the line itself, well before and after the corner, so small pieces of road cannot mislead it.
  const say = (q: Step, before: number, after: number) => { before = Math.min(36, before * .8); after = Math.min(36, after * .8); if (before < 8 || after < 8) return q; const d = turn(head(q.s + after * .45, q.s + after) - head(q.s - before, q.s - before * .45)), m = Math.abs(d), side = d > 0 ? 'right' : 'left'; return { ...q, say: `${m < .4 ? 'Continue' : m < .9 ? `Bear ${side}` : m > 2.6 ? 'Turn around' : `Turn ${side}`} on ${q.say.replace(/^.*? on /, '')}` }; };
  const out: Step[] = []; placed.forEach((q, i) => { const last = out[out.length - 1]; if (!last) { out.push(q); return; } const r = say(q, q.s - last.s, (placed[i + 1]?.s ?? L[L.length - 1]) - q.s); if (bare(r) === bare(last) && (!/^Turn around/.test(r.say) || /^Turn around/.test(last.say) && r.s - last.s < 250)) return; out.push(r); }); return out;
}
/** `s` is metres from the start, measured along the street centre lines. */
export function steps(nav: Nav, legs: Leg[], skip = 0): Step[] {
  const out: Step[] = []; let s = -skip, name = '', from = 0, run = 0;
  const dir = (l: Leg, end: boolean) => { const p = nav.edges[l.e].pts, n = p.length / 2, k = end === l.fwd ? n - 2 : 0, a = Math.atan2(p[k * 2 + 2] - p[k * 2], -(p[k * 2 + 3] - p[k * 2 + 1])); return l.fwd ? a : a + Math.PI; };
  legs.forEach((l, i) => { const e = nav.edges[l.e], n = e.name || plain(e.cls); let turn = 0; if (i) { turn = dir(l, false) - from; turn -= Math.PI * 2 * Math.round(turn / Math.PI / 2); }
    // Short unnamed links between two pieces of the same street are not worth a line.
    const next = legs.slice(i + 1, i + 4).some(q => nav.edges[q.e].name === name && name), short = !e.name && e.len < 25 && next;
    const same = n.replace(/^(North|South|East|West) /, '') === name.replace(/^(North|South|East|West) /, '') && !!name;      // a street that bends, or changes from West to East, is still the same street
    if (!short && (!same || Math.abs(turn) > 2.6) && (i === 0 || run > 6 || e.name)) { const a = Math.abs(turn), way = i === 0 ? 'Start' : a < .45 ? 'Continue' : a > 2.7 ? 'Turn around' : `${a < .95 ? 'Bear' : 'Turn'} ${turn > 0 ? 'right' : 'left'}`; const p = e.pts, k = l.fwd ? 0 : p.length - 2; out.push({ s: Math.max(0, s), say: `${way} on ${n}`, x: p[k], z: p[k + 1] }); run = 0; }
    if (!short) name = n; s += e.len; run += e.len; from = dir(l, true); });
  // Two instructions within a few metres read as one.
  return out.filter((q, i) => i === out.length - 1 || out[i + 1].s - q.s > 9 || i === 0);
}
