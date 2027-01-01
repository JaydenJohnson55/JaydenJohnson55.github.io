import fs from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { describe, expect, it } from 'vitest'; import { around, spots } from '../src/ui/around';
const J = (f: string) => JSON.parse(gunzipSync(fs.readFileSync(new URL('../public/' + f, import.meta.url))).toString());
describe('every neighborhood is treated alike', () => {
  const W = spots(J('data/labels.json.gz'), []), S = spots(J('data-south/labels.json.gz'), []), at: [string, typeof W, number, number][] = [['Montana Avenue', W, -30, -1700], ['Main Street', W, 1093, 1748], ['Mar Vista', W, 5798, 1394], ['Westwood Village', W, 4479, -5022], ['Central at 42nd', S, 21985, 1405], ['Central and Vernon', S, 21980, 1795], ['Vermont and Vernon', S, 18180, 1680], ['Figueroa at Jefferson', S, 19720, -430], ['Broadway and Vernon', S, 20600, 1680], ['Hoover and Adams', S, 19500, -1300]];
  for (const [n, all, x, z] of at) it(`"Around you" has a full list at ${n}`, () => { const L = around(all, x, z, 0, null); console.log(n, L.map(s => `${s.name} (${s.what})`).join('; ')); expect(L.length).toBeGreaterThanOrEqual(5); expect(L.filter(s => /motel|hotel/i.test(s.name + s.what)).length).toBeLessThan(L.length / 2); });
});
