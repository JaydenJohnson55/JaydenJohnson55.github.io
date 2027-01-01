"""World features -> one gzip binary per 256 m tile. Format documented in docs/ARCHITECTURE.md."""
import os, gzip, json, pickle, struct, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import mapbox_earcut as earcut
import numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import substring
import rasterio.features
from rasterio.transform import from_origin
from config import *
from area import load, study, tile_box, tiles
from s04_prepare import CARS, X0, Y1, terrain_y

Q = 250.0                               # u16 units per metre inside a tile
LOT, ROAD, WALK, GRASS, SAND, PATH, PARKING, PLAZA, PITCH, SCRUB, POOL, PLAY, ALLEY, RAILBED, RAMP, YARD = range(16)
RAMP_TOP = 16                           # curb-ramp vertex at sidewalk height; RAMP is the same surface at road height
ARROW = {"left": 9, "reverse;left": 9, "left;reverse": 9, "through": 10, "right": 11, "left;through": 12, "through;left": 12, "right;through": 13, "through;right": 13, "slight_left": 9, "slight_right": 11}
VERSION = 1

def polys(g):
    if g is None or g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [p for q in getattr(g, "geoms", []) for p in polys(q)]
def lines(g):
    if g is None or g.is_empty: return []
    if g.geom_type in ("LineString", "LinearRing"): return [LineString(g.coords)]
    return [p for q in getattr(g, "geoms", []) for p in lines(q)]
def U(gs): return shapely.unary_union([g for g in gs if g is not None and not g.is_empty])

def init():
    global AIR, RWY, OSMT, HYD, F, LAT, SEG, SEGT, COVER, COVT, COVC, BT, B, JT, JR, JP, WALKT, DECKZ, PIERS, CORR
    F = pickle.load(open(WORK / "features.pkl", "rb")); LAT = np.load(WORK / "lattice.npy"); SEG = F["segs"]
    ways = json.loads((RAW / "osm_tags.json").read_text())["ways"]; OSMT = {s["way"]: ways.get(s["way"][1:], {}) for s in SEG if s["way"]}
    F["furn"] = la_furniture(F)
    HYD = {k: shapely.STRtree([Point(x, y) for q, x, y in F["furn"] if int(q) == k] + ([Point(q["geometry"]["x"], q["geometry"]["y"]) for q in json.loads((RAW / "la_stops.json").read_text())["features"]] if k == 2 and (RAW / "la_stops.json").exists() else [])) for k in (2, 3, 7)}
    # ground-level geometry of every segment (bridges and tunnels are not on the ground)
    for s in SEG:
        g = s["g"]; cut = sorted(s["bridge"] + s["tunnel"]); parts = []; p = 0
        if s["cls"] == "steps": parts = []
        else:
            for a, b in cut:
                if a > p: parts.append(substring(g, p, a, True))
                p = max(p, b)
            if p < 1: parts.append(substring(g, p, 1, True) if p else g)
        s["ground"] = shapely.MultiLineString([q for q in parts if q.geom_type == "LineString"])
    SEGT = shapely.STRtree([s["g"] for s in SEG])
    # short ribbons keep every deck close to the tile that streams it
    cut = []
    for d in F["decks"]:
        n = len(d["P"]); k = max(1, round((n - 1) / 16)); e = np.linspace(0, n - 1, k + 1).round().astype(int)
        for a, b in zip(e[:-1], e[1:]): cut.append({**d, "P": d["P"][a:b + 1], "N": d["N"][a:b + 1], "y": d["y"][a:b + 1], "ty": d["ty"][a:b + 1]})
    F["decks"] = cut
    for d in cut: d["poly"] = LineString(d["P"]).buffer(d["w"] / 2 + .4, cap_style="flat")
    global DT_, GAPS; GAPS = rail_gaps(cut); DT_ = shapely.STRtree([d["poly"] for d in cut])
    COVER = []; COVC = []
    LU = {("park", None): GRASS, (None, "pitch"): PITCH, (None, "grass"): GRASS, (None, "garden"): GRASS, (None, "playground"): PLAY, (None, "dog_park"): GRASS, (None, "pedestrian"): PLAZA, (None, "plaza"): PLAZA,
          (None, "recreation_ground"): GRASS, (None, "track"): PITCH, (None, "golf_course"): GRASS, (None, "fairway"): GRASS, (None, "green"): GRASS, (None, "cemetery"): GRASS, (None, "village_green"): GRASS, (None, "allotments"): SCRUB, (None, "meadow"): GRASS}
    COVER.append(shapely.box(E0 + 4814, N0 + 6103, E0 + 4880, N0 + 6115)); COVC.append(PLAZA)      # Janss Steps: the landings are as wide as the flights
    for r in load("land_use", ["class", "subtype"]):
        k = LU.get((None, r["class"]), LU.get((r["subtype"], None)))
        if k is not None and polys(r["g"]): COVER.append(r["g"]); COVC.append(k)
    for r in load("land", ["class", "subtype"]):
        k = {"sand": SAND, "beach": SAND, "grass": GRASS, "scrub": SCRUB, "wood": SCRUB, "forest": GRASS, "shrub": SCRUB}.get(r["class"])
        if k is not None and polys(r["g"]): COVER.append(r["g"]); COVC.append(k)
    for r in load("water", ["class", "subtype"]):
        if r["class"] in ("swimming_pool", "pond", "reflecting_pool", "basin") and polys(r["g"]): COVER.append(r["g"]); COVC.append(POOL)
    global BOWL; BOWL = Polygon(); f_ = WORK / "bowl.npz"
    if f_.exists(): z_ = np.load(f_); BOWL = shapely.unary_union([shapely.geometry.shape(q) for q, v in rasterio.features.shapes(z_["m"].astype(np.uint8), mask=z_["m"], transform=from_origin(float(z_["x0"]), float(z_["y1"]), 1, 1)) if v]).simplify(1).buffer(1); shapely.prepare(BOWL)
    PIERS = []; AIR = []; RWY = []
    for r in load("infrastructure", ["class", "subtype", "names", "surface"]):
        if r["class"] == "runway" and r["g"].geom_type == "LineString": AIR.append(r["g"].buffer(22.9, cap_style="flat")); RWY.append(r["g"])      # 150 ft wide (FAA)
        if r["class"] in ("taxiway", "taxilane") and r["g"].geom_type == "LineString": AIR.append(r["g"].buffer(6))
        if r["class"] == "parking" and polys(r["g"]): COVER.append(r["g"]); COVC.append(PARKING)
        if r["class"] == "pier" and polys(r["g"]) and r["g"].centroid.y > 3763900 and r["g"].area > 300: PIERS.append(r["g"])
    COVT = shapely.STRtree(COVER); COVC = np.array(COVC)
    B = F["blds"]; BT = shapely.STRtree([b["g"] for b in B])
    deg = defaultdict(list)
    for s in SEG:
        if s["cls"] in CARS - {"service"}:
            L = s["g"].length
            for c, at in s["conn"]:
                e = 1 if at < .001 or at > .999 else 2
                deg[c].append((e, s["w"], s["g"].interpolate(at, True)))
    J = [(max(w for _, w, _ in v), v[0][2]) for v in deg.values() if sum(e for e, _, _ in v) >= 3]
    JP = [p for _, p in J]; JR = [w / 2 + 1.2 for w, _ in J]; JT = shapely.STRtree(JP)

