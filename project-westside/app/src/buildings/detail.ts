/**
 * Near-only facade relief: frames, sills, doors, steps, porches, awnings, balconies, fins, cornices, eaves, chimneys, roof plant.
 * All of it is invented to suit the building's style; only the surfaces it hangs on are measured (see layout.ts).
 * Rule for collision: below 2.3 m above the ground nothing leaves the wall by more than REACH.
 */
import { TILE, heightAt } from '../world/format';
import { FACE, Mesh, type V3 } from './buf';
import { FASCIA, FIN, HEADROOM, KIND, LOOK, ROOFING, STY, SURF, ih, insidePart, isDoor, layout, opening, type Bld, type Layout, type Panel, type Wall } from './layout';
import { hull } from './roof';

export const REACH = .33, HEAD = HEADROOM;
const S = SURF, F = FACE, FT = 3, FTB = 7, NOBACK = 31, UP = 27;
type Ctx = { M: Mesh; b: Bld; s: number; lvl: number; ground: (w: Wall, u: number, d?: number) => number; high: (w: Wall, u0: number, u1: number, d: number) => number };

export function detail(L: Layout): Mesh {
  const M = new Mesh(), h = L.r.height; let cells = 0; for (const b of L.blds) for (const w of b.walls) for (const p of w.panels) if (p.kind && p.kind !== KIND.CURTAIN) cells += p.nb * Math.max(1, Math.round((p.v1 - p.o) / p.fh)) * (w.front < 45 ? 2 : 1);
  const lvl = cells > 3400 ? 0 : cells > 1500 ? 1 : 2, ground = (w: Wall, u: number, d = .3) => { const x = w.ax + w.tx * u + w.nx * d, z = w.az + w.tz * u + w.nz * d; return x < 0 || z < 0 || x > TILE || z > TILE ? -1e9 : heightAt(h, x, z) + .14; };
  /** Highest ground under a projection: anything further out than REACH must clear it by HEAD everywhere, not just at the wall. */
  const high = (w: Wall, u0: number, u1: number, d: number) => { let g = -1e9; for (let i = 0; i <= 4; i++) for (const e of [0, d / 2, d]) g = Math.max(g, ground(w, u0 + (u1 - u0) * i / 4, e)); return g; };
  for (const b of L.blds) {
    const c: Ctx = { M, b, s: b.seed & 255, lvl, ground, high }; if (b.fl & 1) continue;
    for (const w of b.walls) { for (const p of w.panels) panel(c, w, p); wallTop(c, w); }
    roofs(c);
  }
  return M;
}

