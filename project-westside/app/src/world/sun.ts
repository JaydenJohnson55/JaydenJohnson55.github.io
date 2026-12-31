/** Where the sun and moon really are over Santa Monica at any moment. Sun: NOAA's published method, good to about 0.01 degrees. Moon: the main terms of its orbit, good to about 0.3 degrees. */
export const LAT = 34.013, LON = -118.491; const R = Math.PI / 180, sin = (d: number) => Math.sin(d * R), cos = (d: number) => Math.cos(d * R), mod = (a: number) => ((a % 360) + 360) % 360;
export interface Body { alt: number; az: number }
const days = (t: number) => t / 864e5 + 2440587.5 - 2451545;
/** Bending of light near the horizon, degrees. */
const refraction = (h: number) => h < -1 ? 0 : 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * R) / 60;
function horizon(ra: number, dec: number, d: number, lat: number, lon: number): Body {
  const H = mod(280.46061837 + 360.98564736629 * d + lon - ra), s = sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H);
  return { alt: Math.asin(Math.max(-1, Math.min(1, s))) / R, az: mod(Math.atan2(-cos(dec) * sin(H), sin(dec) * cos(lat) - cos(dec) * cos(H) * sin(lat)) / R) };
}
const equatorial = (lon: number, lat: number, e: number) => ({ ra: mod(Math.atan2(sin(lon) * cos(e) - Math.tan(lat * R) * sin(e), cos(lon)) / R), dec: Math.asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon)) / R });
function sunLon(d: number) { const T = d / 36525, M = 357.52911 + 35999.05029 * T, O = 125.04 - 1934.136 * T; return { lon: 280.46646 + 36000.76983 * T + (1.914602 - .004817 * T) * sin(M) + .019993 * sin(2 * M) + .000289 * sin(3 * M) - .00569 - .00478 * sin(O), e: 23.439291 - .0130042 * T + .00256 * cos(O) }; }
export function sunAt(t: number, lat = LAT, lon = LON): Body { const d = days(t), s = sunLon(d), q = equatorial(s.lon, 0, s.e), b = horizon(q.ra, q.dec, d, lat, lon); b.alt += refraction(b.alt); return b; }
export function moonAt(t: number, lat = LAT, lon = LON): Body & { lit: number } {
  const d = days(t), s = sunLon(d), L = 218.316 + 13.17639648 * d, M = 134.963 + 13.06499295 * d, F = 93.272 + 13.22935024 * d, D = 297.850 + 12.19074912 * d, S = 357.529 + .98560028 * d;
  const l = L + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + .658 * sin(2 * D) + .214 * sin(2 * M) - .186 * sin(S) - .114 * sin(2 * F), b = 5.128 * sin(F) + .281 * sin(M + F) + .278 * sin(M - F) + .173 * sin(2 * D - F), q = equatorial(l, b, s.e), h = horizon(q.ra, q.dec, d, lat, lon);
  h.alt += -.95 * cos(h.alt); h.alt += refraction(h.alt); return { ...h, lit: (1 - cos(b) * cos(l - s.lon)) / 2 };
}
/** Sunrise and sunset (top edge of the sun on the horizon) between two moments. */
export function riseSet(t0: number, t1 = t0 + 864e5) {
  const up = (t: number) => sunAt(t).alt + .2667, r: { rise?: number; set?: number } = {}; let a = up(t0);
  for (let t = t0; t < t1; t += 6e5) { const b = up(t + 6e5); if (a < 0 !== b < 0) { let lo = t, hi = t + 6e5; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; up(m) < 0 === a < 0 ? lo = m : hi = m; } r[a < 0 ? 'rise' : 'set'] = hi; } a = b; } return r;
}

/** Colour of clear air: sunlight scattered once by air and haze and filtered by ozone, plus an allowance for light scattered more than once. Same numbers light the sky, the ground, the water and the windows. */
const RE = 6360, RA = 6440, BR = [.0058, .0135, .0331], BM = .0045, BO = [.00065, .00188, .000085];
type V = [number, number, number];
function depth(px: number, py: number, dx: number, dy: number, dz: number, n: number): [number, number, number] | null { // px=0,0 origin on the vertical axis
  const b = py * dy + px * dx, c = px * px + py * py - RA * RA, L = -b + Math.sqrt(b * b - c), gd = b * b - (px * px + py * py - RE * RE); if (b < 0 && gd > 0 && py * py + px * px > RE * RE * .99 && -b - Math.sqrt(gd) > 0) return null; void dz;
  let r = 0, m = 0, o = 0, last = 0; for (let i = 0; i < n; i++) { const e = L * ((i + 1) / n) ** 2, t = (last + e) / 2, w = e - last; last = e; const h = Math.max(0, Math.sqrt((px + dx * t) ** 2 + (py + dy * t) ** 2 + (dz * t) ** 2) - RE); r += Math.exp(-h / 8) * w; m += Math.exp(-h / 1.2) * w; o += Math.max(0, 1 - Math.abs(h - 25) / 15) * w; } return [r, m, o];
}
const filter = (d: number[]): V => [0, 1, 2].map(k => Math.exp(-(BR[k] * d[0] + BM * 1.1 * d[1] + BO[k] * d[2]))) as V;
/** Share of sunlight that reaches the ground, red/green/blue, for a sun `alt` degrees up. */
export function sunlight(alt: number): V { const d = depth(0, RE + .05, cos(alt), sin(alt), 0, 24); return d && alt > -.6 ? filter(d) : [0, 0, 0]; }
/** Sky colour in a direction `alt` up and `daz` degrees away from the sun. */
export function skyRadiance(sunAlt: number, alt: number, daz: number): V {
  const dx = cos(alt) * cos(daz), dy = sin(Math.max(alt, .15)), dz = cos(alt) * sin(daz), sx = cos(sunAlt), sy = sin(sunAlt), mu = dx * sx + dy * sy, o: V = [0, 0, 0], y0 = RE + .05, L = -y0 * dy + Math.sqrt((y0 * dy) ** 2 - y0 * y0 + RA * RA), N = 18; let r = 0, m = 0, z = 0, last = 0;
  const pr = 3 / (16 * Math.PI) * (1 + mu * mu), g = .72, pm = 3 / (8 * Math.PI) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
  for (let i = 0; i < N; i++) { const e = L * ((i + 1) / N) ** 2, t = (last + e) / 2, w = e - last; last = e; const X = dx * t, Y = y0 + dy * t, Z = dz * t, h = Math.max(0, Math.sqrt(X * X + Y * Y + Z * Z) - RE), a = Math.exp(-h / 8) * w, b = Math.exp(-h / 1.2) * w; r += a; m += b; z += Math.max(0, 1 - Math.abs(h - 25) / 15) * w;
    const R0 = Math.hypot(X, Y, Z), cu = (X * sx + Y * sy) / R0, D = depth(0, R0, Math.sqrt(Math.max(0, 1 - cu * cu)), cu, 0, 7), v = filter([r, m, z]), q = D ? filter(D) : null;
    for (let k = 0; k < 3; k++) { if (q) o[k] += v[k] * q[k] * (a * BR[k] * pr + b * BM * pm); o[k] += v[k] * (a * BR[k] + b * BM) * .022 * Math.max(0, Math.min(1, (sunAlt + 7) / 22)); } }
  return o.map(v => v * 13) as V;
}