def la_furniture(F):
    """Los Angeles lists its own stop signs, with the way they face, and its signalled junctions. The app draws those stop signs itself, so mapped ones beside them go.
    Signals are listed as one point per junction; a pole goes at the far right corner of each approach, as the city does, unless signals are mapped there already."""
    A = np.asarray(F["furn"], float)
    if not (RAW / "la_stops.json").exists(): return A
    J = lambda n: [(q["geometry"]["x"], q["geometry"]["y"]) for q in json.loads((RAW / f"{n}.json").read_text())["features"] if q.get("geometry")]
    T = shapely.STRtree([Point(p) for p in J("la_stops")]); keep = np.array([not (int(k) == 2 and len(T.query(Point(x, y).buffer(18), predicate="intersects"))) for k, x, y in A]); A = A[keep]; gone = int((~keep).sum())
    old = shapely.STRtree([Point(x, y) for k, x, y in A if int(k) == 1]) if (A[:, 0] == 1).any() else None; R = [s for s in F["segs"] if s["cls"] in ("primary", "secondary", "tertiary", "residential", "unclassified", "trunk") and not s["tunnel"]]; RT = shapely.STRtree([s["g"] for s in R]); new = []
    for x, y in J("la_signals"):
        c = Point(x, y)
        if old is not None and len(old.query(c.buffer(38), predicate="intersects")): continue
        arms = []
        for i in RT.query(c.buffer(26), predicate="intersects"):
            s = R[i]; g = s["g"]; k = g.project(c)
            for d in (-1, 1):       # each way out of the junction along this street
                far = k + d * 30
                if 0 <= far <= g.length or (d > 0 and g.length - k > 14) or (d < 0 and k > 14):
                    p, q = g.interpolate(k), g.interpolate(min(g.length, max(0, far))); u = np.array([q.x - p.x, q.y - p.y]); u /= np.hypot(*u) or 1
                    inbound = not s["one"] or (d < 0) != s["rev"]
                    if all(u @ v[0] < .8 for v in arms): arms.append((u, s["w"], inbound))
        if len(arms) < 3: continue
        for u, w, inbound in arms:
            if not inbound: continue
            t = -u; r = np.array([t[1], -t[0]]); cross = max([a[1] for a in arms if abs(a[0] @ u) < .6] or [w]); new.append((1, *(np.array([x, y]) + t * (cross / 2 + 2.2) + r * (w / 2 + 1.3))))
    print(gone, "mapped stop signs replaced,", len(new), "signal poles added", flush=True); return np.vstack([A, new]) if new else A

def rail_gaps(cut):
    """Guard rails open where another way joins the bridge (shared connector), never merely where one passes below."""
    by = defaultdict(list); out = {}
    for i, s in enumerate(SEG):
        for c, _ in s["conn"]: by[c].append(i)
    for d in cut:
        if d["seg"] in out: continue
        s = SEG[d["seg"]]; o = []; e = 25 / s["g"].length
        for c, at in s["conn"]:
            if s["cls"] != "steps" and not any(a - e <= at <= b + e for a, b in s["bridge"]): continue
            p = s["g"].interpolate(at, True); o += [SEG[i]["g"].intersection(p.buffer(16)).buffer(SEG[i]["w"] / 2 + 1) for i in by[c] if i != d["seg"]]
        out[d["seg"]] = U(o); shapely.prepare(out[d["seg"]])
    return out

