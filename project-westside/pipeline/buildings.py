"""Building reconstruction: footprint + lidar -> base, massing parts, roof shape, style. Owned by the building engineer."""
import os, hashlib
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
import numpy as np, rasterio.features, shapely
from scipy import ndimage as ndi
from shapely.geometry import Polygon
from config import *
from area import load, name, tile_box, tiles

X0, Y0, X1, Y1 = WINDOW
W, H = X1 - X0, Y1 - Y0

STY = dict(house=0, apartment=1, retail=2, office=3, civic=4, industrial=5, garage=6, pier=7, shed=8)

def style(r, area, h, com):
    c = (r["class"] or ""); s = (r["subtype"] or "")
    if c in ("garage", "garages", "shed", "carport", "hut", "roof"): return "shed" if area < 150 else "garage"
    if c == "parking": return "garage"
    if c in ("apartments", "dormitory", "hotel", "terrace"): return "apartment" if h < 30 else "office"
    if c in ("house", "detached", "semidetached_house", "residential", "bungalow") or s == "residential": return "house" if h < 9 and area < 420 else "apartment"
    if s in ("education", "civic", "religious", "medical", "entertainment"): return "civic"
    if s == "industrial" or c in ("warehouse", "industrial"): return "industrial"
    if s == "commercial" or com: return "office" if h > 14 else "retail"
    if area < 40: return "shed"
    return "house" if area < 420 and h < 9 else "apartment" if h < 14 else "office"

def biggest(g):
    if g.geom_type == "Polygon": return g
    ps = [p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon"]
    return max(ps, key=lambda p: p.area) if ps else None

# ---- roof reconstruction -------------------------------------------------------------------------------------------
# Everything below works in a frame rotated onto the footprint's dominant wall direction, on a 1 m grid resampled from
# the lidar minima. A roof is a set of parts; the surface is the highest part at each point:
#   part 0            the whole footprint, flat, at the lowest eave
#   flat upper parts  podium steps, towers, second storeys, stair and lift bulkheads
#   pitched parts     a rectangle plus a thin ridge ring. The roof is the upper hull of the eave rectangle and the ridge
#                     line: ridge touching both short walls = gable, inset = hip, along a long wall = shed.
# Crossing pitched rectangles give the valleys of L, T and U shaped houses without any extra geometry.

def axis(g):
    """Dominant wall direction, radians in [0, pi/2)."""
    c = np.asarray(g.exterior.coords); d = np.diff(c, axis=0); L = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 1], d[:, 0]) * 4
    if len(d) > 5:                                       # longest coherent direction, not the mean of unrelated ones
        h = np.zeros(45); np.add.at(h, ((a / 4 % (np.pi / 2)) / (np.pi / 2) * 45).astype(int) % 45, L); k = h + np.roll(h, 1) + np.roll(h, -1); m = (k.argmax() + .5) * np.pi / 90
        L = np.where(np.cos(a - m * 4) > .85, L, 0)
    return float(np.arctan2((L * np.sin(a)).sum(), (L * np.cos(a)).sum()) / 4 % (np.pi / 2))

def cluster(v, gap):
    v = np.sort(v); s = np.split(v, np.nonzero(np.diff(v) > gap)[0] + 1); return np.array([q.mean() for q in s])

_shape = [(ax, c, i, j) for ax in (0, 1) for c in (0, .22, .3, .36, .42, .5, .58, .64, .7, .78, 1) for i in (0, .5, 1) for j in (0, .5, 1) if .3 < c < .7 or i == j == 0]
def ridges(P, Q, W, D):
    """Unit roof heights at local points for every candidate shape of a W x D rectangle: ridge axis, position, end insets."""
    out = []; geo = []
    for ax in (0, 1):
        p, q, l, w = (P, Q, W, D) if ax == 0 else (Q, P, D, W); side = {}
        for (a, c, i, j) in _shape:
            if a != ax: continue
            if c not in side: side[c] = np.minimum(q / (c * w) if c > 0 else 1, (w - q) / ((1 - c) * w) if c < 1 else 1)
            h = min(w / 2, l / 2 - .25); s = side[c]; pi, pj = p / h, (l - p) / h
            if i: s = np.minimum(s, pi / i)
            if j: s = np.minimum(s, pj / j)
            out.append(s); geo.append((ax, c, i * h, j * h, .5 * w if 0 < c < 1 else w))
    return np.clip(np.array(out), 0, 1), geo
