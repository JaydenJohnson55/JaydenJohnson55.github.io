from shapely.geometry import Point
"""Accuracy report. Reads the SHIPPED tiles and compares them with sources that did not produce the value under test.
Sampling is stratified over tiles with a fixed seed so the report can be reproduced."""
import gzip, json, struct
import duckdb, numpy as np, shapely
from pyproj import Geod, Transformer
import rasterio.features
from rasterio.transform import from_origin
from config import *
from area import load, tile_box, tiles
from s04_prepare import X0, Y1, W, H, sample, terrain_y

rng = np.random.default_rng(90401); T = tiles(); g = Geod(ellps="GRS80"); inv = Transformer.from_crs(CRS, 4326, always_xy=True)
CT = dict(i2="<i2", u2="<u2", u1="u1", i4="<i4", u4="<u4")
def tile(t):
    b = gzip.decompress((OUT / "tiles" / f"{t[0]}_{t[1]}.bin").read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n])["s"]
    return {k: np.frombuffer(b, CT[ty], c, 4 + n + o) for k, (o, c, ty) in h.items()}
def q(a, *p): return [round(float(v), 3) for v in np.percentile(a, p)]
R = {}
# 1. Scale: world length of routing edges vs WGS84 geodesic length
nav = json.loads(gzip.decompress((OUT / "nav.json.gz").read_bytes())); E = [e for e in nav["edges"] if e[5] > 40]; r = []; ab = []
for i in rng.choice(len(E), 1500, replace=False):
    p = np.cumsum(np.array(E[i][6]).reshape(-1, 2), 0) / 10; lo, la = inv.transform(E0 + p[:, 0], N0 - p[:, 1]); w = np.hypot(*np.diff(p, axis=0).T).sum(); d = g.line_length(lo, la); r.append(w / d); ab.append(abs(w - d))
R["scale"] = dict(samples=len(r), world_over_geodesic_median=round(float(np.median(r)), 6), p5_p95=[round(float(v), 6) for v in np.percentile(r, [5, 95])], abs_error_m_median_p95=q(ab, 50, 95), note="UTM grid scale is about 0.99982 here, so 1 game metre is 1.0002 real metres")
# 2. Terrain and 3. buildings, sampled across tiles
z = np.load(WORK / "lidar.npz"); low = z["low"]; dem = np.load(WORK / "dem1m.npy"); te = []; bh = []; shifts = []; est = tot = 0
roads = shapely.STRtree([s["g"] for s in load("segment", ["class"]) if s["class"] in ("residential", "tertiary", "secondary")])
osm = {}
for b in load("building", ["height", "id"]): osm[b["id"]] = b
bt = shapely.STRtree([b["g"] for b in osm.values()]); bl = list(osm.values())
for t in T:
    d = tile(t); h = d["height"].reshape(65, 65) / 100; bx = tile_box(*t); x0, y0, x1, y1 = bx.bounds
    for i in roads.query(bx)[:6]:
        l = roads.geometries[i].intersection(bx)
        if l.length < 20 or l.geom_type != "LineString": continue
        p = l.interpolate(rng.random(), normalized=True); u, v = (p.x - x0) / 4, (y1 - p.y) / 4; a, c = min(int(u), 63), min(int(v), 63); fu, fv = u - a, v - c; A, B, C, D = h[c, a], h[c, a + 1], h[c + 1, a], h[c + 1, a + 1]
        y = A + fu * (B - A) + fv * (D - B) if fu >= fv else A + fv * (C - A) + fu * (D - C); jj, ii = int(Y1 - p.y), int(p.x - X0); w = low[max(0, jj - 1):jj + 2, max(0, ii - 1):ii + 2]; w = w[w < 900]
        if len(w): te.append(y - float(np.median(w)))
    P = d["bpart"].reshape(-1, 9); base = P[(P[:, 7] & 16) == 0]; tot += len(base); est += int(((base[:, 7] & 4) > 0).sum())
    ring = d["bring"].reshape(-1, 2); pts = d["bpts"].reshape(-1, 2) / 50
    for k in rng.permutation(len(base))[:4]:
        b = base[k]; s, n = ring[b[0]]; poly = shapely.Polygon(np.c_[x0 + pts[s:s + n, 0], y1 - pts[s:s + n, 1]])
        if not 80 < poly.area < 3000 or b[7] & 1 or not poly.is_valid: continue
        near = [bl[i] for i in bt.query(poly.buffer(-1), predicate="intersects")]
        if len(near) == 1 and near[0]["height"] and not b[7] & 4: bh.append((int((P[P[:, 8] == b[8]][:, 3] + P[P[:, 8] == b[8]][:, 4]).max()) - b[2]) / 100 - .6 - near[0]["height"])
        if len([1 for i in bt.query(poly.buffer(5), predicate="intersects")]) > 1: continue       # isolated buildings only
        cx, cy = int(poly.bounds[0]) - 8, int(poly.bounds[3]) + 8; ww, hh = int(poly.bounds[2]) + 8 - cx, cy - int(poly.bounds[1]) + 8; j, i = Y1 - cy, cx - X0
        if min(i, j) < 0 or i + ww > W or j + hh > H: continue
        L = low[j:j + hh, i:i + ww]; up = (L < 900) & (L - dem[j:j + hh, i:i + ww] > 2.2); best = None
        for dx in np.arange(-4, 4.1, .5):
            for dy in np.arange(-4, 4.1, .5):
                m = rasterio.features.rasterize([(shapely.affinity.translate(poly, dx, dy), 1)], (hh, ww), transform=from_origin(cx, cy, 1, 1)).astype(bool); s_ = (m & up).sum() / max(1, (m | up).sum())
                if best is None or s_ > best[0] + 1e-9: best = (s_, dx, dy)
        if best[0] > .6: shifts.append((best[1], best[2], best[0]))