function panel(c: Ctx, w: Wall, p: Panel) {
  const { M, b, s, lvl } = c, K = KIND, k = p.kind; if (!k) return; const street = w.front < 45, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin), rows = Math.max(1, Math.round((p.v1 - p.o) / p.fh)), U = (i: number) => p.t0 + i * p.bw;
  if (k === K.CURTAIN) {
    m(S.METAL); const fins = b.seed & 2, bot = Math.max(p.v0, w.y0); if (street || lvl) for (let i = 0; i <= p.nb; i++) M.box(w, Math.max(p.t0, U(i) - .035), Math.min(p.t1, U(i) + .035), bot, p.v1, 0, fins ? .28 : .1, F.SIDES);
    for (let j = 0; j < rows; j++) if (p.o + j * p.fh > c.ground(w, (p.t0 + p.t1) / 2) + HEAD || j > 0) M.box(w, p.t0, p.t1, p.o + j * p.fh - .14, p.o + j * p.fh + .1, 0, .16, FTB); return;
  }
  if (k === K.RIBBON) { for (let j = 0; j < rows; j++) { const y = p.o + j * p.fh; m(S.CAP, p.fin); M.box(w, p.t0, p.t1, y + .83, y + .95, 0, .12, FTB); M.box(w, p.t0, p.t1, y + p.fh - .55, y + p.fh - .4, 0, y + p.fh - .55 > c.high(w, p.t0, p.t1, .4) + HEAD ? .4 : .12, FTB); } m(S.METAL); if (street && lvl) for (let i = 0; i <= p.nb; i++) M.box(w, Math.max(p.t0, U(i) - .03), Math.min(p.t1, U(i) + .03), p.o + .95, p.v1 - .55, 0, .08, F.FRONT | 8); return; }
  if (k === K.PARKING && b.sty === STY.GARAGE) {
    m(S.CAP, FIN.PANEL); for (let j = 1; j < rows; j++) M.box(w, p.t0, p.t1, p.o + j * p.fh - .25, p.o + j * p.fh + 1.05, 0, .16, FTB); m(S.CONCRETE); for (let i = 0; i <= p.nb; i++) M.box(w, Math.max(p.t0, U(i) - .24), Math.min(p.t1, U(i) + .24), w.y0, p.v1, 0, .09, F.SIDES);
    m(S.METAL); for (let j = 1; j < rows && lvl; j++) M.box(w, p.t0, p.t1, p.o + j * p.fh + 1.18, p.o + j * p.fh + 1.24, .04, .1, FT); return;
  }
  if (k === K.SHOP) { shop(c, w, p); return; }
  for (let i = 0; i < p.nb; i++) for (let j = 0; j < rows; j++) {
    const u = U(i), y = p.o + j * p.fh, g = c.ground(w, u + p.bw / 2), low = y < g + HEAD + .2;
    if (k === K.FRONT && i === p.nb >> 1) { houseDoor(c, w, p, u + p.bw / 2, y); continue; }
    const q = opening(k, s, i, j, p.nb, p.bw, p.fh); if (!q || q[3] - q[1] < .35) continue; const x0 = u + q[0], x1 = u + q[2], y0 = y + q[1], y1 = y + q[3]; if (y1 < g + .5) continue;
    if (k === K.GARAGE) { m(S.TRIM, p.fin); const d = .06; M.box(w, x0 - .12, x0, Math.max(w.y0, y0 - .1), y1 + .14, 0, d, F.FRONT | 8 | 16); M.box(w, x1, x1 + .12, Math.max(w.y0, y0 - .1), y1 + .14, 0, d, F.FRONT | 8 | 16); M.box(w, x0, x1, y1, y1 + .14, 0, d, FTB); continue; }
    if (k === K.PARKING) { m(S.METAL); if (i) M.box(w, u - .06, u + .06, w.y0, y + Math.min(2.6, p.fh - .25), 0, .1, F.SIDES); if (i === 0) { m(S.CAP, p.fin); M.box(w, p.t0, p.t1, y + p.fh - .22, y + p.fh + .02, 0, y + p.fh - .22 > c.high(w, p.t0, p.t1, .5) + HEAD ? .5 : .1, FTB); } continue; }
    if (k === K.CLERESTORY) { if (street && lvl) { m(S.METAL); M.box(w, x0 - .05, x1 + .05, y0 - .08, y0, 0, .1, FT); M.box(w, x0 - .05, x1 + .05, y1, y1 + .08, 0, .14, FTB); } continue; }
    if (k === K.LOBBY && i === p.nb >> 1) { entrance(c, w, x0, x1, y0, y1); continue; }
    if (k === K.BALCONY && (i + s) % 2 === 0) { balcony(c, w, u + p.bw * .06, u + p.bw * .94, x0, x1, y, y1, low, street); continue; }
    windowTrim(c, w, p, x0, x1, y0, y1, street, i, j, low);
  }
  if (street && b.look === LOOK.DINGBAT && k !== K.PARKING && p.v0 > c.ground(w, w.L / 2) + HEAD && p.nb > 1 && w.L > 7) starburst(c, w, U(1), Math.min(p.v1 - .95, p.v0 + p.fh * (rows - 1) + p.fh * .62));
}