_pen = np.array([.0 if c == .5 else .02 for _, c, _, _ in _shape]) + np.array([0 if i == j else .012 for _, _, i, j in _shape]) + np.array([.03 if c in (0, 1) else 0 for _, c, _, _ in _shape])
_kind = np.array(["shed" if c in (0, 1) else "gable" if i == j == 0 else "hip" for _, c, i, j in _shape])

def fit(P, Q, Z, W, D, hint, emin):
    """Robust fit of one rectangle. Returns (eave, rise, geometry | None)."""
    if len(Z) > 170: k = np.linspace(0, len(Z) - 1, 170).astype(int); P, Q, Z = P[k], Q[k], Z[k]
    med = float(np.median(Z)); f = np.clip(Z - med, -3, 3); w0 = 1 / (1 + (f / .5) ** 2); flat = np.sqrt((w0 * f * f).sum() / w0.sum())
    if hint == "flat" and flat < .5 or len(Z) < 12 or min(W, D) < 3 or flat < .13: return med, 0., None
    S, geo = ridges(P, Q, W, D); w = np.ones(len(Z)); best = None
    for it in range(3):
        sw = w.sum(); mz = (w * Z).sum() / sw; ms = S @ w / sw; dz = (Z - mz) * w; cov = S @ dz; var = (S * S) @ w - sw * ms * ms; r = np.clip(cov / np.maximum(var, 1e-6), 0, None)
        r = np.where(var < 1e-3, 0, r); sse = (dz * (Z - mz)).sum() - 2 * r * cov + r * r * var
        pen = _pen + (.12 * (_kind != hint) if hint in ("gable", "hip", "shed") else 0); score = np.sqrt(np.maximum(sse, 0) / sw) + pen
        slope = r / np.array([q[4] for q in geo]); score = np.where(slope > 1.25, 9, score); k = int(score.argmin()); e = mz - r[k] * ms[k]; res = Z - e - r[k] * S[k]; w = 1 / (1 + (res / .35) ** 2)
    rms = np.sqrt((w * res * res).sum() / w.sum())
    if r[k] < .4 or rms > flat - .045 and hint not in ("gable", "hip", "shed") or slope[k] < .07: return med, 0., None
    e = max(float(e), emin); return e, float(r[k]), geo[k]

def height(parts, U, V):
    """Model surface at local points (parts in local form: rect, top, rise, geo, polygon)."""
    out = np.full(len(U), -99.)
    for (x0, y0, x1, y1), top, rise, geo, poly in parts:
        m = (U >= x0) & (U <= x1) & (V >= y0) & (V <= y1)
        if poly is not None: m &= shapely.contains_xy(poly, U, V)
        if not m.any(): continue
        z = top
        if geo:
            ax, c, i, j, _ = geo; p, q, l, w = (U[m] - x0, V[m] - y0, x1 - x0, y1 - y0) if ax == 0 else (V[m] - y0, U[m] - x0, y1 - y0, x1 - x0); s = np.ones(len(p))
            if c > 0: s = np.minimum(s, q / (c * w))
            if c < 1: s = np.minimum(s, (w - q) / ((1 - c) * w))
            if i: s = np.minimum(s, p / i)
            if j: s = np.minimum(s, (l - p) / j)
            z = top + rise * s
        out[m] = np.maximum(out[m], z)
    return out

