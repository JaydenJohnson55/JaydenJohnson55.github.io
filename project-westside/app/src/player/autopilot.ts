/** Steers a Controller along a polyline using ordinary inputs only (no teleporting). Used by QA robots and "ride for me". */
import type { Controller, Input } from './controller';
import { idle } from './controller';

export class Autopilot {
  i = 0; done = false; s = 0; protected L: number[] = []; total = 0; stuckT = 0; protected best = 0; off = 0;
  /** `spare` is a second line to the same place, used once if the first is blocked. */
  constructor(public pts: number[][], public cruise = 6, public spare?: number[][]) { this.measure(); }
  private measure() { const pts = this.pts; let a = 0; this.L = pts.map((p, i) => (i ? (a += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])) : 0)); this.total = a; }
  protected at(s: number): number[] { const L = this.L; let k = this.i; while (k > 0 && L[k] > s) k--; while (k < L.length - 2 && L[k + 1] < s) k++; const f = Math.min(1, Math.max(0, (s - L[k]) / (L[k + 1] - L[k] || 1))); return [this.pts[k][0] + (this.pts[k + 1][0] - this.pts[k][0]) * f, this.pts[k][1] + (this.pts[k + 1][1] - this.pts[k][1]) * f]; }
  step(c: Controller, dt: number): Input {
    const inp = idle(); if (this.done || this.pts.length < 2) { this.done = true; inp.brake = true; return inp; }
    if (this.spare && this.stuckT > 5) { const P = this.pts = this.spare; this.spare = undefined; this.measure(); let d = 1e9; for (let k = 0; k < P.length - 1; k++) { const q = Math.hypot(P[k][0] - c.x, P[k][1] - c.z); if (q < d) { d = q; this.i = k; } } this.s = this.best = this.L[this.i]; this.stuckT = 0; }
    // Progress = projection onto the path, searched only a little ahead so loops are not skipped.
    let bd = 1e9, bs = this.s, bi = this.i;
    for (let k = this.i; k < this.pts.length - 1 && this.L[k] < this.s + 8; k++) { const [ax, az] = this.pts[k], [bx, bz] = this.pts[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9, f = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / l2)), d = Math.hypot(c.x - ax - dx * f, c.z - az - dz * f), s = this.L[k] + f * Math.sqrt(l2); if (s >= this.s - .01 && d < bd - 1e-6) { bd = d; bs = s; bi = k; } }
    this.off = bd < 1e8 ? bd : this.off; this.s = bs; this.i = bi; if (this.s > this.best + .25) { this.best = this.s; this.stuckT = 0; } else this.stuckT += dt;
    if (this.s >= this.total - .6) { this.done = true; inp.brake = true; return inp; }
    const v = Math.abs(c.speed), bike = c.mode === 'bike', look = bike ? Math.max(1.6, v * .55) : .9, p = this.at(Math.min(this.total, this.s + look)), err = wrap(Math.atan2(-(p[0] - c.x), -(p[1] - c.z)) - c.yaw);
    if (!bike) { const q = this.stuckT > 1 ? (Math.floor(this.stuckT) % 2 ? .6 : -.6) : 0; c.yaw += Math.max(-6 * dt, Math.min(6 * dt, err)); inp.fwd = Math.abs(err) < 1.2 ? 1 : 0; inp.boost = this.cruise > 2; inp.strafe = q; return inp; }
    // Slow for the sharpest bend in the braking distance.
    let vmax = this.cruise; for (let q = 1.5; q < 4 + v * 1.6; q += 1.5) { const a = this.at(Math.min(this.total, this.s + q - 1.5)), b = this.at(Math.min(this.total, this.s + q)), e = this.at(Math.min(this.total, this.s + q + 1.5)); const t = Math.abs(wrap(Math.atan2(e[0] - b[0], e[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))); if (t > .12 && (e[0] !== b[0] || e[1] !== b[1])) vmax = Math.min(vmax, Math.max(1.3, 2.6 / Math.sqrt(t + .1) * .8 + q * .25)); }
    if (Math.abs(err) > .9) vmax = Math.min(vmax, 1.4); if (this.off > .8) vmax = Math.min(vmax, 2.5);
    inp.steer = Math.max(-1, Math.min(1, err * 2.4 * Math.max(1, v / 4))); if (v < vmax) inp.fwd = Math.min(1, (vmax - v) * 2 + .2); else if (v > vmax + .6) inp.brake = true;
    if (this.stuckT > 2.5) { const ph = this.stuckT % 4; if (ph > 2.5) { inp.fwd = -1; inp.brake = false; inp.steer = -Math.sign(err || 1) * .8; } else { inp.fwd = 1; inp.brake = false; } }
    return inp;
  }
}
export const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
