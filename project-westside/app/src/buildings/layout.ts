/**
 * Facade layout shared by the base mesh, the near-only detail mesh and (through per-vertex data) the shader.
 *
 * MEASURED (lidar + footprints, straight from the tile): wall positions, wall and roof heights, roof shapes, steps, bulkheads.
 * INVENTED (deterministic from a per-building seed): storeys, bays, windows, doors, materials and colours, except where the seed
 * column carries a mapped storey count, facade material or colour. Nothing here should be read as a survey of a real facade.
 *
 * Every wall is cut into panels. A panel is one rectangle of wall with one window grid: `nb` bays of `bw` metres by storeys of
 * `fh` metres. The grid travels to the shader as vertex data (u, v, bw, fh, nb, kind), so nothing is computed twice.
 */
import { CLS, PART, Q, TILE, heightAt, type TileRaw } from '../world/format';

export const STY = { HOUSE: 0, APARTMENT: 1, RETAIL: 2, OFFICE: 3, CIVIC: 4, INDUSTRIAL: 5, GARAGE: 6, PIER: 7, SHED: 8 } as const;
/** What a panel's cells contain. The shader switches on the same numbers. */
export const KIND = { BLANK: 0, PUNCHED: 1, BALCONY: 2, SHOP: 3, RIBBON: 4, PARKING: 5, HOUSE: 6, CLERESTORY: 7, GARAGE: 8, CURTAIN: 9, FRONT: 10, LOBBY: 11 } as const;
/** Surface codes. 0-3 match the walls/roofs of the base mesh, the rest are used by facade parts. */
export const SURF = { WALL: 0, ROOF: 1, PITCH: 2, DARK: 3, CAP: 4, TRIM: 5, GLASS: 6, AWNING: 7, METAL: 8, WOOD: 9, CONCRETE: 10, DOOR: 11, RAIL: 12, UNIT: 13, GABLE: 14, SOLAR: 15 } as const;
export const FIN = { STUCCO: 0, LAP: 1, BRICK: 2, BOARD: 3, CORRUGATED: 4, PANEL: 5, STONE: 6, SHINGLE: 7 } as const;
export const ROOFING = { TILE: 0, DARK: 1, BROWN: 2, GREY: 3, METAL: 4, WHITE: 5, GRAVEL: 6 } as const;
export const LOOK = { SPANISH: 0, CRAFTSMAN: 1, RANCH: 2, MODERN: 3, COTTAGE: 4, DINGBAT: 5, WALKUP: 6, BRICK: 7, DECO: 8, GLASS: 9, PLAIN: 10 } as const;

export type P2 = [number, number];
export interface Roofed { quad: P2[]; r0: P2; r1: P2; y: number; rise: number; over?: number }
export interface Part { rings: P2[][]; y0: number; y1: number; rise: number; upper: boolean; roof?: Roofed; inset?: P2[]; box: [number, number, number, number]; area: number }
export interface Panel { t0: number; t1: number; v0: number; v1: number; o: number; kind: number; nb: number; bw: number; fh: number; fin: number }
export interface Wall { ax: number; az: number; bx: number; bz: number; tx: number; tz: number; nx: number; nz: number; L: number; y0: number; y1: number; flat: boolean; ground: boolean; bulk: boolean; front: number; free: number; panels: Panel[] }
export interface Bld { sty: number; seed: number; look: number; fin: number; roofing: number; fl: number; base: number; parts: Part[]; walls: Wall[]; strips: number[][]; lifted: number; pitched: boolean; area: number; top: number }
export interface Layout { blds: Bld[]; r: TileRaw }

export const ih = (a: number, b: number, c: number) => (a * 73 + b * 151 + c * 199 + (a * b + c) * 31 + 17) % 251;      // exact in 32-bit integers, mirrored in GLSL
const cache = new WeakMap<TileRaw, Layout>();

