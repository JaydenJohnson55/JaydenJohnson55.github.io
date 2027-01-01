"""Fuse vectors + DEM + lidar into world features: heights, building massing, road widths, decks, trees, furniture."""
import hashlib, json, pickle, sys, time
from collections import Counter as Counter_, defaultdict
from concurrent.futures import ProcessPoolExecutor
import numpy as np, rasterio, rasterio.features, rasterio.merge, shapely
from rasterio.transform import from_origin
from scipy import ndimage as ndi
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import substring
from config import *
from area import load, name, study, tiles, tile_box
from buildings import buildings

X0, Y0, X1, Y1 = WINDOW
W, H = X1 - X0, Y1 - Y0
TF = from_origin(X0, Y1, 1, 1)
MSL = 0.8                      # mean sea level in NAVD88 at Santa Monica (NOAA 9410840), rounded

def dem():
    f = WORK / "dem1m.npy"
    if f.exists(): return np.load(f)
    srcs = [rasterio.open(RAW / "dem" / f"{t}.tif") for t in DEM_TILES]
    a, _ = rasterio.merge.merge(srcs, bounds=(X0, Y0, X1, Y1), res=1, nodata=-9999)
    a = a[0]; np.save(f, a); return a

def sample(a, x, y):
    i = np.clip((np.asarray(x) - X0).astype(int), 0, W - 1); j = np.clip((Y1 - np.asarray(y)).astype(int), 0, H - 1)
    return a[j, i]

def bowl_profile(t, x, z, A=147, B=122, rings=40, sectors=24):
    """Seat height by distance from the field and direction, as medians. Things standing in the bowl on the day of the flight disappear. The open east end copies the seats beside it, up to street level."""
    r = np.hypot(x / A, z / B); a = (np.arctan2(z / B, x / A) / (2 * np.pi) * sectors) % sectors; P = np.full((sectors, rings), np.nan)
    for s in range(sectors):
        near = np.abs((a - s + sectors / 2) % sectors - sectors / 2) < .75
        for k in range(rings):
            v = t[near & (np.abs(r - (k + .5) / rings) < .5 / rings)]
            if len(v) > 3: P[s, k] = np.median(v)
    with np.errstate(all="ignore"): import warnings; warnings.simplefilter("ignore"); side = np.nanmedian(P[[3, 4, sectors - 4, sectors - 3]], 0)
    for s in (0, 1, 2, sectors - 2, sectors - 1): P[s] = np.minimum(side, 55.0)
    P = np.array([np.interp(np.arange(rings), np.nonzero(~np.isnan(p))[0], p[~np.isnan(p)]) for p in P]); P = np.maximum.accumulate(ndi.median_filter(np.vstack([P[-2:], P, P[:2]]), (3, 3), mode="nearest")[2:-2], 1); P = ndi.gaussian_filter(P, (.6, .6), mode=("wrap", "nearest"))
    return ndi.map_coordinates(np.vstack([P, P[:1]]), [a, np.clip(r * rings - .5, 0, rings - 1)], order=1, mode="nearest"), P

def bowls(d, top):
    """Open stadium bowls are filled in on the ground model. Their seats and sunken field are real ground, so they come from the lidar surface."""
    for r in load("land_use", ["names", "class"]):
        if r["class"] != "stadium" or "Coliseum" not in (name(r) or "") or r["g"].area < 5e4: continue
        x0, y0, x1, y1 = map(int, r["g"].bounds); j0, j1, i0, i1 = int(Y1) - y1 - 5, int(Y1) - y0 + 5, x0 - int(X0) - 5, x1 - int(X0) + 5; g = d[j0:j1, i0:i1]; t = ndi.median_filter(np.where(top[j0:j1, i0:i1] < 0, g, top[j0:j1, i0:i1]), 7)
        yy, xx = np.mgrid[y1 + 4.5:y1 + 4.5 - t.shape[0]:-1, x0 - 4.5:x0 - 4.5 + t.shape[1]][:, :t.shape[0], :t.shape[1]]; oval = ((xx - (E0 + 19071)) / 147) ** 2 + ((yy - (N0 - 531)) / 122) ** 2 < 1      # read off the scan; keeps the trees outside the gates out
        t = np.minimum(t, 78.5); t, prof = bowl_profile(t, xx - (E0 + 19071), (N0 - 531) - yy); m = (np.abs(t - g) > 2.2) & oval; m = ndi.binary_opening(ndi.binary_closing(m, iterations=4), iterations=6); lab, n = ndi.label(m); big = np.argmax(ndi.sum(m, lab, range(1, n + 1))) + 1; m = ndi.binary_fill_holes(lab == big)
        d[j0:j1, i0:i1] = np.where(m, ndi.gaussian_filter(t, .8), g); np.savez(WORK / "bowl.npz", prof=prof, m=m, t=t, x0=X0 + i0, y1=Y1 - j0); print("bowl:", name(r), int(m.sum()), "m2, from", round(float(t[m].min()), 1), "to", round(float(t[m].max()), 1), "m")
    return d