def rects(cov, gain, us, vs, u0, v0, limit, least):
    """Greedy cover of the footprint mask by large, possibly crossing rectangles on the given grid lines."""
    I = lambda m: np.pad(np.cumsum(np.cumsum(m.astype(np.int32), 0), 1), ((1, 0), (1, 0)))
    a, b = np.triu_indices(len(us), 1); c, d = np.triu_indices(len(vs), 1); cl = lambda v, o, n: np.clip(np.round((v - o) * 2).astype(int), 0, n)
    ia, ib = cl(us[a], u0, cov.shape[1]), cl(us[b], u0, cov.shape[1]); jc, jd = cl(vs[c], v0, cov.shape[0]), cl(vs[d], v0, cov.shape[0]); ar = np.maximum((ib - ia)[:, None] * (jd - jc)[None], 1)
    box = lambda S: S[jd[None], ib[:, None]] - S[jc[None], ib[:, None]] - S[jd[None], ia[:, None]] + S[jc[None], ia[:, None]]
    ok = (box(I(cov)) >= .87 * ar) & (us[b] - us[a] > 2.4)[:, None] & (vs[d] - vs[c] > 2.4)[None]; out = []; gain = gain.copy()
    for _ in range(limit):
        g = np.where(ok, box(I(gain)) - .04 * ar, 0); k = np.unravel_index(g.argmax(), g.shape)
        if g[k] < least * 4: break
        out.append((us[a[k[0]]], vs[c[k[1]]], us[b[k[0]]], vs[d[k[1]]])); gain[jc[k[1]]:jd[k[1]], ia[k[0]]:ib[k[0]]] = False
    return out

def lines_of(v, extra, lo, hi, n=13):
    v = np.concatenate([v, extra]); g = .8; c = cluster(v, g)
    while len(c) > n: g *= 1.35; c = cluster(v, g)
    c[0] = min(c[0], lo + .4); c[-1] = max(c[-1], hi - .4); return c

def region(cov, gain, us, vs, u0, v0, U, V, Z, hint, emin, limit, least):
    """Roof one region: rectangles, each with its own best shape. Returns local parts and the level of what is left over."""
    R = rects(cov, gain, us, vs, u0, v0, limit, least); own = np.full(len(U), -1)
    for k, (x0, y0, x1, y1) in enumerate(R): own[(own < 0) & (U > x0) & (U < x1) & (V > y0) & (V < y1)] = k
    parts = []
    for k, (x0, y0, x1, y1) in enumerate(R):
        inb = (U > x0) & (U < x1) & (V > y0) & (V < y1); m = own == k
        if m.sum() < 5: continue
        if k == 0: m = inb
        e, r, geo = fit(U[m] - x0, V[m] - y0, Z[m], x1 - x0, y1 - y0, hint, emin); parts.append([(x0, y0, x1, y1), e, r, geo, None])
    if len([p for p in parts if p[3]]) > 1:              # crossing wings: refit each on the cells it actually tops
        H = np.array([height([p], U, V) for p in parts]); top = H.argmax(0)
        for k, p in enumerate(parts):
            x0, y0, x1, y1 = p[0]; m = (H[k] > -50) & (top == k)
            if m.sum() >= max(12, .3 * (H[k] > -50).sum()): p[1:4] = fit(U[m] - x0, V[m] - y0, Z[m], x1 - x0, y1 - y0, hint, emin)
    rest = own < 0; return parts, (float(np.median(Z[rest])) if rest.sum() > 5 else None)

def outline(lab, us, vs, u0, v0):
    """1 m label mask -> rectilinear polygons whose edges are snapped to wall lines within 1.6 m."""
    out = []
    for p in [shapely.geometry.shape(s) for s, v in rasterio.features.shapes(lab.astype(np.uint8), mask=lab) if v]:
        if p.area < 12: continue
        p = Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 20]); c = shapely.get_coordinates(p); sn = []
        for k, (L, o) in enumerate(((us, u0), (vs, v0))):
            v = c[:, k] + o; e = np.abs(np.diff(c[:, 1 - k], append=c[0, 1 - k])); val, inv = np.unique(v, return_inverse=True); wt = np.bincount(inv, e); to = val.copy(); free = np.ones(len(val), bool)
            while free.any():                            # the longest edges claim their neighbours, so staircases collapse onto real walls
                h = np.where(free, wt, -1).argmax(); n = np.abs(L - val[h]).argmin(); t = L[n] if abs(L[n] - val[h]) < 1.6 else val[h]; q = free & (np.abs(val - val[h]) < 2.1); to[q] = t; free[q] = free[h] = False
            sn.append(to[inv])
        it = iter(np.c_[sn[0], sn[1]]); p = shapely.make_valid(shapely.transform(p, lambda a: np.array([next(it) for _ in a])))
        p = biggest(p.buffer(-.4, join_style="mitre").buffer(.4, join_style="mitre")) if not p.is_empty else None
        if p is not None and p.area > 12: out.append(p.simplify(.05))
    return out