export const inside = (g: P2[], x: number, z: number) => { let c = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const a = g[i], b = g[j]; if (a[1] > z !== b[1] > z && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const insidePart = (p: Part, x: number, z: number) => x >= p.box[0] && x <= p.box[2] && z >= p.box[1] && z <= p.box[3] && inside(p.rings[0], x, z) && !p.rings.some((g, i) => i > 0 && inside(g, x, z));
/** Parameters 0..1 along a->b where the segment enters or leaves a polygon. */
function cuts(g: P2[], ax: number, az: number, bx: number, bz: number, out: number[]) { const dx = bx - ax, dz = bz - az; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const px = g[j][0], pz = g[j][1], ex = g[i][0] - px, ez = g[i][1] - pz, D = dx * ez - dz * ex; if (Math.abs(D) < 1e-9) continue; const t = ((px - ax) * ez - (pz - az) * ex) / D, s = ((px - ax) * dz - (pz - az) * dx) / D; if (t > 0 && t < 1 && s >= 0 && s <= 1) out.push(t); } }

/** Wall colours by finish; index = seed % 8. Kept in step with PAL in material.ts. */
const NEAR: Record<number, number[][]> = { [FIN.STUCCO]: [[.80, .77, .70], [.76, .68, .55], [.82, .81, .78], [.62, .52, .41], [.66, .65, .61], [.50, .53, .52], [.79, .69, .58], [.70, .55, .44]] };

function parse(r: TileRaw): Bld[] {
  const { bpart, bring, bpts } = r, by: Bld[] = [];
  const ringOf = (k: number) => { const s = bring[k * 2], c = bring[k * 2 + 1], o: P2[] = []; for (let i = 0; i < c; i++) o.push([bpts[(s + i) * 2] / 50, bpts[(s + i) * 2 + 1] / 50]); return o; };
  let cur = -1, B!: Bld;
  for (let p = 0; p < bpart.length; p += 9) {
    const fl = bpart[p + 7]; if (fl & (PART.HERO | PART.REMOVED)) continue;
    if (bpart[p + 8] !== cur || !(fl & PART.UPPER)) { cur = bpart[p + 8]; B = { sty: bpart[p + 5], seed: bpart[p + 6], look: 0, fin: 0, roofing: 0, fl, base: bpart[p + 2] / 100 + (fl & PART.ON_PIER ? 0 : .6), parts: [], walls: [], strips: [], lifted: 0, pitched: false, area: 0, top: 0 }; by.push(B); }
    const rn = bpart[p + 1], rings: P2[][] = [], ridge = fl & PART.RIDGE; for (let i = 0; i < rn - (ridge ? 1 : 0); i++) rings.push(ringOf(bpart[p] + i));
    const box: Part['box'] = [1e9, 1e9, -1e9, -1e9]; let area = 0; rings[0].forEach(([x, z], i, g) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); const n = g[(i + 1) % g.length]; area += (x * n[1] - n[0] * z) / 2; });
    const P: Part = { rings, y0: bpart[p + 2] / 100, y1: bpart[p + 3] / 100, rise: bpart[p + 4] / 100, upper: !!(fl & PART.UPPER), box, area: Math.abs(area) };
    if (ridge) {
      const g = ringOf(bpart[p] + rn - 1); let m = -1, r0 = g[0], r1 = g[0], a = 0; for (let i = 0; i < g.length; i++) { const n = g[(i + 1) % g.length]; a += (g[i][0] * n[1] - n[0] * g[i][1]) / 2; for (let j = i + 1; j < g.length; j++) { const d = Math.hypot(g[i][0] - g[j][0], g[i][1] - g[j][1]); if (d > m) { m = d; r0 = g[i]; r1 = g[j]; } } }
      if (rings[0].length === 4 && rings.length === 1 && Math.abs(a) < .12 * m + .02) { // ridge line: pair ring corners so the line sits on the axis
        const mid = (c: P2): P2 => { const q = g.filter(k => Math.hypot(k[0] - c[0], k[1] - c[1]) < .1); return [q.reduce((s, k) => s + k[0], 0) / q.length, q.reduce((s, k) => s + k[1], 0) / q.length]; };
        P.roof = { quad: rings[0], r0: mid(r0), r1: mid(r1), y: P.y1, rise: P.rise };
      } else P.inset = g;
      B.pitched = true;
    }
    B.parts.push(P); if (!P.upper) B.area = P.area; B.top = Math.max(B.top, P.y1 + P.rise);
  }
  return by;
}