def lattice(d, st, segs):
    """4 m posts over the raster window; ocean floor is a synthetic gentle slope (no bathymetry source)."""
    f = np.where(d < -50, np.nan, d); bad = np.isnan(f)
    ocean = rasterio.features.rasterize([(st["ocean"].intersection(box(X0, Y0, X1, Y1)), 1)], (H, W), transform=TF).astype(bool)
    f[bad] = 0; sm = ndi.uniform_filter(f, 3)
    dist = ndi.distance_transform_edt(ocean)
    sm = np.where(ocean, np.minimum(sm, MSL - 0.1 - np.minimum(dist * 0.035, 9)), sm)
    n = int(GRID); r = np.pad(sm, ((0, 1), (0, 1)), mode="edge")[::n, ::n]
    # A retaining wall or bank next to a road would be smeared up to 4 m into the lane by this grid. Posts whose triangles touch a
    # roadway are held to within a normal cross-fall of that road's own height, so the slope starts outside the curb.
    G = []; WD = []
    for s in segs:
        if s["cls"] not in CARS or s["sub"] == "driveway": continue
        cuts = sorted(s["bridge"] + s["tunnel"]); p = 0
        for a, b in cuts + [(1, 1)]:
            if a > p:
                g = substring(s["g"], p, a, True) if cuts else s["g"]
                if g.geom_type == "LineString": G.append(g); WD.append(s["w"] / 2)
            p = max(p, b)
    G = np.array(G); WD = np.array(WD); yy, xx = np.mgrid[0:r.shape[0], 0:r.shape[1]]; pt = shapely.points(X0 + xx.ravel() * GRID, Y1 - yy.ravel() * GRID); (a, b), q = shapely.STRtree(G).query_nearest(pt, max_distance=16, return_distance=True, all_matches=False)
    k = q < WD[b] + 2.8; a, b, q = a[k], b[k], q[k]; c = shapely.get_coordinates(shapely.line_interpolate_point(G[b], shapely.line_locate_point(G[b], pt[a]))); t = sample(d, c[:, 0], c[:, 1]); v = r.ravel(); lim = .15 + .07 * q; old = v[a]; ok = t > -50; v[a] = np.where(ok, np.clip(old, t - lim, t + lim), old); print(int((np.abs(v[a] - old) > .3).sum()), "ground posts beside roads held to road level"); r = v.reshape(r.shape)
    np.save(WORK / "lattice.npy", r.astype(np.float32)); return r

def flag_ranges(seg, flag):
    out = []
    for r in seg["road_flags"] or []:
        if flag in (r["values"] or []): out.append(tuple(r["between"] or (0, 1)))
    if seg["subtype"] == "rail":
        for r in seg["rail_flags"] or []:
            if flag in (r["values"] or []): out.append(tuple(r["between"] or (0, 1)))
    return out

DEFW = dict(motorway=22, trunk=20, primary=21, secondary=17, tertiary=12.6, residential=10.6, unclassified=10, living_street=8,
            pedestrian=8, service=5, track=3.5, cycleway=3.6, path=2.2, footway=1.8, steps=2.4, unknown=2.0)
CARS = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "service"}

def num(v):
    try: return float(str(v).split(";")[0].replace("m", "").strip())
    except (TypeError, ValueError): return None

def bike_sides(t):
    """-> (left, right) in {'', 'lane', 'track', 'shared'}, digitised direction"""
    def k(v): return "" if not v or v in ("no", "none", "separate") else "track" if "track" in v else "lane" if "lane" in v and "shared" not in v else "shared" if v in ("shared_lane", "shared", "share_busway") else ""
    both = k(t.get("cycleway:both") or t.get("cycleway"))
    L = k(t["cycleway:left"]) if "cycleway:left" in t else both; R = k(t["cycleway:right"]) if "cycleway:right" in t else both
    if t.get("oneway") == "yes" and "cycleway" in t and "cycleway:left" not in t: L = ""
    return L, R

def segments(low, lat, st):
    tags = json.loads((RAW / "osm_tags.json").read_text())["ways"]
    area = box(*st["area"].buffer(400).bounds); rows = [r for r in load("segment") if r["g"].intersects(area) and r["subtype"] != "water"]
    side = [r["g"] for r in rows if r["subclass"] == "sidewalk"]; tree = shapely.STRtree(side); out = []; meas = 0
    for r in rows:
        way = next((s["record_id"].split("@")[0] for s in r["sources"] if (s["record_id"] or "").startswith("w")), None)
        t = tags.get(way[1:], {}) if way else {}; c = r["class"] if r["subtype"] == "road" else "rail"
        one = t.get("oneway") in ("yes", "-1") ; L, R = bike_sides(t); lanes = num(t.get("lanes"))
        w = num(t.get("width")); wsrc = "osm-width" if w else "class-default"
        if not w:
            w = DEFW.get(c, 5)
            if c == "service": w = dict(alley=5.6, parking_aisle=5.5, driveway=3.6).get(r["subclass"], 5)
            if c in CARS - {"service"}:
                if lanes:
                    lw = 3.6 if c in ("motorway", "trunk") else 3.2
                    park = 0 if c in ("motorway", "trunk") or r["subclass"] == "link" else 2.3 * (1 if one else 2)
                    w = lanes * lw + park + (3 if c == "motorway" else 0) + 1.7 * ((L == "lane") + (R == "lane")); wsrc = "lanes-derived"
                    if c == "residential": w = max(w, 9.6 if not one else 7)
                elif one or r["subclass"] == "link": w = min(w, 8) if c != "motorway" or r["subclass"] == "link" else w
        # Mapped sidewalks bound the curb line: keep the curb at least 1 m inside the nearest parallel sidewalk centreline.
        if c in CARS - {"motorway", "trunk"} and r["g"].length > 25 and r["subclass"] in (None, "link"):
            pts = [r["g"].interpolate(f, True) for f in np.linspace(.2, .8, 7)]; ds = []
            for p in pts:
                q = tree.query(p, predicate="dwithin", distance=20)
                if len(q): ds.append(min(side[i].distance(p) for i in q))
            if len(ds) >= 4:
                lim = 2 * (float(np.median(ds)) - 1.0); meas += 1
                if lim < w and lim > 5: w = lim; wsrc = "sidewalk-bounded"
        out.append(dict(id=r["id"], way=way, cls=c, sub=r["subclass"] or "", name=name(r) or "", g=shapely.force_2d(r["g"]), w=round(w, 2), wsrc=wsrc, one=one, rev=t.get("oneway") == "-1",
                        lanes=int(lanes) if lanes else 0, bl=L, br=R, bridge=flag_ranges(r, "is_bridge"), tunnel=flag_ranges(r, "is_tunnel") + flag_ranges(r, "is_covered") * (c == "service"),
                        conn=[(k["connector_id"], k["at"]) for k in r["connectors"] or []], tags={k: v for k, v in t.items() if k in ("bicycle", "foot", "access", "surface", "oneway:bicycle", "crossing", "sidewalk")},
                        acc=[a["access_type"] + ":" + ",".join((a["when"] or {}).get("mode") or []) + ":" + ((a["when"] or {}).get("heading") or "") for a in r["access_restrictions"] or [] if not (a["when"] or {}).get("vehicle") and not a.get("between")]))
    print(len(out), "segments;", meas, "had sidewalks to bound the curb; tagged", sum(bool(o["tags"]) or o["lanes"] > 0 for o in out), flush=True)
    return out