def levels(z, m, gap):
    s = z[m]; bins = np.arange(s.min() - 1, s.max() + 2, .5); h = ndi.gaussian_filter1d(np.histogram(s, bins)[0].astype(float), 1.0); lv = []
    pk = [i for i in range(1, len(h) - 1) if h[i] >= h[i - 1] and h[i] > h[i + 1] and h[i] > max(2.2, len(s) * .012)]
    for i in sorted(pk, key=lambda i: -h[i]):
        if all(abs(bins[i] + .25 - q) >= gap for q in lv): lv.append(bins[i] + .25)
        if len(lv) == 6: break
    return np.sort(lv)

def mass(args):
    """One building -> base, parts, height source, footprint (courtyards removed). Heights are lidar unless flagged."""
    g, lo, d, ox, oy, osmh, small, hint, bp = args
    hh, ww = lo.shape; J, I = np.mgrid[0:hh, 0:ww]; J = J.ravel(); I = I.ravel(); X = ox + I + .5; Y = oy - J - .5; inn = shapely.contains_xy(g, X, Y)
    dm = d.ravel()[inn]; dm = dm if len(dm) else d.ravel(); base = float(dm.min()); gnd = float(np.median(dm)); lz = lo.ravel()
    core = shapely.contains_xy(g.buffer(-.75), X, Y); core = core if core.sum() >= 6 else inn; good = core & (lz > gnd + 1.6) & (lz < gnd + 180)
    if good.sum() < max(4, .35 * core.sum()): return base, [(g, gnd + (osmh or (3.5 if small else 5)), 0, None)], "osm" if osmh else "default", g
    A = g.area; th = axis(g); cs, sn = np.cos(th), np.sin(th); cx, cy = g.centroid.x, g.centroid.y
    loc = lambda a: np.c_[(a[:, 0] - cx) * cs + (a[:, 1] - cy) * sn, -(a[:, 0] - cx) * sn + (a[:, 1] - cy) * cs]; back = lambda a: np.c_[cx + a[:, 0] * cs - a[:, 1] * sn, cy + a[:, 0] * sn + a[:, 1] * cs]
    G = shapely.transform(g, loc); u0, v0, u1, v1 = G.bounds; u0 -= 1; v0 -= 1; nu, nv = int(u1 - u0) + 2, int(v1 - v0) + 2; shapely.prepare(G)
    uv = loc(np.c_[X[good], Y[good]]); U, V = uv.T; Z = lz[good].astype(float); emin = gnd + 2.1; c = shapely.get_coordinates(G); lo_u, lo_v, hi_u, hi_v = G.bounds
    us = lines_of(c[:, 0], [], lo_u, hi_u); vs = lines_of(c[:, 1], [], lo_v, hi_v)
    fu, fv = np.meshgrid(u0 + np.arange(nu * 2) / 2 + .25, v0 + np.arange(nv * 2) / 2 + .25); cov = shapely.contains_xy(G, fu.ravel(), fv.ravel()).reshape(fu.shape)
    # rotated 1 m height grid (nearest lidar cell)
    gu, gv = np.meshgrid(u0 + np.arange(nu) + .5, v0 + np.arange(nv) + .5); W = back(np.c_[gu.ravel(), gv.ravel()]); ii = np.clip((W[:, 0] - ox).astype(int), 0, ww - 1); jj = np.clip((oy - W[:, 1]).astype(int), 0, hh - 1)
    m1 = shapely.contains_xy(G, gu.ravel(), gv.ravel()).reshape(nv, nu); zr = lo[jj, ii].reshape(nv, nu).astype(float); valid = m1 & (zr > gnd + 1.6) & (zr < gnd + 180); p50 = float(np.median(Z)); court = []
    if A > 220:                                          # courtyards and light wells that reach the ground, clear of the walls
        op = ndi.binary_opening((zr > -90) & (zr < gnd + 1.2) & m1, np.ones((3, 3))); lb, n = ndi.label(op)
        for k in range(1, n + 1):
            q = lb == k
            if q.sum() < 24 or q[ndi.binary_dilation(~m1, np.ones((3, 3)), 2)].any(): continue
            court += [p.intersection(G.buffer(-1.5)) for p in outline(q, np.array([-1e9]), np.array([-1e9]), u0, v0)]
        court = [p for p in court if p.geom_type == "Polygon" and p.area > 18]
    if court:
        G2 = biggest(G.difference(shapely.union_all(court)))
        if G2 is not None and G2.is_valid and G2.area > .5 * A: G = G2; shapely.prepare(G); g = shapely.transform(G, back); k = shapely.contains_xy(G, U, V); U, V, Z = U[k], V[k], Z[k]; cov &= shapely.contains_xy(G, fu.ravel(), fv.ravel()).reshape(fu.shape); m1 &= shapely.contains_xy(G, gu.ravel(), gv.ravel()).reshape(m1.shape); valid &= m1
    whole = (tuple(G.bounds)); least = max(9, A * .035); cand = []
    def finish(parts, rest):
        """Local parts -> list with part 0 = whole footprint at the lowest eave."""
        lowest = min([p[1] for p in parts] + ([rest] if rest is not None else [])); b = [[whole, lowest, 0., None, G]]
        for p in parts:
            if p[3] or p[1] > lowest + .35: b.append(p)
        return b
    def score(parts):
        r = np.clip(height(parts, U, V) - Z, -4, 4); return float(np.sqrt((r * r).mean())) + .008 * (len(parts) - 1)
    med = [[whole, float(np.median(Z)), 0., None, G]]; cand.append((score(med) - .03, med))
    pitch_ok = A < 2600 and hint != "flat"
    if (pitch_ok or A < 400) and cand[0][0] > .11:
        P, rest = region(cov, cov, us, vs, u0, v0, U, V, Z, hint, emin, 5 if A < 500 else 8, least)
        if P: f = finish(P, rest); cand.append((score(f), f))
        if A < 700 and len(us) + len(vs) > 5:           # one roof over small bays and notches
            R = (lo_u + .1, lo_v + .1, hi_u - .1, hi_v - .1)
            if A > .85 * (R[2] - R[0]) * (R[3] - R[1]): e, r, geo = fit(U - R[0], V - R[1], Z, R[2] - R[0], R[3] - R[1], hint, emin); f = finish([[R, e, r, geo, None]], None) if geo else med; cand.append((score(f), f))
    if bp:                                              # mapped building parts give exact outlines; heights stay lidar
        f = [med[0]]; seen = np.zeros(len(U), bool)
        for q in bp:
            q = biggest(shapely.transform(q, loc).intersection(G))
            if q is None or q.area < 8: continue
            k = shapely.contains_xy(q.buffer(-.4), U, V)
            if k.sum() >= 4: f.append([q.bounds, float(np.median(Z[k])), 0., None, q]); seen |= k
        if len(f) > 1:
            t = [p[1] for p in f[1:]]; f[0] = [whole, min(t + ([float(np.median(Z[~seen]))] if (~seen).sum() > 8 else [])), 0., None, G]; cand.append((score(f) - .15, f))
    if min(cand)[0] > .3 and A > 55 and valid.sum() > 30:      # storeys, podiums, towers and setbacks
        idx = ndi.distance_transform_edt(~valid, return_distances=False, return_indices=True); zf = ndi.median_filter(zr[tuple(idx)], 3)
        for gap in ((1.8, 3.2) if A > 150 else (2.0,)):
            lv = levels(zf, m1, gap)
            if len(lv) < 2: continue
            lab = np.argmin(np.abs(zf[..., None] - lv), -1); lab[~m1] = -1; F = []; prev = None; P2 = []; cur = np.zeros(m1.shape, bool)
            low0 = (lab == 0) & valid; F.append([whole, float(np.median(zr[low0])) if low0.sum() > 3 else float(lv[0]), 0., None, G]); P2 = [list(F[0])]; upper = []
            for q in range(1, len(lv)):
                r = ndi.binary_opening(lab >= q, np.ones((3, 3))); lb, n = ndi.label(r)
                for k in range(1, n + 1):
                    comp = lb == k; own = comp & (lab == q)
                    if comp.sum() < 14 or own.sum() < 9: continue
                    for p in outline(comp, us, vs, u0, v0):
                        p = biggest(p.intersection(G))
                        if p is None or p.area < 12 or len(p.exterior.coords) > 60: continue
                        kk = shapely.contains_xy(p, U, V); own_c = kk & (np.abs(Z - lv[q]) < np.abs(Z[:, None] - lv[None]).min(1) + 1e-6)
                        if own_c.sum() < 4: continue
                        F.append([p.bounds, float(np.median(Z[own_c])), 0., None, p]); upper.append((p, kk))
            cand.append((score(F), F))
            if pitch_ok and len(upper) <= 4 and upper:  # storeys that carry pitched roofs of their own
                hit = np.zeros(len(U), bool); P2 = []
                for p, kk in upper:
                    c = shapely.get_coordinates(p); a = shapely.contains_xy(p, fu.ravel(), fv.ravel()).reshape(cov.shape); got = region(a, a, lines_of(c[:, 0], [], p.bounds[0], p.bounds[2]), lines_of(c[:, 1], [], p.bounds[1], p.bounds[3]), u0, v0, U[kk], V[kk], Z[kk], hint, emin, 3, 9)[0]
                    P2 += got or [[p.bounds, float(np.median(Z[kk])), 0., None, p]]; hit |= kk
                    if any(not q[3] for q in got) or not got: P2.append([p.bounds, float(np.median(Z[kk])) if not got else min(q[1] for q in got), 0., None, p])
                left = cov & ~shapely.contains_xy(shapely.union_all([p for p, _ in upper]), fu.ravel(), fv.ravel()).reshape(cov.shape)
                if (~hit).sum() > 8:
                    L, rest = region(cov, left, us, vs, u0, v0, U[~hit], V[~hit], Z[~hit], hint, emin, 4, least)
                    f = finish(L + P2, rest if rest is not None else (float(np.median(Z[~hit])) if not L else None)); cand.append((score(f), f))
    sc, best = min(cand, key=lambda q: q[0]); flat_only = all(p[3] is None for p in best)
    out = [(g, max(best[0][1], gnd + 2.0), 0., None)]
    # rooftop structures: compact, level bumps standing clear of the flat roof they sit on
    if flat_only and A > 90 and len(best) < 14:
        idx = ndi.distance_transform_edt(~valid, return_distances=False, return_indices=True); zz = zr[tuple(idx)]; H = height(best, gu.ravel(), gv.ravel()).reshape(m1.shape); bump = m1 & valid & (zz - H > 1.5) & (zz - H < 9); lb, n = ndi.label(bump); got = []
        for k, sl in enumerate(ndi.find_objects(lb), 1):
            q = lb[sl] == k; n_ = q.sum()
            if n_ < 6 or n_ > max(60, .12 * A): continue
            v = zz[sl][q]; t = float(np.median(v))
            if np.percentile(v, 80) - np.percentile(v, 30) > .9 or n_ < .55 * q.size: continue      # leaves and slopes are rough, bulkheads are level
            y, x = sl; b = shapely.box(u0 + x.start, v0 + y.start, u0 + x.stop, v0 + y.stop).intersection(G.buffer(-.3))
            if b.geom_type == "Polygon" and b.area >= 6: got.append((n_, [b.bounds, t, 0., None, b]))
        best = best + [p for _, p in sorted(got, key=lambda q: -q[0])[:8]]
    for (x0, y0, x1, y1), top, rise, geo, poly in best[1:]:
        if geo:
            ax, c, i, j, _ = geo; e = .02; c = min(max(c, 0), 1)
            if ax == 0: q = y0 + c * (y1 - y0); r = [(x0 + i, q - e), (x1 - j, q - e), (x1 - j, q + e), (x0 + i, q + e)]
            else: q = x0 + c * (x1 - x0); r = [(q - e, y0 + i), (q + e, y0 + i), (q + e, y1 - j), (q - e, y1 - j)]
            out.append((shapely.transform(shapely.box(x0, y0, x1, y1), back), top, rise, shapely.transform(Polygon(r), back)))
        else:
            p = poly if poly is not None else biggest(shapely.box(x0, y0, x1, y1).intersection(G))
            if p is not None and p.area > 5: out.append((shapely.transform(p, back), top, 0., None))
    return base, out, "lidar", g