export const HEADROOM = 2.32, FASCIA = .1;
/**
 * Roof rectangles bridge small notches in the footprint. Where such a roof hangs lower than head height outside the walls, the
 * overhang is pulled in; if the rectangle itself juts out, the eave is lifted (at most 0.6 m, ridge kept) or, failing that, the
 * part is dropped and the flat eave-level roof below it shows. The player collides with footprints only, so nothing may hang there.
 */
function settle(b: Bld, r: TileRaw) {
  const g = b.parts[0].rings; b.parts = b.parts.filter(p => {
    if (!p.roof) return true; const q = p.roof.quad, dist = (x: number, z: number) => { if (inside(g[0], x, z)) return 0; let m = 9; for (let a = 0; a < g[0].length; a++) { const [ax, az] = g[0][a], [bx, bz] = g[0][(a + 1) % g[0].length], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); m = Math.min(m, Math.hypot(x - ax - ex * t, z - az - ez * t)); } return m; };
    let out = 0, gm = -1e9, all = -1e9; for (let i = 0; i < 4; i++) for (let k = 0; k < 8; k++) { const n = q[(i + 1) % 4], x = q[i][0] + (n[0] - q[i][0]) * k / 8, z = q[i][1] + (n[1] - q[i][1]) * k / 8, m = dist(x, z), h = heightAt(r.height, x, z); out = Math.max(out, m); all = Math.max(all, h); if (m > .12) gm = Math.max(gm, h); }
    const under = HEADROOM + FASCIA + .03, y = p.roof.y; if (y - .34 >= all + under) return true;            // clear with the full overhang
    p.roof.over = Math.max(.02, .23 - out); if (out <= .2) return true;                                      // close to the wall line: only the overhang shrinks
    p.roof.over = .04; const lift = gm + under + .05 - y; if (lift <= 0) return true; if (lift > .6) return false; p.roof.y = p.y1 = y + lift; p.roof.rise = p.rise = Math.max(.25, p.rise - lift); b.lifted++; return true;
  });
}