te = np.array(te); S = np.array(shifts); m = np.hypot(S[:, 0], S[:, 1])
R["terrain_vs_raw_lidar_on_streets_m"] = dict(samples=len(te), median=q(te, 50)[0], abs_p50_p90_p95=q(np.abs(te), 50, 90, 95), note="lowest raw lidar return near the point; parked cars and bridges create outliers")
R["footprint_vs_lidar_offset_m"] = dict(samples=len(S), median_abs=q(m, 50)[0], p90=q(m, 90)[0], mean_dx_dy=[round(float(S[:, 0].mean()), 2), round(float(S[:, 1].mean()), 2)], median_iou=q(S[:, 2], 50)[0], note="shift that best aligns an isolated OSM footprint with lidar; search window +/-4 m, 0.5 m step")
R["height_vs_osm_m"] = dict(samples=len(bh), p10_p25_p50_p75_p90=q(bh, 10, 25, 50, 75, 90), median_abs=q(np.abs(bh), 50)[0], note="ridge height above the lowest ground at the footprint, against the height in OSM/Overture; 0.6 m of buried foundation is subtracted")
R["buildings"] = dict(total=tot, lidar_heights=tot - est, estimated_heights=est, share_measured=round(1 - est / tot, 4))
# 5. FAA-surveyed runway ends (KSMO 3/21, airnav.com, data effective 2025-11-27): independent of OSM, Overture and the lidar.
from s04_prepare import terrain_y
from area import project
lat = np.load(WORK / "lattice.npy"); rw = next((r["g"] for r in load("infrastructure", ["class"]) if r["class"] == "runway" and r["g"].length > 900 and r["g"].distance(Point(365900, 3764700)) < 1500), None); R["faa_runway_ends"] = []
for nm, la, lo, ft in () if rw is None else (("3", 34 + .743782 / 60, -(118 + 27.321517 / 60), 126.5), ("21", 34 + 1.154843 / 60, -(118 + 26.835203 / 60), 169.8)):
    p = project(Point(lo, la)); e = min(p.distance(Point(c)) for c in rw.coords); y = float(terrain_y(lat, np.array([p.x]), np.array([p.y]))[0]); R["faa_runway_ends"].append(dict(runway=nm, horizontal_error_m=round(e, 2), height_error_m=round(y - ft * .3048, 2)))
(OUT.parent / "accuracy.json").write_text(json.dumps(R, indent=1)); print(json.dumps(R, indent=1))