function windowTrim(c: Ctx, w: Wall, p: Panel, x0: number, x1: number, y0: number, y1: number, street: boolean, i: number, j: number, low: boolean) {
  const { M, b, s, lvl } = c, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin), L = b.look; if (!street && !lvl) return;
  const cased = L === LOOK.CRAFTSMAN || L === LOOK.COTTAGE || b.fin === FIN.LAP, t = L === LOOK.CRAFTSMAN ? .13 : .1; m(S.TRIM);
  if (cased && (street || lvl > 1)) {
    M.box(w, x0 - t, x0, y0, y1, 0, .05, street ? 9 : 1); M.box(w, x1, x1 + t, y0, y1, 0, .05, street ? 17 : 1); M.box(w, x0 - t - .04, x1 + t + .04, y1, y1 + t + .03, 0, .075, FTB); M.box(w, x0 - t - .04, x1 + t + .04, y0 - .08, y0, 0, .11, FT);
    if (L === LOOK.COTTAGE && street && s & 16 && x1 - x0 < 1.6) { m(S.DOOR); const e = Math.min(.42, (x1 - x0) * .3); M.box(w, x0 - t - e, x0 - t, y0, y1, 0, .05, 25); M.box(w, x1 + t, x1 + t + e, y0, y1, 0, .05, 25); }
  } else if (L === LOOK.MODERN) { m(S.METAL); if (street) { M.box(w, x0 - .05, x0, y0, y1, 0, .1, 25); M.box(w, x1, x1 + .05, y0, y1, 0, .1, 25); M.box(w, x0 - .05, x1 + .05, y1, y1 + .05, 0, s & 32 && y1 > c.high(w, x0, x1, .5) + HEAD ? .5 : .1, FTB); } M.box(w, x0 - .05, x1 + .05, y0 - .05, y0, 0, .1, FT); }
  else if (b.fin === FIN.BRICK) { m(S.CONCRETE); M.box(w, x0 - .1, x1 + .1, y0 - .13, y0, 0, .1, FT); if (street) M.box(w, x0 - .16, x1 + .16, y1, y1 + .24, 0, .06, FTB); }
  else if (L === LOOK.SPANISH) { M.box(w, x0 - .08, x1 + .08, y0 - .09, y0, 0, .1, FT); if (street && (i + s) % 4 === 0 && y0 > c.ground(w, x0) + .3) { m(S.RAIL, 0); grille(c, w, x0 - .06, x1 + .06, y0 - .05, y0 + (y1 - y0) * (j ? .45 : 1), .2); } else if (street) { m(S.WOOD); M.box(w, x0 - .12, x1 + .12, y1, y1 + .16, 0, .06, FTB); } }
  else { M.box(w, x0 - .06, x1 + .06, y0 - .07, y0, 0, .09, FT); if (street) { M.box(w, x0 - .06, x0, y0, y1, 0, .045, 9); M.box(w, x1, x1 + .06, y0, y1, 0, .045, 17); M.box(w, x0 - .06, x1 + .06, y1, y1 + .06, 0, .06, 5); } }
  if (b.sty === STY.APARTMENT && j && lvl && ih(s, i, j + 5) % 7 === 0 && x1 - x0 > .8) { m(S.UNIT); M.box(w, x0 + .08, x0 + .72, y0 + .02, y0 + .42, 0, .34, NOBACK); }
}
/** Iron grille: a front and two returns, bars cut by the shader. */
function grille(c: Ctx, w: Wall, u0: number, u1: number, y0: number, y1: number, d: number) { c.M.face(w, u0, u1, y0, y1, d, 1, y1 - y0); }
function rail(M: Mesh, w: Wall, u0: number, u1: number, y0: number, y1: number, d: number) {
  const X = (u: number, e: number, y: number): V3 => [w.ax + w.tx * u + w.nx * e, y, w.az + w.tz * u + w.nz * e], H = y1 - y0, uv = (l: number) => [[0, 0], [l, 0], [l, H], [0, H]];
  for (const [P, l] of [[[X(u0, d, y0), X(u1, d, y0), X(u1, d, y1), X(u0, d, y1)], u1 - u0], [[X(u0, 0, y0), X(u0, d, y0), X(u0, d, y1), X(u0, 0, y1)], d], [[X(u1, d, y0), X(u1, 0, y0), X(u1, 0, y1), X(u1, d, y1)], d]] as [V3[], number][]) { M.poly(P, uv(l)); M.poly([P[1], P[0], P[3], P[2]], uv(l)); }
}

function balcony(c: Ctx, w: Wall, u0: number, u1: number, x0: number, x1: number, y: number, y1: number, low: boolean, street: boolean) {
  const { M, b, s, lvl } = c, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin), kind = b.look === LOOK.MODERN ? 1 : b.look === LOOK.DINGBAT && s & 1 || b.look === LOOK.SPANISH && s & 1 ? 2 : 0;
  m(b.look === LOOK.MODERN ? S.METAL : S.TRIM); if (street || lvl) { M.box(w, x0 - .06, x0, y, y1, 0, .05, 9); M.box(w, x1, x1 + .06, y, y1, 0, .05, 17); M.box(w, x0 - .06, x1 + .06, y1, y1 + .07, 0, .07, 5); }
  if (low || y - .17 < c.high(w, u0, u1, 1.15) + HEAD) return; const d = street || w.front > 45 && lvl > 1 ? 1.15 : .14; m(d > 1 ? S.CAP : S.METAL, b.fin); if (d > 1) M.box(w, u0, u1, y - .17, y + .02, 0, d, NOBACK);
  const a = d > 1 ? u0 + .03 : x0 - .04, e = d > 1 ? u1 - .03 : x1 + .04;
  if (kind === 2 && d > 1) { m(S.CAP, b.fin); M.box(w, u0, u1, y + .02, y + 1.0, d - .1, d, 3); M.poly([[w.ax + w.tx * u1 + w.nx * (d - .1), y + .02, w.az + w.tz * u1 + w.nz * (d - .1)], [w.ax + w.tx * u0 + w.nx * (d - .1), y + .02, w.az + w.tz * u0 + w.nz * (d - .1)], [w.ax + w.tx * u0 + w.nx * (d - .1), y + 1, w.az + w.tz * u0 + w.nz * (d - .1)], [w.ax + w.tx * u1 + w.nx * (d - .1), y + 1, w.az + w.tz * u1 + w.nz * (d - .1)]]); M.box(w, u0, u0 + .1, y + .02, y + 1.0, 0, d - .1, 26); M.box(w, u1 - .1, u1, y + .02, y + 1.0, 0, d - .1, 26); return; }
  m(S.RAIL, kind); rail(M, w, a, e, y + .04, y + 1.02, d - .03); m(S.METAL); M.box(w, a, e, y + 1.02, y + 1.07, d - .06, d, 7);
}