function looks(b: Bld) {
  const s = b.seed & 255, h = ih(s, 3, 7), H = b.parts[0].y1 - b.base; let L: number;
  if (b.sty === STY.HOUSE) L = b.pitched ? (h % 10 < 3 ? LOOK.SPANISH : h % 10 < 5 ? LOOK.CRAFTSMAN : h % 10 < 8 ? LOOK.RANCH : LOOK.COTTAGE) : h % 3 ? LOOK.MODERN : LOOK.SPANISH;
  else if (b.sty === STY.APARTMENT) L = b.pitched ? (h % 3 ? LOOK.WALKUP : LOOK.SPANISH) : H > 14 ? (h % 3 ? LOOK.MODERN : LOOK.BRICK) : [LOOK.DINGBAT, LOOK.DINGBAT, LOOK.DINGBAT, LOOK.WALKUP, LOOK.WALKUP, LOOK.MODERN, LOOK.MODERN, LOOK.SPANISH, LOOK.BRICK][h % 9];
  else if (b.sty === STY.RETAIL || b.sty === STY.PIER) L = [LOOK.PLAIN, LOOK.PLAIN, LOOK.BRICK, LOOK.DECO, LOOK.DECO, LOOK.MODERN, LOOK.SPANISH][h % 7];
  else if (b.sty === STY.OFFICE) L = [LOOK.GLASS, LOOK.GLASS, LOOK.PLAIN, LOOK.MODERN, LOOK.MODERN, LOOK.BRICK][h % 6];
  else if (b.sty === STY.CIVIC) L = [LOOK.PLAIN, LOOK.SPANISH, LOOK.BRICK, LOOK.MODERN][h % 4]; else L = LOOK.PLAIN;
  b.look = L;
  b.fin = L === LOOK.BRICK ? FIN.BRICK : L === LOOK.CRAFTSMAN ? (s & 1 ? FIN.LAP : FIN.SHINGLE) : L === LOOK.COTTAGE ? FIN.LAP : L === LOOK.RANCH ? (s % 5 === 0 ? FIN.BOARD : FIN.STUCCO) : L === LOOK.GLASS ? FIN.PANEL : b.sty === STY.INDUSTRIAL ? (s % 5 < 2 ? FIN.CORRUGATED : s % 5 < 4 ? FIN.PANEL : FIN.BRICK) : b.sty === STY.GARAGE ? FIN.PANEL : b.sty === STY.PIER ? (s & 1 ? FIN.LAP : FIN.BOARD) : FIN.STUCCO;
  const mat = b.seed >> 14 & 15; if (mat) b.fin = [0, FIN.BRICK, FIN.PANEL, FIN.BOARD, FIN.CORRUGATED, FIN.PANEL, FIN.STONE, FIN.STUCCO][mat] ?? b.fin;                       // mapped facade_material
  if (b.seed >> 27 & 1) { const c = [24, 21, 18].map(k => (b.seed >> k & 7) / 7), n = NEAR[0]; let m = 9, q = 0; n.forEach((p, i) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]); if (d < m) { m = d; q = i; } }); b.fin = FIN.STUCCO; b.seed = b.seed & ~255 | (s & 248) + q; } // nearest palette entry to the mapped facade_color
  b.roofing = b.pitched ? (L === LOOK.SPANISH ? ROOFING.TILE : [ROOFING.DARK, ROOFING.BROWN, ROOFING.GREY, ROOFING.DARK, ROOFING.BROWN][h % 5]) : [ROOFING.WHITE, ROOFING.GRAVEL, ROOFING.GREY, ROOFING.WHITE][h % 4];
}

/** Distance from a point to a convex quad, 0 inside. Walls just beyond a roof rectangle stop below its sloping overhang. */
function outside(g: P2[], x: number, z: number) { if (inside(g, x, z)) return 0; let m = 9; for (let i = 0; i < g.length; i++) { const [ax, az] = g[i], [bx, bz] = g[(i + 1) % g.length], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); m = Math.min(m, Math.hypot(x - ax - ex * t, z - az - ez * t)); } return m; }

