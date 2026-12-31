/** Lane-keeping route geometry and a driver for the car. Ordinary inputs only, so "Drive it for me" and the QA robot share it. */
import { EF, Edge, Leg, Nav } from '../world/nav';
import type { CollisionWorld } from '../world/collide';
import { CAR, idle, type Controller, type Input } from './controller';
import { Autopilot, wrap } from './autopilot';

/** Metres right of the mapped centreline. Two-way streets keep right; alleys, driveways, car-park aisles and narrow one-ways are driven down the middle. */
export const laneOffset = (e: Edge) => { const two = !(e.fl & 512); return e.cls.startsWith('service') ? 0 : two ? e.w < 5 ? 0 : Math.max(0, Math.min(4.8, e.w / 4, e.w / 2 - 1.25)) : e.w >= 9 ? e.cls === 'motorway' && e.w < 11 ? 0 : 1.6 : 0; };
/** Posted-style speeds, m/s. */
export const cruise = (e: Edge) => ({ motorway: 20, trunk: 18, primary: 15.6, secondary: 13.4, tertiary: 13.4, residential: 11.2, unclassified: 11.2, 'service:alley': 6.5, 'service:driveway': 4.5, 'service:parking_aisle': 4.5 } as Record<string, number>)[e.cls] ?? 6;
const PAVED = (c: number) => c === 1 || c === 12 || c === 6;
/** Surfaces a car may use: road, alley, car park, vehicle decks (the pier deck reads as plaza), and ramps or ground lying within 25 cm of one of those. */
export const drivable = (w: CollisionWorld, x: number, z: number, y: number) => { const s = w.surface(x, z, y, .5); if (!s) return false; if (PAVED(s.cls) || s.deck && s.cls === 7) return true; if (s.deck) return PAVED(w.classAt(x, z)) && s.y - w.terrain(x, z)! < .25; return buried(w, x, z, y); };
/** Raised ground covering a road deck by a few centimetres: passable, but a flaw in the ground mesh. */
export const buried = (w: CollisionWorld, x: number, z: number, y: number) => { const s = w.surface(x, z, y, .5); if (!s || s.deck || PAVED(s.cls)) return false; const d = w.surface(x, z, s.y - .005, 0); return !!d && d.deck && PAVED(d.cls) && s.y - d.y < .25; };

/** pts: [x, z, max speed]. cusps: indices where the route doubles back at a dead end. */
export interface LanePath { pts: number[][]; cusps: number[]; len: number }