def terrain_y(lat, x, y):
    """Same triangle interpolation as the runtime (cell diagonal NW->SE)."""
    u = (np.asarray(x) - X0) / GRID; v = (Y1 - np.asarray(y)) / GRID
    i = np.clip(np.floor(u).astype(int), 0, lat.shape[1] - 2); j = np.clip(np.floor(v).astype(int), 0, lat.shape[0] - 2); u = u - i; v = v - j
    a, b, c, d = lat[j, i], lat[j, i + 1], lat[j + 1, i], lat[j + 1, i + 1]
    return np.where(u >= v, a + u * (b - a) + v * (d - b), a + v * (c - a) + u * (d - c))

def lines_(g): return [g] if g.geom_type == "LineString" and g.length > .5 else [l for q in getattr(g, "geoms", []) for l in lines_(q)]

def repair_ground(segs, low, d):
    """The bare-earth DEM removes bridge approaches along with the bridge, and is too smooth across hillside roads.
    1) Near bridge ends, connected road bands that sit above the DEM in lidar are raised to the measured surface.
    2) Roads with a steep cross-fall are levelled to their own centreline."""
    d = d.copy(); lo = ndi.minimum_filter(np.where(low > 900, 999, low), 3); br = [s for s in segs if s["bridge"] and s["cls"] != "steps"]
    span = rasterio.features.rasterize([(substring(s["g"], a, b, True).buffer(s["w"] / 2 + 1, cap_style="flat"), 1) for s in br for a, b in s["bridge"] if (b - a) * s["g"].length > 1.5], (H, W), transform=TF).astype(bool)
    byc = defaultdict(list)
    for q in segs:
        if q["cls"] != "steps":
            for c, _ in q["conn"]: byc[c].append(q)
    ground = [s for s in segs if s["cls"] != "steps"]; tr = shapely.STRtree([s["g"] for s in ground]); n = 0; done = np.zeros((H, W), bool)
    for s in br:
        for a, b in s["bridge"]:
            for t in (a, b):
                p = s["g"].interpolate(t, True); x0, y1 = int(p.x) - 45, int(p.y) + 45; i, j = x0 - X0, Y1 - y1
                if i < 0 or j < 0 or i + 90 > W or j + 90 > H: continue
                # only streets joined to this bridge end (two hops) are approaches; anything else nearby may pass underneath
                hop = {id(q): q for q in (ground[k] for k in tr.query(p.buffer(2.5), predicate="intersects"))}
                for _ in range(2):
                    for q in list(hop.values()):
                        for c, at in q["conn"]:
                            if q["g"].interpolate(at, True).distance(p) < 40: hop.update({id(r): r for r in byc[c]})
                tf = from_origin(x0, y1, 1, 1); near = [q["g"].buffer(q["w"] / 2 + 1.5) for q in hop.values() if not q["tunnel"]]; under = [ground[k]["g"].buffer(ground[k]["w"] / 2 + 3.5) for k in tr.query(p.buffer(60), predicate="intersects") if id(ground[k]) not in hop and ground[k]["cls"] in CARS]
                if not near: continue
                m = rasterio.features.rasterize([(g, 1) for g in near], (90, 90), transform=tf).astype(bool) & ~span[j:j + 90, i:i + 90]
                if under: m &= ~rasterio.features.rasterize([(g, 1) for g in under], (90, 90), transform=tf).astype(bool)
                L = lo[j:j + 90, i:i + 90]; D = d[j:j + 90, i:i + 90]; m &= (L - D > .3) & (L - D < 14) & (L < 900)
                lab, _ = ndi.label(m, np.ones((3, 3))); yy, xx = np.mgrid[0:90, 0:90]; hit = set(lab[(xx - 45) ** 2 + (yy - 45) ** 2 < 36].ravel()) - {0}
                if not hit: continue
                m = np.isin(lab, list(hit)); sm = ndi.median_filter(np.where(L < 900, L, D), 5); D[m] = sm[m]; n += int(m.sum()); done[j:j + 90, i:i + 90] |= m
    k = 0; road = [s for s in segs if s["cls"] in CARS]; rt = shapely.STRtree([s["g"] for s in road])
    def own_ground(X, Y, g):
        """Cells at least as close to this way as to any other roadway: a neighbour on its own level keeps its own ground."""
        pt = shapely.points(X, Y); q = np.full(len(X), 1e9); a, b = rt.query_nearest(pt, all_matches=False); q[a] = shapely.distance(pt[a], np.array(rt.geometries)[b]); return q > shapely.distance(pt, g) - .3
    for s in segs:
        if s["cls"] not in CARS or s["tunnel"] or s["g"].length < 6: continue
        g = s["g"]; t = np.arange(0, g.length, .5); P = shapely.get_coordinates(shapely.line_interpolate_point(g, t)); T = np.gradient(P, axis=0); T /= np.maximum(np.hypot(*T.T), 1e-6)[:, None]; N = np.c_[-T[:, 1], T[:, 0]]; hw = s["w"] / 2
        e = np.abs(sample(d, P[:, 0] + hw * N[:, 0], P[:, 1] + hw * N[:, 1]) - sample(d, P[:, 0] - hw * N[:, 0], P[:, 1] - hw * N[:, 1])) / s["w"]
        steep = ndi.maximum_filter1d(e, 21) > .16
        for a, b in s["bridge"]: steep &= ~((t > a * g.length - 3) & (t < b * g.length + 3))
        if not steep.any(): continue
        e5 = np.stack([sample(d, P[:, 0] + o * N[:, 0], P[:, 1] + o * N[:, 1]) for o in np.linspace(-hw * .6, hw * .6, 7)])          # the lane band's median height ignores a wall or bank the mapped line happens to clip
        c = ndi.uniform_filter1d(ndi.median_filter(np.median(e5, 0), 41, mode="nearest"), 21, mode="nearest"); k += int(steep.sum()) // 2
        for o in np.arange(-hw - 3.5, hw + 3.6, .5):
            w = min(1, max(0, (hw + 3.5 - abs(o)) / 1.5)); X = P[steep, 0] + o * N[steep, 0]; Y = P[steep, 1] + o * N[steep, 1]; own = own_ground(X, Y, g)
            i = np.clip((X[own] - X0).astype(int), 0, W - 1); j = np.clip((Y1 - Y[own]).astype(int), 0, H - 1); d[j, i] = d[j, i] * (1 - w) + c[steep][own] * w
    # 2b) No road has a bump taller than 0.5 m that is shorter than 15 m. A running median removes those and leaves steady grades alone.
    q2 = 0
    for s in segs:
        if s["cls"] not in CARS or s["tunnel"] or s["g"].length < 16: continue
        g = s["g"]; t = np.arange(0, g.length, .5); P = shapely.get_coordinates(shapely.line_interpolate_point(g, t)); c = sample(d, P[:, 0], P[:, 1]); m = ndi.median_filter(c, min(61, len(c) // 2 * 2 - 1), mode="nearest"); f = t / g.length
        bad = np.abs(c - m) > .5
        for a, b in s["bridge"]: bad &= ~((f > a - 2 / g.length) & (f < b + 2 / g.length))
        if not bad.any(): continue
        bad = ndi.binary_dilation(bad, iterations=8); m = ndi.uniform_filter1d(m, 15, mode="nearest"); T = np.gradient(P, axis=0); T /= np.maximum(np.hypot(*T.T), 1e-6)[:, None]; N = np.c_[-T[:, 1], T[:, 0]]; hw = s["w"] / 2; q2 += int(bad.sum()) // 2
        for o in np.arange(-hw - 3, hw + 3.1, .5):
            w = min(1, (hw + 3 - abs(o)) / 1.5 + .2); X = P[bad, 0] + o * N[bad, 0]; Y = P[bad, 1] + o * N[bad, 1]; ok = own_ground(X, Y, g); i = np.clip((X[ok] - X0).astype(int), 0, W - 1); j = np.clip((Y1 - Y[ok]).astype(int), 0, H - 1); d[j, i] = d[j, i] * (1 - w) + m[bad][ok] * w
    print(q2, "m of road bumps removed")
    # 3) Lidar cannot see a road under a bridge and the DEM bulges there. Carry the road's own grade straight through.
    over = shapely.STRtree([substring(s["g"], a, b, True).buffer(s["w"] / 2 + 1.5, cap_style="flat") for s in br for a, b in s["bridge"] if (b - a) * s["g"].length > 4]); q3 = 0
    for s in segs:
        if s["cls"] in ("rail", "steps") or s["bridge"] or s["tunnel"] or s["g"].length < 20: continue
        g = s["g"]; iv = []
        for kk in over.query(g, predicate="intersects"):
            for l in lines_(g.intersection(over.geometries[kk])):
                a, b = sorted((g.project(shapely.Point(l.coords[0])), g.project(shapely.Point(l.coords[-1])))); iv.append([a - 7, b + 7])
        iv.sort(); mg = []
        for a, b in iv:
            if mg and a <= mg[-1][1] + 4: mg[-1][1] = max(mg[-1][1], b)
            else: mg.append([a, b])
        for a, b in mg:
            if a < 1 or b > g.length - 1 or b - a > 90: continue      # joins the bridge itself, or is not a simple underpass
            t = np.arange(a, b, .5); P = shapely.get_coordinates(shapely.line_interpolate_point(g, t)); T = np.gradient(P, axis=0); T /= np.maximum(np.hypot(*T.T), 1e-6)[:, None]; N = np.c_[-T[:, 1], T[:, 0]]
            ends = [float(np.median(sample(d, *shapely.get_coordinates(shapely.line_interpolate_point(g, np.linspace(max(0, e - 2), min(g.length, e + 2), 5))).T))) for e in (a, b)]; c = np.linspace(*ends, len(t)); m = s["w"] / 2 + (3 if s["cls"] in CARS else 1.2); q3 += 1
            for o in np.arange(-m, m + .1, .5):
                w = min(1, (m - abs(o)) / 1 + .3); X = P[:, 0] + o * N[:, 0]; Y = P[:, 1] + o * N[:, 1]; ok = own_ground(X, Y, g); i = np.clip((X[ok] - X0).astype(int), 0, W - 1); j = np.clip((Y1 - Y[ok]).astype(int), 0, H - 1); d[j, i] = np.where(np.abs(d[j, i] - c[ok]) < 7, d[j, i] * (1 - w) + c[ok] * w, d[j, i])
    # 3b) Wide or short-segmented crossings: fill the ground under each bridge smoothly from the same roads on either side of it.
    con = defaultdict(list)
    for s in road:
        for c_, _ in s["conn"]: con[c_].append(s)
    q4 = 0
    for poly in over.geometries:
        core = poly.buffer(-.8)
        if core.is_empty: continue
        und = [road[a] for a in rt.query(core, predicate="intersects") if not road[a]["bridge"] and not road[a]["tunnel"] and road[a]["g"].intersection(core).length > 3.5]
        if not und: continue
        ids = {id(s) for s in und}; nxt = [r for s in und for c_, _ in s["conn"] for r in con[c_] if id(r) not in ids and not r["bridge"] and not r["tunnel"]]
        x0, y0, x1, y1 = poly.bounds; x0 = int(x0) - 30; y1 = int(y1) + 30; ww = int(x1) + 30 - x0; hh = y1 - int(y0) + 30; i, j = x0 - X0, Y1 - y1
        if i < 0 or j < 0 or i + ww > W or j + hh > H or ww * hh > 900000: continue
        tf = from_origin(x0, y1, 1, 1); ras = lambda gs: rasterio.features.rasterize([(g_, 1) for g_ in gs], (hh, ww), transform=tf).astype(bool) if gs else np.zeros((hh, ww), bool)
        lane = ras([s["g"].buffer(s["w"] / 2 + 3) for s in und + nxt]); fill = ras([poly.buffer(7)]) & ras([s["g"].buffer(s["w"] / 2 + 3) for s in und]); edge = lane & ~fill & ndi.binary_dilation(fill, iterations=2)
        if edge.sum() < 8: continue
        D = d[j:j + hh, i:i + ww]; near_ = ndi.distance_transform_edt(~edge, return_distances=False, return_indices=True); v = np.where(edge, D, D[tuple(near_)]); act = fill | edge; wt = act.astype(float)
        for _ in range(500):
            num = sum(np.roll(v * wt, sft, ax) for sft, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1))); den = sum(np.roll(wt, sft, ax) for sft, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1))); v = np.where(fill & (den > 0), num / np.maximum(den, 1), v)
        D[fill] = v[fill]; q4 += int(fill.sum())
    print(q3, "underpasses graded;", q4, "m2 filled under bridges"); print(f"ground repair: {n} m2 of bridge approach restored, {k} m of hillside road levelled", flush=True); return d