/** Splits walls at roof steps so each piece runs from the lower roof (or the ground) to the roof directly above it. */
function walls(b: Bld) {
  const base = b.parts[0], up = b.parts.slice(1), E = .5;
  const add = (ax: number, az: number, bx: number, bz: number, t0: number, t1: number, y0: number, y1: number, flat: boolean, ground: boolean, bulk: boolean) => {
    const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1, L = Math.hypot(x1 - x0, z1 - z0); if (L < .02 || y1 - y0 < .04) return;
    const tx = (x1 - x0) / L, tz = (z1 - z0) / L; b.walls.push({ ax: x0, az: z0, bx: x1, bz: z1, tx, tz, nx: -tz, nz: tx, L, y0, y1, flat, ground, bulk, front: 99, free: -1e9, panels: [] });
  };
  const runs = (l: number, ts: number[], at: (t: number) => string) => { ts.push(0, 1); ts.sort((p, q) => p - q); const o: [number, number, string][] = []; for (let i = 0; i + 1 < ts.length; i++) { if ((ts[i + 1] - ts[i]) * l < .02) continue; const k = at((ts[i] + ts[i + 1]) / 2), p = o[o.length - 1]; if (p && (p[2] === k || (ts[i + 1] - ts[i]) * l < .35)) p[1] = ts[i + 1]; else if (p && (p[1] - p[0]) * l < .35) { p[1] = ts[i + 1]; p[2] = k; } else o.push([p ? p[1] : 0, ts[i + 1], k]); } if (o.length) o[o.length - 1][1] = 1; return o; };
  for (const g of base.rings) for (let i = 0; i < g.length; i++) {
    const [ax, az] = g[i], [bx, bz] = g[(i + 1) % g.length], l = Math.hypot(bx - ax, bz - az); if (l < .02) continue; const ix = (bz - az) / l * E, iz = -(bx - ax) / l * E, ts: number[] = [];
    for (const p of up) cuts(p.rings[0], ax + ix, az + iz, bx + ix, bz + iz, ts);
    for (const [t0, t1, k] of runs(l, ts, t => { const x = ax + (bx - ax) * t + ix, z = az + (bz - az) * t + iz; let y = base.y1, f = base.inset ? 0 : 1; for (const p of up) if (p.y1 > y + .02 && insidePart(p, x, z)) { y = p.y1; f = p.rise ? 2 : 1; if (p.roof) { const d = outside(p.rings[0], x - ix, z - iz); if (d > .02) y -= Math.min(.48, .1 + 1.2 * d); } } return `${y.toFixed(2)}|${f}`; })) { const [y, f] = k.split('|').map(Number); add(ax, az, bx, bz, t0, t1, base.y0, y, f === 1, true, false); if (up.length && y > base.y1 + .04) b.strips.push([ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1, y, ix * 1.7, iz * 1.7]); }
  }
  for (const p of up) for (const g of p.rings) for (let i = 0; i < g.length; i++) {
    const [ax, az] = g[i], [bx, bz] = g[(i + 1) % g.length], l = Math.hypot(bx - ax, bz - az); if (l < .02) continue; const ox = -(bz - az) / l * E, oz = (bx - ax) / l * E, ts: number[] = [];
    for (const q of b.parts) if (q !== p) for (const h of q.rings) cuts(h, ax + ox, az + oz, bx + ox, bz + oz, ts);
    const bulk = !p.rise && p.area < 70 && p.y1 - base.y1 < 9 && p.area < b.area * .2;
    for (const [t0, t1, k] of runs(l, ts, t => { const x = ax + (bx - ax) * t + ox, z = az + (bz - az) * t + oz; if (!insidePart(base, x, z)) return 'x'; let y = base.y1; for (const q of up) if (q !== p && q.y1 > y && insidePart(q, x, z)) y = q.y1; return String(y); })) if (k !== 'x' && +k < p.y1 - .05) add(ax, az, bx, bz, t0, t1, +k - .05, p.y1, !p.rise, false, bulk);
  }
}

/** Rows of storeys for a height, honouring a mapped storey count when it is plausible. */
const storeys = (H: number, fh: number, mapped = 0) => mapped && H / mapped > 2.3 && H / mapped < 6 ? mapped : Math.max(1, Math.floor(H / fh + .28));

