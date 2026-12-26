"""Checks our map against the City of Santa Monica's own GIS: city limits, bike network and tree inventory. Writes city_check.json."""
import json, pickle
import numpy as np, shapely
from shapely.geometry import LineString, Polygon
from config import *
from area import study

F = pickle.load(open(WORK / "features.pkl", "rb")); st = study(); L = lambda n: json.loads((RAW / f"{n}.json").read_text())
g = shapely.unary_union([Polygon(r) for f in L("city_boundary")["features"] for r in f["geometry"]["rings"]]); R = dict(boundary=dict(city_km2=round(g.area / 1e6, 2), ours_km2=round(st["sm_land"].area / 1e6, 2), mismatch_km2=round(g.symmetric_difference(st["sm_land"]).area / 1e6, 2)))
road = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "service", "cycleway", "path"}
segs = [s for s in F["segs"] if s["cls"] in road and (s["cls"] in ("cycleway", "path") or {"lane", "track"} & {s["bl"], s["br"]})]; T = shapely.STRtree([s["g"] for s in segs]); n = {}; h = {}
for f in L("city_bike")["features"]:
    c = f["attributes"]["class"]
    if c not in (1, 2, 4) or not f.get("geometry"): continue
    for p in f["geometry"]["paths"]:
        if len(p) < 2: continue
        l = LineString(p)
        for d in np.arange(10, l.length, 25): n[c] = n.get(c, 0) + 1; h[c] = h.get(c, 0) + (len(T.query(l.interpolate(d), predicate="dwithin", distance=16)) > 0)
R["bike"] = {{1: "paths", 2: "lanes", 4: "protected"}[c]: dict(points=n[c], share=round(h[c] / n[c], 3)) for c in n}
t = F["trees"]; k = t[:, 4].astype(int); R["trees"] = dict(total=len(t), species_known=int((k & 128 > 0).sum()))
(OUT.parent / "city_check.json").write_text(json.dumps(R)); print(R)
