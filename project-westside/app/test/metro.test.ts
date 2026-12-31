import fs from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { describe, expect, it } from 'vitest';
import { ACC, DWELL, HEADWAY, LEN, Line, TOP } from '../src/sim/metro';
const L = new Line(JSON.parse(gunzipSync(fs.readFileSync(new URL('../public/data/metro.json.gz', import.meta.url))).toString()));
describe('Metro E Line', () => {
  it('stops at the five real stations both ways, in order', () => { const want = ['Downtown Santa Monica', '17th Street/SMC', '26th Street/Bergamot', 'Expo/Bundy', 'Expo/Sepulveda']; expect(L.runs[0].stops.map(s => s.name)).toEqual(want); expect(L.runs[1].stops.map(s => s.name)).toEqual([...want].reverse()); for (const r of L.runs) for (const s of r.stops) expect(s.t1 - s.t0).toBeGreaterThanOrEqual(DWELL - 1); });
  it('never jumps, speeds or brakes like a toy', () => { for (const r of L.runs) { let v = 0; for (let i = 1; i < r.s.length; i++) { const w = (r.s[i] - r.s[i - 1]) * 2; expect(w).toBeGreaterThanOrEqual(-1e-3); expect(w).toBeLessThanOrEqual(TOP + .1); expect(Math.abs(w - v), `at ${r.s[i]}`).toBeLessThan(ACC * 1.6); v = w; } } });
  it('keeps trains on one track apart', () => { for (let t = 5000; t < 5000 + HEADWAY; t += 3) for (let k = 0; k < 2; k++) { const s = L.trains(t).filter(x => x.track === k).map(x => x.s).sort((a, b) => a - b); for (let i = 1; i < s.length; i++) expect(s[i] - s[i - 1]).toBeGreaterThan(LEN + 40); } });
  it('says when the next train is due and is right', () => { const t = 7000, [e, w] = L.due('26th Street/Bergamot', t); for (const [k, q] of [[0, e], [1, w]] as [number, number][]) expect(L.trains(t + q + 2).some(x => x.track === k && x.stop?.name === '26th Street/Bergamot')).toBe(true); });
});
