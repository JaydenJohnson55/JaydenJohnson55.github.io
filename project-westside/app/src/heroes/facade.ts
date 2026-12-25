/** Window grids, balconies, shopfronts, parapets and roofs for hero buildings. Floor lines are shared by the whole building. */
import { B, ring, rnd, type Run } from './geo';
import type { HeroData } from './data';

export interface Facade {
  /** Storey height, and height of the ground storey. */
  fh: number; G: number; bay: number; /** Glazed share of a bay. */ ww: number; sill: number; head: number;
  /** One letter per bay, repeated: W window, B balcony, . blank. */ pat?: string;
  wall: number; band?: number; pier?: number; trim?: number; glass?: number; ground?: 'same' | 'shop' | 'solid' | 'arch' | 'dark'; gwall?: number; gbay?: number;
  rec?: number; bal?: number; rail?: 'glass' | 'bar' | 'solid'; railHex?: number; mull?: number; trans?: boolean; gl?: number;
  pierOut?: number; fin?: { h: number; o: number; hex: number }; cornice?: { h: number; o: number; hex: number }; par?: number; margin?: number; lit?: number; warm?: number; curtains?: number; awn?: number; blank?: boolean;
}
export interface Spec { style: (r: Run, b: B) => Facade | null; roof?: number; tile?: number; paving?: number; more?: (b: B) => void }
export const GLASS = 0x2b3b44, DARK = 0x15181b, WARM = 0xffcf8a;