def elevated_rail(segs, low, d):
    """OSM often ends the bridge tag before the viaduct ends, so rail structures are read from lidar instead."""
    for s in segs:
        if s["cls"] != "rail" or s["tunnel"] or s["g"].length < 12: continue
        t = np.arange(0, s["g"].length, 3); P = shapely.get_coordinates(shapely.line_interpolate_point(s["g"], t)); z = sample(low, P[:, 0], P[:, 1]); up = ndi.median_filter((np.where(z > 900, 0, z - sample(d, P[:, 0], P[:, 1])) > 1.0).astype(np.uint8), 9, mode="nearest"); lab, n = ndi.label(up)
        r = [(float(t[lab == k][0] / s["g"].length), float(min(1, (t[lab == k][-1] + 3) / s["g"].length))) for k in range(1, n + 1) if (lab == k).sum() > 4]
        if r: s["bridge"] = r

def extend_bridges(segs, low, d):
    """OSM bridge tags often stop at the abutment line while the cut below reaches further: follow the lidar deck until the ground meets it."""
    n = 0
    for s in segs:
        foot = s["cls"] in ("footway", "cycleway", "path", "pedestrian")
        if not (s["cls"] in CARS or foot) or not s["bridge"]: continue
        L = s["g"].length; t = np.arange(0, L + .5, 1.0); P = shapely.get_coordinates(shapely.line_interpolate_point(s["g"], t)); z = sample(low, P[:, 0], P[:, 1])
        if foot: z = np.max([np.where((q := sample(low, P[:, 0] + dx, P[:, 1] + dy)) > 900, -99, q) for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))], 0)
        up = ndi.median_filter((np.where(z > 900, 0, z - sample(d, P[:, 0], P[:, 1])) > (1.5 if foot else .5)).astype(np.uint8), 5, mode="nearest"); out = []
        for a, b in s["bridge"]:
            i, j = int(a * L), min(len(t) - 1, int(np.ceil(b * L))); i0, j0 = i, j
            while i > 0 and up[i - 1] and i0 - i < 60: i -= 1
            while j < len(t) - 1 and up[j + 1] and j - j0 < 60: j += 1
            n += i0 - i + j - j0; out.append((min(a, max(0, (i - 2) / L)) if i < i0 else a, max(b, min(1, (j + 2) / L)) if j > j0 else b))
        s["bridge"] = out
    print("bridge decks extended by", n, "m", flush=True)