function step(c: Ctx, w: Wall, u0: number, u1: number, y: number) { const { M, b, s } = c, g = Math.min(c.ground(w, u0, .2), c.ground(w, u1, .2)); M.mat(b.sty, s, S.CONCRETE, 0); if (g > -1e8 && y - g > .06) { M.box(w, u0, u1, g - .2, y, 0, .2, UP); if (y - g > .3) M.box(w, u0 - .1, u1 + .1, g - .2, y - Math.min(.18, (y - g) / 2), .2, REACH, UP); } }

function houseDoor(c: Ctx, w: Wall, p: Panel, u: number, y0: number) {
  const { M, b, s, lvl } = c, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin), L = b.look, g = c.ground(w, u), y = Math.max(y0 + .06, g > -1e8 ? g + (L === LOOK.CRAFTSMAN ? .32 : .06) : y0), hw = L === LOOK.MODERN ? .55 : .48, h = Math.min(2.08, w.y1 - y - .1); if (h < 1.7) return;
  m(S.DOOR, L === LOOK.MODERN ? 1 : 0); M.face(w, u - hw, u + hw, y, y + h, .035); m(L === LOOK.MODERN ? S.METAL : S.TRIM); const t = L === LOOK.MODERN ? .05 : .11;
  M.box(w, u - hw - t, u - hw, y, y + h, 0, .08, F.SIDES); M.box(w, u + hw, u + hw + t, y, y + h, 0, .08, F.SIDES); M.box(w, u - hw - t, u + hw + t, y + h, y + h + t, 0, .1, FTB); step(c, w, u - hw - .3, u + hw + .3, y);
  m(S.UNIT, 2); if (lvl) M.box(w, u + hw + t + .12, u + hw + t + .24, y + 1.7, y + 1.95, 0, .12, F.SIDES);
  // porch roof: carried on brackets or engaged piers because posts further out would block the player without being solid
  const room = w.y1 - Math.max(g, y0), yp = Math.max(g, y0) + Math.max(HEAD + .1, Math.min(2.55, room - .35)), wide = L === LOOK.CRAFTSMAN || L === LOOK.RANCH && s & 2 ? Math.min(w.L - .3, 4.6) : 1.9; if (yp + (L === LOOK.MODERN ? .14 : .42) > w.y1 + .1) return;       // low eaves: the roof itself shelters the door
  let a = Math.max(.1, u - wide / 2), e = Math.min(w.L - .1, a + wide); a = Math.max(.1, e - wide);
  if (yp < c.high(w, a, e, L === LOOK.CRAFTSMAN ? 1.7 : 1.05) + HEAD) return;
  if (L === LOOK.MODERN) { m(S.METAL); M.box(w, a, e, yp, yp + .14, 0, 1.0, NOBACK); return; }
  const D = L === LOOK.CRAFTSMAN ? 1.7 : 1.05, r = L === LOOK.SPANISH ? .32 : .28, P = (x: number, d: number, q: number): V3 => [w.ax + w.tx * x + w.nx * d, q, w.az + w.tz * x + w.nz * d], top = yp + .14 + r;
  if (L === LOOK.COTTAGE || L === LOOK.CRAFTSMAN && s & 4) { const k = (a + e) / 2, R = Math.min(.9, (e - a) * .24), t2 = yp + .14 + R; m(S.PITCH, b.roofing); M.poly([P(a, D, yp + .14), P(k, D, t2), P(k, 0, t2), P(a, 0, yp + .14)], [[0, 0], [0, R * 2], [D, R * 2], [D, 0]]); M.poly([P(k, D, t2), P(e, D, yp + .14), P(e, 0, yp + .14), P(k, 0, t2)], [[0, R * 2], [0, 0], [D, 0], [D, R * 2]]); m(S.GABLE, b.fin); M.poly([P(a, D, yp + .14), P(e, D, yp + .14), P(k, D, t2)], [[0, 0], [e - a, 0], [(e - a) / 2, R]]); }
  else { m(S.PITCH, b.roofing); M.poly([P(a, D, yp + .14), P(e, D, yp + .14), P(e, 0, top), P(a, 0, top)], [[0, 0], [e - a, 0], [e - a, D], [0, D]]); m(S.TRIM); M.poly([P(a, 0, yp + .14), P(a, D, yp + .14), P(a, 0, top)]); M.poly([P(e, D, yp + .14), P(e, 0, yp + .14), P(e, 0, top)]); }
  m(S.TRIM); M.box(w, a, e, yp, yp + .14, 0, D, 29);
  if (L === LOOK.CRAFTSMAN) { for (const x of [a, e - .42]) { m(S.WALL, FIN.STONE); M.box(w, x, x + .42, Math.min(g, y) - .3, Math.max(g, y0) + .9, 0, REACH, UP); m(S.TRIM); M.box(w, x + .09, x + .33, Math.max(g, y0) + .9, yp, 0, .24, F.SIDES); } }
  else { const yb = Math.min(yp - .06, Math.max(yp - .5, c.high(w, a, e, D) + HEAD)); for (const x of [a + .06, e - .16]) { m(L === LOOK.SPANISH ? S.WOOD : S.TRIM); M.box(w, x, x + .1, yp - .5, yp, 0, .1, F.SIDES); M.poly([P(x, .1, yb), P(x + .1, .1, yb), P(x + .1, D * .8, yp), P(x, D * .8, yp)]); M.poly([P(x, 0, yb), P(x, .1, yb), P(x, D * .8, yp), P(x, 0, yp)]); M.poly([P(x + .1, .1, yb), P(x + .1, 0, yb), P(x + .1, 0, yp), P(x + .1, D * .8, yp)]); } }
}

