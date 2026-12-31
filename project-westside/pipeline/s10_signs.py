"""Speed limit signs, and a check of street names and limits against Santa Monica's official street list.
Limits: the city's own list inside Santa Monica, OpenStreetMap/Overture elsewhere. How far apart the signs stand is this project's choice."""
import json, pickle, re
from collections import Counter, defaultdict
import numpy as np
from area import *
from s06_global import dump
MAIN = {"primary", "secondary", "tertiary", "residential", "unclassified"}
FULL = dict(ST="street", AVE="avenue", BLVD="boulevard", DR="drive", PL="place", CT="court", LN="lane", RD="road", WAY="way", TER="terrace", TERR="terrace", PKWY="parkway", CIR="circle", HWY="highway", ALY="alley", WALK="walk", WLK="walk", SQ="square", FWY="freeway", N="north", S="south", E="east", W="west")
WORD = dict(first="1st", second="2nd", third="3rd", fourth="4th", fifth="5th", sixth="6th", seventh="7th", eighth="8th", ninth="9th", tenth="10th", eleventh="11th")
def norm(n): return " ".join(WORD.get(w, FULL.get(w.upper(), w)) for w in re.sub(r"[^a-z0-9 ]", "", n.lower().replace("-", " ")).split())
def main():
    F = pickle.load(open(WORK / "features.pkl", "rb")); st = study(); a = st["area"]; shapely.prepare(a); lim = {r["id"]: next((q["max_speed"]["value"] * (1 if q["max_speed"]["unit"] == "mph" else .6214) for q in r["speed_limits"] or [] if q["max_speed"] and not q["when"]), 0) for r in load("segment", ["id", "speed_limits"])}
    S = [s for s in F["segs"] if s["cls"] in MAIN and s["name"] and a.intersects(s["g"])]; rep = {}
    G = []; f = RAW / "city_speed.json"
    if f.exists(): G = [(shapely.LineString(p), q["attributes"]) for q in json.loads(f.read_text())["features"] for p in (q.get("geometry") or {}).get("paths", [])]
    T = shapely.STRtree([g for g, _ in G]) if G else None; c = Counter(); odd = Counter(); wrong = Counter(); km = Counter()
    for s in S:
        s["mph"] = round(lim.get(s["id"]) or 0); s["src"] = "osm"
        if not T: continue
        m = s["g"].interpolate(.5, normalized=True)
        if not st["sm"].contains(m): continue
        near = sorted((G[i][0].distance(m), i) for i in T.query(m.buffer(14))); names = [G[i][1]["fullname"] or "" for d, i in near if d < 14]
        near = [q for q in near if q[0] < 14]
        if not near: c["no official street within 14 m"] += 1; continue
        same = [i for _, i in near if norm(G[i][1]["fullname"] or "") == norm(s["name"])]
        c["name matches" if same else "name differs"] += 1
        if not same: odd[f"{s['name']} / {names[0].title()}"] += 1
        v = G[same[0] if same else near[0][1]][1]["speed"] or 0
        if v:
            if s["mph"]: c["limit matches" if v == s["mph"] else "limit differs, city value used"] += 1
            if s["mph"] and v != s["mph"]: wrong[f"{s['name']}: map {s['mph']}, city {v}"] += 1
            s["mph"] = v; s["src"] = "city"
    out = []; last = defaultdict(list); rng = np.random.default_rng(4)
    for s in sorted(S, key=lambda s: -s["g"].length):
        g = s["g"]; L = g.length
        if s["mph"] < 15 or s["mph"] > 60 or L < 45 or any(p for p in s["bridge"] + s["tunnel"]): continue
        gap = 420 if s["cls"] in ("primary", "secondary", "tertiary") else 700
        for d in (1, -1):
            if s["one"] and d < 0 and not s["rev"] or s["one"] and d > 0 and s["rev"]: continue
            t = L * (.35 if d > 0 else .65); p, q = g.interpolate(t - .5), g.interpolate(t + .5); u = np.array([q.x - p.x, q.y - p.y]) * d; u /= np.hypot(*u); r = np.array([u[1], -u[0]]); P = np.array([(p.x + q.x) / 2, (p.y + q.y) / 2]) + r * (s["w"] / 2 + .9)
            if any(np.hypot(*(P - k)) < gap for k in last[s["name"], round(np.arctan2(u[1], u[0]) / 1.57) % 4]): continue
            last[s["name"], round(np.arctan2(u[1], u[0]) / 1.57) % 4].append(P); out.append([round(P[0] - E0, 1), round(N0 - P[1], 1), round(-u[0], 2), round(u[1], 2), int(s["mph"])])
    dump("signs.json.gz", out); print(len(out), "speed limit signs", Counter(o[4] for o in out)); print(dict(c)); print("names:", odd.most_common(25)); print("limits:", wrong.most_common(12))
    (OUT / "streetcheck.json").write_text(json.dumps(dict(source="City of Santa Monica Speed_Limits layer", counts=c, names=odd.most_common(60), limits=wrong.most_common(60)), indent=1))
if __name__ == "__main__": main()
