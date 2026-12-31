"""Where a street address is, without a list of addresses: one record per block, so the map holds no list of homes.
Santa Monica and Los Angeles: each city's own block ranges, each side of the street. Elsewhere: worked out from public business addresses along the same street, and marked approximate.
Record: [street index, number at a, number at b, ax, az, bx, bz, side (1 left of a to b, -1 right, 0 both), exact 1 or approximate 0]"""
import json, pickle, re
from collections import Counter, defaultdict
import numpy as np
import shapely.ops
from area import *
from s06_global import dump
from s10_signs import norm
def main():
    F = pickle.load(open(WORK / "features.pkl", "rb")); st = study(); a = st["area"].buffer(60); shapely.prepare(a); VEH = {"primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "pedestrian"}
    ways = defaultdict(list); shown = {}
    for s in F["segs"]:
        if s["cls"] in VEH and s["name"]: k = norm(s["name"]); ways[k].append(s["g"]); shown.setdefault(k, Counter())[s["name"]] += s["g"].length
    names = []; at = {}; out = []; add = lambda k, *r: out.append([at.setdefault(k, len(at)), *r]); c = Counter(); sm = shapely.Polygon(); f = RAW / "city_speed.json"
    if f.exists():
        sm = st["sm"]; shapely.prepare(sm)
        for q in json.loads(f.read_text())["features"]:
            t = q["attributes"]; k = norm(t["fullname"] or "")
            for p in (q.get("geometry") or {}).get("paths", []):
                g = shapely.LineString(p); m = g.interpolate(.5, normalized=True)
                if not k or not sm.contains(m) or t["type"] == "ALLEY" and k not in ways: continue
                for x, y, side in ((t["adlf"], t["adlt"], 1), (t["adrf"], t["adrt"], -1)):
                    if not x or not y or x == y == 0: continue
                    A, B = p[0], p[-1]; shown.setdefault(k, Counter())[(t["fullname"] or "").title()] += .1; add(k, int(x), int(y), round(A[0] - E0), round(N0 - A[1]), round(B[0] - E0), round(N0 - B[1]), side, 1); c["official block sides"] += 1
    # Los Angeles: the city's own centerlines carry block numbers too.
    f = RAW / "la_streets.json"; official = []
    if f.exists():
        for q in json.loads(f.read_text())["features"]:
            t = q["attributes"]; nm = f"{(t['STNAME'] or '').strip()} {(t['STSFX'] or '').strip()}".strip(); d = dict(N="north ", S="south ", E="east ", W="west ").get((t["TDIR"] or "").strip(), ""); k0 = norm(nm); k = d + k0 if d + k0 in ways or k0 not in ways else k0
            for p in (q.get("geometry") or {}).get("paths", []):
                g = shapely.LineString(p); m = g.interpolate(.5, normalized=True)
                if not k0 or not a.contains(m) or sm.contains(m): continue
                for x, y, side in ((t["ADLF"], t["ADLT"], 1), (t["ADRF"], t["ADRT"], -1)):
                    if not x and not y: continue
                    A, B = p[0], p[-1]; shown.setdefault(k, Counter())[(d + nm).title()] += .1; add(k, int(x or y), int(y or x), round(A[0] - E0), round(N0 - A[1]), round(B[0] - E0), round(N0 - B[1]), side, 1); c["official Los Angeles block sides"] += 1
                official.append(g)
    # Wherever a city lists a block, nothing is worked out for it.
    OT = shapely.STRtree(official) if official else None; given = lambda g: OT is not None and len(OT.query(g.interpolate(.5, normalized=True).buffer(12), predicate="intersects")) > 0
    # Known addresses elsewhere: shops, offices and public places, put on their street.
    known = defaultdict(list)
    for r in load("place", ["addresses"]):
        for ad in r["addresses"] or []:
            m = re.match(r"\s*(\d{2,5})\s+(?:1/2\s+)?([A-Za-z0-9 .'-]+?)(?:,|#|\s+(?:ste|suite|unit|apt|fl|floor|bldg|rm)\b|$)", ad.get("freeform") or "", re.I)
            if m and not sm.contains(r["g"]) and a.contains(r["g"]): known[norm(m[2])].append((int(m[1]), r["g"].x, r["g"].y))
    bare = defaultdict(list); [bare[re.sub(r"^(north|south|east|west) ", "", k)].append(k) for k in ways]
    err = []
    for k0, L in known.items():
        for k in [k0] if k0 in ways else bare.get(re.sub(r"^(north|south|east|west) ", "", k0), [])[:1]:
            U = shapely.unary_union(ways[k]); c0 = np.array([p for g in ways[k] for p in g.coords]); c0 = c0[:, :2]; o = c0.mean(0); u = np.linalg.svd(c0 - o, full_matrices=False)[2][0]
            P = np.array([(n, (np.array([x, y]) - o) @ u, shapely.Point(x, y).distance(U)) for n, x, y in L]); P = P[P[:, 2] < 60]
            if len(P) < 3 or len(set(P[:, 0])) < 3: c["streets with too few known addresses"] += 1; continue
            # Numbers rise steadily along a street: a robust line first, then a running median around it.
            sl = [(P[i, 0] - P[j, 0]) / (P[i, 1] - P[j, 1]) for i in range(len(P)) for j in range(max(0, i - 40), i) if abs(P[i, 1] - P[j, 1]) > 60]
            if not sl: continue
            m = np.median(sl); 
            if not .3 < abs(m) < 4: c["streets with no clear order"] += 1; continue
            b = np.median(P[:, 0] - m * P[:, 1]); P = P[np.abs(P[:, 0] - b - m * P[:, 1]) < max(260, 3 * np.median(np.abs(P[:, 0] - b - m * P[:, 1])))]; P = P[np.argsort(P[:, 1])]
            if len(P) < 3: continue
            def num(t, X=P): w = np.exp(-np.abs(X[:, 1] - t) / 130); r = X[:, 0] - m * X[:, 1]; i = np.argsort(r); return m * t + r[i][np.searchsorted(np.cumsum(w[i]), w.sum() / 2)]
            for i in range(0, len(P), max(1, len(P) // 6)): Q = np.delete(P, i, 0); err.append(abs(num(P[i, 1], Q) - P[i, 0]) / abs(m)) if len(Q) > 2 else None
            lo, hi = P[0, 1] - 500, P[-1, 1] + 500
            for g in ways[k]:
                if sm.contains(g.interpolate(.5, normalized=True)) or given(g): continue
                A, B = np.array(g.coords[0][:2]), np.array(g.coords[-1][:2]); ta, tb = (A - o) @ u, (B - o) @ u
                if g.length < 15 or max(ta, tb) < lo or min(ta, tb) > hi: continue
                add(k, int(num(ta)), int(num(tb)), round(A[0] - E0), round(N0 - A[1]), round(B[0] - E0), round(N0 - B[1]), 0, 0); c["approximate blocks"] += 1
            c["streets worked out"] += 1
    # Quiet streets with too few known addresses: Los Angeles numbers parallel streets alike, so the number at a point is read from streets running the same way nearby.
    K = []; done = {names_ for names_ in at}
    ang = lambda g, p: (lambda s: np.arctan2(*(np.array(g.interpolate(min(g.length, s + 12)).coords[0][:2]) - np.array(g.interpolate(max(0, s - 12)).coords[0][:2]))[::-1]) % np.pi)(g.project(p))
    for k, L in known.items():
        for n, x, y in L:
            for q in ([k] if k in ways else bare.get(re.sub(r"^(north|south|east|west) ", "", k), [])[:1]):
                p = shapely.Point(x, y); g = min(ways[q], key=lambda g: g.distance(p))
                if g.distance(p) < 60: K.append((n, x, y, ang(g, p), q))
    N = np.array([k[0] for k in K], float); X = np.array([k[1:3] for k in K]); T = np.array([k[3] for k in K]); Q = np.array([k[4] for k in K]); err2 = []
    def grid(p, th, skip=None):
        d = np.hypot(*(X - p).T); dt = np.abs((T - th + np.pi / 2) % np.pi - np.pi / 2); i = np.nonzero((d < 1400) & (dt < .22) & (Q != skip))[0]
        if len(i) < 12: return None
        i = i[np.argsort(d[i])][:140]; u = np.array([np.cos(th), np.sin(th)]); t = (X[i] - p) @ u; j = np.random.default_rng(1).integers(0, len(i), (500, 2)); ok = np.abs(t[j[:, 0]] - t[j[:, 1]]) > 120; j = j[ok]
        if len(j) < 40: return None
        m = np.median((N[i][j[:, 0]] - N[i][j[:, 1]]) / (t[j[:, 0]] - t[j[:, 1]])); r = N[i] - m * t; b = np.median(r); spread = np.median(np.abs(r - b))
        return (b, m) if .3 < abs(m) < 4 and spread / abs(m) < 130 else None
    for i in range(0, len(K), max(1, len(K) // 700)):
        g = grid(X[i], T[i], Q[i]); err2.append(abs(g[0] - N[i]) / abs(g[1])) if g else None
    for k, G in ways.items():
        if k in done: continue
        n = 0
        for g in G:
            m_ = g.interpolate(.5, normalized=True)
            if sm.contains(m_) or not a.contains(m_) or g.length < 15 or given(g): continue
            A, B = np.array(g.coords[0][:2]), np.array(g.coords[-1][:2]); q = grid(np.array([m_.x, m_.y]), ang(g, m_))
            if not q: continue
            u = np.array([np.cos(ang(g, m_)), np.sin(ang(g, m_))]); M = np.array([m_.x, m_.y]); add(k, int(max(1, q[0] + q[1] * ((A - M) @ u))), int(max(1, q[0] + q[1] * ((B - M) @ u))), round(A[0] - E0), round(N0 - A[1]), round(B[0] - E0), round(N0 - B[1]), 0, 0); n += 1
        c["streets read from the grid" if n else "streets left out"] += 1; c["approximate blocks"] += n
    for k in at: names.append(max(shown[k], key=shown[k].get))
    dump("addresses.json.gz", dict(names=names, blocks=out)); e = np.array(err); print(dict(c), len(names), "streets;", len(e), "known addresses held back: off by", *(f"p{q} {np.percentile(e, q):.0f} m" for q in (50, 80, 95))); print(len(err2), "read from parallel streets only: off by", *(f"p{q} {np.percentile(err2, q):.0f} m" for q in (50, 80, 95))); print([b for b in out if names[b[0]] == "Matteson Avenue"][:6])
if __name__ == "__main__": main()