def ground(bx):
    """Disjoint class -> polygon for one tile."""
    big = bx.buffer(40); near = [SEG[i] for i in SEGT.query(big)]; bl = [B[i]["g"] for i in BT.query(big)]; blu = U(bl)
    road = []; alley = []; path = []; walk = []; plaza = []; rail = []; comroad = []; resroad = []
    for s in near:
        g = s["ground"].intersection(big); c = s["cls"]
        if g.is_empty: continue
        w = s["w"] / 2
        if c == "service": (alley if s["sub"] in ("alley", "driveway") else road).append(g.buffer(w, cap_style="round", quad_segs=3))
        elif c in CARS:
            p = g.buffer(w, quad_segs=4); road.append(p)
            if c not in ("motorway", "trunk") and s["sub"] != "link": (comroad if c in ("primary", "secondary") else resroad).append(g.buffer(w, cap_style="flat"))
        elif c == "rail": rail.append(g.buffer(1.75, cap_style="flat"))
        elif c == "pedestrian": plaza.append(g.buffer(9, cap_style="flat"))
        elif c in ("cycleway", "path", "track"): path.append(g.buffer(w))
        elif c == "footway": walk.append(g.buffer(.9 if s["sub"] != "crosswalk" else 1.2))
        elif c == "unknown": walk.append(g.buffer(.8))
    for i in DT_.query(big):                                       # a "bridge" that rests on the ground (California Incline) is road surface, not a lot under a deck
        d = F["decks"][i]
        if d["cls"] in CARS:
            low = np.abs(d["y"] - d["ty"]) < .45; j = np.nonzero(low[1:] & low[:-1])[0]
            if len(j): road.append(U([LineString(d["P"][q:q + 2]).buffer(d["w"] / 2 + .2) for q in j]))
    pr = U([p.intersection(big) for p in PIERS]); under = U([b["g"] for b in (B[i] for i in BT.query(big)) if not b["open"] and not pr.contains(b["g"].centroid)])
    fast = U([s["ground"].buffer(s["w"] / 2, quad_segs=4) for s in near if s["cls"] in ("motorway", "trunk")]); slow = U([g for g in road if not fast.contains(g.centroid)]) if not fast.is_empty else U(road)
    # Bank between a freeway and the street above it stays bank: gaps are only closed among roads of the same kind.
    R = shapely.unary_union([U([slow]).buffer(2.5, quad_segs=3).buffer(-2.5, quad_segs=3), U([fast]).buffer(2.5, quad_segs=3).buffer(-2.5, quad_segs=3)]); R = R.difference(under.buffer(.25))
    # A mapped sidewalk is better evidence than an assumed road width: where one runs along inside the drawn road, the curb moves in.
    core = U([s["ground"].buffer(max(3.2 if not s["one"] else 2.6, s["w"] / 2 - 3.2), quad_segs=3) for s in near if s["cls"] in CARS and s["sub"] not in ("alley", "driveway")])
    keep = [l.buffer(1.15) for s in near if s["cls"] == "footway" and s["sub"] not in ("crosswalk", "cycle_crossing") for l in lines(s["ground"].intersection(R).difference(core)) if l.length > 16]
    # Closing afterwards removes short bulges that would leave the curb jutting into a lane.
    if keep: R = R.difference(U(keep)).buffer(2.2, quad_segs=2).buffer(-2.6, quad_segs=2).buffer(.4, quad_segs=2).intersection(R)
    AL = U(alley).difference(under.buffer(.1)).difference(R)
    com = U(comroad).buffer(3.7); res = U(resroad).buffer(1.4)
    out = {}; used = shapely.unary_union([R, AL])
    out[ROAD] = R; out[ALLEY] = AL; pads = []; global DOMES; DOMES = []
    for s in near:
        if s["sub"] != "crosswalk": continue
        for l in lines(s["ground"].intersection(R)):
            if not 3 <= l.length <= 60: continue
            for f, e in ((l.interpolate(1), l.interpolate(0)), (l.interpolate(l.length - 1), l.interpolate(l.length))):
                u = np.array([e.x - f.x, e.y - f.y]); u /= np.hypot(*u) or 1; e = np.array([e.x, e.y]); pads.append(LineString([e - u * .6, e + u * 1.35]).buffer(.75, cap_style="flat")); DOMES.append((e, u))
    ramp = U(pads).difference(used).difference(under.buffer(.3))
    if not ramp.is_empty: out[RAMP] = ramp; used = shapely.unary_union([used, ramp])
    def put(c, g):
        nonlocal used
        g = g.difference(used); out[c] = shapely.unary_union([out[c], g]) if c in out else g; used = shapely.unary_union([used, g])
    cov = defaultdict(list)
    for i in COVT.query(big): cov[int(COVC[i])].append(COVER[i].intersection(big))
    cv = {k: U(v) for k, v in cov.items()}; sand = cv.get(SAND, Polygon())
    air = U([g.intersection(big) for g in AIR])
    if not air.is_empty: put(PARKING, air)
    put(PATH, U(path)); put(WALK, U(walk)); put(RAILBED, U(rail)); put(PLAZA, shapely.unary_union([U(plaza), cv.get(PLAZA, Polygon())]).difference(sand))
    if not pr.is_empty: put(SAND, pr.buffer(6).difference(cv.get(PARKING, Polygon())))      # open beach under the pier
    put(WALK, com.difference(sand)); put(GRASS, res.difference(sand).difference(shapely.unary_union([cv.get(PARKING, Polygon())])))
    # The strip between a sidewalk and its curb is a planted parkway on residential streets.
    edge = shapely.unary_union([R, out.get(WALK, Polygon())]); put(GRASS, edge.buffer(3, quad_segs=2).buffer(-3.05, quad_segs=2).difference(edge).intersection(U(resroad).buffer(9)).difference(shapely.unary_union([sand, cv.get(PARKING, Polygon()), under.buffer(.3)])))
    if not BOWL.is_empty and BOWL.intersects(big): put(PITCH, cv.get(PITCH, Polygon()).intersection(BOWL)); put(PLAZA, BOWL.intersection(big))      # stadium seats are concrete, not lawn
    for k in (POOL, PLAY, PITCH, PARKING, GRASS, SCRUB, SAND): put(k, cv.get(k, Polygon()))
    homes = [B[i] for i in BT.query(big) if B[i]["sty"] in (0, 8) or B[i]["sty"] == 1 and B[i]["g"].area < 500]
    put(YARD, U([b["g"].buffer(9, quad_segs=2) for b in homes]))
    # Bare ground too steep to pave is planted: without this, hillsides look like poured concrete.
    gx, gy = np.meshgrid(np.arange(big.bounds[0], big.bounds[2], 4.) + 2, np.arange(big.bounds[1], big.bounds[3], 4.) + 2); e = 3.; gx, gy = gx.ravel(), gy.ravel(); sl = np.hypot(terrain_y(LAT, gx + e, gy) - terrain_y(LAT, gx - e, gy), terrain_y(LAT, gx, gy + e) - terrain_y(LAT, gx, gy - e)) / (2 * e); k_ = sl > .17
    if k_.any(): put(SCRUB, shapely.union_all(shapely.box(gx[k_] - 2, gy[k_] - 2, gx[k_] + 2, gy[k_] + 2)).buffer(2.2, quad_segs=2).buffer(-1.8, quad_segs=2))
    put(LOT, big)
    out = {k: shapely.make_valid(shapely.set_precision(v.intersection(bx), .004)) for k, v in out.items()}
    # near-surface land under the ocean and unclassified shore reads as sand
    oc = OCEAN.intersection(bx)
    if not oc.is_empty: out[SAND] = shapely.unary_union([out.get(SAND, Polygon()), out[LOT].intersection(oc)]); out[LOT] = out[LOT].difference(oc)
    return out, under, near

def steep(x, y):
    """No street is steeper than 45%. Ground like that inside a road outline is an abutment or retaining wall smeared by the 4 m grid."""
    x = np.atleast_1d(np.asarray(x, float)); y = np.atleast_1d(np.asarray(y, float)); e = .8
    return np.hypot(terrain_y(LAT, x + e, y) - terrain_y(LAT, x - e, y), terrain_y(LAT, x, y + e) - terrain_y(LAT, x, y - e)) / (2 * e) > .45

