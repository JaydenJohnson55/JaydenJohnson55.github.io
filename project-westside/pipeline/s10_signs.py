"""Street signs, and a check of street names and limits against Santa Monica's official street list.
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
def words(t):
    """[kind, text] for the signs worth drawing."""
    t = " ".join(t.replace("\\n", " ").split()); l = t.lower(); hours = "\n".join(re.findall(r"\d+(?:\s?AM|\s?PM)?\s?-\s?\d+\s?(?:AM|PM)", t)[:2])
    if m := re.match(r"speed limit (\d+)", l): return ["speed", f"SPEED\nLIMIT\n{m[1]}"]
    if l.startswith("one way with arrow"): return ["one>" if "right" in l else "one<", "ONE WAY →" if "right" in l else "← ONE WAY"]
    if l.startswith("do not enter"): return ["dne", "DO NOT\nENTER"]
    if l.startswith("wrong way"): return ["wrong", "WRONG\nWAY"]
    if l.startswith("yield"): return ["red", "YIELD"]
    for k, v in (("no left turn", "NO\nLEFT\nTURN"), ("no right turn", "NO\nRIGHT\nTURN"), ("no u turn", "NO\nU TURN"), ("right lane must turn right", "RIGHT LANE\nMUST\nTURN RIGHT"), ("left lane must turn left", "LEFT LANE\nMUST\nTURN LEFT"), ("right turn only", "RIGHT\nTURN\nONLY"), ("left turn only", "LEFT\nTURN\nONLY"), ("keep right", "KEEP\nRIGHT"), ("no trucks", "NO TRUCKS\nOVER\n3 TONS"), ("no peds crossing", "USE\nCROSSWALK"), ("do not block intersection", "DO NOT\nBLOCK\nINTERSECTION"), ("bike lane", "BIKE\nLANE")):
        if l.startswith(k): return ["white", v + ("\nON RED" if "on red" in l else "") + ("\n" + hours if hours else "")]
    return None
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
    f = RAW / "la_streets.json"; la_c = Counter(); la_odd = Counter()
    if f.exists():
        LG = [(shapely.LineString(p), norm(f"{q['attributes']['STNAME'] or ''} {(q['attributes']['STSFX'] or '').strip()}")) for q in json.loads(f.read_text())["features"] for p in (q.get("geometry") or {}).get("paths", [])]; LT = shapely.STRtree([g for g, _ in LG]); bare = lambda n: re.sub(r"^(north|south|east|west) ", "", norm(n))
        for s in S:
            m = s["g"].interpolate(.5, normalized=True)
            if st["sm"].contains(m): continue
            near = [LG[i][1] for i in LT.query(m.buffer(12), predicate="intersects")]
            if not near: la_c["no official street within 12 m"] += 1; continue
            ok = any(bare(n) == bare(s["name"]) for n in near); la_c["name matches" if ok else "name differs"] += 1
            if not ok: la_odd[f"{s['name']} / {near[0].title()}"] += 1
        print("Los Angeles:", dict(la_c), la_odd.most_common(8))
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
    # City of Los Angeles: its own inventory of signs, at their real spots. It gives stop signs a direction; the others face the way that kind of sign must.
    la = json.loads((RAW / "la_signs.json").read_text())["features"] if (RAW / "la_signs.json").exists() else []; real = []; stops = []; kinds = Counter(); has = set(tiles())
    if la:
        R = [s for s in F["segs"] if s["cls"] in MAIN | {"motorway", "trunk"} and not s["tunnel"]]; T2 = shapely.STRtree([s["g"] for s in R]); on = lambda x, y: (int((x - E0) // TILE), int((N0 - y) // TILE)) in has; pile = Counter()
        for q in la:
            t, x, y = q["attributes"]["DESCRIPTIO"] or "", q["geometry"]["x"], q["geometry"]["y"]
            w = words(t)
            if not w or not on(x, y): continue
            p = shapely.Point(x, y); near = [i for i in T2.query(p.buffer(26)) if R[i]["g"].distance(p) < 26]
            if w[0] in ("one>", "one<", "dne", "wrong"): near = [i for i in near if R[i]["one"]] or near
            if not near: kinds["no street within 26 m"] += 1; continue
            s = R[min(near, key=lambda i: R[i]["g"].distance(p))]; g = s["g"]; k = g.project(p); A, B = g.interpolate(max(0, k - 2)), g.interpolate(min(g.length, k + 2)); u = np.array([B.x - A.x, B.y - A.y]); u /= np.hypot(*u) or 1; foot = g.interpolate(k)
            if s["one"]: u = -u if s["rev"] else u
            elif u[0] * (y - foot.y) - u[1] * (x - foot.x) > 0: u = -u                      # signs stand to the right of the traffic they speak to
            n = np.array([-u[1], u[0]]) if w[0] == "one>" else np.array([u[1], -u[0]]) if w[0] == "one<" else u if w[0] in ("dne", "wrong") and s["one"] else -u
            spot = (round(x / 1.5), round(y / 1.5)); real.append([round(x - E0, 1), round(N0 - y, 1), round(float(n[0]), 2), round(float(-n[1]), 2), w[0], w[1], pile[spot]]); pile[spot] += 1; kinds[w[0]] += 1
        mapped = [(x, y) for k, x, y in F["furn"] if k == 2]; M = shapely.STRtree([shapely.Point(p) for p in mapped]) if mapped else None
        for q in json.loads((RAW / "la_stops.json").read_text())["features"]:
            x, y, a_ = q["geometry"]["x"], q["geometry"]["y"], q["attributes"]
            if not on(x, y) or a_["FACE_DIREC"] is None or a_["SIGN_TYPE"] != 1: continue
            if M is not None and len(M.query(shapely.Point(x, y).buffer(16), predicate="intersects")): kinds["stop already mapped"] += 1; continue
            b = np.radians(a_["FACE_DIREC"]); stops.append([round(x - E0, 1), round(N0 - y, 1), round(float(np.sin(b)), 2), round(float(-np.cos(b)), 2)])
        speed = [r for r in real if r[4] == "speed"]; S_ = shapely.STRtree([shapely.Point(r[0], r[1]) for r in speed]); sm = st["sm"]
        out = [o for o in out if not sm.is_empty and sm.contains(shapely.Point(o[0] + E0, N0 - o[1]))]          # invented positions stay only where the city has none to give
        print(len(real), "real signs", len(stops), "stop signs added", dict(kinds))
    # The limit shown while driving: each street's most common one, corrected by the city's signs where they name it.
    by = defaultdict(Counter)
    for s in S:
        if s["mph"]: by[s["name"]][int(s["mph"])] += s["g"].length
    for r in real:
        if r[4] == "speed":
            p = shapely.Point(r[0] + E0, N0 - r[1]); near = [q for q in S if q["g"].distance(p) < 22]
            if near: by[min(near, key=lambda q: q["g"].distance(p))["name"]][int(r[5].split("\n")[-1])] += 900
    dump("signs.json.gz", dict(limits=out, real=real, stops=stops, streets={k: v.most_common(1)[0][0] for k, v in by.items()})); print(len(out), "speed limit signs", Counter(o[4] for o in out)); print(dict(c)); print("names:", odd.most_common(25)); print("limits:", wrong.most_common(12))
    (OUT / "streetcheck.json").write_text(json.dumps(dict(source="City of Santa Monica Speed_Limits layer", counts=c, names=odd.most_common(60), limits=wrong.most_common(60), los_angeles=la_c, los_angeles_names=la_odd.most_common(60)), indent=1))
if __name__ == "__main__": main()