/** Lane centreline for a chain of legs, with corners rounded to something a car can steer. */
const ROAD = /^(primary|secondary|tertiary|residential|unclassified|living_street|trunk)/;
/** How far right of the centreline a careful rider or walker keeps. Widths are curb to curb. */
export const sideOffset = (mode: 'bike' | 'walk') => (e: Edge) => !ROAD.test(e.cls) ? (mode === 'bike' && e.cls === 'cycleway' ? Math.min(.8, e.w / 4) : 0) : mode === 'walk' ? Math.max(0, e.w / 2 - .7) : Math.max(.8, Math.min(6, e.w / 2 - (e.fl & EF.BIKELANE ? 1.5 : 2)));
/** The line a bike or a walker follows for a planned route. */
export const ridePath = (nav: Nav, legs: Leg[], mode: 'bike' | 'walk') => lanePath(nav, legs, 0, 0, sideOffset(mode));
export function lanePath(nav: Nav, legs: Leg[], skip = 0, cut = 0, side: (e: Edge) => number = laneOffset): LanePath {
  const out: number[][] = [], cusps: number[] = []; let from = 0;
  for (let i = 1; i <= legs.length; i++) { if (i < legs.length && !(legs[i].e === legs[i - 1].e && legs[i].fwd !== legs[i - 1].fwd)) continue;
    const p = section(nav, legs.slice(from, i), from ? 0 : skip, i === legs.length ? cut : 0, side); if (out.length && p.length) cusps.push(out.length); out.push(...p); from = i; }
  let len = 0; for (let i = 1; i < out.length; i++) len += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); return { pts: out, cusps, len };
}
function section(nav: Nav, legs: Leg[], skip: number, cut: number, side: (e: Edge) => number): number[][] {
  // centreline as segments of at most 4 m, each with its lane offset and speed
  let P: number[][] = [], S: number[][] = []; // S[k] = [offset, speed, length] of P[k] to P[k + 1]
  for (const l of legs) { const e = nav.edges[l.e], q = nav.polyline([l]), o = side(e), v = cruise(e); for (const [i, b] of q.entries()) { const a = P[P.length - 1]; if (!a) { P.push(b); continue; } const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < .05) continue; if (!i) { /* joints meet at shared nodes; tiny gaps are bridged */ } const n = Math.ceil(d / 4); for (let k = 1; k <= n; k++) { P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); S.push([o, v, d / n]); } } }
  if (!S.length) return P.map(p => [p[0], p[1], 5]);
  const off = S.map((_, k) => { let a = 0, w = 0; for (const dir of [-1, 1]) for (let j = dir < 0 ? k : k + 1, r = 0; j >= 0 && j < S.length && r < 9; j += dir) { a += S[j][0] * S[j][2]; w += S[j][2]; r += S[j][2]; } return a / w; });
  const D = S.map((_, k) => { const x = P[k + 1][0] - P[k][0], z = P[k + 1][1] - P[k][1], l = Math.hypot(x, z); return [x / l, z / l]; });
  // right of (dx, dz) is (-dz, dx) with z south
  let Q = P.map((p, i) => { const a = D[Math.max(0, i - 1)], b = D[Math.min(D.length - 1, i)], o = (off[Math.max(0, i - 1)] + off[Math.min(off.length - 1, i)]) / 2, m = Math.max(.45, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - (a[1] + b[1]) / m * o, p[1] + (a[0] + b[0]) / m * o, S[Math.min(S.length - 1, i)][1]]; }), E = D;
  // the inside of a corner folds back on itself after offsetting: collapse folded pieces
  for (let pass = 0; pass < 12; pass++) { let any = false; const R: number[][] = [Q[0]], F: number[][] = []; for (let k = 0; k < E.length; k++) { const a = R[R.length - 1], b = Q[k + 1]; if ((b[0] - a[0]) * E[k][0] + (b[1] - a[1]) * E[k][1] <= .02 && R.length > 1) { any = true; R[R.length - 1] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2], b[2])]; } else { R.push(b); F.push(E[k]); } } Q = R; E = F; if (!any) break; }
  const L = [0]; for (let i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); const T = L[L.length - 1], s0 = Math.min(skip, Math.max(0, T - 1)), s1 = Math.max(s0 + .5, T - cut), n = Math.max(1, Math.ceil((s1 - s0) / .75)), A: number[][] = [];
  for (let i = 0, k = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; while (k < L.length - 2 && L[k + 1] < s) k++; const f = Math.max(0, Math.min(1, (s - L[k]) / (L[k + 1] - L[k] || 1))); A.push([Q[k][0] + (Q[k + 1][0] - Q[k][0]) * f, Q[k][1] + (Q[k + 1][1] - Q[k][1]) * f, Q[k][2]]); }
  const st = (s1 - s0) / n, wide = Math.max(1, Math.round(7 / st)), tight = Math.max(1, Math.round(4.5 / st)), cx = [0], cz = [0]; for (const a of A) { cx.push(cx[cx.length - 1] + a[0]); cz.push(cz[cz.length - 1] + a[1]); }
  return A.map((a, i) => { const h = Math.min(a[2] > 6.5 ? wide : tight, i, A.length - 1 - i), c = 2 * h + 1; return [(cx[i + h + 1] - cx[i - h]) / c, (cz[i + h + 1] - cz[i - h]) / c, a[2]]; });
}