function entrance(c: Ctx, w: Wall, x0: number, x1: number, y0: number, y1: number) {
  const { M, b, s } = c, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin), g = c.ground(w, (x0 + x1) / 2), t = .14; m(b.look === LOOK.MODERN ? S.METAL : S.TRIM);
  M.box(w, x0 - t, x0, y0 - .05, y1, 0, .12, F.SIDES); M.box(w, x1, x1 + t, y0 - .05, y1, 0, .12, F.SIDES); M.box(w, x0 - t, x1 + t, y1, y1 + t, 0, .14, FTB); step(c, w, x0 - .3, x1 + .3, y0);
  const y = Math.max(y1 + t + .06, g + HEAD + .1); if (y + .2 < w.y1 && y > c.high(w, x0 - .5, x1 + .5, 1.25) + HEAD) { m(b.look === LOOK.SPANISH ? S.WOOD : b.look === LOOK.MODERN ? S.METAL : S.CAP, b.fin); M.box(w, x0 - .5, x1 + .5, y, y + .16, 0, 1.25, NOBACK); }
}

/** Atomic-age ornament on dingbat fronts. */
function starburst(c: Ctx, w: Wall, u: number, y: number) {
  const { M, b, s } = c; M.mat(b.sty, s, S.METAL, 1); const X = (p: number, q: number, d: number): V3 => [w.ax + w.tx * (u + p) + w.nx * d, y + q, w.az + w.tz * (u + p) + w.nz * d];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 6, l = i % 2 ? .42 : .72, x = Math.cos(a) * l, z = Math.sin(a) * l, e = .022, px = -Math.sin(a) * e, pz = Math.cos(a) * e; M.poly([X(-x - px, -z - pz, .07), X(x - px, z - pz, .07), X(x + px, z + pz, .07), X(-x + px, -z + pz, .07)]); }
}