function panels(b: Bld, w: Wall, r: TileRaw, main: Wall | undefined) {
  const S = b.seed & 255, H = w.y1 - b.base, mapped = b.seed >> 8 & 63, K = KIND, fin = b.fin, L = w.L;
  const put = (t0: number, t1: number, y0: number, y1: number, kind: number, bay: number, fh: number, o = y0, f = fin) => { if (y1 - y0 < .03 || t1 - t0 < .02) return; const nb = Math.min(250, Math.max(1, Math.round((t1 - t0) / bay))), n = Math.max(1, Math.round((y1 - o) / fh)); w.panels.push({ t0, t1, v0: y0, v1: y1, o, kind, nb, bw: (t1 - t0) / nb, fh: (y1 - o) / n, fin: f }); };
  if (w.bulk || L < 1.5 || w.y1 - w.y0 < 1.9 || b.sty === STY.SHED && w !== main) { put(0, L, w.y0, w.y1, K.BLANK, 4, 4); return; }
  const near = (t: number) => heightAt(r.height, w.ax + w.tx * t + w.nx * .5, w.az + w.tz * t + w.nz * .5);
  let g = b.base; if (w.ground && !(b.fl & PART.ON_PIER)) { let lo = 1e9; for (let i = 0; i <= 4; i++) lo = Math.min(lo, near(L * i / 4)); g = Math.max(b.base - .4, Math.min(lo + .1, w.y1 - 2.4)); }
  // neighbours: storeys below their roof line are blank party wall
  let y0 = w.y0, o = w.ground ? g : w.y0 + .05; const back = w.front > 45;
  if (w.free > y0 + .5) { const y = Math.min(w.y1, w.free + .2); put(0, L, y0, y, K.BLANK, 4, 4); if (w.y1 - y < 2.2) { if (w.y1 > y) put(0, L, y, w.y1, K.BLANK, 4, 4); return; } y0 = o = y; }
  const street = w.ground && w.front < 45 && y0 < w.y0 + .5, h = w.y1 - o;
  if (b.sty === STY.HOUSE) {
    const n = storeys(h, 2.85, w.ground ? mapped : 0), fh = h / n;
    if (w === main && y0 === w.y0) { const gd = L > 11 && S % 3 === 0 ? 5.2 : 0, left = S & 4; if (gd) { const a = left ? 0 : L - gd; put(a, a + gd, y0, o + fh, K.GARAGE, gd, fh, o); if (n > 1) put(a, a + gd, o + fh, w.y1, K.HOUSE, 2.8, fh); put(left ? gd : 0, left ? L : L - gd, y0, o + fh, K.FRONT, 3, fh, o); if (n > 1) put(left ? gd : 0, left ? L : L - gd, o + fh, w.y1, K.HOUSE, 3, fh); return; } put(0, L, y0, o + fh, K.FRONT, 3, fh, o); if (n > 1) put(0, L, o + fh, w.y1, K.HOUSE, 3, fh, o + fh, b.look === LOOK.MODERN && S & 2 ? FIN.BOARD : fin); }
    else put(0, L, y0, w.y1, K.HOUSE, street ? 3 : 3.6, fh, o);
  } else if (b.sty === STY.APARTMENT) {
    const n = storeys(h, 2.95, w.ground ? mapped : 0), fh = h / n, acc = b.look === LOOK.MODERN ? (S & 2 ? FIN.BOARD : FIN.PANEL) : fin;
    if (street && y0 === w.y0 && n > 1) {
      const y = o + fh; if (b.look === LOOK.DINGBAT && w === main) put(0, L, y0, y, K.PARKING, 2.9, fh, o); else put(0, L, y0, y, w === main ? K.LOBBY : K.PUNCHED, 3.3, fh, o);
      if (b.look === LOOK.MODERN && L > 9) { const m = L * (.3 + (S % 5) * .1); put(0, m, y, w.y1, S & 1 ? K.BALCONY : K.PUNCHED, 3.3, fh); put(m, L, y, w.y1, S & 1 ? K.PUNCHED : K.BALCONY, 3.3, fh, y, acc); } else put(0, L, y, w.y1, S % 3 && b.look !== LOOK.BRICK ? K.BALCONY : K.PUNCHED, 3.4, fh);
    } else put(0, L, y0, w.y1, back || S & 1 ? K.PUNCHED : K.BALCONY, 3.5, fh, o);
  } else if (b.sty === STY.RETAIL || b.sty === STY.PIER || b.sty === STY.OFFICE) {
    const off = b.sty === STY.OFFICE, uk = !off ? K.PUNCHED : b.look === LOOK.GLASS ? K.CURTAIN : b.look === LOOK.MODERN ? K.RIBBON : K.PUNCHED, ub = !off ? 3 : uk === K.CURTAIN ? 1.6 : uk === K.RIBBON ? 3 : 2.6;
    if (y0 !== w.y0 || !w.ground) { put(0, L, y0, w.y1, uk, ub, h / storeys(h, off ? 3.8 : 3.6), o); return; }
    const yg = h > 7 ? o + (off ? 4.6 : 4.5) : w.y1;
    if (street) { // long frontages step with the pavement, at bay lines
      const rise = Math.abs(near(L) - near(0)), n = Math.min(12, Math.max(1, Math.ceil(rise / .6))); for (let i = 0; i < n; i++) { const a = L * i / n, c = L * (i + 1) / n, gy = Math.min(yg - 3.2, Math.max(o, Math.min(near(a), near(c)) + .1)); put(a, c, y0, yg, h < 2.9 ? K.BLANK : K.SHOP, off ? 4.6 : 3.9, 99, gy); }
    } else put(0, L, y0, yg, off ? uk : h > 3 && S & 1 && w.front > 45 ? K.CLERESTORY : K.BLANK, off ? ub : 4, 99, o);
    if (w.y1 > yg) put(0, L, yg, w.y1, uk, ub, (w.y1 - yg) / storeys(w.y1 - yg, off ? 3.8 : 3.6, mapped ? mapped - 1 : 0));
  } else if (b.sty === STY.CIVIC) put(0, L, y0, w.y1, K.PUNCHED, 3.2, h / storeys(h, 4, w.ground ? mapped : 0), o);
  else if (b.sty === STY.INDUSTRIAL) { if (street && L > 7 && h > 3.4) { const d = Math.min(5.4, L * .4), a = S & 1 ? .8 : L - d - .8, y = o + Math.min(h, 4.6); put(a, a + d, y0, y, K.GARAGE, d, 99, o); if (w.y1 > y) put(a, a + d, y, w.y1, K.BLANK, d, 99); put(0, a, y0, w.y1, K.CLERESTORY, 4.4, h, o); put(a + d, L, y0, w.y1, K.CLERESTORY, 4.4, h, o); } else put(0, L, y0, w.y1, K.CLERESTORY, 4.4, h, o); }
  else if (b.sty === STY.GARAGE) put(0, L, y0, w.y1, h < 2.4 ? K.BLANK : K.PARKING, 5.4, h / storeys(h, 3.1, w.ground ? mapped : 0), o);
  else if (b.sty === STY.SHED) { if (L > 2.7 && h > 2) { const d = L > 5.4 ? 4.9 : Math.min(2.7, L), a = (L - d) / 2; if (a > .02) { put(0, a, y0, w.y1, K.BLANK, 4, 99, o); put(a + d, L, y0, w.y1, K.BLANK, 4, 99, o); } put(a, a + d, y0, w.y1, K.GARAGE, d, 99, o); } else put(0, L, y0, w.y1, K.BLANK, 4, 99, o); }
  else put(0, L, y0, w.y1, K.BLANK, 4, 99, o);
}

