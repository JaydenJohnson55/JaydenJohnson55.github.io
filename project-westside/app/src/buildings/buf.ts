/** Typed, growing vertex buffer for building geometry. Same vertex layout as world/geo's Buf, without per-vertex array spreads. */
import type { Geo } from '../world/geo';
import type { Wall } from './layout';

export type V3 = [number, number, number];
export const FACE = { FRONT: 1, TOP: 2, BOTTOM: 4, LEFT: 8, RIGHT: 16, ALL: 31, SIDES: 25 } as const;

export class Mesh {
  p = new Float32Array(6144); n = new Int8Array(8192); a = new Uint8Array(8192); b = new Float32Array(8192); i = new Uint32Array(6144); c = 0; ni = 0;
  a0 = 0; a1 = 0; a2 = 0; a3 = 0;            // current material: style|kind<<4, seed, surface|finish<<4, bays
  mat(sty: number, seed: number, surf: number, fin: number, kind = 0, nb = 1) { this.a0 = sty | kind << 4; this.a1 = seed & 255; this.a2 = surf | fin << 4; this.a3 = nb; }
  get tris() { return this.ni / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, v = 0, bw = 0, fh = 0) {
    const c = this.c; if (c * 3 + 3 > this.p.length) { const g = <T extends Float32Array | Int8Array | Uint8Array>(o: T, C: new (n: number) => T) => { const q = new C(o.length * 2); q.set(o as any); return q; }; this.p = g(this.p, Float32Array); this.n = g(this.n, Int8Array); this.a = g(this.a, Uint8Array); this.b = g(this.b, Float32Array); }
    const k = c * 3, q = c * 4; this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.n[q] = Math.round(nx * 127); this.n[q + 1] = Math.round(ny * 127); this.n[q + 2] = Math.round(nz * 127);
    this.a[q] = this.a0; this.a[q + 1] = this.a1; this.a[q + 2] = this.a2; this.a[q + 3] = this.a3; this.b[q] = u; this.b[q + 1] = v; this.b[q + 2] = bw; this.b[q + 3] = fh; return this.c++;
  }
  t(a: number, b: number, c: number) { if (this.ni + 3 > this.i.length) { const q = new Uint32Array(this.i.length * 2); q.set(this.i); this.i = q; } this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c; }
  /** Flat polygon (3 or 4 corners, counter-clockwise from outside), normal from its own shape. */
  poly(P: V3[], uv?: number[][], flip = false) {
    if (flip) { P = P.slice().reverse(); uv = uv?.slice().reverse(); }
    let nx = 0, ny = 0, nz = 0; for (let i = 0; i < P.length; i++) { const q = P[i], w = P[(i + 1) % P.length]; nx += (q[1] - w[1]) * (q[2] + w[2]); ny += (q[2] - w[2]) * (q[0] + w[0]); nz += (q[0] - w[0]) * (q[1] + w[1]); }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-5) return; nx /= l; ny /= l; nz /= l; const o = this.c; P.forEach((q, i) => this.v(q[0], q[1], q[2], nx, ny, nz, uv?.[i][0], uv?.[i][1])); this.t(o, o + 1, o + 2); if (P.length === 4) this.t(o, o + 2, o + 3);
  }
  /** Rectangle on a wall: u along it, y absolute, d metres out from it. */
  face(w: Wall, u0: number, u1: number, y0: number, y1: number, d: number, bw = 0, fh = 0, o = y0) {
    const x0 = w.ax + w.tx * u0 + w.nx * d, z0 = w.az + w.tz * u0 + w.nz * d, x1 = w.ax + w.tx * u1 + w.nx * d, z1 = w.az + w.tz * u1 + w.nz * d, U = u1 - u0, k = this.v(x0, y0, z0, w.nx, 0, w.nz, 0, y0 - o, bw, fh);
    this.v(x1, y0, z1, w.nx, 0, w.nz, U, y0 - o, bw, fh); this.v(x1, y1, z1, w.nx, 0, w.nz, U, y1 - o, bw, fh); this.v(x0, y1, z0, w.nx, 0, w.nz, 0, y1 - o, bw, fh); this.t(k, k + 1, k + 2); this.t(k, k + 2, k + 3);
  }
  /** Box standing on a wall between depths d0 and d1; only the requested faces are emitted. */
  box(w: Wall, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, faces: number = FACE.ALL) {
    if (u1 - u0 < .005 || y1 - y0 < .005) return; const X = (u: number, d: number) => w.ax + w.tx * u + w.nx * d, Z = (u: number, d: number) => w.az + w.tz * u + w.nz * d;
    if (faces & 1) this.face(w, u0, u1, y0, y1, d1);
    const q = (P: number[], nx: number, ny: number, nz: number, U: number, V: number) => { const o = this.c; this.v(P[0], P[1], P[2], nx, ny, nz, 0, 0); this.v(P[3], P[4], P[5], nx, ny, nz, U, 0); this.v(P[6], P[7], P[8], nx, ny, nz, U, V); this.v(P[9], P[10], P[11], nx, ny, nz, 0, V); this.t(o, o + 1, o + 2); this.t(o, o + 2, o + 3); }, U = u1 - u0, D = d1 - d0, H = y1 - y0;
    if (faces & 2) q([X(u0, d1), y1, Z(u0, d1), X(u1, d1), y1, Z(u1, d1), X(u1, d0), y1, Z(u1, d0), X(u0, d0), y1, Z(u0, d0)], 0, 1, 0, U, D);
    if (faces & 4) q([X(u0, d0), y0, Z(u0, d0), X(u1, d0), y0, Z(u1, d0), X(u1, d1), y0, Z(u1, d1), X(u0, d1), y0, Z(u0, d1)], 0, -1, 0, U, D);
    if (faces & 8) q([X(u0, d0), y0, Z(u0, d0), X(u0, d1), y0, Z(u0, d1), X(u0, d1), y1, Z(u0, d1), X(u0, d0), y1, Z(u0, d0)], -w.tx, 0, -w.tz, D, H);
    if (faces & 16) q([X(u1, d1), y0, Z(u1, d1), X(u1, d0), y0, Z(u1, d0), X(u1, d0), y1, Z(u1, d0), X(u1, d1), y1, Z(u1, d1)], w.tx, 0, w.tz, D, H);
  }
  geo(): Geo { return { pos: this.p.slice(0, this.c * 3), nor: this.n.slice(0, this.c * 4), idx: this.i.slice(0, this.ni), a: this.a.slice(0, this.c * 4), b: this.b.slice(0, this.c * 4) }; }
}
