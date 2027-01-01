/** Flags generic buildings that a model replaces. Runs wherever a tile is decoded, so rendering, collision and QA agree. */
import { HERO_AT } from '../heroes/hidden';
import { PART, Q, TILE, type TileRaw } from './format';
/** Pier rides mapped as buildings: neither drawn nor solid (their models bring their own posts). */
const REMOVED: [number, number][] = [[-282, 912], [-298.5, 912], [-281.5, 899]];
const UPPER_HIDDEN: [number, number][] = [[4166, 249]];
/** Middle line of each Metro station. Lidar reads canopies and wires there as trees, and nothing may stand on a platform. */
const STATIONS = [[278, 311, 324, 236], [1303, -683, 1373, -749], [2340, -1223, 2430, -1257], [3820, -1611, 3913, -1632], [5579, -2007, 5640, -2018], [17133, 30, 17229, 32], [18697, 59, 18793, 61], [19257, 68, 19353, 69], [19986, -310, 20031, -395], [20414, -1088, 20460, -1172]];
const onPlatform = (x: number, z: number, r: number) => STATIONS.some(([a, b, c, d]) => { const ux = c - a, uz = d - b, t = Math.max(0, Math.min(1, ((x - a) * ux + (z - b) * uz) / (ux * ux + uz * uz))); return Math.hypot(x - a - ux * t, z - b - uz * t) < r; });
export function applyOverrides(r: TileRaw) {
  const hits = (list: [number, number][], flag: number, upperOnly = false) => { for (const [X, Z] of list) { const x = (X - r.tx * TILE) * 50, z = (Z - r.tz * TILE) * 50; if (x < -15000 || z < -15000 || x > 27800 || z > 27800) continue; const P = r.bpart, ids = new Set<number>();
    for (let p = 0; p < P.length; p += 9) { if (P[p + 7] & PART.UPPER) continue; const s = r.bring[P[p] * 2], n = r.bring[P[p] * 2 + 1]; let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const ax = r.bpts[(s + i) * 2], az = r.bpts[(s + i) * 2 + 1], bx = r.bpts[(s + j) * 2], bz = r.bpts[(s + j) * 2 + 1]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } if (c) ids.add(P[p + 8]); }
    for (let p = 0; p < P.length; p += 9) if (ids.has(P[p + 8]) && (!upperOnly || P[p + 7] & PART.UPPER)) P[p + 7] |= flag; } };
  hits(REMOVED, PART.REMOVED); hits(HERO_AT, PART.HERO); hits(UPPER_HIDDEN, PART.HERO, true);
  const clear = <T extends Uint16Array | Int16Array>(L: T, n: number, rad: number): T => { const keep: number[] = []; for (let i = 0; i < L.length; i += n) if (!onPlatform(r.tx * TILE + L[i] / Q, r.tz * TILE + L[i + 1] / Q, rad)) for (let k = 0; k < n; k++) keep.push(L[i + k]); return keep.length === L.length ? L : new (L.constructor as any)(keep); };
  r.tree = clear(r.tree as any, 5, 8.5) as any; r.furn = clear(r.furn as any, 4, 6.5) as any; return r;
}