export function build(d: HeroData, s: Spec): B {
  const b = new B(d); b.runs.forEach((r, i) => { const f = s.style(r, b); if (f) facade(b, r, f, i); });
  for (const [kind, q, rs] of d.roofs) { const y = (p: number[]) => q[0] * p[0] + q[1] * p[1] + q[2], sl = Math.hypot(q[0], q[1]); b.cap(rs.map(ring), y, kind ? s.paving ?? 0xa49c8f : sl > .12 ? s.tile ?? s.roof ?? 0x8d8a83 : s.roof ?? 0x8d8a83); }
  s.more?.(b); return b;
}
export function facade(b: B, r: Run, f: Facade, seed = 0) {
  const top = (u: number) => b.yTop(r, u), bot = (u: number) => b.yBot(r, u), tmin = Math.min(...r.top), bmax = Math.max(...r.bot), flat = Math.max(...r.top) - tmin < .06, L = r.L, g = b.g, glass = f.glass ?? GLASS, trim = f.trim ?? 0xe9e6dd, gl = f.gl ?? 1, rec = f.rec ?? .25;
  const par = flat ? f.par ?? .8 : 0, high = tmin - bmax, base = r.kind ? bmax : r.gy;
  if (par) { b.strip(r, 0, L, tmin, tmin + par, 0, f.wall); b.shelf(r, 0, L, tmin + par, -.28, 0, trim); b.strip(r, 0, L, tmin, tmin + par, -.28, f.wall, 0, .92, true); }
  if (f.cornice && flat && high > 2.4) b.rib(r, 0, L, Math.max(tmin + par - f.cornice.h, base + 2.6), tmin + par, 0, f.cornice.o, f.cornice.hex);
  if (high < 2.2 || L < 1.5 || f.blank) { b.strip(r, 0, L, bot, top, 0, f.wall); return; }
  const floors: number[] = []; for (let y = g; y > base - f.fh; y -= f.fh) floors.unshift(y); for (let y = g + f.G; y < tmin; y += f.fh) floors.push(y);
  const gi = r.kind ? -1 : floors.findIndex(y => y > base - 1), rows: { y0: number; y1: number; k: number; ground: boolean }[] = [];
  floors.forEach((y, k) => {
    const h = (floors[k + 1] ?? y + f.fh) - y, ground = k === gi; if (k < gi) return;
    if (ground && f.ground && f.ground !== 'same') { if (f.ground === 'solid') return; const y0 = Math.max(y, base) + (f.ground === 'dark' ? .05 : .3), y1 = Math.min(y + h - (f.ground === 'arch' ? .5 : .95), tmin - .3); if (y1 - y0 > 1.4) rows.push({ y0, y1, k, ground: true }); return; }
    const y0 = Math.max(y + f.sill, base + (r.kind ? .2 : .35)), y1 = Math.min(y + h - f.head, tmin - .3); if (y1 - y0 > Math.min(1.1, (h - f.sill - f.head) * .75)) rows.push({ y0, y1, k, ground: false });
  });
  if (!rows.length) { b.strip(r, 0, L, bot, top, 0, f.wall); return; }
  const wide = Math.max(rec, f.pat?.includes('B') ? f.bal ?? 1.3 : 0), mg = Math.min(f.margin ?? .5, L * .12);
  const layout = (bay: number, ww: number, pat: string) => { const n = Math.max(1, Math.round((L - 2 * mg) / bay)), w = (L - 2 * mg) / n, o: { a: number; b: number; t: string }[] = []; for (let i = 0; i < n; i++) { const t = pat[i % pat.length]; if (t === '.') continue; const q = t === 'B' ? Math.max(ww, .86) : ww; o.push({ a: mg + w * (i + .5 - q / 2), b: mg + w * (i + .5 + q / 2), t }); } return o; }, lay = (bay: number, ww: number, pat: string) => { const o = layout(bay, ww, pat); return o.length ? o : layout(bay, ww, 'W'); };
  const win = lay(f.bay, f.ww, f.pat ?? 'W'), shop = lay(f.gbay ?? 4.6, .9, 'W');
  const pierHex = f.pier ?? f.wall, bandHex = f.band ?? f.wall, po = f.pierOut ?? 0;
  let cur: number | ((u: number) => number) = bot;
  rows.forEach((w, i) => { const hex = i === 0 && (w.ground || !r.kind) ? f.gwall ?? f.wall : rows[i - 1]?.ground ? f.wall : bandHex; b.strip(r, 0, L, cur, w.y0, 0, hex); b.shelf(r, 0, L, w.y0, -wide, 0, trim); b.shelf(r, 0, L, w.y1, -wide, 0, trim, false); cur = w.y1; });
  b.strip(r, 0, L, cur, top, 0, f.wall);
  const piers = (o: { a: number; b: number }[], y0: number, y1: number, hex: number, out: number, deep: number) => { let u = 0; const p = out || (hex !== bandHex ? .02 : 0); for (const w of [...o, { a: L, b: L }]) { if (w.a - u > .02) { b.strip(r, u, w.a, y0, y1, p, hex); if (u > 0) b.end(r, u, y0, y1, -deep, p, hex, -1); if (w.a < L) b.end(r, w.a, y0, y1, -deep, p, hex, 1); } u = w.b; } };
  const up = rows.filter(w => !w.ground), lo = rows.find(w => w.ground); if (up.length) piers(win, up[0].y0, up[up.length - 1].y1, pierHex, po, wide); if (lo) piers(shop, lo.y0, lo.y1, f.gwall ?? f.wall, 0, wide);
  const lit = f.lit ?? .3;
  for (const w of rows) {
    const o = w.ground ? shop : win;
    if (w.ground && f.awn) for (const q of o) awning(b, r, q.a, q.b, Math.max(w.y1 - .1, base + 2.6), f.awn);
    o.forEach((q, i) => {
      const s = rnd(seed * 7 + i * 1.7, w.k * 3.1), d = q.t === 'B' ? f.bal ?? 1.3 : rec, cur = !w.ground && rnd(s, 3) < (f.curtains ?? 0), dark = w.ground && f.ground === 'dark';
      b.strip(r, q.a, q.b, w.y0, w.y1, -d, dark ? DARK : cur ? 0x8f918c : glass, dark ? 0 : cur ? gl * .5 : gl, .75 + .5 * s);
      if (s < (w.ground ? (dark ? 0 : .9) : lit)) b.glowStrip(r, q.a + .05, q.b - .05, w.y0 + .05, w.y1 - .05, -d + .03, w.ground ? 0xffdca8 : s < lit * .3 ? 0xdfe6ea : f.warm ?? WARM);
      const m = w.ground ? 2 : f.mull ?? 0; if (!dark) for (let k = 1; k <= m; k++) { const u = q.a + (q.b - q.a) * k / (m + 1); b.strip(r, u - .04, u + .04, w.y0, w.y1, -d + .06, trim); }
      if (f.trans && !w.ground) { const y = w.y0 + (w.y1 - w.y0) * .68; b.strip(r, q.a, q.b, y - .035, y + .035, -d + .07, trim); }
      if (q.t === 'B' && !w.ground) { const y = w.y0 + 1.02, h = f.railHex ?? trim; if (f.rail === 'solid') { b.strip(r, q.a, q.b, w.y0, y, -.03, h); b.shelf(r, q.a, q.b, y, -.18, -.03, h); } else if (f.rail === 'bar') { for (const [a, c] of [[.98, 1.05], [.62, .66], [.3, .34]]) b.strip(r, q.a, q.b, w.y0 + a, w.y0 + c, -.04, h); } else { b.strip(r, q.a, q.b, w.y0 + .06, y, -.04, 0x7f979d, .8); b.strip(r, q.a, q.b, y, y + .05, -.03, h); } }
      if (w.ground && f.ground === 'arch') arch(b, r, q.a, q.b, w.y1, f.gwall ?? f.wall);
    });
  }
  if (f.fin) for (const w of rows) if (w.y1 + f.fin.h > base + 2.5 && !(w.ground && f.ground === 'arch')) b.rib(r, 0, L, w.y1 + .05, w.y1 + .05 + f.fin.h, 0, f.fin.o, f.fin.hex);
}
/** Fills the corners above a round-headed opening whose crown is at y1. */
export function arch(b: B, r: Run, a: number, c: number, y1: number, hex: number, o = 0) { const R = (c - a) / 2, m = (a + c) / 2, n = 8; for (let i = 0; i < n; i++) { const u0 = m - Math.cos(Math.PI * i / n) * R, u1 = m - Math.cos(Math.PI * (i + 1) / n) * R, h = (u: number) => y1 - R + Math.sqrt(Math.max(0, R * R - (u - m) ** 2)); b.strip(r, u0, u1, h, y1 + .01, o, hex); } }
export function awning(b: B, r: Run, a: number, c: number, y: number, hex: number, d = .9) { const p = b.at(r, a), q = b.at(r, c), e = b.at(r, a, d), f = b.at(r, c, d); b.quad([f[0], y, f[1]], [e[0], y, e[1]], [p[0], y + .8, p[1]], [q[0], y + .8, q[1]], hex); b.quad([q[0], y + .8, q[1]], [p[0], y + .8, p[1]], [e[0], y, e[1]], [f[0], y, f[1]], hex, 0, .5); b.strip(r, a, c, y - .2, y, d, hex); }
