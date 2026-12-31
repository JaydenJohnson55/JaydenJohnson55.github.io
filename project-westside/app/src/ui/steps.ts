/** Turn-by-turn directions from the pieces of a planned route. */
import type { Leg, Nav } from '../world/nav';
export interface Step { s: number; say: string }
const plain = (cls: string) => cls === 'cycleway' ? 'the bike path' : /^(footway|pedestrian|steps|path)/.test(cls) ? 'the walkway' : /^service/.test(cls) ? 'the alley or driveway' : 'the street';
/** `s` is metres from the start, measured along the street centre lines. */
export function steps(nav: Nav, legs: Leg[], skip = 0): Step[] {
  const out: Step[] = []; let s = -skip, name = '', from = 0, run = 0;
  const dir = (l: Leg, end: boolean) => { const p = nav.edges[l.e].pts, n = p.length / 2, k = end === l.fwd ? n - 2 : 0, a = Math.atan2(p[k * 2 + 2] - p[k * 2], -(p[k * 2 + 3] - p[k * 2 + 1])); return l.fwd ? a : a + Math.PI; };
  legs.forEach((l, i) => { const e = nav.edges[l.e], n = e.name || plain(e.cls); let turn = 0; if (i) { turn = dir(l, false) - from; turn -= Math.PI * 2 * Math.round(turn / Math.PI / 2); }
    // Short unnamed links between two pieces of the same street are not worth a line.
    const next = legs.slice(i + 1, i + 4).some(q => nav.edges[q.e].name === name && name), short = !e.name && e.len < 25 && next;
    if (!short && (n !== name || Math.abs(turn) > 1.1) && (i === 0 || run > 6 || e.name)) { const a = Math.abs(turn), way = i === 0 ? 'Start' : a < .45 ? 'Continue' : a > 2.7 ? 'Turn around' : `${a < .95 ? 'Bear' : 'Turn'} ${turn > 0 ? 'right' : 'left'}`; out.push({ s: Math.max(0, s), say: `${way} on ${n}` }); run = 0; }
    if (!short) name = n; s += e.len; run += e.len; from = dir(l, true); });
  // Two instructions within a few metres read as one.
  return out.filter((q, i) => i === out.length - 1 || out[i + 1].s - q.s > 9 || i === 0);
}
