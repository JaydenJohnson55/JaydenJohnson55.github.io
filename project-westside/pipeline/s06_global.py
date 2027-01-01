"""City-wide assets: manifest, routing graph, search index, overview map, coverage report, mountain backdrop."""
import gzip, json, pickle, re, time
from collections import Counter, defaultdict
import numpy as np, shapely
from PIL import Image, ImageDraw
from shapely.geometry import Point, box
from shapely.ops import substring
from config import *
from area import communities, load, name, study, tile_box, tiles
from s04_prepare import CARS, W, H, X0, Y1, terrain_y

R1 = lambda v: round(float(v), 1)
def loc(x, y): return x - E0, N0 - y
PIER = box(E0 - 320, N0 - 990, E0 - 90, N0 - 700)
def dump(fn, o):
    b = gzip.compress(json.dumps(o, separators=(",", ":")).encode(), 9, mtime=0); (OUT / fn).write_bytes(b); print(fn, len(b) // 1024, "KB")

def car_rules():
    """Per segment id: evaluated motor-vehicle rules of Overture access_restrictions, keeping their `between` ranges and qualifiers, plus prohibited transitions.
    Time-of-day rules (`during`) are ignored; vehicle-dimension rules only count when a 1.5 m tall, 1.5 t car would break them."""
    MV = {"vehicle", "motor_vehicle", "car"}; out = {}
    for r in load("segment", ["id", "subtype", "access_restrictions", "prohibited_transitions"]):
        if r["subtype"] != "road": continue
        rules = []
        for a in r["access_restrictions"] or []:
            w = a["when"] or {}; m = set(w.get("mode") or [])
            if m and not m & MV or w.get("during"): continue
            if any(not (v["comparison"].startswith("less")) for v in w.get("vehicle") or []): continue          # maximum height, weight or length signs
            private = bool({"as_private", "as_employee"} & set(w.get("recognized") or []))
            rules.append((a["access_type"], tuple(a["between"] or (0, 1)), w.get("heading"), private, bool(m), bool(w.get("using") or w.get("recognized"))))
        out[r["id"]] = (rules, [p for p in r["prohibited_transitions"] or [] if not (p["when"] or {}).get("during") and (not (p["when"] or {}).get("mode") or MV & set(p["when"]["mode"]))])
    return out

def car_access(rules, mid):
    """-> (forward ok, backward ok, private) for the part of a segment around `mid`."""
    R = [r for r in rules if r[1][0] - 1e-6 <= mid <= r[1][1] + 1e-6]; ok = {}
    for h in ("forward", "backward"):
        no = any(t == "denied" and hd in (None, h) for t, _, hd, _, _, _ in R)
        ok[h] = not no or any(t in ("allowed", "designated") and hd in (None, h) and own and not cond for t, _, hd, _, own, cond in R) and not any(t == "denied" and hd == h for t, _, hd, _, _, _ in R)
    return ok["forward"], ok["backward"], any(t == "allowed" and p for t, _, _, p, _, _ in R)

def nav(F, lat, T):
    """Nodes = Overture connectors. Edge: [a, b, class, name, flags, length_m, polyline dm deltas].
    flags: 1 bike legal, 2 walk legal, 4 one-way for bikes (a->b), 8 bridge, 16 tunnel/covered, 32 bike lane or track, 64 private/no access,
    128 runs through a building footprint (arcade, garage) whose interior is not modelled,
    256 open to cars (motor-vehicle rules evaluated on their own, private roads excluded; bits 16 and 128 may still make it undrivable), 512 one-way for cars (a->b)
    turns: prohibited car manoeuvres as lists of directed edges (edge * 2 + 1 when travelled b->a); cut: nodes where the study boundary removed a car road"""
    keep = shapely.unary_union([tile_box(*t) for t in T]); shapely.prepare(keep); names = {}; cls = {}; nodes = {}; ny = {}; E = []; pos = []
    solid = [b["g"].buffer(-.25) for b in F["blds"] if not b["open"]]; ST = shapely.STRtree(solid); import s05_tiles as S5; S5.init(); S5.pier_grid(); thru = 0; pier = shapely.unary_union(S5.PIERS)
    rules = car_rules(); osm = json.loads((RAW / "osm_tags.json").read_text())["ways"]; parts = defaultdict(list); cut = set(); stat = Counter()
    dk = defaultdict(list)
    for d in F["decks"]: dk[d["seg"]].append(d)
    for si, s in enumerate(F["segs"]):
        if s["cls"] == "rail" or not s["g"].intersects(keep): continue
        g = s["g"]; con = sorted({(round(a, 6), c) for c, a in s["conn"]}); acc = " ".join(s["acc"]); tg = s["tags"]
        den = lambda m: any(a.startswith("denied") and (m in a.split(":")[1].split(",")) and not a.split(":")[2] for a in s["acc"])
        priv = tg.get("access") in ("private", "no") or any(a == "denied::" for a in s["acc"])
        c = s["cls"]; bike = c not in ("motorway", "trunk", "steps", "footway", "pedestrian", "unknown") and not den("bicycle") and tg.get("bicycle") not in ("no", "dismount"); walk = c not in ("motorway", "trunk") and not den("foot") and tg.get("foot") != "no"
        if c in ("footway", "pedestrian") and tg.get("bicycle") in ("yes", "designated"): bike = True
        one = s["one"] and tg.get("oneway:bicycle") != "no" and c != "cycleway"
        for (a, ca), (b, cb) in zip(con, con[1:]):
            if b - a < 1e-6: continue
            e = substring(g, a, b, True)
            mid = (a + b) / 2; cf, cb_, cp = car_access(rules.get(s["id"], ([], []))[0], mid); car = c in CARS and (cf or cb_) and not cp and osm.get((s["way"] or "w")[1:], {}).get("service") != "emergency_access"
            if e.geom_type != "LineString" or not keep.contains(e):
                if car: cut |= {ca, cb}
                continue
            over = lambda r: any(p - 1e-6 <= mid <= q + 1e-6 for p, q in r)
            fl = bike | walk << 1 | one << 2 | (over(s["bridge"]) or c == "steps") << 3 | over(s["tunnel"]) << 4 | bool({"lane", "track"} & {s["bl"], s["br"]} or c == "cycleway") << 5 | priv << 6
            # The beach paths under the pier are mapped as tunnels, but they are open ground below the deck.
            if fl & 16 and c in ("cycleway", "footway") and PIER.contains(e.interpolate(.5, normalized=True)): fl &= ~16
            if not over(s["bridge"]) and not over(s["tunnel"]) and any(e.intersection(solid[i]).length > .3 for i in ST.query(e, predicate="intersects")): fl |= 128; thru += 1
            ids = []
            for q, p in ((ca, e.coords[0]), (cb, e.coords[-1])):
                if q not in nodes: nodes[q] = len(pos); pos.append(p[:2])
                ids.append(nodes[q])
            for d in dk.get(si, []):
                for q, p in ((ids[0], e.coords[0]), (ids[1], e.coords[-1])):
                    r = np.hypot(d["P"][:, 0] - p[0], d["P"][:, 1] - p[1]); k = int(r.argmin())
                    if r[k] < 2: ny[q] = max(ny.get(q, -99), float(d["y"][k]))
            flip = bool(one and s["rev"]) or car and not cf and not one
            if flip: ids.reverse(); e = e.reverse(); cf, cb_ = cb_, cf
            if car and not cf: car = False; stat["one-way for cars against one-way for bikes, dropped"] += 1
            fl |= car << 8 | (car and not cb_) << 9; stat["car"] += car; parts[s["id"]].append((ca, cb, len(E) * 2 + flip))
            n = names.setdefault(s["name"], len(names)); k = cls.setdefault(c if not s["sub"] or c not in ("footway", "service") else c + ":" + s["sub"], len(cls))
            xy = np.round((np.asarray(e.coords)[:, :2] - [E0, N0]) * [10, -10]).astype(int); dl = np.vstack([xy[:1], np.diff(xy, axis=0)])
            E.append([ids[0], ids[1], k, n, fl, R1(e.length), dl.ravel().tolist(), round(s["w"], 1)])
    P = np.array(pos); y = terrain_y(lat, P[:, 0], P[:, 1]); print("edges through buildings:", thru)
    for i in np.nonzero(shapely.contains_xy(pier, P[:, 0], P[:, 1]))[0]: ny[int(i)] = max(ny.get(int(i), -99), S5.pier_y(*P[i]))
    yy = [R1(ny.get(i, v)) for i, v in enumerate(y)]
    par = list(range(len(pos)))
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for e in E:
        if e[4] & 2: par[find(e[0])] = find(e[1])
    # a run of directed edges along one segment, from connector p to connector q (None = the single edge touching the given end)
    def run(seg, p, q, heading=None):
        L = parts.get(seg, [])
        if p is None: r = [(d ^ (heading == "backward")) for x, y, d in L if (y if heading == "forward" else x) == q]; return r[:1]
        if q is None: r = [(d ^ (heading == "backward")) for x, y, d in L if (x if heading == "forward" else y) == p]; return r[:1]
        for bk in (0, 1):
            Q = L[::-1] if bk else L; o = []; at = p
            for x, y, d in Q:
                if bk: x, y = y, x
                if x == at: o.append(d ^ bk); at = y
                if o and at == q: return o
        return []
    turns = []; lost = 0
    for sid, (_, pt) in rules.items():
        for t in pt:
            sq = t["sequence"]; hd = (t["when"] or {}).get("heading"); segs = [q["segment_id"] for q in sq]; cons = [q["connector_id"] for q in sq]
            for h in ([hd] if hd else ["forward", "backward"]):
                legs = [run(sid, None, cons[0], h)] + [run(g_, cons[i], cons[i + 1]) for i, g_ in enumerate(segs[:-1])] + [run(segs[-1], cons[-1], None, t["final_heading"])]
                if all(legs):
                    q = [int(x) for l in legs for x in l]
                    if all(E[x >> 1][4] & 256 for x in q): turns.append(q)
                elif sid in parts: lost += 1
    turns = sorted(set(map(tuple, turns))); print("car edges", stat, "turn bans", len(turns), "via-way", sum(len(q) > 2 for q in turns), "unresolved (mostly outside the area)", lost)
    comp = Counter(find(i) for i in range(len(pos))); print("nav", len(pos), "nodes", len(E), "edges; largest walk component", comp.most_common(1)[0][1] / len(pos))
    dump("nav.json.gz", dict(cls=list(cls), names=list(names), nodes=[[R1(a - E0), R1(N0 - b), c] for (a, b), c in zip(P, yy)], edges=E, turns=[list(q) for q in turns], cut=sorted(nodes[q] for q in cut if q in nodes)))

# Public-facing venues only. Services, clinics and offices are left out because many are registered to homes.
GOOD = set("""restaurant casual_eatery coffee_shop bar cafe hotel park art_gallery historic_site fashion_and_apparel_store food_and_beverage_store sporting_goods_store
gym convenience_store pharmacy_and_drug_store fast_food_restaurant books_music_and_video_store smoothie_juice_bar elementary_school beach movie_theater college_university shopping_mall
music_venue high_school theatre_venue hospital performing_arts_venue library museum sport_court fire_station amusement_park event_venue lounge community_center department_store farmers_market
government_office toys_and_games_store""".split())
def places(st, F):
    from s07_labels import HOMEADDR, PRIVATE, blocked, hospital_ok
    homes = [b["g"] for b in F["blds"] if b["sty"] in (0, 8)]; HT = shapely.STRtree(homes)
    a = st["area"]; shapely.prepare(a); out = []; seen = set()
    for r in load("place", ["names", "basic_category", "confidence", "sources", "operating_status", "addresses"]):
        c = r["basic_category"]; n = name(r)
        if not n or PRIVATE.search(n) or HOMEADDR.search((r["addresses"] or [{}])[0].get("freeform") or "") or c == "hospital" and not hospital_ok(n) or blocked(n, c) or len(HT.query(r["g"], predicate="intersects")): continue
        # BrightQuery is a legal-entity registry and can list home addresses, so it is excluded outright.
        if not n or re.search(r"\b(apt|apartment|bdr|bedroom|condo|sublet|airbnb|private home)\b", n, re.I) or c not in GOOD or (r["confidence"] or 0) < .9 or r["operating_status"] == "permanently_closed" or any(s["dataset"] == "BrightQuery" for s in r["sources"]): continue
        if not a.contains(r["g"]) or (n.lower(), c) in seen: continue
        seen.add((n.lower(), c)); x, z = loc(r["g"].x, r["g"].y); out.append([n, c.replace("_", " "), round(x), round(z), round(r["confidence"], 2)])
    for t in ("land_use", "infrastructure"):
        for r in load(t, ["names", "class"]):
            n = name(r)
            if n and a.intersects(r["g"]) and r["class"] in ("park", "pier", "school", "college", "university", "beach", "playground", "dog_park", "golf_course", "bridge", "fountain", "artwork", "bus_stop", "plaza", "stadium", "theme_park", "cemetery", "railway_station", "subway_station", "transit_station", "station", "airport", "municipal_airport", "marketplace") and (n.lower(), r["class"]) not in seen:
                seen.add((n.lower(), r["class"])); p = r["g"].representative_point(); x, z = loc(p.x, p.y); out.append([n, r["class"].replace("_", " "), round(x), round(z), 1])
    print(len(out), "places"); dump("places.json.gz", out)

def overview(F, st, T):
    """2 m/px map used by the minimap and the full map."""
    x0 = min(t[0] for t in T) * TILE; x1 = (max(t[0] for t in T) + 1) * TILE; z0 = min(t[1] for t in T) * TILE; z1 = (max(t[1] for t in T) + 1) * TILE; S = 2.0
    im = Image.new("RGB", (int((x1 - x0) / S), int((z1 - z0) / S)), (236, 233, 226)); d = ImageDraw.Draw(im); px = lambda c: [((x - E0 - x0) / S, (N0 - y - z0) / S) for x, y, *_ in c]
    def fill(g, col):
        for p in ([g] if g.geom_type == "Polygon" else getattr(g, "geoms", [])):
            if p.geom_type == "Polygon" and len(p.exterior.coords) > 3: d.polygon(px(p.exterior.coords), fill=col)
    win = box(E0 + x0, N0 - z1, E0 + x1, N0 - z0); fill(st["ocean"].intersection(win), (176, 203, 214))
    for r in load("land", ["class"]):
        if r["class"] in ("sand", "beach"): fill(r["g"].intersection(win), (240, 226, 190))
    for r in load("land_use", ["class", "subtype"]):
        if r["class"] in ("park", "pitch", "golf_course", "cemetery", "recreation_ground", "grass", "dog_park"): fill(r["g"].intersection(win), (197, 217, 178))
    for r in load("infrastructure", ["class"]):
        if r["class"] == "pier": fill(r["g"].intersection(win), (205, 184, 150))
    for b in F["blds"]: fill(b["g"], (214, 209, 200))
    order = ["service", "footway", "path", "cycleway", "pedestrian", "residential", "unclassified", "tertiary", "secondary", "primary", "trunk", "motorway", "rail"]
    col = dict(primary=(250, 214, 140), secondary=(255, 236, 180), motorway=(232, 158, 110), trunk=(232, 158, 110), rail=(130, 130, 140), cycleway=(66, 130, 96), pedestrian=(238, 222, 205), footway=(222, 214, 202), path=(200, 186, 160))
    for c in order:
        for s in F["segs"]:
            if s["cls"] != c or s["tunnel"]: continue
            d.line(px(s["g"].coords), fill=col.get(c, (255, 255, 255)), width=1 if c in ("footway", "path", "rail", "service") else max(2, round(s["w"] / S)), joint="curve")
    for s in F["segs"]:
        if {"lane", "track"} & {s["bl"], s["br"]}: d.line(px(s["g"].coords), fill=(66, 130, 96), width=1)
    im.quantize(64).save(OUT / "map.png", optimize=True); print("map", im.size, (OUT / "map.png").stat().st_size // 1024, "KB"); return [x0, z0, x1, z1]

def backdrop():
    """Coarse real terrain around the play area so the Santa Monica Mountains sit on the horizon."""
    import rasterio, rasterio.merge
    bx = FAR; step = 100
    a, _ = rasterio.merge.merge([rasterio.open(RAW / "dem" / f"{t}.tif") for t in DEM_TILES], bounds=bx, res=step, nodata=-9999, resampling=rasterio.enums.Resampling.average); a = a[0]
    a = np.where(a < -50, -3, a); st = study()["ocean"]; ys, xs = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    oc = shapely.contains_xy(st, bx[0] + xs * step + 50, bx[3] - ys * step - 50); a = np.where(oc, -4, a)
    if (WORK / "bowl.npz").exists():      # the distant ground must not show through a sunken field
        z = np.load(WORK / "bowl.npz"); X, Y = bx[0] + xs * step + 50, bx[3] - ys * step - 50; cx, cy = float(z["x0"]) + z["m"].shape[1] / 2, float(z["y1"]) - z["m"].shape[0] / 2; a = np.where(np.hypot(X - cx, Y - cy) < 420, np.minimum(a, 34), a)
    # Under the detailed map the coarse ground sits below the lowest point nearby, or hills would poke through the streets.
    fine = np.load(WORK / "lattice.npy"); LX, LY = WINDOW[0], WINDOW[3]; have = tiles_set = set(tiles())
    for j in range(a.shape[0]):
        for i in range(a.shape[1]):
            X, Y = bx[0] + i * step + 50, bx[3] - j * step - 50; ci, cj = int((X - LX) / 4), int((LY - Y) / 4)
            if (int((X - E0) // TILE), int((N0 - Y) // TILE)) in have or any((int((X + dx - E0) // TILE), int((N0 - Y - dy) // TILE)) in have for dx in (-110, 110) for dy in (-110, 110)):
                w = fine[max(0, cj - 30):cj + 31, max(0, ci - 30):ci + 31]; w = w[w > -50] if w.size else w
                if w.size: a[j, i] = min(a[j, i], float(w.min()) - 5)
    raw = np.round(a * 10).astype("<i2").tobytes(); (OUT / "backdrop.bin").write_bytes(gzip.compress(raw, 9, mtime=0)); return dict(x=bx[0] + 50 - E0, z=N0 - bx[3] + 50, step=step, w=int(a.shape[1]), h=int(a.shape[0]))

if __name__ == "__main__":
    F = pickle.load(open(WORK / "features.pkl", "rb")); lat = np.load(WORK / "lattice.npy"); st = study(); T = tiles()
    nav(F, lat, T); places(st, F); mp = overview(F, st, T); bd = backdrop(); stats = json.load(open(WORK / "tilestats.json")); sm = st["sm_land"]; com = communities(); LABEL = {k: v[1] for k, v in PARTS.items()}; cov = []
    wid = Counter()
    for t, size, tri, s, area, relief in stats:
        b = tile_box(*t); share = {"Santa Monica": sm.intersection(b).area, **{LABEL[k]: g.intersection(b).area for k, g in com.items()}}; d = max(share, key=share.get); d = d if share[d] > 0 else "Corridor / margin"
        n = s.get("bld", 0); cov.append([*t, d, n, s.get("bld_lidar", 0), s.get("tree", 0), s.get("tree_moved", 0), s.get("furn", 0), size])
    for s in F["segs"]:
        if s["cls"] in CARS: wid[s["wsrc"]] += s["g"].length / 1000
    ring = lambda g: [[[R1(x - E0), R1(N0 - y)] for x, y, *_ in p.simplify(3).exterior.coords] for p in ([g] if g.geom_type == "Polygon" else g.geoms)]
    man = dict(version=1, title=RINFO["title"], names={**({"santa_monica": "Santa Monica"} if HAS_SM else {}), **LABEL}, crs="EPSG:26911 (NAD83 / UTM 11N)", origin=[E0, N0], tile=TILE, grid=GRID, curb=CURB, msl=.8, tiles=[[*t, r[1]] for t, r in zip(T, stats)], map=mp, backdrop=bd,
               bounds=dict(**(dict(santa_monica=ring(sm)) if HAS_SM else {}), **{k: ring(g) for k, g in com.items()}), sources=dict(overture=RELEASE, osm=json.loads((RAW / "osm_tags.json").read_text())["source"], lidar=EPT[0], dem="CA_LosAngeles_B23 1 m"))
    (OUT / "manifest.json").write_text(json.dumps(man, separators=(",", ":")))
    dump("coverage.json.gz", dict(cols=["tx", "tz", "district", "buildings", "lidar_heights", "trees", "trees_nudged", "furniture", "bytes"], rows=cov, road_width_km={k: round(v, 1) for k, v in wid.items()}))
