"""Named places you can be inside of: campuses, schools, parks, beaches. The app uses them to say where you are."""
import re
import shapely.ops
from area import *
from s06_global import dump
KIND = {"college": "campus", "university": "campus", "school": "school", "park": "park", "cemetery": "cemetery", "golf_course": "golf course", "hospital": "hospital", "beach": "beach", "recreation_ground": "park", "national_park": "park", "pier": "pier", "dog_park": "park", "stadium": "stadium", "botanical_garden": "garden"}
def main():
    a = study()["area"]; shapely.prepare(a); by = {}
    for t in ("land_use", "infrastructure", "land"):
        for r in load(t, ["names", "class"]):
            n = name(r); g = r["g"]
            if not n or r["class"] not in KIND or g.geom_type not in ("Polygon", "MultiPolygon") or g.area < 2500 or not a.intersects(g): continue
            by.setdefault((n, KIND[r["class"]]), []).append(g.buffer(0))
    out = []
    for (n, k), gs in by.items():
        for p in shapely.get_parts(shapely.unary_union(gs).buffer(6).buffer(-6)):
            if p.area < 2500: continue
            q = shapely.simplify(p, 2); out.append([n, k, round(p.area), [[round(x - E0), round(N0 - y)] for x, y in q.exterior.coords[:-1]]])
    hoods = [[name(r), round(r["g"].x - E0), round(N0 - r["g"].y)] for r in load("division", ["names", "subtype"]) if name(r) and r["subtype"] in ("neighborhood", "microhood", "macrohood") and a.contains(r["g"])]
    # Santa Monica's own neighborhood names are not in the open data. Each is placed at a central intersection (approximate).
    from collections import defaultdict
    st = defaultdict(list); [st[name(r)].append(r["g"]) for r in load("segment", ["names", "subtype"]) if r["subtype"] == "road" and name(r)]
    for n, a1, a2 in (("Sunset Park", "Ocean Park Boulevard", "23rd Street"), ("North of Montana", "Alta Avenue", "14th Street"), ("Wilmont", "California Avenue", "11th Street"), ("Mid-City", "Broadway", "20th Street"), ("Pico District", "Michigan Avenue", "17th Street"), ("Northeast Santa Monica", "Arizona Avenue", "26th Street")) if HAS_SM else ():
        A, B = (shapely.unary_union([g for g in st[k] if a.intersects(g)]) for k in (a1, a2)); p = shapely.ops.nearest_points(A, B)[0]; hoods.append([n, round(p.x - E0), round(N0 - p.y)])
    hoods += [[label, round(communities()[k].representative_point().x - E0), round(N0 - communities()[k].representative_point().y)] for k, (_, label) in PARTS.items() if REGION != "west" and label not in {h[0] for h in hoods}]
    hoods = [h for h in hoods if not re.search("Square|Philanthropy|Tehrangeles", h[0])]
    print(len(hoods), "neighborhoods", [h[0] for h in hoods]); dump("hoods.json.gz", hoods)
    out.sort(key=lambda z: z[2]); print(len(out), "zones", [z[0] for z in out if z[1] == "campus"]); dump("zones.json.gz", out)
if __name__ == "__main__": main()
