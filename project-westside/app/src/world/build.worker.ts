/** Off-thread: fetch a tile, decode it and expand it to render-ready buffers. */
import { applyOverrides } from './overrides';
import { Buf, type Geo } from './geo';
import { buildingDetail, buildings } from '../buildings/mesh';
import { CLS, CURB, GRID, N, Q, TILE, decodeTile, gunzip, heightAt, isLow, type TileRaw } from './format';

export interface Built { raw: ArrayBuffer; ground: Geo; marks: Geo; bld: Geo; det: Geo; deck: Geo; y0: number; y1: number }

/** Dominant street bearings in the tile (0-90 degrees), so sidewalk joints and paving line up with the curb without drifting. */
function bearings(r: TileRaw) {
  const H = new Float64Array(90), A: [number, number, number][] = []; for (let i = 0; i < r.curb.length; i += 4) { const x = (r.curb[i + 2] - r.curb[i]) / Q, z = (r.curb[i + 3] - r.curb[i + 1]) / Q, l = Math.hypot(x, z); if (l < 1.2) continue; const t = ((Math.atan2(z, x) * 180 / Math.PI) % 90 + 90) % 90; H[Math.floor(t)] += l; A.push([r.curb[i] / Q, r.curb[i + 1] / Q, t]); }
  const main: number[] = []; for (let k = 0; k < 4; k++) { let b = -1, v = 20; for (let i = 0; i < 90; i++) { const s = H[i] + H[(i + 1) % 90] + H[(i + 89) % 90]; if (s > v && main.every(m => Math.abs(((i - m + 135) % 90) - 45) > 6)) { v = s; b = i; } } if (b < 0) break; let sx = 0, sy = 0; for (const q of A) if (Math.abs(((q[2] - b + 135) % 90) - 45) < 3) { sx += Math.cos(q[2] * Math.PI / 45); sy += Math.sin(q[2] * Math.PI / 45); } main.push(((Math.atan2(sy, sx) * 45 / Math.PI) + 90) % 90); }
  if (!main.length) main.push(43.6); const cell = new Map<number, number[]>(); A.forEach((q, i) => { const k = Math.floor(q[0] / 16) * 64 + Math.floor(q[1] / 16); const l = cell.get(k); l ? l.push(i) : cell.set(k, [i]); }); const memo = new Map<number, number>();
  return (x: number, z: number) => { const cx = Math.floor(x / 8), cz = Math.floor(z / 8), key = cx * 64 + cz; let v = memo.get(key); if (v === undefined) { let bd = 900, t = main[0]; const X = cx * 8 + 4, Z = cz * 8 + 4; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of cell.get((Math.floor(X / 16) + i) * 64 + Math.floor(Z / 16) + j) ?? []) { const q = A[k], d = (q[0] - X) ** 2 + (q[1] - Z) ** 2; if (d < bd) { bd = d; t = q[2]; } } let m = 0, e = 99; main.forEach((g, i) => { const d = Math.abs(((t - g + 135) % 90) - 45); if (d < e) { e = d; m = i; } }); memo.set(key, v = main[m]); } return v; };
}
function ground(r: TileRaw): Geo {
  const n = r.gcls.length, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), a = new Uint8Array(n * 4), h = r.height, dir = bearings(r);
  for (let i = 0; i < n; i++) {
    const x = r.gpos[i * 2] / Q, z = r.gpos[i * 2 + 1] / Q, c = r.gcls[i]; pos[i * 3] = x; pos[i * 3 + 1] = heightAt(h, x, z) + (isLow(c) || c === CLS.RAMP ? 0 : CURB); pos[i * 3 + 2] = z;
    const e = GRID, x0 = Math.max(0, x - e), x1 = Math.min(TILE, x + e), z0 = Math.max(0, z - e), z1 = Math.min(TILE, z + e);
    const gx = (heightAt(h, x1, z) - heightAt(h, x0, z)) / (x1 - x0), gz = (heightAt(h, x, z1) - heightAt(h, x, z0)) / (z1 - z0), l = Math.hypot(gx, 1, gz);
    nor[i * 4] = -gx / l * 127; nor[i * 4 + 1] = 127 / l; nor[i * 4 + 2] = -gz / l * 127; const t = Math.round(dir(x, z) / 90 * 65535); a[i * 4] = c === CLS.RAMP_TOP ? CLS.RAMP : c; a[i * 4 + 1] = t >> 8; a[i * 4 + 2] = t & 255;
  }
  return { pos, nor, idx: Uint32Array.from(r.gidx), a };
}
/** Marks carry corner coordinates in a.yz (0 or 255): y runs along the direction of travel, z from its left to its right. */
function marks(r: TileRaw): Geo {
  const B = new Buf(), h = r.height, UP = [.03, .03, .03, CURB + .05, .03, CURB + .015, .022, 0];
  for (let i = 0; i < r.markc.length; i++) { const o = B.c, c = r.markc[i]; for (let k = 0; k < 4; k++) { const x = r.mark[i * 8 + k * 2] / Q, z = r.mark[i * 8 + k * 2 + 1] / Q, u = k === 1 || k === 2 ? 1 : 0, y = c === 7 ? .058 + u * .085 : c === 14 ? .012 : UP[c] ?? .03; B.v(x, heightAt(h, x, z) + y, z, 0, 1, 0, [32 + c, u * 255, k > 1 ? 255 : 0, 0]); } B.i.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  for (let i = 0; i < r.curb.length; i += 4) {
    const ax = r.curb[i] / Q, az = r.curb[i + 1] / Q, bx = r.curb[i + 2] / Q, bz = r.curb[i + 3] / Q, l = Math.hypot(bx - ax, bz - az); if (l < .01) continue;
    const ya = heightAt(h, ax, az), yb = heightAt(h, bx, bz), nx = (bz - az) / l, nz = -(bx - ax) / l, w = .15, k = r.curbk?.[i / 4] ?? 0, m = [k & 1 ? 49 : 36, 0, 0, 0], T = CURB + .012, b = .025;
    const strip = (P: [number, number, number, number, number][], c: number[][]) => { const o = B.c; P.forEach(([x, y, z, ny, s], i) => B.v(x, y, z, nx * s, ny, nz * s, c[i >> 1])); for (let i = 0; i + 2 < P.length; i += 2) B.i.push(o + i, o + i + 3, o + i + 1, o + i, o + i + 2, o + i + 3); };
    // face, rounded nose, top
    if (!(k & 4)) strip([[ax, ya - .05, az, .25, .95], [bx, yb - .05, bz, .25, .95], [ax, ya + T - b, az, .5, .85], [bx, yb + T - b, bz, .5, .85], [ax - nx * b, ya + T, az - nz * b, 1, 0], [bx - nx * b, yb + T, bz - nz * b, 1, 0], [ax - nx * w, ya + T, az - nz * w, 1, 0], [bx - nx * w, yb + T, bz - nz * w, 1, 0]], [m, m, m, m]);
    if (k & 2) strip([[ax + nx * .5, ya + .016, az + nz * .5, 1, 0], [bx + nx * .5, yb + .016, bz + nz * .5, 1, 0], [ax, ya + .016, az, 1, 0], [bx, yb + .016, bz, 1, 0]], [[50, 0, 0, 0], [50, 0, 255, 0]]);
  }
  // Side walls of sloped curb ramps, wherever the ramp sits lower than the sidewalk around it.
  const E = new Map<string, number[]>(); for (let i = 0; i < r.gidx.length; i += 3) { const c = r.gcls[r.gidx[i]]; if (c !== CLS.RAMP && c !== CLS.RAMP_TOP) continue; for (let k = 0; k < 3; k++) { const p = r.gidx[i + k], q = r.gidx[i + (k + 1) % 3], key = p < q ? `${p},${q}` : `${q},${p}`; E.set(key, E.has(key) ? [] : [p, q]); } }
  for (const [p, q] of E.values()) { if (p === undefined || r.gcls[p] === r.gcls[q]) continue; const m = [36, 0, 0, 0], o = B.c, X = [p, q].map(i => [r.gpos[i * 2] / Q, r.gpos[i * 2 + 1] / Q, r.gcls[i] === CLS.RAMP ? 0 : CURB]); for (const [x, z, y] of X) { const g = heightAt(h, x, z); B.v(x, g + y - .01, z, 0, .8, 0, m); B.v(x, g + CURB + .006, z, 0, .8, 0, m); } B.i.push(o, o + 1, o + 3, o, o + 3, o + 2, o, o + 3, o + 1, o, o + 2, o + 3); }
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

/** Hosts that prefer fewer files can serve tiles in packs: "file#offset,length". The last few packs are kept. */
const packs = new Map<string, Promise<ArrayBuffer>>();
async function load(url: string): Promise<ArrayBuffer> {
  const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }, [file, cut] = url.split('#'); if (!cut) return get(url);
  let p = packs.get(file); if (!p) { packs.set(file, p = get(file)); p.catch(() => packs.delete(file)); if (packs.size > 6) packs.delete(packs.keys().next().value!); } const [o, n] = cut.split(',').map(Number); return (await p).slice(o, o + n);
}

self.onmessage = async (e: MessageEvent<{ id: string; url: string }>) => {
  const { id, url } = e.data;
  try {
    const raw = await gunzip(await load(url)), r = applyOverrides(decodeTile(raw)); let y0 = 1e9, y1 = -1e9; for (const v of r.height) { if (v < y0) y0 = v; if (v > y1) y1 = v; }
    const out: Built = { raw, ground: ground(r), marks: marks(r), bld: buildings(r), det: buildingDetail(r), deck: decks(r), y0: y0 / 100, y1: y1 / 100 }, tr: Transferable[] = [raw];
    for (const g of [out.ground, out.marks, out.bld, out.det, out.deck]) { tr.push(g.pos.buffer, g.nor.buffer, g.idx.buffer, g.a.buffer); if (g.b) tr.push(g.b.buffer); }
    (self as any).postMessage({ id, out }, tr);
  } catch (err) { (self as any).postMessage({ id, err: String(err) }); }
};