export function layout(r: TileRaw): Layout {
  const hit = cache.get(r); if (hit) return hit;
  const blds = parse(r), own = new Int16Array(TILE * TILE).fill(-1), n = TILE / 4, road = new Uint8Array(n * n);
  blds.forEach((b, k) => { const g = b.parts[0].rings, bx = b.parts[0].box; for (let z = Math.max(0, Math.floor(bx[1])); z < Math.min(TILE, bx[3]); z++) { const xs: number[] = []; for (const q of g) for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z + .5 !== q[j][1] > z + .5) xs.push((q[j][0] - q[i][0]) * (z + .5 - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]); xs.sort((p, q) => p - q); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i] - .5)); x < Math.min(TILE, xs[i + 1] - .5); x++) own[z * TILE + x] = k; } });
  for (let t = 0; t < r.gidx.length; t += 3) { const c = r.gcls[r.gidx[t]], k = c === CLS.ROAD ? 4 : c === CLS.PLAZA ? 2 : c === CLS.ALLEY ? 1 : 0; if (!k) continue; let x = 0, z = 0; for (let i = 0; i < 3; i++) { x += r.gpos[r.gidx[t + i] * 2]; z += r.gpos[r.gidx[t + i] * 2 + 1]; } road[Math.min(n - 1, z / 3 / Q / 4 | 0) * n + Math.min(n - 1, x / 3 / Q / 4 | 0)] |= k; }
  blds.forEach((b, k) => {
    looks(b); if (b.fl & PART.OPEN) return; settle(b, r); walls(b); const shop = b.sty === STY.RETAIL || b.sty === STY.PIER || b.sty === STY.OFFICE, want = b.sty === STY.SHED ? 5 : shop ? 6 : 4;
    for (const w of b.walls) {
      let y = 0, c = 0; const m = Math.max(1, Math.min(8, Math.round(w.L / 3))); for (let i = 0; i < m; i++) { const t = (i + .5) / m * w.L, x = Math.floor(w.ax + w.tx * t + w.nx * .8), z = Math.floor(w.az + w.tz * t + w.nz * .8); if (x < 0 || z < 0 || x >= TILE || z >= TILE) continue; const o = own[z * TILE + x]; if (o >= 0 && o !== k) { c++; y = y ? Math.min(y, blds[o].parts[0].y1) : blds[o].parts[0].y1; } } if (c > m * .6) w.free = y;
      if (!w.ground || w.L < 1.8 || c > m * .6) continue;
      const mx = (w.ax + w.bx) / 2, mz = (w.az + w.bz) / 2; for (let d = 1.5; d < 46; d += 2) { const x = mx + w.nx * d, z = mz + w.nz * d; if (x < 0 || z < 0 || x >= TILE || z >= TILE) { w.front = Math.max(30, d); break; } const o = own[(z | 0) * TILE + (x | 0)]; if (o >= 0 && (o !== k || d > 3)) break; if (road[(z / 4 | 0) * n + (x / 4 | 0)] & want) { w.front = d; break; } }
    }
    let main: Wall | undefined, best = 1e9; for (const w of b.walls) { if (!w.ground || w.L < 2.4 || w.front > 45) continue; const s = w.front - Math.min(w.L, 14) * .8; if (s < best) { best = s; main = w; } }
    if (!main) for (const w of b.walls) if (w.ground && w.free < -1e8 && (!main || w.L > main.L)) main = w;
    for (const w of b.walls) panels(b, w, r, main);
  });
  const out = { blds, r }; cache.set(r, out); return out;
}

