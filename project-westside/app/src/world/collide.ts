/** Renderer-free collision world. Everything the player or robot can stand on or bump into comes from tile files. */
import { TILE, GRID, Q, CLS, PART, heightAt, lift, type TileRaw } from './format';

const CELL = 8, OFF = 4096;
const key = (cx: number, cz: number) => (cx + OFF) * 8192 + (cz + OFF);
interface Wall { k: 0; t: string; ax: number; az: number; bx: number; bz: number; y0: number; y1: number }
interface Pole { k: 1; t: string; x: number; z: number; r: number; y0: number; y1: number }
interface Tri { k: 2; t: string; a: number[]; cls: number; ny: number }
type Item = Wall | Pole | Tri;
export interface Surface { y: number; cls: number; deck: boolean; sx: number; sz: number }

interface Loaded { raw: TileRaw; start: Uint32Array; tris: Uint32Array; keys: number[] }
/** Furniture that blocks movement, radius in metres (index = furniture kind). */
export const FURN_R = [0.12, 0.16, 0.05, 0.08, 0.35, 0.3, 0.3, 0.14, 0.25, 0.25, 0.2, 0.1, 0.16, 0.9, 0.06];

export class CollisionWorld {
  tiles = new Map<string, Loaded>(); private hash = new Map<number, Item[]>();
  has(x: number, z: number) { return this.tiles.has(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`); }

  add(raw: TileRaw) {
    const id = `${raw.tx}_${raw.tz}`; if (this.tiles.has(id)) return;
    const { gpos, gidx } = raw, n = TILE / GRID, nt = gidx.length / 3, cell = new Uint16Array(nt), start = new Uint32Array(n * n + 1);
    for (let t = 0; t < nt; t++) {
      let x = 0, z = 0; for (let k = 0; k < 3; k++) { x += gpos[gidx[t * 3 + k] * 2]; z += gpos[gidx[t * 3 + k] * 2 + 1]; }
      cell[t] = Math.min(n - 1, Math.floor(z / 3 / Q / GRID)) * n + Math.min(n - 1, Math.floor(x / 3 / Q / GRID)); start[cell[t] + 1]++;
    }
    for (let i = 0; i < n * n; i++) start[i + 1] += start[i];
    const at = start.slice(), tris = new Uint32Array(nt); for (let t = 0; t < nt; t++) tris[at[cell[t]]++] = t;
    const L: Loaded = { raw, start, tris, keys: [] }; this.tiles.set(id, L);
    const X = raw.tx * TILE, Z = raw.tz * TILE;
    const { bpart, bring, bpts } = raw;
    for (let p = 0; p < bpart.length; p += 9) {
      const fl = bpart[p + 7]; if (fl & (PART.OPEN | PART.UPPER | PART.REMOVED)) continue;
      const rings = bpart[p + 1] - (fl & PART.RIDGE ? 1 : 0), y0 = bpart[p + 2] / 100, y1 = (bpart[p + 3] + bpart[p + 4]) / 100;
      for (let r = 0; r < rings; r++) {
        const s = bring[(bpart[p] + r) * 2], c = bring[(bpart[p] + r) * 2 + 1];
        for (let i = 0; i < c; i++) { const a = s + i, b = s + (i + 1) % c; this.wall(L, id, X + bpts[a * 2] / 50, Z + bpts[a * 2 + 1] / 50, X + bpts[b * 2] / 50, Z + bpts[b * 2 + 1] / 50, y0, y1); }
      }
    }
    for (let i = 0; i < raw.rail.length; i += 6) { const r = raw.rail; this.wall(L, id, X + r[i] / 50, Z + r[i + 1] / 50, X + r[i + 3] / 50, Z + r[i + 4] / 50, Math.min(r[i + 2], r[i + 5]) / 50 - .2, Math.max(r[i + 2], r[i + 5]) / 50 + 1.1); }
    for (let i = 0; i < raw.tree.length; i += 5) { const x = raw.tree[i] / Q, z = raw.tree[i + 1] / Q, y = heightAt(raw.height, x, z); this.pole(L, { k: 1, t: id, x: X + x, z: Z + z, r: .2, y0: y - .5, y1: y + 4 }); }
    for (let i = 0; i < raw.furn.length; i += 4) { const x = raw.furn[i] / Q, z = raw.furn[i + 1] / Q, y = heightAt(raw.height, x, z); this.pole(L, { k: 1, t: id, x: X + x, z: Z + z, r: FURN_R[raw.furn[i + 2]] ?? .15, y0: y - .5, y1: y + 1.4 }); }
    const d = raw.dpos;
    for (let i = 0; i < raw.didx.length; i += 3) {
      const a: number[] = []; for (let k = 0; k < 3; k++) { const v = raw.didx[i + k] * 3; a.push(X + d[v] / 50, Z + d[v + 1] / 50, d[v + 2] / 50); }
      this.put(L, [[a[0], a[1]], [a[3], a[4]], [a[6], a[7]]], { k: 2, t: id, a, cls: raw.dcls[raw.didx[i]], ny: 1 });
    }
  }
  remove(id: string) {
    const L = this.tiles.get(id); if (!L) return;
    for (const k of new Set(L.keys)) { const a = this.hash.get(k); if (!a) continue; const b = a.filter(i => i.t !== id); b.length ? this.hash.set(k, b) : this.hash.delete(k); }
    this.tiles.delete(id);
  }
  /** Extra solid (landmark models). */
  solid(t: string, x: number, z: number, r: number, y0: number, y1: number) { const L = this.tiles.get(t); if (L) this.pole(L, { k: 1, t, x, z, r, y0, y1 }); }
  /** Extra walkable triangle (station platforms): x, z, y for each corner. */
  floor(t: string, a: number[], cls: number) { const L = this.tiles.get(t); if (L) this.put(L, [[a[0], a[1]], [a[3], a[4]], [a[6], a[7]]], { k: 2, t, a, cls, ny: 1 }); }
  /** Extra railing. */
  fence(t: string, ax: number, az: number, bx: number, bz: number, y0: number, y1: number) { const L = this.tiles.get(t); if (L) this.wall(L, t, ax, az, bx, bz, y0, y1); }
  private pole(L: Loaded, p: Pole) { this.put(L, [[p.x - p.r, p.z - p.r], [p.x + p.r, p.z + p.r]], p); }

  private wall(L: Loaded, t: string, ax: number, az: number, bx: number, bz: number, y0: number, y1: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CELL)), w: Wall = { k: 0, t, ax, az, bx, bz, y0, y1 };
    const seen = new Set<number>();
    for (let i = 0; i <= n * 2; i++) { const f = i / (n * 2); this.cell(L, ax + (bx - ax) * f, az + (bz - az) * f, w, seen); }
  }
  private cell(L: Loaded, x: number, z: number, it: Item, seen: Set<number>) {
    const k = key(Math.floor(x / CELL), Math.floor(z / CELL)); if (seen.has(k)) return; seen.add(k);
    let a = this.hash.get(k); if (!a) this.hash.set(k, a = []); a.push(it); L.keys.push(k);
  }
  private put(L: Loaded, pts: number[][], it: Item) {
    const seen = new Set<number>(); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) this.cell(L, (i + .5) * CELL, (j + .5) * CELL, it, seen);
  }

  /** Ground class directly under a point (terrain only). */
  classAt(x: number, z: number): number {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), L = this.tiles.get(`${tx}_${tz}`); if (!L) return -1;
    const lx = x - tx * TILE, lz = z - tz * TILE, n = TILE / GRID, c = Math.min(n - 1, Math.floor(lz / GRID)) * n + Math.min(n - 1, Math.floor(lx / GRID)), px = lx * Q, pz = lz * Q, { gpos, gidx, gcls } = L.raw;
    for (let i = L.start[c]; i < L.start[c + 1]; i++) {
      const t = L.tris[i] * 3, a = gidx[t] * 2, b = gidx[t + 1] * 2, d = gidx[t + 2] * 2;
      if (inTri(px, pz, gpos[a], gpos[a + 1], gpos[b], gpos[b + 1], gpos[d], gpos[d + 1], 1.5)) return gcls[gidx[t]];
    }
    return CLS.LOT;
  }
  terrain(x: number, z: number): number | null {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), L = this.tiles.get(`${tx}_${tz}`); if (!L) return null;
    return heightAt(L.raw.height, x - tx * TILE, z - tz * TILE);
  }
  /** Highest walkable surface not above y + step. Null when the tile is not loaded. */
  surface(x: number, z: number, y: number, step: number): Surface | null {
    const t = this.terrain(x, z); if (t === null) return null;
    const cls = this.classAt(x, z), e = .5; let best: Surface = { y: t + lift(cls), cls, deck: false, sx: ((this.terrain(x + e, z) ?? t) - (this.terrain(x - e, z) ?? t)) / (2 * e), sz: ((this.terrain(x, z + e) ?? t) - (this.terrain(x, z - e) ?? t)) / (2 * e) };
    const base = best.y;
    for (const it of this.hash.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (it.k !== 2) continue; const a = it.a, D = (a[4] - a[7]) * (a[0] - a[6]) + (a[6] - a[3]) * (a[1] - a[7]); if (Math.abs(D) < 1e-9) continue;
      const u = ((a[4] - a[7]) * (x - a[6]) + (a[6] - a[3]) * (z - a[7])) / D, v = ((a[7] - a[1]) * (x - a[6]) + (a[0] - a[6]) * (z - a[7])) / D, w = 1 - u - v;
      if (u < -.002 || v < -.002 || w < -.002) continue;
      const h = u * a[2] + v * a[5] + w * a[8];
      if (h <= y + step && (h > best.y || (best.y > y + step))) { const gx = ((a[4] - a[7]) * (a[2] - a[8]) + (a[7] - a[1]) * (a[5] - a[8])) / D, gz = ((a[6] - a[3]) * (a[2] - a[8]) + (a[0] - a[6]) * (a[5] - a[8])) / D; best = { y: h, cls: it.cls & 15, deck: true, sx: gx, sz: gz }; }
    }
    if (!best.deck && best.y > y + step) best.y = base;
    return best;
  }
  /** Push a vertical cylinder out of walls and poles. Returns corrected x,z and whether anything was touched. */
  resolve(x: number, z: number, y: number, r: number, h: number): { x: number; z: number; hit: boolean; nx: number; nz: number } {
    let hit = false, nx = 0, nz = 0;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const it of this.hash.get(key(i, j)) ?? []) {
        if (it.k === 2 || y + h < it.y0 || y + .35 > it.y1) continue;
        let px: number, pz: number, rr = r;
        if (it.k === 1) { px = it.x; pz = it.z; rr += it.r; }
        else { const dx = it.bx - it.ax, dz = it.bz - it.az, q = Math.max(0, Math.min(1, ((x - it.ax) * dx + (z - it.az) * dz) / (dx * dx + dz * dz || 1))); px = it.ax + dx * q; pz = it.az + dz * q; }
        let ex = x - px, ez = z - pz; const d = Math.hypot(ex, ez); if (d >= rr) continue;
        if (d < 1e-6) { ex = 1; ez = 0; } else { ex /= d; ez /= d; }
        x = px + ex * (rr + 1e-4); z = pz + ez * (rr + 1e-4); nx = ex; nz = ez; hit = moved = true;
      }
      if (!moved) break;
    }
    return { x, z, hit, nx, nz };
  }
  /** Does the straight move a->b cross a wall? Guards against tunnelling at speed. */
  crosses(ax: number, az: number, bx: number, bz: number, y: number): boolean {
    for (const k of new Set([key(Math.floor(ax / CELL), Math.floor(az / CELL)), key(Math.floor(bx / CELL), Math.floor(bz / CELL))])) for (const it of this.hash.get(k) ?? []) {
      if (it.k !== 0 || y + 1.5 < it.y0 || y + .35 > it.y1) continue;
      const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
      if (o(ax, az, bx, bz, it.ax, it.az) * o(ax, az, bx, bz, it.bx, it.bz) < 0 && o(it.ax, it.az, it.bx, it.bz, ax, az) * o(it.ax, it.az, it.bx, it.bz, bx, bz) < 0) return true;
    }
    return false;
  }
}
function inTri(px: number, pz: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number, e: number) {
  const s = (x1: number, z1: number, x2: number, z2: number) => ((x2 - x1) * (pz - z1) - (z2 - z1) * (px - x1)) / (Math.hypot(x2 - x1, z2 - z1) || 1);
  const a = s(ax, az, bx, bz), b = s(bx, bz, cx, cz), c = s(cx, cz, ax, az); return (a >= -e && b >= -e && c >= -e) || (a <= e && b <= e && c <= e);
}