/** Storefront: bulkheads, piers, mullions, awnings. Nothing is placed between 3.2 and 4.2 m above the pavement: that band is for signs. */
function shop(c: Ctx, w: Wall, p: Panel) {
  const { M, b, s, lvl } = c, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin), U = (i: number) => p.t0 + i * p.bw, y = p.o, top = y + Math.min(3.0, p.fh - .3), type = ih(s, 9, 2) % 6, office = b.sty === STY.OFFICE;
  for (let i = 0; i <= p.nb; i++) { m(S.CAP, b.look === LOOK.DECO || office ? FIN.PANEL : b.fin === FIN.BRICK ? FIN.BRICK : FIN.STUCCO); const e = i && i < p.nb ? .16 : .3; M.box(w, Math.max(p.t0, U(i) - e), Math.min(p.t1, U(i) + e), Math.max(w.y0, y - .6), top + .1, 0, .13, i === 0 || i === p.nb ? F.SIDES : F.SIDES); }
  for (let i = 0; i < p.nb; i++) {
    const a = U(i) + .16, e = U(i + 1) - .16, door = isDoor(s, i, p.nb), k = (a + e) / 2;
    if (door) { m(S.METAL); for (const x of [k - 1.0, k - .03, k + .94]) M.box(w, x, x + .06, y + .05, top - .55, 0, .09, F.SIDES); M.box(w, a, e, top - .6, top - .52, 0, .09, FTB); m(S.UNIT, 1); M.box(w, k + .1, k + .14, y + .85, y + 1.3, .02, .1, 25); }
    else { m(b.fin === FIN.BRICK ? S.CONCRETE : S.WALL, FIN.STONE); M.box(w, a, e, Math.max(w.y0, y - .5), y + .55, 0, .1, FT); m(S.METAL); const n = Math.max(1, Math.round((e - a) / 1.7)); for (let q = 1; q < n; q++) M.box(w, a + (e - a) * q / n - .03, a + (e - a) * q / n + .03, y + .55, top, 0, .07, F.SIDES); if (lvl) M.box(w, a, e, top - .56, top - .51, 0, .06, FT); }
    m(S.METAL); M.box(w, a, e, top, top + .1, 0, .1, FTB);
    if (type < 2 || type === 3 && i % 2 === (s & 1) || type === 4 && door) { // fabric awning, valance stays above head height
      const D = 1.05, yt = Math.min(y + 3.12, w.y1 - .05), yf = Math.max(yt - .5, y + HEAD + .22), X = (q: number, d: number, h: number): V3 => [w.ax + w.tx * q + w.nx * d, h, w.az + w.tz * q + w.nz * d], l = e - a + .16, A = a - .08, B = e + .08; if (yt - yf < .15 || yf - .2 < c.high(w, A, B, D) + HEAD - .02) continue; m(S.AWNING, type === 3 ? 1 : s & 64 ? 1 : 0);
      M.poly([X(A, D, yf), X(B, D, yf), X(B, 0, yt), X(A, 0, yt)], [[0, .3], [l, .3], [l, 1.4], [0, 1.4]]); M.poly([X(B, D, yf), X(A, D, yf), X(A, 0, yt), X(B, 0, yt)], [[0, .3], [l, .3], [l, 1.4], [0, 1.4]]); M.poly([X(A, D, yf - .2), X(B, D, yf - .2), X(B, D, yf), X(A, D, yf)], [[0, 0], [l, 0], [l, .2], [0, .2]]); M.poly([X(A, 0, yf), X(A, D, yf), X(A, 0, yt)]); M.poly([X(B, D, yf), X(B, 0, yf), X(B, 0, yt)]);
    }
  }
  if (type === 2 && w.y1 > y + 3.2 && y + 2.98 > c.high(w, p.t0, p.t1, 1.2) + HEAD) { m(S.METAL); M.box(w, p.t0, p.t1, y + 2.98, y + 3.14, 0, 1.2, NOBACK); }
  if (w.y1 > p.v1 + 1) { m(S.CAP, b.fin === FIN.BRICK ? FIN.PANEL : b.fin); M.box(w, p.t0, p.t1, p.v1 - .14, p.v1 + .1, 0, .14, FTB); }
}

