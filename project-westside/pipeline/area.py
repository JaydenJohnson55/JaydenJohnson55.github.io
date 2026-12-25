"""Study area: Santa Monica (OSM boundary r3353288) + Mar Vista + the ground between them.

Mar Vista has no polygon in Overture/OSM and LA GeoHub was not reachable, so its edge is traced along
the streets that commonly bound it (Walgrove, the Santa Monica line, National, I-405, Washington).
Vertices are real street intersections computed from OSM geometry. Status: APPROXIMATE.
"""
import math, functools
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

MAR_VISTA = Polygon([(365661, 3764029), (366588, 3765310), (367975, 3766052), (369022, 3764414), (369318, 3763951),
                     (369460, 3763728), (368663, 3762810), (368075, 3762740), (366699, 3762288), (366421, 3762795), (365995, 3763484)])

@functools.lru_cache
def study():
    sm = next(r["g"] for r in load("division_area", ["names", "subtype"]) if name(r) == "Santa Monica" and r["subtype"] == "locality")
    ocean = shapely.unary_union([r["g"] for r in load("water", ["subtype"]) if r["subtype"] == "ocean" and r["g"].area > 0])
    land = sm.difference(ocean)
    core = shapely.unary_union([land, MAR_VISTA])
    joined = core.buffer(250).buffer(-200)          # closes the gap at the city line, adds a 50 m margin
    return dict(sm=sm, sm_land=land, mv=MAR_VISTA, ocean=ocean, area=joined)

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