export class CarPilot extends Autopilot {
  /** Three-point moves made and times the driver had to back off from an obstacle. */
  turns = 0; recoveries = 0; private vmax: number[] = []; private gear = 1; private phase = 0; private turning = false; private merge = 0; private sec = 0; private backT = 0; private turnT = 0; private base: number[][] = []; private push: number[] = []; private seen = 0; private seenY = NaN;
  constructor(public path: LanePath, private brisk = 1) {
    super(path.pts, 12); this.base = path.pts.map(p => [p[0], p[1]]); const P = path.pts, n = P.length, stops = new Set([...path.cusps.map(c => c - 1), n - 1]), v = P.map(p => Math.min(CAR.top, p[2] * brisk));
    for (let i = 3; i < n - 3; i++) { const a = P[i - 3], b = P[i], c = P[i + 3], h = Math.abs(wrap(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))), l = (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])) / 2; if (l > .1 && h > .02) v[i] = Math.min(v[i], Math.max(2, Math.sqrt(2.4 * l / h))); }
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt((stops.has(i + 1) ? 1.2 : v[i + 1]) ** 2 + 2 * 2.6 * (this.L[i + 1] - this.L[i]))); this.vmax = v;
  }
  /** Where a kerb stood in the lane and the line had to move: [x, z]. */
  kerbs: number[][] = [];
  /** Watch the next 25 m or so: where a wall, pole or tree leaves less than a mirror's width, or a kerb juts into the lane, ease the line over (1.5 m at most). */
  private look(c: Controller) {
    const P = this.pts, B = this.base, n = P.length, to = Math.min(n, this.i + 42); if (this.seen >= to) return; if (!(Math.abs(this.seenY - c.y) < 6)) this.seenY = c.y;
    for (let k = this.seen; k < to; k++) { this.push[k] = 0; const a = B[Math.max(0, k - 2)], b = B[Math.min(n - 1, k + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .2 || !c.world.has(B[k][0], B[k][1])) continue; const s = c.world.surface(B[k][0], B[k][1], this.seenY, .5); if (s) this.seenY = s.y; const r = c.world.resolve(B[k][0], B[k][1], this.seenY, 1.25, 1.4); if (r.hit) this.push[k] = Math.max(-1.5, Math.min(1.5, ((r.x - B[k][0]) * -(b[1] - a[1]) + (r.z - B[k][1]) * (b[0] - a[0])) / l));
      else { const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, ok = (o: number) => drivable(c.world, B[k][0] + nx * o, B[k][1] + nz * o, this.seenY); if (!ok(.95) || !ok(-.95) || !ok(0)) for (let o = .25; o <= 1.5; o += .25) { const g = [-o, o].find(q => ok(q) && ok(q + .95) && ok(q - .95)); if (g !== undefined) { this.push[k] = g; this.kerbs.push([B[k][0], B[k][1]]); break; } } } }
    this.seen = to; const from = Math.min(this.i + 2, n); for (let k = from; k < to; k++) { let hi = 0, lo = 0; for (let j = Math.max(0, k - 8); j <= Math.min(to - 1, k + 8); j++) { const w = this.push[j] * Math.min(1, (9 - Math.abs(j - k)) / 7); hi = Math.max(hi, w); lo = Math.min(lo, w); } const o = hi + lo; if (!o) { continue; } const a = B[Math.max(0, k - 2)], b = B[Math.min(n - 1, k + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; P[k][0] = B[k][0] - (b[1] - a[1]) / l * o; P[k][1] = B[k][1] + (b[0] - a[0]) / l * o; }
  }
  /** In lane: not turning round, and not still joining the lane after doing so (20 m allowed). */
  get settled() { return !this.turning && this.s >= this.merge; }
  /** Furthest the line was eased over for an obstacle, metres. */
  get eased() { return Math.max(0, ...this.push.map(Math.abs)); }
  private end() { return this.path.cusps[this.sec] ?? this.pts.length; }
  step(c: Controller, dt: number): Input {
    const inp = idle(), P = this.pts; if (this.done || P.length < 2) { this.done = true; inp.brake = true; return inp; }
    if (dt) this.look(c); const last = this.end() - 1, first = this.sec ? this.path.cusps[this.sec - 1] : 0; let bd = 1e9, bs = this.s, bi = Math.max(this.i, first);
    for (let k = bi; k < last && this.L[k] < this.s + 9; k++) { const [ax, az] = P[k], [bx, bz] = P[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9, f = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / l2)), d = Math.hypot(c.x - ax - dx * f, c.z - az - dz * f), s = this.L[k] + f * Math.sqrt(l2); if (s >= this.s - .01 && d < bd - 1e-6) { bd = d; bs = s; bi = k; } }
    if (bd < 1e8) this.off = bd; if (this.off < .8 && !this.turning) this.merge = 0; this.s = bs; this.i = bi; if (this.s > this.best + .3) { this.best = this.s; this.stuckT = 0; } else this.stuckT += dt;
    if (this.s >= this.L[last] - .6) { if (this.end() >= P.length) { this.done = true; inp.brake = true; return inp; } this.i = this.path.cusps[this.sec++]; this.s = this.best = this.L[this.i]; this.stuckT = 0; this.turning = true; this.gear = 1; }
    const v = c.speed, near = this.at(Math.min(this.L[this.end() - 1], this.s + 2.5)), t0 = this.at(this.s), hd = Math.atan2(-(near[0] - t0[0]), -(near[1] - t0[1])), rel = wrap(hd - c.yaw);
    if (!this.turning && Math.abs(rel) > 1.75 && this.off < 12) { this.turning = true; this.gear = 1; }
    if (this.turning) return this.swing(c, rel, inp, dt);
    if (this.backT > 0) { this.backT -= dt; inp.fwd = v > -1.6 ? -1 : 0; inp.steer = -Math.sign(rel || 1) * .6; return inp; }
    if (this.stuckT > 3 && Math.abs(v) < .4) { this.stuckT = 0; this.recoveries++; this.backT = 1.8; }
    // Pure pursuit from the rear axle.
    const rx = c.x + Math.sin(c.yaw) * CAR.base / 2, rz = c.z + Math.cos(c.yaw) * CAR.base / 2, look = Math.max(2.6, Math.min(11, 1.8 + v * .55)), stop = this.L[this.end() - 1]; let p = this.at(Math.min(stop, this.s + look)); if (this.s + look > stop) { const a = this.pts[Math.max(first, this.end() - 3)], b = this.pts[this.end() - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = this.s + look - stop; p = [b[0] + (b[0] - a[0]) / l * m, b[1] + (b[1] - a[1]) / l * m]; }
    const err = wrap(Math.atan2(-(p[0] - rx), -(p[1] - rz)) - c.yaw), delta = Math.atan2(2 * CAR.base * Math.sin(err), Math.max(1.5, Math.hypot(p[0] - rx, p[1] - rz))), lim = Math.min(CAR.lock, Math.atan(5.4 * CAR.base / Math.max(1, v * v))); inp.steer = Math.max(-1, Math.min(1, (Math.abs(err) > 1.5 ? Math.sign(err) * CAR.lock : delta) / lim));
    const k = Math.min(this.end() - 1, this.i + 1 + Math.round(Math.max(0, v) * .25)); let want = this.vmax[k]; if (Math.abs(err) > .7) want = Math.min(want, 2.6); if (this.off > 1.5) want = Math.min(want, 5);
    if (v < want - .1) inp.fwd = Math.min(1, (want - v) * .9 + .15); else if (v > want + .5) { if (v > want + 1.6) inp.brake = true; else inp.fwd = -Math.min(1, (v - want) * .5); } return inp;
  }
  /** Turn round in the road: full lock forward until the edge, full lock back, repeat. */
  private swing(c: Controller, rel: number, inp: Input, dt: number): Input {
    this.turnT += dt; if (Math.abs(rel) < .75) { if (Math.abs(c.speed) > .3 && c.speed < 0) { inp.brake = true; return inp; } this.turning = false; this.merge = this.s + 20; this.turnT = this.phase = 0; this.stuckT = 0; return inp; }
    const side = Math.abs(rel) > 2.6 ? 1 : Math.sign(rel), g = this.gear, o = g * (CAR.len / 2 + .35 + Math.abs(c.speed) * .35), fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), rx = -fz, rz = fx; this.phase += dt;
    const strict = this.turnT < 40, clear = [-.8, .8].every(q => { const x = c.x + fx * o + rx * q, z = c.z + fz * o + rz * q; return !c.world.resolve(x, z, c.y, .15, 1.4).hit && (!strict || drivable(c.world, x, z, c.y)); });
    if ((!clear || c.blocked) && this.phase > .5 || this.phase > 6) { this.gear = -g; this.phase = 0; this.turns++; inp.brake = true; return inp; }
    if (c.speed * g < -.2) { inp.brake = true; return inp; } inp.steer = side * g; inp.fwd = c.speed * g < 1.7 ? g : 0; return inp;
  }
}