ROOF = dict(flat="flat", hipped="hip", half_hipped="hip", pyramidal="hip", gabled="gable", saltbox="gable", skillion="shed")
def mass_or_estimate(args):
    """A few outlines hold no usable roof measurements. They get one flat block at the mapped or typical height, flagged as an estimate."""
    try: return mass(args)
    except (ValueError, IndexError):
        g, lo, d, _, _, osmh, small, _, _ = args; gnd = float(np.median(d)); return float(d.min()), [(g, gnd + (osmh or (3.5 if small else 5)), 0, None)], "osm" if osmh else "default", g
MATERIAL = dict(brick=1, concrete=2, wood=3, metal=4, glass=5, stone=6, plaster=7, stucco=7)
def attributes(r, sd):
    """Seed column: bits 0-7 random, 8-13 mapped storeys, 14-17 mapped facade material, 18-26 mapped facade colour (3 bits a channel), 27 colour present."""
    c = r["facade_color"]; rgb = 0
    if c and len(c) == 7 and c[0] == "#": q = [int(c[k:k + 2], 16) >> 5 for k in (1, 3, 5)]; rgb = 1 << 27 | q[0] << 24 | q[1] << 21 | q[2] << 18
    return sd & 255 | min(63, int(r["num_floors"] or 0)) << 8 | MATERIAL.get(r["facade_material"], 0) << 14 | rgb