function wallTop(c: Ctx, w: Wall) {
  const { M, b, s, lvl } = c, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin), street = w.front < 45, L = b.look, open = w.free < w.y1 - .5; if (!open || w.L < .5) return;
  if (w.flat && !w.bulk && !b.pitched) {
    const h = b.sty === STY.SHED ? .08 : b.sty === STY.HOUSE || b.sty === STY.APARTMENT ? (L === LOOK.MODERN ? .5 : .4) : L === LOOK.DECO || L === LOOK.BRICK ? .95 : b.sty === STY.GARAGE ? 1 : .7, y = w.y1 + h;
    if (b.sty === STY.SHED || !street && !lvl) return;
    if (L === LOOK.SPANISH) { const X = (u: number, d: number, q: number): V3 => [w.ax + w.tx * u + w.nx * d, q, w.az + w.tz * u + w.nz * d]; m(S.PITCH, ROOFING.TILE); M.poly([X(-.05, .3, y - .12), X(w.L + .05, .3, y - .12), X(w.L, -.3, y + .16), X(0, -.3, y + .16)], [[0, 0], [w.L, 0], [w.L, .8], [0, .8]]); m(S.WOOD); M.poly([X(0, 0, y - .16), X(w.L, 0, y - .16), X(w.L, .3, y - .12), X(0, .3, y - .12)].reverse()); return; }
    const clear = y - .62 > c.ground(w, w.L / 2) + 4.25 || b.sty !== STY.RETAIL && b.sty !== STY.OFFICE && b.sty !== STY.PIER;       // keep mouldings out of the sign band
    if (street && clear && (L === LOOK.BRICK || L === LOOK.PLAIN && s & 8 && b.sty !== STY.INDUSTRIAL)) { m(S.CONCRETE); M.box(w, -.02, w.L + .02, y - .1, y + .06, -.1, .3, NOBACK); M.box(w, 0, w.L, y - .26, y - .1, 0, .18, 5 | 24); M.box(w, 0, w.L, y - .62, y - .54, 0, .08, FTB); if (lvl > 1 && w.L < 24) for (let u = .3; u < w.L - .2; u += .62) M.box(w, u, u + .16, y - .42, y - .26, .0, .16, F.SIDES); return; }
    if (street && clear && L === LOOK.DECO) { m(S.CAP, FIN.STUCCO); const n = Math.max(2, Math.round(w.L / 4)); for (let i = 0; i <= n; i++) { const u = Math.min(w.L - .4, i * w.L / n - (i ? .2 : 0)); M.box(w, u, u + .4, Math.min(w.y1 - .1, w.y0 + 5.2), y + .3, -.2, .14, 27); } M.box(w, 0, w.L, y - .3, y - .22, 0, .07, FTB); M.box(w, 0, w.L, y - .48, y - .4, 0, .07, FTB); m(S.CONCRETE); M.box(w, 0, w.L, y, y + .06, -.25, .06, 7); return; }
    m(L === LOOK.MODERN || L === LOOK.GLASS || b.sty === STY.INDUSTRIAL ? S.METAL : S.TRIM); M.box(w, -.03, w.L + .03, y - .09, y + .04, -.27, .06, FTB);
  }
  if (lvl && w.ground && w.L > 5 && (b.sty === STY.HOUSE || b.sty === STY.APARTMENT || b.sty === STY.INDUSTRIAL) && (ih(s, Math.round(w.L * 10), 1) % 3)) { m(S.CAP, b.fin); M.box(w, w.L - .22, w.L - .13, w.y0 + .3, w.y1, .01, .1, F.SIDES); }
}

