/** Pitched roofs: the upper hull of an eave rectangle and a ridge line, pushed out to an eave overhang. */
import type { Roofed } from './layout';
import type { V3 } from './buf';

export interface Slope { p: V3[]; len: number; run: number; side: boolean }
export interface Hull { slopes: Slope[]; gables: V3[][]; ridge: [V3, V3]; eave: number }
/** Eaves are drawn this far beyond the measured outline (estimated; the source outline already is close to the roof edge). */
export const OVERHANG = .32;

export function hull(R: Roofed): Hull {
  const q = R.quad, y = R.y, top = y + R.rise; let dx = R.r1[0] - R.r0[0], dz = R.r1[1] - R.r0[1], l = Math.hypot(dx, dz);
  const e0 = [q[1][0] - q[0][0], q[1][1] - q[0][1]], e1 = [q[2][0] - q[1][0], q[2][1] - q[1][1]], l0 = Math.hypot(e0[0], e0[1]) || 1, l1 = Math.hypot(e1[0], e1[1]) || 1;
  // ridge direction is always one of the rectangle's own axes; quantised end points only choose which
  const along0 = l > .2 ? Math.abs(dx * e0[0] + dz * e0[1]) / l0 > Math.abs(dx * e1[0] + dz * e1[1]) / l1 : l0 > l1, ax = along0 ? e0 : e1, al = along0 ? l0 : l1; let ux = ax[0] / al, uz = ax[1] / al; if (dx * ux + dz * uz < 0) { ux = -ux; uz = -uz; }
  const cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][1] + q[2][1]) / 2, pa = (p: number[]) => (p[0] - cx) * ux + (p[1] - cz) * uz, pn = (p: number[]) => -(p[0] - cx) * uz + (p[1] - cz) * ux, hl = al / 2, hw = (along0 ? l1 : l0) / 2;
  let c = Math.max(-hw, Math.min(hw, (pn(R.r0) + pn(R.r1)) / 2)), a0 = Math.max(-hl, Math.min(0, pa(R.r0))), a1 = Math.min(hl, Math.max(0, pa(R.r1))); if (hw - Math.abs(c) < .12) c = Math.sign(c) * hw; if (a0 + hl < .12) a0 = -hl; if (hl - a1 < .12) a1 = hl; if (a1 - a0 < .05) { a0 -= .03; a1 += .03; }
  const W = (a: number, n: number, Y: number): V3 => [cx + a * ux - n * uz, Y, cz + a * uz + n * ux], o = OVERHANG, g0 = a0 === -hl, g1 = a1 === hl, sl = [-1, 1].map(s => { const run = hw - s * c; return run < .01 ? 0 : R.rise / run; }), drop = sl.map(s => Math.min(.34, s * o)), shed = Math.abs(c) === hw;
  const E0 = -hl - o, E1 = hl + o, slopes: Slope[] = [], gables: V3[][] = [], ra0 = g0 ? E0 : a0, ra1 = g1 ? E1 : a1, rl: V3 = W(ra0, c, top), rr: V3 = W(ra1, c, top);
  // +n side runs along +a reversed so that every face is counter-clockwise seen from outside
  [-1, 1].forEach((s, k) => {
    if (!sl[k]) { gables.push(s < 0 ? [W(hl, -hw, y), W(-hl, -hw, y), W(a0, c, top), W(a1, c, top)] : [W(-hl, hw, y), W(hl, hw, y), W(a1, c, top), W(a0, c, top)]); return; }
    const Y = y - drop[k], n = s * (hw + o), P: V3[] = s < 0 ? [W(E1, n, Y), W(E0, n, Y), rl, rr] : [W(E0, n, Y), W(E1, n, Y), rr, rl]; slopes.push({ p: P, len: E1 - E0, run: Math.hypot(hw - s * c + o, R.rise + drop[k]), side: true });
  });
  const lo = (k: number) => y - drop[k];
  for (const [g, s, a, re] of [[g0, -1, E0, rl], [g1, 1, E1, rr]] as [boolean, number, number, V3][]) {
    if (g) { const e = s * hl; gables.push(s < 0 ? [W(e, -hw, y), W(e, hw, y), W(e, c, top)] : [W(e, hw, y), W(e, -hw, y), W(e, c, top)]); }
    else { const A = W(a, -(hw + (shed && c < 0 ? 0 : o)), lo(0)), B = W(a, hw + (shed && c > 0 ? 0 : o), lo(1)); slopes.push({ p: s < 0 ? [A, B, re] : [B, A, re], len: 2 * hw + 2 * o, run: Math.hypot(s < 0 ? a0 + hl + o : hl - a1 + o, R.rise), side: false }); }
  }
  // map-space handedness: flip everything if the first slope faces down
  const up = (P: V3[]) => { const [A, B, C] = P; return (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]); };
  if (slopes.length && up(slopes[0].p) < 0) { for (const s of slopes) s.p.reverse(); for (const g of gables) g.reverse(); if (slopes.some(s => s.p.length === 4)) for (const s of slopes) if (s.p.length === 4) s.p = [s.p[2], s.p[3], s.p[0], s.p[1]]; else s.p = [s.p[1], s.p[2], s.p[0]]; for (let i = 0; i < gables.length; i++) { const g = gables[i]; gables[i] = g.length === 4 ? [g[2], g[3], g[0], g[1]] : [g[1], g[2], g[0]]; } }
  return { slopes, gables, ridge: [rl, rr], eave: y };
}
