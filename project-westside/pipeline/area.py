"""Study area: Santa Monica (OSM boundary r3353288), Mar Vista, West Los Angeles, the West LA VA campus and Westwood with UCLA, plus the ground between them.

Outside Santa Monica the outlines are LA County's Countywide Statistical Areas, fetched by s01c.
"""
import functools, json, math
import numpy as np, pyarrow.parquet as pq, shapely
from pyproj import Transformer
from shapely.geometry import Polygon, box
from config import *

_T = Transformer.from_crs(4326, CRS, always_xy=True)
def project(g): return shapely.transform(g, lambda a: np.column_stack(_T.transform(a[:, 0], a[:, 1])))

def load(typ, cols=None):
    rows = pq.read_table(RAW / f"{typ}.parquet", columns=cols and cols + ["geometry"]).to_pylist()
    for r in rows: r["g"] = project(shapely.from_wkb(r.pop("geometry")))
    return rows

def name(r): return (r.get("names") or {}).get("primary")

AREAS = {"mar_vista": "Los Angeles - Mar Vista", "west_la": "Los Angeles - West Los Angeles", "va": "Unincorporated - West LA", "westwood": "Los Angeles - Westwood"}

@functools.lru_cache
def communities():
    out = {}; F = json.loads((RAW / "communities.json").read_text())["features"]
    for k, label in AREAS.items():
        g = [Polygon(r) for f in F if f["attributes"]["LABEL"] == label for r in f["geometry"]["rings"]]; assert g, label
        out[k] = max((p.buffer(0) for p in shapely.get_parts(shapely.unary_union([p.buffer(0) for p in g]))), key=lambda p: p.area)
    return out

@functools.lru_cache
def study():
    sm = next(r["g"] for r in load("division_area", ["names", "subtype"]) if name(r) == "Santa Monica" and r["subtype"] == "locality")
    ocean = shapely.unary_union([r["g"] for r in load("water", ["subtype"]) if r["subtype"] == "ocean" and r["g"].area > 0])
    land = sm.difference(ocean)
    core = shapely.unary_union([land, *communities().values()])
    joined = core.buffer(250).buffer(-200)          # closes the gap at the city line, adds a 50 m margin
    return dict(sm=sm, sm_land=land, mv=communities()["mar_vista"], ocean=ocean, area=joined)

def tile_box(tx, tz):
    """World tile (tx, tz): x east, z SOUTH."""
    return box(E0 + tx * TILE, N0 - (tz + 1) * TILE, E0 + (tx + 1) * TILE, N0 - tz * TILE)

@functools.lru_cache
def tiles():
    a = study()["area"]; shapely.prepare(a); w, s, e, n = a.bounds; out = []
    pier = box(361300, 3764000, 361984, 3764700)    # keep the open water under and around the pier
    for tx in range(math.floor((w - E0) / TILE), math.floor((e - E0) / TILE) + 1):
        for tz in range(math.floor((N0 - n) / TILE), math.floor((N0 - s) / TILE) + 1):
            b = tile_box(tx, tz)
            if a.intersects(b) or pier.intersects(b): out.append((tx, tz))
    return out

if __name__ == "__main__":
    s = study(); print({k: (round(v.area / 1e6, 2), [round(q) for q in v.bounds]) for k, v in s.items()})
    t = tiles(); print(len(t), "tiles", min(t), max(t), min(z for _, z in t), max(z for _, z in t))