def buildings(low, d1, st, segs):
    area = shapely.unary_union([tile_box(*t) for t in tiles()]); shapely.prepare(area)
    com = shapely.STRtree([r["g"] for r in load("land_use", ["class", "subtype"]) if r["class"] in ("retail", "commercial")])
    deckline = shapely.STRtree([s["g"].buffer(s["w"] / 2) for s in segs if s["bridge"]])
    rows = [r for r in load("building") if area.contains(r["g"].representative_point()) and not r["is_underground"]]
    jobs = []; keep = []; bparts = defaultdict(list)
    for p in load("building_part"):
        for q in (p["g"].geoms if p["g"].geom_type == "MultiPolygon" else [p["g"]]): bparts[p["building_id"]].append(shapely.force_2d(q))
    for r in rows:
        for g in (r["g"].geoms if r["g"].geom_type == "MultiPolygon" else [r["g"]]):
            g = shapely.make_valid(shapely.force_2d(g)); g = biggest(g)
            if g is None or g.area < 8: continue
            g = shapely.simplify(g, .15); x0, y0, x1, y1 = g.bounds; ox, oy = int(x0) - 2, int(np.ceil(y1)) + 2; w, h = int(x1) + 3 - ox, oy - int(y0) + 2
            i, j = ox - X0, Y1 - oy
            if i < 0 or j < 0 or i + w > W or j + h > H: continue
            oh = r["height"] or (r["num_floors"] * 3.3 if r["num_floors"] else None)
            sub = r["subtype"]; small = sub in (None, "residential", "outbuilding") and (r["class"] not in ("apartments", "parking") or g.area < 260)
            jobs.append((g, np.array(low[j:j + h, i:i + w]), np.array(d1[j:j + h, i:i + w]), ox, oy, oh, small, ROOF.get(r["roof_shape"]), bparts.get(r["id"]))); keep.append((r, g))
    with ProcessPoolExecutor(int(os.environ.get("JOBS", 4))) as ex: res = list(ex.map(mass_or_estimate, jobs, chunksize=200))
    out = []; src = defaultdict(int); diff = []
    for (r, _), (base, parts, hs, g) in zip(keep, res):
        h = max(p[1] + p[2] for p in parts) - base; src[hs] += 1
        if hs == "lidar" and r["height"]: diff.append(h - r["height"])
        sd = int(hashlib.md5(r["id"].encode(), usedforsecurity=False).hexdigest()[:4], 16)
        roofonly = r["class"] in ("roof", "carport")
        out.append(dict(id=r["id"], name=name(r) or "", g=g, base=base, parts=parts, hsrc=hs, sty=STY[style(r, g.area, h, len(com.query(g.representative_point(), predicate="within")) > 0)], seed=attributes(r, sd), open=roofonly, under=len(deckline.query(g, predicate="intersects")) > 0))
    print(len(out), "buildings", dict(src), "lidar-minus-OSM height median/IQR", np.round(np.percentile(diff, [25, 50, 75]), 2) if diff else None, flush=True)
    return out