function roofs(c: Ctx) {
  const { M, b, s, lvl } = c, m = (surf: number, fin = 0) => M.mat(b.sty, s, surf, fin); let chimney = b.sty === STY.HOUSE && ih(s, 5, 5) % 5 < 2, solar = false;   // panels were guesses, and a guess on someone's roof looks like a fact
  for (const p of b.parts) if (p.roof) {
    const H = hull(p.roof), T = b.look === LOOK.SPANISH ? .1 : FASCIA; m(b.look === LOOK.SPANISH ? S.WOOD : S.TRIM);
    for (const q of H.slopes) { const n = q.p.length, [A, B] = q.p, dn = (v: V3): V3 => [v[0], v[1] - T, v[2]]; M.poly([dn(A), dn(B), B, A]); const u = q.p.map(dn); M.poly(n === 4 ? [u[1], u[0], u[3], u[2]] : [u[1], u[0], u[2]]); if (n === 4 && q.side) { if (rake(H, B, q.p[2])) M.poly([dn(B), dn(q.p[2]), q.p[2], B]); if (rake(H, A, q.p[3])) M.poly([dn(q.p[3]), dn(A), A, q.p[3]]); } }
    const [r0, r1] = H.ridge, l = Math.hypot(r1[0] - r0[0], r1[2] - r0[2]); if (l > .6 && lvl) { m(S.PITCH, b.roofing); const tx = (r1[0] - r0[0]) / l, tz = (r1[2] - r0[2]) / l, e = .13; for (const k of [1, -1]) { const P: V3[] = [[r0[0] - tz * e * k, r0[1] - .02, r0[2] + tx * e * k], [r1[0] - tz * e * k, r1[1] - .02, r1[2] + tx * e * k], [r1[0], r1[1] + .07, r1[2]], [r0[0], r0[1] + .07, r0[2]]]; M.poly(k > 0 ? P : [P[1], P[0], P[3], P[2]], [[0, 0], [.1, 0], [.1, .1], [0, .1]]); } }
    if (solar) for (const q of H.slopes) { if (q.p.length !== 4 || q.len < 5 || q.run < 2.6) continue; const [A, B, C, D] = q.p, nz = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]); const L = (u: number, v: number): V3 => { const x = [0, 1, 2].map(k => (A[k] + (B[k] - A[k]) * u) * (1 - v) + (D[k] + (C[k] - D[k]) * u) * v); return [x[0], x[1] + .1, x[2]]; }; if (Math.abs(nz) < 0 || (A[2] + B[2]) < (C[2] + D[2])) continue; solar = false; const n = Math.min(6, Math.floor((q.len - 1.8) / 1.05)), k = n * 1.05 / q.len / 2, rows = q.run > 4.6 ? 2 : 1; m(S.SOLAR); M.poly([L(.5 - k, .2), L(.5 + k, .2), L(.5 + k, .2 + rows * 1.7 / q.run), L(.5 - k, .2 + rows * 1.7 / q.run)], [[0, 0], [n, 0], [n, rows], [0, rows]]); break; }
    if (chimney && l > 2 && p.area > 45) { chimney = false; const t = s & 1 ? .2 : .8, sx = -(r1[2] - r0[2]) / l, sz = (r1[0] - r0[0]) / l, x = r0[0] + (r1[0] - r0[0]) * t + sx * .7, z = r0[2] + (r1[2] - r0[2]) * t + sz * .7; m(S.WALL, s & 2 ? FIN.BRICK : FIN.STUCCO); block(M, x, z, .42, .3, p.y1, p.y1 + p.rise + .75, sx, sz); m(S.CONCRETE); block(M, x, z, .5, .38, p.y1 + p.rise + .75, p.y1 + p.rise + .87, sx, sz); }
  }
  // roof plant on flat roofs, at least 2 m from any edge and clear of anything taller
  if (b.pitched || b.area < 70 || b.sty === STY.SHED || b.sty === STY.GARAGE) return;
  for (const p of b.parts) {
    if (p.area < 60) continue; const n = Math.min(lvl ? 9 : 5, b.sty === STY.HOUSE ? 2 : Math.ceil(p.area / 150)); let made = 0; const taller = b.parts.filter(q => q !== p && q.y1 > p.y1 + .1), near = (x: number, z: number, d: number) => { for (const g of p.rings) for (let i = 0; i < g.length; i++) { const [ax, az] = g[i], [bx, bz] = g[(i + 1) % g.length], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(x - ax - ex * t, z - az - ez * t) < d) return true; } return taller.some(q => x > q.box[0] - 1.6 && x < q.box[2] + 1.6 && z > q.box[1] - 1.6 && z < q.box[3] + 1.6 && [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([i, j]) => insidePart(q, x + i, z + j))); };
    const g = p.rings[0]; let gx = 1, gz = 0, m0 = 0; for (let i = 0; i < g.length; i++) { const q = g[(i + 1) % g.length], l = Math.hypot(q[0] - g[i][0], q[1] - g[i][1]); if (l > m0) { m0 = l; gx = (q[0] - g[i][0]) / l; gz = (q[1] - g[i][1]) / l; } }
    for (let i = 0; i < n * 5 && made < n; i++) { const x = p.box[0] + (p.box[2] - p.box[0]) * ih(s, i, 31) / 251, z = p.box[1] + (p.box[3] - p.box[1]) * ih(s, i + 40, 17) / 251, k = ih(s, i, 3); if (!insidePart(p, x, z) || near(x, z, 2.6)) continue; made++; const big = b.sty >= 2 && k % 3 === 0, a = big ? 1.5 : .55 + k % 5 * .1, d = big ? .95 : .5, h = big ? 1.5 : .9 + k % 3 * .15;
      m(S.CONCRETE); block(M, x, z, a + .1, d + .1, p.y1, p.y1 + .15, gx, gz); m(S.UNIT); block(M, x, z, a, d, p.y1 + .15, p.y1 + h, gx, gz); if (lvl && k % 2) { m(S.UNIT, 1); block(M, x + gx * (a + .8), z + gz * (a + .8), .12, .12, p.y1, p.y1 + .7, gx, gz); } }
  }
}
/** Only the ends of a gable roof have an open rake; hip corners meet the next slope. */
const rake = (H: ReturnType<typeof hull>, e: V3, r: V3) => { const dx = H.ridge[1][0] - H.ridge[0][0], dz = H.ridge[1][2] - H.ridge[0][2], l = Math.hypot(dx, dz) || 1; return Math.abs((e[0] - r[0]) * dx + (e[2] - r[2]) * dz) / l < .05; };
function block(M: Mesh, x: number, z: number, a: number, d: number, y0: number, y1: number, ux: number, uz: number) {
  const C = [[-a, -d], [a, -d], [a, d], [-a, d]].map(([p, q]) => [x + p * ux - q * uz, z + p * uz + q * ux]), H = y1 - y0; for (let i = 0; i < 4; i++) { const p = C[(i + 1) % 4], q = C[i], l = i % 2 ? d * 2 : a * 2; M.poly([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [[0, 0], [l, 0], [l, H], [0, H]]); }
  M.poly([[C[3][0], y1, C[3][1]], [C[2][0], y1, C[2][1]], [C[1][0], y1, C[1][1]], [C[0][0], y1, C[0][1]]], [[0, 0], [a * 2, 0], [a * 2, d * 2], [0, d * 2]]);
}
export { layout };