def unhide(t, y, over, jump=2.2, most=90):
    """Where another deck passes overhead, lidar sees that one instead. `over` marks the samples under another bridge.
    No road jumps two metres between samples, so only a stretch that is both under a bridge and jumps is drawn straight between its two sides."""
    y = y.copy(); n = len(y); i = 1
    if not over.any(): return y
    while i < n:
        if y[i] - y[i - 1] > jump:
            j = next((j for j in range(i + 1, n) if y[j] - y[i - 1] < jump and t[j] - t[i] < most), None)
            if j is not None and over[max(0, i - 1):j + 1].any(): y[i:j] = np.interp(t[i:j], [t[i - 1], t[j]], [y[i - 1], y[j]]); i = j
            elif j is None and t[-1] - t[i] < most and i > 2 and over[i:].any() and abs(np.median(y[:i]) - y[i - 1]) < 1.5: y[i:] = y[i - 1]; break
        elif y[i - 1] - y[i] > jump and t[i] < most and over[:i].any() and n - i > 3 and np.abs(np.median(y[i:]) - y[i]) < 1.5: y[:i] = y[i]
        i += 1
    return y

def decks(segs, low, lat, d1):
    """Bridges, elevated rail and stairs: ribbon with height measured from lidar minima along the way."""
    for s in segs:      # mapped as a line; the real flight is about 12 m wide
        c = s["g"].centroid
        if s["cls"] in ("steps", "footway") and 4812 < c.x - E0 < 4882 and -6112 < N0 - c.y < -6104: s["w"] = 12.
    out = []; BR = [(i, substring(q["g"], a_, b_, True).buffer(q["w"] / 2 + 1), substring(q["g"], a_, b_, True)) for i, q in enumerate(segs) for a_, b_ in q["bridge"] if q["cls"] in CARS | {"rail"} and (b_ - a_) * q["g"].length > 8]; BT = shapely.STRtree([b[1] for b in BR])
    for si, s in enumerate(segs):
        rng = s["bridge"] if s["cls"] != "steps" else [(0, 1)]
        for a, b in rng:
            g = substring(s["g"], a, b, True)
            if g.length < 1.5 or g.geom_type != "LineString": continue
            n = max(2, int(np.ceil(g.length / (1.5 if s["cls"] == "steps" else 3))) + 1); t = np.linspace(0, g.length, n)
            P = shapely.get_coordinates(shapely.line_interpolate_point(g, t)); D = np.gradient(P, axis=0); D /= np.maximum(np.hypot(*D.T), 1e-6)[:, None]; N = np.c_[-D[:, 1], D[:, 0]]
            hw = s["w"] / 2; thin = s["w"] < 4.5 and s["cls"] != "steps"; off = np.linspace(-hw - .9, hw + .9, 7) if thin else np.linspace(-hw * .7, hw * .7, 7); z = np.stack([sample(low, P[:, 0] + o * N[:, 0], P[:, 1] + o * N[:, 1]) for o in off], 1)
            z = np.where((z > 900) | (z < -5), np.nan, z); ty = terrain_y(lat, P[:, 0], P[:, 1])
            with np.errstate(all="ignore"): y = np.nanpercentile(z, 85 if thin else 60, axis=1)
            y = np.where(np.isnan(y), np.interp(t, t[~np.isnan(y)], y[~np.isnan(y)]) if (~np.isnan(y)).any() else ty, y)
            if s["cls"] != "steps":
                # Only a bridge whose centre line crosses this one is overhead. The road beside a bridge sidewalk is not.
                other = [BR[k][1] for k in BT.query(g, predicate="intersects") if BR[k][0] != si and BR[k][2].crosses(g)]
                y = unhide(t, y, shapely.contains_xy(shapely.unary_union(other), P[:, 0], P[:, 1]) if other else np.zeros(n, bool))
            k = 5 if n > 6 else 3; y = ndi.median_filter(y, k, mode="nearest"); y = ndi.uniform_filter1d(y, k, mode="nearest"); y = np.maximum(y, ty + 0.02)
            if s["cls"] == "steps":      # trees and railings above a stair are not the stair
                e0, e1 = float(np.median(y[:2])), float(np.median(y[-2:])); e0 = ty[0] if e0 - ty[0] > 2.5 and y[len(y) // 3] < e0 - 1 else e0; e1 = ty[-1] if e1 - ty[-1] > 2.5 and y[-len(y) // 3] < e1 - 1 else e1; y = np.maximum(np.minimum(y, max(e0, e1) + .15), ty + .02)
            if s["cls"] == "steps":      # lawns and paths are drawn a kerb above the survey, so clear that over the whole width, or the hillside shows through the edges of a wide flight
                wide = np.max([terrain_y(lat, P[:, 0] + o * N[:, 0], P[:, 1] + o * N[:, 1]) for o in np.linspace(-hw, hw, max(3, int(s["w"]) + 1))], 0); y = np.maximum(y, np.minimum(wide, ty + .6) + CURB + .04)
            out.append(dict(seg=si, cls=s["cls"], w=s["w"], P=P, N=N, y=y, ty=ty, a=a, b=b))
    # Two tracks on one viaduct are level with each other. Where lidar missed the deck under one of them, take the other's height.
    R = [d for d in out if d["cls"] == "rail"]; XY = np.vstack([d["P"] for d in R]) if R else np.zeros((0, 2)); Y = np.concatenate([d["y"] for d in R]) if R else np.zeros(0); own = np.concatenate([np.full(len(d["y"]), i) for i, d in enumerate(R)]) if R else np.zeros(0); DR = np.vstack([np.c_[d["N"][:, 1], -d["N"][:, 0]] for d in R]) if R else np.zeros((0, 2)); n = 0
    for i, d in enumerate(R):
        y = d["y"].copy()
        for k, (p, t) in enumerate(zip(d["P"], np.c_[d["N"][:, 1], -d["N"][:, 0]])):
            v = XY - p; al = np.abs(v @ t); ac = np.abs(v @ [-t[1], t[0]]); m = (own != i) & (al < 2.2) & (ac > 3) & (ac < 13) & (np.abs(DR @ t) > .97) & (Y - y[k] > .3) & (Y - y[k] < 4)
            if m.any(): y[k] = Y[m].max(); n += 1
        if (y != d["y"]).any(): d["y"] = ndi.uniform_filter1d(y, 3, mode="nearest")
    print(n, "points of sagging track raised to the track beside them", flush=True)
    # Weld shared ends: bridge pieces meeting at one point must agree on height; free ends run 7 m onto solid ground.
    ends = defaultdict(list)
    for d in out:
        for e in (0, -1): ends[tuple(np.round(d["P"][e], 1))].append((d, e))
    def shift(d, e, dl):
        m = len(d["y"]); L = min(m, max(2, int(abs(dl) / .25) + 2)); w = np.zeros(m); r = np.linspace(1, 0, L)
        if e == 0: w[:L] = r
        else: w[-L:] = r[::-1]
        d["y"] = d["y"] + dl * w
    free = []
    for v in ends.values():
        if len(v) > 1:
            h = float(np.mean([d["y"][e] for d, e in v]))
            for d, e in v: shift(d, e, h - d["y"][e])
        else: free += v
    for d, e in free:
        off = 0 if d["cls"] in CARS | {"rail"} else CURB
        if d["cls"] == "steps":
            shift(d, e, d["ty"][e] + off - d["y"][e]); continue
        T = d["P"][e] - d["P"][1 if e == 0 else -2]; T /= np.hypot(*T) or 1; R = np.array([3, 5, 7] if d["w"] < 4.5 else np.arange(3, 31, 1.5)); X = np.array([d["P"][e] + T * q for q in R]); g = terrain_y(lat, X[:, 0], X[:, 1])
        ok = np.nonzero(np.abs(g + off - d["y"][e]) < .25 + .07 * R)[0]
        if not len(ok): d["open_end"] = True; continue          # no ground at deck level: report it, do not fake a ramp
        k = max(1, int(ok[0]))
        if d["w"] >= 4.5:                                         # carry the deck past any dip the 4 m grid leaves behind the abutment
            bad = np.nonzero(np.abs(g + off - d["y"][e]) >= .25 + .07 * R)[0]; bad = bad[bad < len(R) - 1]
            if len(bad): k = int(ok[ok > bad[-1]][0]) if (ok > bad[-1]).any() else k
        X, g, R = X[:k + 1], g[:k + 1], R[:k + 1]; t = R / R[-1]; y = d["y"][e] * (1 - t) + (g[-1] + off + .015) * t; y = np.maximum(y, g + off + .015); N = np.repeat(d["N"][e][None], len(R), 0)
        if e == 0: d["P"] = np.vstack([X[::-1], d["P"]]); d["N"] = np.vstack([N, d["N"]]); d["y"] = np.r_[y[::-1], d["y"]]; d["ty"] = np.r_[g[::-1], d["ty"]]
        else: d["P"] = np.vstack([d["P"], X]); d["N"] = np.vstack([d["N"], N]); d["y"] = np.r_[d["y"], y]; d["ty"] = np.r_[d["ty"], g]
    print("deck ends without ground at deck level:", sum("open_end" in d for d in out), [(segs[d["seg"]]["cls"], segs[d["seg"]]["name"], [round(float(q)) for q in d["P"][0] - [E0, N0]]) for d in out if "open_end" in d][:12])
    print(len(out), "decks", flush=True); return out

# ---------------------------------------------------------------- trees & furniture
def trees(top, low, mult, cnt, d1, blds, segs, st):
    n = np.clip(top - d1, 0, 60); n[top < -900] = 0
    bm = rasterio.features.rasterize([(b["g"].buffer(1.2), 1) for b in blds], (H, W), transform=TF).astype(bool)
    dk = rasterio.features.rasterize([(s["g"].buffer(s["w"] / 2 + 3), 1) for s in segs if s["bridge"]] or [(Point(0, 0).buffer(1), 1)], (H, W), transform=TF).astype(bool)
    pw = [r["g"].buffer(2) for r in load("infrastructure", ["class"]) if r["class"] in ("power_line",) and r["g"].intersects(box(X0, Y0, X1, Y1))]
    if pw: dk |= rasterio.features.rasterize([(p, 1) for p in pw], (H, W), transform=TF).astype(bool)
    veg = (n > 2.8) & ~bm & ~dk; veg &= ndi.uniform_filter(((mult > 0) & veg).astype(np.float32), 5) > .12     # leaves split pulses; walls and poles rarely do
    veg = ndi.binary_opening(veg, np.ones((2, 2))); s = ndi.gaussian_filter(np.where(veg, n, 0), 1.0)
    pk = (s == ndi.maximum_filter(s, size=5)) & (s > 2.4); big = (s == ndi.maximum_filter(s, size=9)); pk &= big | (s > 9) & (s == ndi.maximum_filter(s, size=5)) & (ndi.uniform_filter(veg.astype(np.float32), 7) < .5)
    j, i = np.nonzero(pk); lab = np.zeros((H, W), np.int32); lab[j, i] = np.arange(1, len(j) + 1)
    from skimage.segmentation import watershed
    ws = watershed(-s, lab, mask=veg); area = np.bincount(ws.ravel(), minlength=len(j) + 1)[1:]
    hgt = ndi.maximum(n, ws, np.arange(1, len(j) + 1)) if len(j) else np.array([]); ok = area >= 4
    x = X0 + i[ok] + .5; y = Y1 - j[ok] - .5; h = np.asarray(hgt)[ok]; r = np.sqrt(area[ok] / np.pi)
    palm = (h > 8) & (r < 3.0) & (h / np.maximum(r, .5) > 4.2)
    print(len(x), "trees from lidar canopy;", int(palm.sum()), "palm-shaped", flush=True)
    return np.c_[x, y, h, np.clip(r, .8, 9), palm]

# Tree record kind (one integer): bit 0 palm crown, bits 1-3 shape, bits 4-6 foliage colour, bit 7 species known, bit 8 stands in a paved tree well.
ROUND, FAN, FEATHER, CONE, UMBRELLA, COLUMN, OPEN = range(7); GREEN, DARK, GREY, LILAC, PURPLE, PINK, OLIVE = range(7)
SPECIES = [("washingtonia|brahea|trachycarpus|livistona|chamaerops", FAN, GREEN), ("phoenix|syagrus|archontophoenix|howea|butia|caryota|dypsis|cocos|jubaea|palm", FEATHER, GREEN),
    ("cedrus atlantica|cedrus libani", CONE, GREY), ("cedrus|araucaria|sequoia|picea|pinus canariensis|pinus eldarica|metasequoia|taxodium|cupressus arizonica|calocedrus", CONE, DARK),
    ("pinus", UMBRELLA, DARK), ("juniperus|cupressus|podocarpus macro|afrocarpus macro|casuarina|callitropis|hesperocyparis", COLUMN, DARK), ("ginkgo|liquidambar|lophostemon|pyrus|populus|brachychiton populneus|stenocarpus|hymenosporum|tristaniopsis|acer", COLUMN, GREEN),
    ("jacaranda", OPEN, LILAC), ("prunus cerasifera|purple", ROUND, PURPLE), ("lagerstroemia|cercis|bauhinia|chitalpa|ceiba|chorisia", ROUND, PINK),
    ("olea|metrosideros|eucalyptus|corymbia|melaleuca quin|acacia|geijera", OPEN, GREY), ("tipuana|albizia|platanus|erythrina|schinus molle|koelreuteria|gleditsia|ulmus|cassia|grevillea|robinia|dracaena|yucca", OPEN, GREEN),
    ("magnolia|ficus macro|quercus|ceratonia|eriobotrya", ROUND, DARK), ("melaleuca|callistemon|arbutus|schinus", ROUND, OLIVE)]
HRANGE = {"01-15": (2.5, 5), "15-30": (4.5, 9.5), "30-45": (9, 14), "45-60": (13.5, 18.5), "60+": (18, 34)}

def city_trees(T, top, d1):
    """Santa Monica's own street-tree inventory replaces lidar guesses wherever the two describe the same tree: surveyed trunk
    position and species from the city, height from lidar. Inventory trees lidar cannot see (planted or cut since) keep the city's size class."""
    f = RAW / "city_trees.json"
    if not f.exists(): return T
    import re; from scipy.spatial import cKDTree
    C = [(q["geometry"]["x"], q["geometry"]["y"], (q["attributes"]["botanicalname"] or "").strip().lower(), (q["attributes"]["height"] or "").strip(), (q["attributes"]["location_type"] or "").strip(), float(q["attributes"]["canopy_spread__ft_"] or 0)) for q in json.loads(f.read_text())["features"] if q.get("geometry") and isinstance(q["geometry"].get("x"), (int, float))]
    C = [c for c in C if c[2] and not re.search("vacant|stump|unknown|unsuitable", c[2]) and X0 + 9 < c[0] < X0 + W - 9 and Y1 - H + 9 < c[1] < Y1 - 9]
    n = np.clip(top - d1, 0, 60); n[top < -900] = 0; tr = cKDTree(T[:, :2]); drop = np.zeros(len(T), bool); out = []; seen = Counter_()
    for x, y, sp, hc, loc, cs in C:
        form, col = next(((a, b) for rx, a, b in SPECIES if re.search(rx, sp)), (ROUND, GREEN)); palm = form in (FAN, FEATHER); lo_, hi_ = HRANGE.get(hc, (3, 14)); j, i = int(Y1 - y), int(x - X0)
        k = tr.query([x, y], distance_upper_bound=3.2)[1]; near = float(n[j - 2:j + 3, i - 2:i + 3].max()); h = float(T[k, 2]) if k < len(T) and not drop[k] else near
        if h < 2.2 or h > hi_ * 1.9: h = (lo_ + hi_) / 2 if h > 2.2 else lo_; seen["size from inventory"] += 1
        else: seen["height from lidar"] += 1
        r = cs * .3048 / 2 if cs >= 3 else (float(T[k, 3]) if k < len(T) else h * .3)
        r = float(np.clip(r, 1.6, 3.2)) if palm else float(np.clip(r, .8, min(11, h * .85)))
        for m in tr.query_ball_point([x, y], max(2.4, r * .75)): drop[m] = True
        out.append((x, y, h, r, int(palm) | form << 1 | col << 4 | 128 | (256 if "Well" in loc else 0)))
    T = T.copy(); T[:, 4] = np.where(T[:, 4] > 0, 1 | FAN << 1, 0); print(len(out), "city trees with species;", dict(seen), ";", int(drop.sum()), "lidar crowns replaced", flush=True)
    return np.vstack([T[~drop], np.array(out)])

def city_poles(fu, st):
    """City signal poles replace OSM's intersection-centre signal points inside Santa Monica. Parking meters are added."""
    g = RAW / "city_signals.json"; m = RAW / "city_meters.json"
    if not g.exists(): return fu
    sm = st["sm"]; shapely.prepare(sm); q = lambda f, ok=lambda a: True: [(e["geometry"]["x"], e["geometry"]["y"]) for e in json.loads(f.read_text())["features"] if e.get("geometry") and isinstance(e["geometry"].get("x"), (int, float)) and ok(e["attributes"])]
    s = q(g, lambda a: "SIGNAL" in (a["pole_usage"] or "").upper()); mt = q(m) if m.exists() else []
    fu = [f for f in fu if not (f[0] == 1 and sm.contains(Point(f[1], f[2])))]; print(len(s), "city signal poles,", len(mt), "parking meters", flush=True)
    return fu + [(1, x, y) for x, y in s] + [(14, x, y) for x, y in mt]

FUR = dict(street_lamp=0, traffic_signals=1, stop=2, bus_stop=3, bench=4, bicycle_parking=5, bicycle_rental=6, fire_hydrant=7, post_box=8, waste_basket=9, drinking_water=10, bollard=11, power_pole=12, utility_pole=12, fountain=13, lighting=0, picnic_table=4)

def settle(bl):
    """Two corrections once every building is known: nothing generic stands in a modelled stadium bowl, and small buildings on a campus, in a park or on the beach are not houses."""
    f = WORK / "bowl.npz"
    if f.exists():
        z = np.load(f); m = z["m"]; x0, y1 = float(z["x0"]), float(z["y1"]); poly = shapely.unary_union([shapely.geometry.shape(q) for q, v in rasterio.features.shapes(m.astype(np.uint8), mask=m, transform=from_origin(x0, y1, 1, 1)) if v]).buffer(8); shapely.prepare(poly)
        n = len(bl); bl = [b for b in bl if not poly.intersects(b["g"]) or poly.intersection(b["g"]).area < .3 * b["g"].area]; print(n - len(bl), "generic buildings removed from the stadium")
    bl = [b for b in bl if not (b["g"].area < 90 and b["g"].distance(Point(E0 + 19350, N0 + 204)) < 6)]          # a box round the statue in front of Bovard, not a building
    CT = shapely.STRtree([r["g"] for r in load("land_use", ["class", "names"]) if r["class"] in ("university", "college", "school") and r["g"].area > 2500 and "Village" not in (name(r) or "")])
    G = [r["g"] for t in ("land_use", "land") for r in load(t, ["class"]) if r["class"] in ("university", "college", "school", "park", "beach", "garden", "recreation_ground", "golf_course", "stadium") and r["g"].area > 2500]; T = shapely.STRtree(G); k = 0
    for b in bl:
        if b["sty"] == 2 and len(CT.query(b["g"].representative_point(), predicate="within")) and "village" not in (b["name"] or "").lower(): b["sty"] = 4; k += 1
        if b["sty"] in (0, 6, 8) and len(T.query(b["g"].representative_point(), predicate="within")): b["sty"] = 4; k += 1
    print(k, "small buildings on campuses, in parks and on beaches are no longer drawn as houses or garages"); return bl

if __name__ == "__main__":
    t0 = time.time(); st = study(); d = dem()
    z = np.load(WORK / "lidar.npz"); top, low, mult, cnt = z["top"], z["low"], z["mult"], z["cnt"]; low = np.where(low > 900, -999, low)
    dd = np.where(d < -50, 0, d)
    segs = segments(low, None, st); L9 = np.where(low < -900, 9999, low); elevated_rail(segs, L9, dd); extend_bridges(segs, L9, dd); d = np.where(d < -50, d, repair_ground(segs, L9, dd)); dd = np.where(d < -50, 0, d); d = bowls(d, top); dd = np.where(d < -50, 0, d); lat = lattice(d, st, segs)
    dk = decks(segs, np.where(low < -900, 9999, low), lat, dd)
    bl = settle(buildings(low, dd, st, segs)); tr = city_trees(trees(top, low, mult, cnt, dd, bl, segs, st), top, dd)
    fu = [(FUR[r["class"]], r["g"].centroid.x, r["g"].centroid.y) for r in load("infrastructure", ["class"]) if r["class"] in FUR and r["g"].geom_type in ("Point", "Polygon")]
    fu = city_poles(fu, st)
    pickle.dump(dict(segs=segs, decks=dk, blds=bl, trees=tr, furn=np.array(fu)), open(WORK / "features.pkl", "wb")); print(f"done {time.time()-t0:.0f}s")
