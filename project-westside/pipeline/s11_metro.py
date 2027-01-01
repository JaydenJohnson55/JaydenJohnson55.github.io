"""Metro E Line for the train you can ride: both tracks as 4 m samples with height, and the stations along them.
Tracks and stops: OpenStreetMap via Overture. Heights: the same lidar viaducts and ground the rest of the map uses; tunnels are interpolated."""
import heapq, pickle
from collections import defaultdict
import numpy as np
import shapely.ops
from shapely.geometry import Point
from area import *
from s04_prepare import terrain_y
from s06_global import dump
STEP = 4.
# line name, axis the two ends differ along, and where each direction goes
LINES = (("Metro E Line", 0, "To East Los Angeles", "To Santa Monica"), ("Metro A Line", 1, "Northbound", "To Long Beach"))
def main():
    tracks = []
    for l in LINES: tracks += line(*l)
    dump("metro.json.gz", dict(step=STEP, tracks=tracks))
def apart(L, s, y, F, lat, back, segs):
    """The mapped station point can sit in a junction while the real platforms stand beside it. Slide the stop along this track until no street, bike path or crossing runs through the platform, past the junction first, as the split stations do."""
    T, Q = segs; half = 41 + 12
    def free(c):
        if c - half < 0 or c + half > L.length: return False
        p = L.interpolate(c); i = min(len(y) - 1, int(c / STEP))
        if y[i] - float(terrain_y(lat, np.array([p.x]), np.array([p.y]))[0]) > 2.5: return True        # above the streets
        strip = shapely.ops.substring(L, c - half, c + half).buffer(4.4, cap_style="flat")
        for k in T.query(strip, predicate="intersects"):
            q = Q[k]
            if q["tunnel"] or q["cls"] == "rail" or not (q["cls"] in ROADS or q["sub"] in ("sidewalk", "crosswalk")): continue
            if q["g"].intersection(strip).length > 1: return False
        return True
    go = -1 if back else 1
    for d in range(0, 161, 4):
        for w in (go, -go):
            if free(s + w * d):
                if d: print("  stop moved", w * d, "m along the track", round(s, 1))
                return round(s + w * d, 1)
    return s
ROADS = ("motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "service", "cycleway", "living_street", "pedestrian")
def line(title, axis, up, down):
    F = pickle.load(open(WORK / "features.pkl", "rb")); lat = np.load(WORK / "lattice.npy"); has = set(tiles()); on = lambda q: (int((q.x - E0) // TILE), int((N0 - q.y) // TILE)) in has
    R = [s for s in F["segs"] if s["cls"] == "rail" and s["name"] == title]
    if not R: return []
    key = lambda p: (round(p[0], 1), round(p[1], 1)); adj = defaultdict(set)
    for s in R:
        c = [key(p) for p in s["g"].coords]
        for p, q in zip(c, c[1:]):
            if p != q: adj[p].add(q); adj[q].add(p)
    def path(src, dst, used=frozenset()):
        D = {src: 0}; P = {}; H = [(0, src)]
        while H:
            d, u = heapq.heappop(H)
            if u == dst: break
            if d > D[u]: continue
            for v in adj[u]:
                e = d + np.hypot(u[0] - v[0], u[1] - v[1]) * (6 if (u, v) in used else 1)
                if e < D.get(v, 1e18): D[v] = e; P[v] = u; heapq.heappush(H, (e, v))
        if dst not in P: return None
        o = [dst]
        while o[-1] != src: o.append(P[o[-1]])
        return o[::-1]
    ends = [p for p, v in adj.items() if len(v) == 1]; west = sorted(ends, key=lambda p: p[axis])[:2]; east = sorted(ends, key=lambda p: -p[axis])[:2]; print("ends", [(round(p[0] - E0), round(N0 - p[1])) for p in west + east])
    # Pair the ends so the two tracks share no rail.
    best = None
    for w, x in ((west, east), (west, east[::-1])):
        p = path(w[0], x[0]); ban = {(u, v) for u, v in zip(p, p[1:])} | {(v, u) for u, v in zip(p, p[1:])}; q = path(w[1], x[1], ban)
        if q and (best is None or shapely.LineString(p).length + shapely.LineString(q).length < best[0]): best = (shapely.LineString(p).length + shapely.LineString(q).length, p, q)
    stops = {}
    for r in load("infrastructure", ["names", "class"]):
        if r["class"] == "railway_station" and name(r): stops[name(r)] = r["g"].centroid
    decks = [(shapely.LineString([p[:2] for p in d["P"]]), np.asarray(d["y"], float)) for d in F["decks"] if d["cls"] == "rail"]; T = shapely.STRtree([d[0] for d in decks]); tun = [shapely.ops.substring(s["g"], x, y, normalized=True) for s in R for x, y in s["tunnel"]]; TT = shapely.unary_union(tun) if tun else None
    tracks = []; ST = shapely.STRtree([q["g"] for q in F["segs"]]); segs = (ST, F["segs"])
    for t in best[1:]:
        g = shapely.LineString(t); inside = np.array([s for s in np.arange(0, g.length, STEP) if on(g.interpolate(s))])
        if len(inside) < 300: return []
        run = max(np.split(inside, np.nonzero(np.diff(inside) > 60)[0] + 1), key=len)        # the longest stretch on this map
        P = np.array([g.interpolate(s).coords[0] for s in run]); y = terrain_y(lat, P[:, 0], P[:, 1]).astype(float); under = np.zeros(len(P), bool)
        for i, p in enumerate(P):
            q = Point(p); k = [decks[j] for j in T.query(q.buffer(1.2)) if decks[j][0].distance(q) < 1.2]
            if k: l, h = min(k, key=lambda d: d[0].distance(q)); c = np.r_[0, np.cumsum(np.hypot(*np.diff(np.array(l.coords), axis=0).T))]; y[i] = np.interp(l.project(q), c, h)
            if TT is not None and TT.distance(q) < .8: under[i] = True
        ok = np.nonzero(~under)[0]; base = np.interp(np.arange(len(y)), ok, y[ok]); d = np.minimum.reduce([np.abs(np.arange(len(y))[:, None] - ok).min(1)]) * STEP; y = base - np.where(under, np.minimum(d * .05, 7), 0)
        # A train cannot follow every bump: 5.5% at most, then a 40 m average.
        for o in (range(1, len(y)), range(len(y) - 2, -1, -1)):
            for i in o: j = i - 1 if o.step > 0 else i + 1; y[i] = max(y[i], y[j] - .055 * STEP) if not under[i] else y[i]
        n = 5; y = np.convolve(np.pad(y, n, "edge"), np.ones(2 * n + 1) / (2 * n + 1), "valid"); L = shapely.LineString(P); S = sorted([round(L.project(c), 1), k] for k, c in stops.items() if L.distance(c) < 45)
        S = [[apart(L, s, y, F, lat, len(tracks), segs), k] for s, k in S]
        tracks.append(dict(line=title, to=[up, down][len(tracks)], pts=[[round(p[0] - E0, 2), round(N0 - p[1], 2), round(h, 2)] for p, h in zip(P, y)], stops=S)); print(len(P), "samples", round(L.length), "m; steepest", round(np.abs(np.diff(y)).max() / STEP, 3), S)
    return tracks if sum(len(t["stops"]) for t in tracks) >= 4 else []
if __name__ == "__main__": main()
