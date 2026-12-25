/** Off-thread: fetch a tile, decode it and expand it to render-ready buffers. */
import { applyOverrides } from './overrides';
import { Buf, type Geo } from './geo';
import { buildings } from '../buildings/mesh';
import { CURB, GRID, N, Q, TILE, decodeTile, gunzip, heightAt, isLow, type TileRaw } from './format';

export interface Built { raw: ArrayBuffer; ground: Geo; marks: Geo; bld: Geo; deck: Geo; y0: number; y1: number }

function ground(r: TileRaw): Geo {
  const n = r.gcls.length, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), a = new Uint8Array(n * 4), h = r.height;
  for (let i = 0; i < n; i++) {
    const x = r.gpos[i * 2] / Q, z = r.gpos[i * 2 + 1] / Q, c = r.gcls[i]; pos[i * 3] = x; pos[i * 3 + 1] = heightAt(h, x, z) + (isLow(c) ? 0 : CURB); pos[i * 3 + 2] = z;
    const e = GRID, x0 = Math.max(0, x - e), x1 = Math.min(TILE, x + e), z0 = Math.max(0, z - e), z1 = Math.min(TILE, z + e);
    const gx = (heightAt(h, x1, z) - heightAt(h, x0, z)) / (x1 - x0), gz = (heightAt(h, x, z1) - heightAt(h, x, z0)) / (z1 - z0), l = Math.hypot(gx, 1, gz);
    nor[i * 4] = -gx / l * 127; nor[i * 4 + 1] = 127 / l; nor[i * 4 + 2] = -gz / l * 127; a[i * 4] = c;
  }
  return { pos, nor, idx: Uint32Array.from(r.gidx), a };
}
function marks(r: TileRaw): Geo {
  const B = new Buf(), h = r.height;
  for (let i = 0; i < r.markc.length; i++) { const o = B.c; for (let k = 0; k < 4; k++) { const x = r.mark[i * 8 + k * 2] / Q, z = r.mark[i * 8 + k * 2 + 1] / Q; B.v(x, heightAt(h, x, z) + (r.markc[i] === 3 ? CURB + .05 : .025), z, 0, 1, 0, [32 + r.markc[i], 0, 0, 0]); } B.i.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  for (let i = 0; i < r.curb.length; i += 4) {
    const ax = r.curb[i] / Q, az = r.curb[i + 1] / Q, bx = r.curb[i + 2] / Q, bz = r.curb[i + 3] / Q, l = Math.hypot(bx - ax, bz - az); if (l < .01) continue;
    const ya = heightAt(h, ax, az), yb = heightAt(h, bx, bz), nx = (bz - az) / l, nz = -(bx - ax) / l, o = B.c, w = .15, m = [36, 0, 0, 0];
    B.v(ax, ya - .05, az, nx, .3, nz, m); B.v(bx, yb - .05, bz, nx, .3, nz, m); B.v(bx, yb + CURB + .012, bz, 0, 1, 0, m); B.v(ax, ya + CURB + .012, az, 0, 1, 0, m);
    B.v(bx - nx * w, yb + CURB + .012, bz - nz * w, 0, 1, 0, m); B.v(ax - nx * w, ya + CURB + .012, az - nz * w, 0, 1, 0, m);
    B.i.push(o, o + 2, o + 1, o, o + 3, o + 2, o + 3, o + 4, o + 2, o + 3, o + 5, o + 4);
  }
  return B.geo();
}

function decks(r: TileRaw): Geo {
  const B = new Buf(), d = r.dpos, T = .5;
  for (let i = 0; i < r.dcls.length; i++) B.v(d[i * 3] / 50, d[i * 3 + 2] / 50, d[i * 3 + 1] / 50, 0, 1, 0, [r.dcls[i] & 16 ? 20 : r.dcls[i], 0, 0, 0]);
  // orient top faces upward and duplicate them as an underside
  const edge = new Map<string, number[]>();
  for (let i = 0; i < r.didx.length; i += 3) { let [a, b, c] = r.didx.subarray(i, i + 3); const s = (B.p[b * 3] - B.p[a * 3]) * (B.p[c * 3 + 2] - B.p[a * 3 + 2]) - (B.p[b * 3 + 2] - B.p[a * 3 + 2]) * (B.p[c * 3] - B.p[a * 3]); if (s > 0) [b, c] = [c, b]; B.i.push(a, b, c);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = p < q ? `${p},${q}` : `${q},${p}`; edge.has(k) ? edge.set(k, []) : edge.set(k, [p, q]); } }
  const top = B.i.slice(), base = B.c; for (let i = 0; i < base; i++) B.v(B.p[i * 3], B.p[i * 3 + 1] - T, B.p[i * 3 + 2], 0, -1, 0, [21, 0, 0, 0]); for (let i = 0; i < top.length; i += 3) B.i.push(top[i] + base, top[i + 2] + base, top[i + 1] + base);
  for (const e of edge.values()) if (e.length) { const [p, q] = e, ax = B.p[p * 3], ay = B.p[p * 3 + 1], az = B.p[p * 3 + 2], bx = B.p[q * 3], by = B.p[q * 3 + 1], bz = B.p[q * 3 + 2], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l, o = B.c; B.v(ax, ay, az, nx, 0, nz, [21, 0, 0, 0]); B.v(bx, by, bz, nx, 0, nz, [21, 0, 0, 0]); B.v(bx, by - T, bz, nx, 0, nz, [21, 0, 0, 0]); B.v(ax, ay - T, az, nx, 0, nz, [21, 0, 0, 0]); B.i.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2); }
  const bar = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number) => { const l = Math.hypot(bx - ax, by - ay, bz - az) || 1, vert = Math.abs(by - ay) > .8 * l, nx = vert ? w : -(bz - az) / l * w, nz = vert ? 0 : (bx - ax) / l * w, ux = 0, uy = vert ? 0 : w, uz = vert ? w : 0, o = B.c, s = [[1, 1], [1, -1], [-1, -1], [-1, 1]]; for (const [x, y, z] of [[ax, ay, az], [bx, by, bz]]) for (const [m, n] of s) B.v(x + nx * m + ux * n, y + uy * n, z + nz * m + uz * n, (nx * m) / w * .7, (uy * n) / w * .7, (nz * m + uz * n) / w * .7, [22, 0, 0, 0]); for (let k = 0; k < 4; k++) { const a = o + k, b = o + (k + 1) % 4; B.i.push(a, b, b + 4, a, b + 4, a + 4, a, b + 4, b, a, a + 4, b + 4); } };
  for (let i = 0; i < r.rail.length; i += 6) { const [ax, az, ay, bx, bz, by] = Array.from(r.rail.subarray(i, i + 6), v => v / 50); for (const h of [.45, .8, 1.1]) bar(ax, ay + h, az, bx, by + h, bz, h > 1 ? .045 : .022); bar(ax, ay, az, ax, ay + 1.1, az, .04); }
  // Pier pilings: spacing is an estimate; deck height and outline are measured.
  const seen = new Set<string>(); for (let i = 0; i < r.dcls.length; i++) if (r.dcls[i] & 16) { const x = Math.round(d[i * 3] / 50 / 8) * 8, z = Math.round(d[i * 3 + 1] / 50 / 8) * 8, k = `${x},${z}`; if (seen.has(k) || Math.abs(x - d[i * 3] / 50) > 1.5 || Math.abs(z - d[i * 3 + 1] / 50) > 1.5) continue; seen.add(k); const y = d[i * 3 + 2] / 50; bar(x, y - T, z, x, Math.min(y - 1, x >= 0 && z >= 0 && x <= TILE && z <= TILE ? heightAt(r.height, x, z) - .5 : -6), z, .2); }
  return B.geo();
}

self.onmessage = async (e: MessageEvent<{ id: string; url: string }>) => {
  const { id, url } = e.data;
  try {
    const res = await fetch(url); if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await gunzip(await res.arrayBuffer()), r = applyOverrides(decodeTile(raw)); let y0 = 1e9, y1 = -1e9; for (const v of r.height) { if (v < y0) y0 = v; if (v > y1) y1 = v; }
    const out: Built = { raw, ground: ground(r), marks: marks(r), bld: buildings(r), deck: decks(r), y0: y0 / 100, y1: y1 / 100 }, tr: Transferable[] = [raw];
    for (const g of [out.ground, out.marks, out.bld, out.deck]) { tr.push(g.pos.buffer, g.nor.buffer, g.idx.buffer, g.a.buffer); if (g.b) tr.push(g.b.buffer); }
    (self as any).postMessage({ id, out }, tr);
  } catch (err) { (self as any).postMessage({ id, err: String(err) }); }
};