/** Opening of one cell in metres from the cell's lower left corner, or null for a solid cell. Mirrored by `cell()` in material.ts. */
export function opening(kind: number, S: number, c: number, row: number, nb: number, bw: number, fh: number): [number, number, number, number] | null {
  const h = ih(S, c, row), hc = ih(S, c, 0), K = KIND, mid = (w: number, y0: number, y1: number): [number, number, number, number] => [(bw - w) / 2, y0, (bw + w) / 2, Math.min(y1, fh - .3)];
  switch (kind) {
    case K.PUNCHED: return h % 9 === 0 ? null : mid(Math.min(1.5, bw * .52), Math.min(.9, fh * .3), 2.3);
    case K.BALCONY: return (c + S) % 2 === 0 ? mid(Math.min(2.5, bw * .74), .1, 2.25) : mid(Math.min(1.5, bw * .5), .9, 2.25);
    case K.SHOP: return [.16, isDoor(S, c, nb) ? .06 : .55, bw - .16, Math.min(3.0, fh - .3)];
    case K.RIBBON: return [0, .95, bw, fh - .55];
    case K.PARKING: return [.22, row === 0 ? .1 : 1.1, bw - .22, Math.min(row === 0 ? 2.35 : 2.6, fh - .3)];
    case K.HOUSE: return (hc + row) % 7 === 0 ? null : mid(Math.min([.9, 1.5, 1.9, 1.2][hc % 4], bw * .72), hc % 5 === 0 ? 1.35 : .85, 2.15);
    case K.CLERESTORY: return h % 3 === 0 ? null : mid(bw * .66, fh * .62, Math.min(fh * .84, fh - .3));
    case K.GARAGE: return [Math.min(.25, bw * .06), .04, bw - Math.min(.25, bw * .06), fh > 4 ? 3.6 : Math.min(2.2, fh - .15)];
    case K.CURTAIN: return [.05, .06, bw - .05, fh - .06];
    case K.FRONT: return c === nb >> 1 ? null : mid(Math.min(S & 8 ? 2.2 : 1.7, bw * .76), .75, 2.15);
    case K.LOBBY: return c === nb >> 1 ? mid(Math.min(2.4, bw * .8), .05, 2.4) : mid(Math.min(1.5, bw * .52), .9, 2.3);
  }
  return null;
}
export const isDoor = (S: number, c: number, nb: number) => nb < 3 ? c === (S & 1) % nb : (c + S) % 3 === 1;
