import { gunzipSync } from 'node:zlib'; import { existsSync, readFileSync } from 'node:fs'; import { describe, expect, it } from 'vitest';
for (const area of ['data', 'data-south']) {
const f = new URL(`../public/${area}/labels.json.gz`, import.meta.url), d = existsSync(f) ? JSON.parse(gunzipSync(readFileSync(f)).toString()) : null;
describe.skipIf(!d)(`${area}: ` + 'homes stay private', () => {
  const home = /^(apartments|residential|house|detached|semidetached_house|terrace|dormitory|duplex|bungalow)$/, homes = d?.buildings.filter((b: any) => home.test(b[4].replace(/ /g, '_'))) ?? [];
  it('no residential building is named by its street address', () => expect(homes.filter((b: any) => /^\d+\s/.test(b[3])).map((b: any) => b[3])).toEqual([]));
  it('nothing in the app draws invented solar panels on roofs', () => expect(readFileSync(new URL('../src/buildings/detail.ts', import.meta.url), 'utf8')).toMatch(/solar = false/));
});
}
