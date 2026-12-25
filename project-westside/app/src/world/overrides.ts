/** Flags generic buildings that a model replaces. Runs wherever a tile is decoded, so rendering, collision and QA agree. */
import { HERO_AT } from '../heroes/hidden';
import { PART, TILE, type TileRaw } from './format';
/** Pier rides mapped as buildings: neither drawn nor solid (their models bring their own posts). */
const REMOVED: [number, number][] = [[-282, 912], [-298.5, 912], [-281.5, 899]];
const UPPER_HIDDEN: [number, number][] = [[4166, 249]];
export function applyOverrides(r: TileRaw) {
  const hits = (list: [number, number][], flag: number, upperOnly = false) => { for (const [X, Z] of list) { const x = (X - r.tx * TILE) * 50, z = (Z - r.tz * TILE) * 50; if (x < -15000 || z < -15000 || x > 27800 || z > 27800) continue; const P = r.bpart, ids = new Set<number>();
    for (let p = 0; p < P.length; p += 9) { if (P[p + 7] & PART.UPPER) continue; const s = r.bring[P[p] * 2], n = r.bring[P[p] * 2 + 1]; let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const ax = r.bpts[(s + i) * 2], az = r.bpts[(s + i) * 2 + 1], bx = r.bpts[(s + j) * 2], bz = r.bpts[(s + j) * 2 + 1]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } if (c) ids.add(P[p + 8]); }
    for (let p = 0; p < P.length; p += 9) if (ids.has(P[p + 8]) && (!upperOnly || P[p + 7] & PART.UPPER)) P[p + 7] |= flag; } };
  hits(REMOVED, PART.REMOVED); hits(HERO_AT, PART.HERO); hits(UPPER_HIDDEN, PART.HERO, true); return r;
}
