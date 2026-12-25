"""Extract mapped car access features (parking entrances, lots, gates, bollards) for the driving robot. Run after s04: python3 -W ignore qa/drive_access.py"""
import gzip, json, sys
from pathlib import Path
import shapely
QA = Path(__file__).resolve().parent; sys.path.insert(0, str(QA.parents[1] / "pipeline"))
from config import *
from area import load, name, study, tile_box, tiles
keep = shapely.unary_union([tile_box(*t) for t in tiles()]); shapely.prepare(keep); core = study()["area"]; shapely.prepare(core); K = {"parking", "parking_entrance", "gate", "lift_gate", "bollard", "toll_booth"}
R = lambda x, y: [round(x - E0, 1), round(N0 - y, 1)]; out = []
for r in load("infrastructure", ["id", "class", "names", "source_tags"]):
    if r["class"] not in K or not keep.contains(r["g"]): continue
    g = r["g"]; t = dict(r["source_tags"] or []); c = g.representative_point(); p = [R(*q[:2]) for q in (max(getattr(g, "geoms", [g]), key=lambda q: q.area).simplify(.3).exterior.coords)] if "Polygon" in g.geom_type else None
    out.append(dict(k=r["class"], n=name(r) or "", p=R(c.x, c.y), core=bool(core.contains(c)), t={k: v for k, v in t.items() if k in ("parking", "access", "amenity")}, **({"g": p} if p else {})))
b = gzip.compress(json.dumps(out, separators=(",", ":")).encode(), 9, mtime=0); (QA / "drive_access.json.gz").write_bytes(b)
from collections import Counter; print(len(b), Counter(o["k"] for o in out), Counter((o["k"], o["t"].get("parking"), o["t"].get("access")) for o in out if "park" in o["k"]).most_common(20))