def triangulate(cls, ox, oy, under):
    """Clip every class polygon to the 4 m terrain triangles so ground drapes exactly, with no overlap or z-fighting."""
    n = int(TILE / GRID); V = []; C = []; I = []; vid = {}
    gx, gz = np.meshgrid(np.arange(n), np.arange(n)); gx = gx.ravel(); gz = gz.ravel()
    x = ox + gx * GRID; y = oy - gz * GRID; cells = shapely.box(x, y - GRID, x + GRID, y)
    up = shapely.prepare(under); hid = shapely.contains_properly(under, cells) if not under.is_empty else np.zeros(n * n, bool)
    def vert(px, py, c):
        k = (int(round(min(max(px - ox, 0), TILE) * Q)), int(round(min(max(oy - py, 0), TILE) * Q)), c)
        j = vid.get(k)
        if j is None: j = vid[k] = len(V); V.append(k[:2]); C.append(c)
        return j
    tot = 0
    for c, G in cls.items():
        ps = polys(G)
        if not ps: continue
        G = shapely.MultiPolygon(ps); shapely.prepare(G); full = shapely.contains(G, cells) & ~hid; part = shapely.intersects(G, cells) & ~full & ~hid
        wall = {}
        if c == ROAD:                                                # third points of the two triangles in each cell
            on = np.nonzero(full | part)[0]; w1 = steep(x[on] + GRID * .67, y[on] - GRID * .33); w2 = steep(x[on] + GRID * .33, y[on] - GRID * .67); wall = {int(k): (a_, b_) for k, a_, b_ in zip(on, w1, w2) if a_ or b_}
        for q in np.nonzero(full)[0]:
            if int(q) in wall:
                k1, k2 = (LOT if f_ else c for f_ in wall[int(q)]); nw, ne, se, sw = (x[q], y[q]), (x[q] + GRID, y[q]), (x[q] + GRID, y[q] - GRID), (x[q], y[q] - GRID)
                I += (vert(*nw, k1), vert(*se, k1), vert(*ne, k1), vert(*nw, k2), vert(*sw, k2), vert(*se, k2)); continue
            a, b, d, e = vert(x[q], y[q], c), vert(x[q] + GRID, y[q], c), vert(x[q] + GRID, y[q] - GRID, c), vert(x[q], y[q] - GRID, c)
            I += (a, d, b, a, e, d)                     # diagonal NW->SE, counter-clockwise seen from above
        q = np.nonzero(part)[0]
        if not len(q): continue
        t1 = np.stack([np.c_[x[q], y[q]], np.c_[x[q] + GRID, y[q]], np.c_[x[q] + GRID, y[q] - GRID]], 1); t2 = np.stack([np.c_[x[q], y[q]], np.c_[x[q] + GRID, y[q] - GRID], np.c_[x[q], y[q] - GRID]], 1)
        T = shapely.polygons(np.concatenate([t1, t2])); R = shapely.intersection(T, G)
        for ti, r in enumerate(R):
            w_ = wall.get(int(q[ti % len(q)])); c_ = LOT if w_ and w_[ti // len(q)] else c
            for p in polys(r):
                if p.area < .002: continue
                co = [np.asarray(p.exterior.coords)[:-1]] + [np.asarray(h.coords)[:-1] for h in p.interiors]; f = np.concatenate(co)
                tri = earcut.triangulate_float64(f, np.cumsum([len(k) for k in co]).astype(np.uint32)); ids = [vert(a, b, c_) for a, b in f]
                for k in range(0, len(tri), 3):
                    A, Bq, D = f[tri[k]], f[tri[k + 1]], f[tri[k + 2]]; s = (Bq[0] - A[0]) * (D[1] - A[1]) - (Bq[1] - A[1]) * (D[0] - A[0])
                    if abs(s) < 1e-5: continue
                    a, b, d = ids[tri[k]], ids[tri[k + 1]], ids[tri[k + 2]]
                    if a != b and b != d and a != d: I += (a, b, d) if s > 0 else (a, d, b)
    return np.array(V, np.uint16).reshape(-1, 2), np.array(C, np.uint8), np.array(I, np.uint32)

def ribbon(ls, w, kind, out, bx, step=3.0):
    """Painted strip as quads (4 corners, local u16)."""
    x0, _, _, y1 = bx.bounds
    for l in lines(ls.intersection(bx)):
        if l.length < .15: continue
        c = np.asarray(shapely.segmentize(l, step).coords); d = np.diff(c, axis=0); L = np.hypot(*d.T); ok = L > 1e-3; d = d[ok] / L[ok, None]; a = c[:-1][ok]; b = c[1:][ok]
        if not len(d): continue
        nrm = np.c_[-d[:, 1], d[:, 0]] * w / 2; m = np.zeros((len(d) + 1, 2)); m[:-1] += nrm; m[1:] += nrm; m[1:-1] /= 2; na, nb = m[:-1], m[1:]
        for p in np.stack([a + na, b + nb, b - nb, a - na], 1):
            q = np.c_[p[:, 0] - x0, y1 - p[:, 1]]
            out.append((np.clip(q, 0, TILE) * Q).round().astype(np.uint16).ravel().tolist() + [kind])

def dashes(g, on, off):
    p = on + off
    return shapely.MultiLineString([substring(l, i * p + off / 2, i * p + off / 2 + on) for l in lines(g) for i in range(int(l.length // p))])

def furniture_marks(near, R, cls, bx, out):
    """Wear, stop lines, turn arrows, covers, stalls and ramp pads. Arrows come from OSM turn:lanes tags and STOP legends from mapped
    stop signs. Wear, manhole covers and stall spacing are generated."""
    cross = [s["g"] for s in near if s["sub"] == "crosswalk"]; ct = shapely.STRtree(cross) if cross else None; jt = JT
    def quad(p, u, length, w, kind): ribbon(LineString([p, p + u * length]), w, kind, out, bx, 99)
    def at(l, m): a, b = l.interpolate(max(0, m - .5)), l.interpolate(min(l.length, m + .5)); u = np.array([b.x - a.x, b.y - a.y]); return np.array(l.interpolate(m).coords[0][:2]), u / (np.hypot(*u) or 1)
    for g in RWY:
        if not g.intersects(bx): continue
        ribbon(dashes(g, 36.6, 24.4), .9, 0, out, bx)
        for o in (-22, 22): ribbon(g.offset_curve(o), .9, 0, out, bx)
        for m0, d in ((6, 1), (g.length - 6, -1)):                 # threshold bars
            p, u = at(g, m0)
            for k in range(-5, 7): quad(p + np.array([-u[1], u[0]]) * (k - .5) * 3.5, u * d, 45, 1.75, 0)
    for e, u in DOMES: quad(e + u * .12, u, .62, 1.4, 7)
    lot = cls.get(PARKING, Polygon()); shapely.prepare(lot)
    for s in near:
        c = s["cls"]
        if s["sub"] == "parking_aisle" and not lot.is_empty:
            for l in lines(s["ground"]):
                for m in np.arange(1.3, l.length, 2.6):
                    p, u = at(l, m); n = np.array([-u[1], u[0]])
                    for sg in (-1, 1):
                        q = LineString([p + n * sg * (s["w"] / 2 + .1), p + n * sg * (s["w"] / 2 + 5)])
                        if lot.covers(q): ribbon(q, .1, 0, out, bx)
            continue
        if c not in CARS or c == "service" or s["sub"] == "link" or c in ("motorway", "trunk"): continue
        hw = s["w"] / 2; t = OSMT.get(s["way"], {}); n = s["lanes"] or (4 if c in ("primary", "secondary") and not s["one"] else 2)
        if ct is not None:
            for i in ct.query(s["g"], predicate="intersects"):
                for x in getattr(s["g"].intersection(cross[i]), "geoms", [s["g"].intersection(cross[i])]):
                    if x.geom_type != "Point": continue
                    m = s["g"].project(x); j = jt.nearest(x); mj = s["g"].project(JP[j]) if JP[j].distance(x) < 32 else None
                    for d in (1, -1):                                # +1 travels along the line
                        if s["one"] and d != (-1 if s["rev"] else 1) or mj is not None and (mj - m) * d <= 0: continue
                        k = m - d * 2.7
                        if not 1 < k < s["g"].length - 1: continue
                        p, u = at(s["g"], k); u = u * d; nl = np.array([-u[1], u[0]]); a, b = (hw - .5, -(hw - .5)) if s["one"] else (-.25, -(hw - .5))
                        ribbon(LineString([p + nl * a, p + nl * b]), .4, 0, out, bx)
                        if len(HYD[2].query(Point(p - nl * hw), predicate="dwithin", distance=11)) and not s["one"]: quad(p - u * 4.6 - nl * min(hw * .5, 2.4 if hw < 6 else hw - 4.4), u, 2.4, 2.2, 15)
        L = s["g"].length
        for d, tag, cnt in ((1, t.get("turn:lanes") if s["one"] else t.get("turn:lanes:forward"), n), (-1, None if s["one"] else t.get("turn:lanes:backward"), n)):
            if not tag or L < 16 or s["rev"]: continue
            end = s["g"].interpolate(L if d > 0 else 0)
            if JP[jt.nearest(end)].distance(end) > 25: continue
            v = tag.split("|"); lw = 3.3 if s["one"] else 3.2
            for i, a in enumerate(v):
                o = (len(v) / 2 - i - .5) * lw if s["one"] else -(i + .5) * lw
                if abs(o) > hw - 1 or ARROW.get(a) is None: continue
                for back in (15, 34):
                    if back + 3 > L: continue
                    p, u = at(s["g"], L - back if d > 0 else back); u = u * d; quad(p + np.array([-u[1], u[0]]) * o, u, 2.5, 1.5, ARROW[a])
        rs = np.random.default_rng(int(s["id"][:8], 16)); q = rs.uniform(12, 60)
        while q < L - 8 and not s["bridge"]:
            p, u = at(s["g"], q); quad(p + np.array([-u[1], u[0]]) * rs.choice([-1.6, 0, 1.6, .9]) - u * .35, u, .7, .7, 6); q += rs.uniform(45, 110)

def marks(near, R, bx):
    out = []; big = bx.buffer(20); jz = U([JP[i].buffer(JR[i]) for i in JT.query(big.buffer(20))]); shapely.prepare(big)
    wear = []
    for s in near:
        c = s["cls"]; g0 = s["ground"]
        if s["sub"] == "crosswalk":
            for l in lines(g0.intersection(R)):
                if l.length < 3 or l.length > 60: continue
                n = int(l.length / 1.0)
                for k in range(n):
                    p = l.interpolate(.5 + k); q = l.interpolate(min(l.length, .6 + k)); p2 = l.interpolate(max(0, .4 + k)); dx, dy = q.x - p2.x, q.y - p2.y; m = np.hypot(dx, dy) or 1
                    ribbon(LineString([(p.x - dy / m * 1.35, p.y + dx / m * 1.35), (p.x + dy / m * 1.35, p.y - dx / m * 1.35)]), .42, 0, out, bx)
            continue
        if c == "rail":
            for l in lines(g0):
                for o in (-.717, .717): ribbon(l.offset_curve(o), .09, 3, out, bx)
            continue
        if c == "cycleway" or (c == "path" and s["w"] >= 3):
            for l in lines(g0): ribbon(dashes(l, 1, 3), .1, 1, out, bx)
            continue
        if c not in CARS or c == "service" or s["sub"] == "link": continue
        hw = s["w"] / 2
        for l in lines(g0):                                        # tyre and oil wear along each lane, drawn under the paint
            n = max(1, s["lanes"] or (4 if c in ("primary", "secondary") and not s["one"] else 2)); lw = 3.3 if s["one"] else 3.2
            for k in range(n):
                o = (k - (n - 1) / 2) * lw
                if l.length > 6 and abs(o) < hw - .8: ribbon(l.offset_curve(o) if abs(o) > .01 else l, 2.3, 14, wear, bx, 8)
        for l in lines(g0.difference(jz)):
            if l.length < 4: continue
            off = lambda o: l.offset_curve(o) if abs(o) > .01 else l
            if not s["one"] and (c in ("primary", "secondary", "tertiary") or s["lanes"] > 2):
                for o in (-.13, .13): ribbon(off(o), .1, 1, out, bx)
            n = s["lanes"] or (4 if c in ("primary", "secondary") and not s["one"] else 2)
            if n >= 4 and not s["one"]:
                h = n // 2
                for k in range(1, h):
                    for sg in (-1, 1): ribbon(dashes(off(sg * k * 3.2), 3, 6), .1, 0, out, bx)
            elif s["one"] and n >= 2:
                for k in range(1, n): ribbon(dashes(off((k - n / 2) * 3.3), 3, 6), .1, 0, out, bx)
            for side, k in ((1, s["bl"]), (-1, s["br"])):          # +offset is left of travel
                if k == "lane":
                    e = hw - (2.2 if c != "motorway" else 0)
                    for o in (e, e - 1.6): ribbon(off(side * o), .12, 0, out, bx)
                elif k == "track":
                    for o in (hw - 1.9, hw - 2.5): ribbon(off(side * o), .12, 0, out, bx)
                if k in ("lane", "track", "shared"):
                    o = hw - 3.0 if k == "lane" else hw - 1 if k == "track" else hw - 3.4; m = off(side * o)
                    for q in np.arange(12, m.length - 6, 60) if m.geom_type == "LineString" else []:
                        z = substring(m, q, q + 1.9)
                        if side < 0 or s["one"]: ribbon(z, 1.1, 8, out, bx, 99)
                        else: ribbon(z.reverse(), 1.1, 8, out, bx, 99)
    return wear + out

def tree_wells(tree, cls, near, bx, out):
    pave = cls.get(WALK, Polygon()); shapely.prepare(pave); rd = [s["g"] for s in near if s["cls"] in CARS]; rt = shapely.STRtree(rd) if rd else None
    for t in tree:
        p = Point(bx.bounds[0] + t[0] / Q, bx.bounds[3] - t[1] / Q)
        if rt is None or not pave.contains(p) or t[4] & 128 and not t[4] & 256: continue
        g = rd[rt.nearest(p)]; m = g.project(p); a, b = g.interpolate(max(0, m - .5)), g.interpolate(m + .5); u = np.array([b.x - a.x, b.y - a.y]); u /= np.hypot(*u) or 1; c = np.array([p.x, p.y]); ribbon(LineString([c - u * .6, c + u * .6]), 1.1, 5, out, bx, 99)

def curbs(R, bx, road, ramp):
    """Curb edges with flags: 1 red (within 4.6 m of a mapped hydrant or 9 m of a mapped bus stop), 2 has a gutter. 4 is a ramp mouth: gutter but no curb."""
    x0, y0, x1, y1 = bx.bounds; out = []; K = []; rb = road.boundary; shapely.prepare(rb); mouth = ramp.buffer(.03); shapely.prepare(mouth)
    for p in polys(R):
        for ring in [shapely.geometry.polygon.orient(p).exterior] + list(shapely.geometry.polygon.orient(p).interiors):
            c = np.asarray(shapely.segmentize(LineString(ring.coords), 2).coords); m = (c[1:] + c[:-1]) / 2
            ok = (m[:, 0] > x0 + .02) & (m[:, 0] < x1 - .02) & (m[:, 1] > y0 + .02) & (m[:, 1] < y1 - .02)
            for a, b, h in zip(c[:-1][ok], c[1:][ok], m[ok]):
                e = LineString([a, b]); cutm = mouth.intersects(e)
                for l, op in [(l, 0) for l in (lines(e.difference(mouth)) if cutm else [e])] + [(l, 4) for l in (lines(e.intersection(mouth)) if cutm else [])]:
                    a_, b_ = l.coords[0], l.coords[-1]; h = Point(h); out.append(((a_[0] - x0) * Q, (y1 - a_[1]) * Q, (b_[0] - x0) * Q, (y1 - b_[1]) * Q))
                    K.append(int(len(HYD[7].query(h, predicate="dwithin", distance=4.6)) > 0 or len(HYD[3].query(h, predicate="dwithin", distance=9)) > 0) | (2 if rb.distance(h) < .03 else 0) | op)
    return np.clip(np.array(out).reshape(-1, 4).round(), 0, 65535).astype(np.uint16), np.array(K, np.uint8)

DCLS = dict(rail=RAILBED, footway=WALK, steps=WALK, pedestrian=PLAZA, cycleway=PATH, path=PATH)
def deckmesh(bx):
    """Ribbons whose midpoint lies in this tile, plus the pier deck. i32 millimetres-free: local x,z in cm (i32), y in cm."""
    x0, _, _, y1 = bx.bounds; V = []; C = []; I = []; rails = []
    for d in F["decks"]:
        m = len(d["P"]) // 2; p = d["P"][m]
        if not (bx.bounds[0] <= p[0] < bx.bounds[2] and bx.bounds[1] < p[1] <= bx.bounds[3]): continue
        hw = d["w"] / 2; base = len(V); n = len(d["P"]); c = DCLS.get(d["cls"], ROAD); st = d["cls"] == "steps"
        for P, N, y in zip(d["P"], d["N"], d["y"]):
            for o in (hw, -hw): V.append((P[0] + o * N[0] - x0, y1 - P[1] - o * N[1], y)); C.append(c)
        for k in range(n - 1): a = base + 2 * k; I += (a, a + 1, a + 3, a, a + 3, a + 2)
        for o in (0, 1):
            for k in range(n - 1):
                m_ = (d["P"][k] + d["P"][k + 1]) / 2 + (d["N"][k]) * (hw if o == 0 else -hw); my = (d["y"][k] + d["y"][k + 1]) / 2
                if GAPS[d["seg"]].intersects(Point(m_)): continue
                if my - (d["ty"][k] + d["ty"][k + 1]) / 2 < 2.2 and any(i != d["seg"] and SEG[i]["cls"] in CARS and not SEG[i]["bridge"] and SEG[i]["g"].distance(Point(m_)) < SEG[i]["w"] / 2 + .4 for i in SEGT.query(Point(m_).buffer(12))): continue      # never stand a rail in a roadway below
                if any(q is not d and abs(q["y"][len(q["y"]) // 2] - my) < 1.5 and q["poly"].contains(Point(m_)) for q in (F["decks"][i] for i in DT_.query(Point(m_)))): continue      # opens onto a neighbouring deck
                if max(d["y"][k] - d["ty"][k], d["y"][k + 1] - d["ty"][k + 1]) > .7: a, b = V[base + 2 * k + o], V[base + 2 * k + 2 + o]; rails.append((*a, *b))
    for P in PIERS:
        if not P.intersects(bx): continue
        g = P.intersection(bx); n = int(TILE / GRID); vid = {}
        gx, gz = np.meshgrid(np.arange(n), np.arange(n)); X = x0 + gx.ravel() * GRID; Y = y1 - gz.ravel() * GRID; cells = shapely.box(X, Y - GRID, X + GRID, Y); hit = np.nonzero(shapely.intersects(g, cells))[0]
        for r in shapely.intersection(cells[hit], g):
            for p in polys(r):
                if p.area < .01: continue
                f = np.asarray(shapely.geometry.polygon.orient(p).exterior.coords)[:-1]; tri = earcut.triangulate_float64(f, np.array([len(f)], np.uint32)); ids = []
                for a, b in f:
                    k = (round(a, 2), round(b, 2))
                    if k not in vid: vid[k] = len(V); V.append((a - x0, y1 - b, pier_y(a, b))); C.append(PLAZA + 16)     # +16 = timber deck
                    ids.append(vid[k])
                for k in range(0, len(tri), 3):
                    A, Bq, D = (f[tri[k + q]] for q in range(3)); s = (Bq[0] - A[0]) * (D[1] - A[1]) - (Bq[1] - A[1]) * (D[0] - A[0]); t = [ids[tri[k + q]] for q in range(3)]; I += t if s > 0 else [t[0], t[2], t[1]]
        ramps = U([LineString(d["P"]).buffer(d["w"] / 2 + .5) for d in F["decks"]] + [s["g"].buffer(s["w"] / 2 + .3) for s in SEG if s["g"].intersects(P) and s["cls"] != "rail"] + [q for q in PIERS if q is not P])
        for l in lines(shapely.segmentize(P.exterior, 4).intersection(bx).difference(ramps)):
            c = np.asarray(l.coords)
            for a, b in zip(c[:-1], c[1:]):
                ya, yb = pier_y(*a), pier_y(*b); t = float(terrain_y(LAT, a[0], a[1]))
                if ya - t > .7: rails.append((a[0] - x0, y1 - a[1], ya, b[0] - x0, y1 - b[1], yb))
    return np.array(V).reshape(-1, 3), np.array(C, np.uint8), np.array(I, np.uint32), np.array(rails).reshape(-1, 6)

def pier_y(x, y):
    j = min(max(int((PY1 - y) / 4), 0), PG.shape[0] - 1); i = min(max(int((x - PX0) / 4), 0), PG.shape[1] - 1); return float(PG[j, i])

def pier_grid():
    """Smoothed deck height from lidar minima inside the pier polygons, ignoring buildings."""
    global PG, PX0, PY1, OCEAN
    import rasterio.features
    from rasterio.transform import from_origin
    from scipy import ndimage as ndi
    OCEAN = study()["ocean"].intersection(box(355000, 3755000, 390000, 3775000))
    if not PIERS: PG = np.zeros((1, 1)); PX0 = PY1 = 0; return
    f = WORK / "pier.npz"
    if f.exists(): z = np.load(f); PG, PX0, PY1 = z["g"], float(z["x"]), float(z["y"]); return
    b = shapely.unary_union(PIERS).bounds; PX0 = int(b[0]) - 8; PY1 = int(b[3]) + 8; w = (int(b[2]) + 8 - PX0) // 4 * 4; h = (PY1 - int(b[1]) + 8) // 4 * 4
    low = np.load(WORK / "lidar.npz")["low"][Y1 - PY1:Y1 - PY1 + h, PX0 - X0:PX0 - X0 + w]; tf = from_origin(PX0, PY1, 1, 1)
    m = rasterio.features.rasterize([(p.buffer(-1), 1) for p in PIERS], (h, w), transform=tf).astype(bool)
    bs = [(b_["g"].buffer(1), 1) for b_ in B if b_["g"].intersects(box(*b))]
    if bs: m &= ~rasterio.features.rasterize(bs, (h, w), transform=tf).astype(bool)
    v = np.where(m & (low > 3) & (low < 14), low, np.nan); g = np.full((h // 4, w // 4), np.nan)
    for j in range(h // 4):
        for i in range(w // 4):
            q = v[max(0, j * 4 - 8):j * 4 + 12, max(0, i * 4 - 8):i * 4 + 12]; q = q[~np.isnan(q)]
            if len(q) > 15: g[j, i] = np.percentile(q, 35)
    med = np.nanmedian(g); idx = ndi.distance_transform_edt(np.isnan(g), return_distances=False, return_indices=True); g = g[tuple(idx)]; g = ndi.uniform_filter(ndi.median_filter(g, 5), 3)
    print("pier deck median", round(float(med), 2), "m NAVD88"); np.savez(f, g=g, x=PX0, y=PY1); PG = g

def nudge(xy, bad, okr, lim):
    """Move a point off carriageways and walking lines to the closest free spot, or reject it."""
    p = Point(xy)
    if not bad.intersects(p): return xy
    q = shapely.shortest_line(okr, p) if not okr.is_empty else None
    if q is None or q.is_empty or q.length > lim: return None
    c = q.coords[0]; return c

def build(t):
    bx = tile_box(*t); x0, y0, x1, y1 = bx.bounds; cls, under, near = ground(bx); V, C, I = triangulate(cls, x0, y1, under)
    R = cls.get(ROAD, Polygon()); ramp = cls.get(RAMP, Polygon()); M = marks(near, R, bx); furniture_marks(near, R, cls, bx, M); K, KK = curbs(shapely.unary_union([R, cls.get(ALLEY, Polygon())]), bx, R, ramp);
    rv = np.nonzero(C == RAMP)[0]
    if len(rv): C[rv[shapely.distance(shapely.points(x0 + V[rv, 0] / Q, y1 - V[rv, 1] / Q), R) > .04]] = RAMP_TOP
    dv, dc, di, rl = deckmesh(bx)
    if len(K): flat = ~steep(x0 + (K[:, 0].astype(float) + K[:, 2]) / 2 / Q, y1 - (K[:, 1].astype(float) + K[:, 3]) / 2 / Q); K = K[flat]; KK = KK[flat]
    sec = {}; stats = Counter()
    i0 = int((x0 - X0) / GRID); j0 = int((Y1 - y1) / GRID); n = int(TILE / GRID) + 1; h = LAT[j0:j0 + n, i0:i0 + n]
    if h.shape != (n, n): h = np.pad(h, ((0, n - h.shape[0]), (0, n - h.shape[1])), mode="edge")
    sec["height"] = np.round(h * 100).astype(np.int16); sec["gpos"] = V; sec["gcls"] = C; sec["gidx"] = I.astype(np.uint16) if len(V) < 65536 else I
    sec["curb"] = K; sec["curbk"] = KK
    sec["dpos"] = np.round(dv * 50).astype(np.int32); sec["dcls"] = dc; sec["didx"] = di; sec["rail"] = np.round(rl * 50).astype(np.int32)
    # buildings are owned by the tile that holds their centroid
    P = []; ring = []; pts = []; ids = []
    for i in BT.query(bx):
        b = B[i]; c = b["g"].centroid
        if not (x0 <= c.x < x1 and y0 < c.y <= y1): continue
        ids.append(b["id"]); base = b["base"]; onp = any(p.contains(c) for p in PIERS); stats["bld"] += 1; stats["bld_" + b["hsrc"]] += 1
        if onp: base = pier_y(c.x, c.y)
        for k, (g, top, rise, ridge) in enumerate(b["parts"]):
            rs = len(ring); g = shapely.geometry.polygon.orient(g)
            for r in [g.exterior, *g.interiors] + ([shapely.geometry.polygon.orient(ridge).exterior] if ridge is not None else []):
                q = np.asarray(r.coords)[:-1]; ring.append((len(pts), len(q))); pts += [((a - x0) * 50, (y1 - e) * 50) for a, e in q]
            y_0 = base - (.0 if onp else .6) if k == 0 else b["parts"][0][1] - .05
            fl = (1 if b["open"] else 0) | (2 if ridge is not None else 0) | (4 if b["hsrc"] != "lidar" else 0) | (8 if b["under"] else 0) | (16 if k else 0) | (32 if onp else 0)
            P.append((rs, len(ring) - rs, round(y_0 * 100), round(max(top, base + 2) * 100), round(rise * 100), 7 if onp else b["sty"], b["seed"], fl, len(ids) - 1))
    sec["bpart"] = np.array(P, np.int32).reshape(-1, 9); sec["bring"] = np.array(ring, np.int32).reshape(-1, 2); sec["bpts"] = np.round(np.array(pts).reshape(-1, 2)).astype(np.int16)
    # trees and furniture
    foot = U([s["ground"].buffer(.85) for s in near if s["cls"] in ("footway", "path", "pedestrian", "unknown", "cycleway")]); solid = U([B[i]["g"].buffer(.4) for i in BT.query(bx.buffer(10))])
    bad = shapely.unary_union([R.buffer(.45), cls.get(ALLEY, Polygon()).buffer(.3), foot, cls.get(PATH, Polygon()).buffer(.3), cls.get(RAILBED, Polygon()).buffer(1), solid, U([LineString(d["P"]).buffer(d["w"] / 2 + .6) for d in F["decks"] if bx.intersects(Point(d["P"][0])) or bx.intersects(Point(d["P"][-1]))])]); okr = bx.difference(bad); shapely.prepare(bad); near_walk = U([s["ground"].buffer(.7) for s in near if s["cls"] in ("footway", "path", "pedestrian", "unknown", "cycleway")]); badk = shapely.unary_union([R.buffer(.35), cls.get(ALLEY, Polygon()).buffer(.2), near_walk, solid]); okk = bx.difference(badk); shapely.prepare(badk); badf = shapely.unary_union([bad, R.buffer(.95)]); okf = bx.difference(badf); shapely.prepare(badf)
    T = F["trees"]; T = T[(T[:, 0] >= x0) & (T[:, 0] < x1) & (T[:, 1] > y0) & (T[:, 1] <= y1)]; out = []
    for x, y, hh, r, palm in T:
        stats["tree_seen"] += 1
        if any(p.distance(Point(x, y)) < 4 for p in PIERS) or any(F["decks"][i]["poly"].distance(Point(x, y)) < 1 for i in DT_.query(Point(x, y).buffer(1))): stats["tree_on_deck"] += 1; continue      # rides, roofs and lamps on decks read as canopy
        known = int(palm) & 128; q = nudge((x, y), *((badk, okk, 2.5) if known else (bad, okr, 3.6)))
        if q is None: continue
        stats["tree"] += 1; stats["tree_moved"] += q != (x, y)
        out.append((round((q[0] - x0) * Q), round((y1 - q[1]) * Q), min(255, round(hh * 5)), min(255, round(r * 20)), int(palm)))
    sec["tree"] = np.clip(np.array(out).reshape(-1, 5), 0, 65535).astype(np.uint16); tree_wells(out, cls, near, bx, M)
    M = np.array(M, np.uint16).reshape(-1, 9)
    if len(M): M = M[~steep(x0 + M[:, 0:8:2].mean(1) / Q, y1 - M[:, 1:8:2].mean(1) / Q)]
    sec["mark"] = M[:, :8]; sec["markc"] = M[:, 8].astype(np.uint8)
    A = F["furn"]; A = A[(A[:, 1] >= x0) & (A[:, 1] < x1) & (A[:, 2] > y0) & (A[:, 2] <= y1)]; out = []; rl_ = [(s["g"], s) for s in near if s["cls"] in CARS]; rt = shapely.STRtree([g for g, _ in rl_]) if rl_ else None
    for k, x, y in A:
        q = nudge((x, y), badf, okf, 9 if k in (1, 2) else 2.5 if k == 14 else 5)
        if q is None: continue
        a = 0.0
        if rt is not None:
            g = rl_[rt.nearest(Point(q))][0]; u = g.interpolate(g.project(Point(q))); a = np.arctan2(-(u.y - q[1]), u.x - q[0])      # heading toward the road, x/z plane
        out.append((round((q[0] - x0) * Q), round((y1 - q[1]) * Q), int(k), round((a % (2 * np.pi)) / (2 * np.pi) * 255))); stats["furn"] += 1
    sec["furn"] = np.array(out, np.uint16).reshape(-1, 4)
    head = {}; body = b""
    for k, a in sec.items():
        a = np.ascontiguousarray(a); pad = -len(body) % 4; body += b"\0" * pad; head[k] = [len(body), int(a.size), a.dtype.str[1:]]; body += a.tobytes()
    hj = json.dumps(dict(v=VERSION, t=t, s=head)).encode(); hj += b" " * (-len(hj) % 4)
    raw = struct.pack("<I", len(hj)) + hj + body; z = gzip.compress(raw, 9, mtime=0); (OUT / "tiles").mkdir(exist_ok=True); (OUT / "tiles" / f"{t[0]}_{t[1]}.bin").write_bytes(z)
    area = {k: round(v.area) for k, v in cls.items()}
    return t, len(z), len(I) // 3, dict(stats), area, float(h.max() - h.min())

if __name__ == "__main__":
    t0 = time.time(); init(); pier_grid(); ts = tiles()
    if len(sys.argv) > 1: ts = [tuple(map(int, a.split("_"))) for a in sys.argv[1:]]
    man = []
    with ProcessPoolExecutor(int(os.environ.get("JOBS", 4)), initializer=lambda: (init(), pier_grid())) as ex:
        for r in ex.map(build, ts, chunksize=4): man.append(r)
    st = Counter()
    for m in man: st.update(m[3])
    json.dump(man, open(WORK / ("tilestats.json" if len(sys.argv) == 1 else "tilestats_part.json"), "w"))
    print(len(man), "tiles", round(sum(m[1] for m in man) / 1e6, 1), "MB;", sum(m[2] for m in man) / 1e6, "M tris; max tris", max(m[2] for m in man), dict(st), f"{time.time()-t0:.0f}s")
