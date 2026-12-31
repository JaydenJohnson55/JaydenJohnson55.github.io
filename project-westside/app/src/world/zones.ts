/** Named places you can be inside of (campuses, parks, schools, beaches), so the app can say where you are instead of only which street is nearest. */
export type Zone = [name: string, kind: string, area: number, ring: number[][]];
export const inside = (x: number, z: number, r: number[][]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** Distance from a point to the edge of a ring, metres. */
export const edge = (x: number, z: number, r: number[][]) => { let d = 1e9; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j][0], az = r[j][1], bx = r[i][0] - ax, bz = r[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))); d = Math.min(d, Math.hypot(ax + bx * t - x, az + bz * t - z)); } return d; };
/** Long official names people never say. */
const SAY: Record<string, string> = { 'University of California, Los Angeles': 'UCLA' };
export const say = (n: string) => SAY[n] ?? n;
export class Zones {
  constructor(public list: Zone[]) { /* smallest first, so a school inside a park wins */ }
  /** The place around a point. Standing on the street right beside a campus counts as being at it. */
  at(x: number, z: number, reach = 22): Zone | null { for (const q of this.list) if (inside(x, z, q[3])) return q; let best: Zone | null = null, bd = reach; for (const q of this.list) { if (q[1] !== 'campus' && q[1] !== 'park') continue; const [ax, az] = q[3][0]; if (Math.hypot(ax - x, az - z) > 1500) continue; const d = edge(x, z, q[3]); if (d < bd) { bd = d; best = q; } } return best; }
}
