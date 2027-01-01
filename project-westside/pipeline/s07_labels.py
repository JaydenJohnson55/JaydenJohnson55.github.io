"""Signs and labels: puts each public business on the wall that faces its street, and lists named buildings.

Business names, categories and positions come from Overture Places. Which wall a sign hangs on, its size and its
colour are inferred here and are approximate. Listings can be out of date."""
import pickle, re, time
from collections import Counter, defaultdict
import numpy as np, shapely
from shapely.geometry import LineString, Point
from config import *
from area import load, name, study
from s04_prepare import terrain_y
from s06_global import dump

# Walk-in businesses only. Clinics, lawyers, agents, consultants and home services are left out: many are people's names or homes.
GROUP = {"food": "restaurant casual_eatery coffee_shop cafe fast_food_restaurant smoothie_juice_bar food_and_beverage_store non_alcoholic_beverage_venue",
 "bar": "bar lounge music_venue", "stay": "hotel",
 "shop": """fashion_and_apparel_store sporting_goods_store convenience_store pharmacy_and_drug_store books_music_and_video_store department_store toys_and_games_store hardware_home_and_garden_store
 electronics_store flowers_and_gifts_store specialty_store personal_care_and_beauty_store arts_crafts_and_hobby_store second_hand_store animal_and_pet_store office_supply_store vehicle_parts_store musical_instrument_and_pro_audio_store
 discount_store shopping_mall recreational_equipment_rental""",
 "service": "gym fitness_studio bank_or_credit_union laundry_service gas_station fueling_station auto_dealer shipping_or_delivery_service",
 "culture": "art_gallery museum library movie_theater theatre_venue performing_arts_venue community_center historic_site event_venue",
 "civic": "hospital fire_station elementary_school middle_school high_school college_university government_office christian_place_of_worship jewish_place_of_worship"}
CAT = {c: g for g, cs in GROUP.items() for c in cs.split()}
ORD = {"first": "1st", "second": "2nd", "third": "3rd", "fourth": "4th", "fifth": "5th", "sixth": "6th", "seventh": "7th", "eighth": "8th", "ninth": "9th", "tenth": "10th", "eleventh": "11th"}
SFX = {"street": "st", "avenue": "ave", "boulevard": "blvd", "drive": "dr", "road": "rd", "place": "pl", "court": "ct", "lane": "ln", "way": "way", "promenade": "prom", "west": "w", "east": "e", "north": "n", "south": "s"}
def key(s):
    w = [SFX.get(ORD.get(t, t), ORD.get(t, t)) for t in re.sub(r"[^a-z0-9 ]", " ", s.lower()).split()]
    w = [t for t in w if t not in ("n", "s", "e", "w", "st", "ave", "blvd", "dr", "rd", "pl", "ct", "ln")]
    return " ".join(w)
def street_of(a):
    m = re.match(r"\s*\d+[\w-]*(?:\s+1/2)?\s+(.+?)(?:\s*(?:,|#|\bste\b|\bsuite\b|\bunit\b|\bapt\b|\bfl\b).*)?$", a or "", re.I)
    return key(m.group(1)) if m else ""
def clean(n):
    n = re.sub(r"\s*[|(\[].*$", "", n).strip(); n = re.sub(r"\s+[-–—]\s+.*$", "", n); n = re.sub(r",?\s+(inc|llc|ltd|corp|co)\.?$", "", n, flags=re.I)
    return re.sub(r"\s+(in |of |at |- )?(downtown )?(santa monica|mar vista|los angeles)(,? ca(lifornia)?)?$", "", n, flags=re.I).strip(" -,") or n

# Health providers, therapists and trainers often trade under a person's name or from home.
PRIVATE = re.compile(r"\b(dr|m\.?d|dds|dmd|phd|physicians?|doctors?|surg\w*|clinic\w*|recovery|rehab\w*|\w*therap\w*|hypno\w*|counsell?\w*|psych\w*|dent\w*|orthodon\w*|counsel\w*|brain|outpatient|specialt\w+|personal train\w*|trainer|realtor|attorney|esq|tutor\w*|massage|acupunct\w*|chiropract\w*|residence)\b", re.I)
# Private homes listed as sights, and listings placed in the wrong city.
BLOCK = re.compile(r"^(rodeo drive.*|.*\b(house|residence|home))$", re.I)
def blocked(n, c): return n.lower().startswith("rodeo drive") or c == "historic_site" and bool(BLOCK.match(n))
HOMEADDR = re.compile(r"\b(apt|apartment|unit|bungalow)\b", re.I)
def hospital_ok(n): return bool(re.search(r"\b(hospital|medical center)\b", n, re.I)) and not re.search(r"\b(group|associates|office|suite)\b", n, re.I)

def main():
    t0 = time.time(); F = pickle.load(open(WORK / "features.pkl", "rb")); st = study(); area = st["area"]; shapely.prepare(area); lat = np.load(WORK / "lattice.npy")
    B = [b for b in F["blds"] if not b["open"]]; G = [b["g"] for b in B]; BT = shapely.STRtree(G)
    S = [s for s in F["segs"] if s["name"] and s["cls"] not in ("rail", "footway", "steps", "service") and not s["bridge"]]; SG = [s["g"] for s in S]; RT = shapely.STRtree(SG); SK = [key(s["name"]) for s in S]
    WAYS = {k: shapely.unary_union([g for g, q in zip(SG, SK) if q == k]) for k in set(SK)}
    MAIN = {key(s["name"]) for s in S if s["cls"] in ("primary", "secondary")}
    info = {r["id"]: r for r in load("building", ["id", "subtype", "class", "num_floors"])}
    house = [(info.get(b["id"]) or {}).get("class") in ("house", "detached", "semidetached_house", "terrace", "garage", "garages", "shed", "bungalow") for b in B]
    walls = {}
    def faces(i):
        """Street-facing straight walls of building i: start, unit direction, length, outward normal, street keys in front."""
        if i in walls: return walls[i]
        c = np.asarray(shapely.simplify(G[i], .2).exterior.coords)[:, :2]; ccw = shapely.is_ccw(shapely.linearrings(c)); out = []
        for a, b in zip(c, c[1:]):
            L = np.hypot(*(b - a))
            if L < 3: continue
            u = (b - a) / L; n = np.array([u[1], -u[0]]) * (1 if ccw else -1); m = (a + b) / 2; ray = LineString([m + n * .4, m + n * 45]); lim = 45.
            for j in BT.query(ray, predicate="intersects"):
                if j != i: lim = min(lim, Point(m).distance(ray.intersection(G[j])))
            hit = {SK[j] for j in RT.query(ray, predicate="intersects") if Point(m).distance(ray.intersection(SG[j])) < lim}
            if lim > 2.5: out.append((a, u, L, n, hit, lim))
        walls[i] = out; return out

    seen = defaultdict(list); put = defaultdict(list); cnt = Counter()
    # Chains that no longer have any stores, still present in the listings.
    GONE = re.compile(r"shophouse|barneys new york|three twins|^sung ha jung$|\bivivva\b|^the body shop|^fred segal", re.I)
    UP = re.compile(r"(?:\bste\.?|\bsuite|\bunit|#|\bfl\.?|\bfloor)\s*#?\s*(?:[2-9]\d\d|1\d{3}|[2-9](?:nd|rd|th)|ph)\b|\b(?:[2-9](?:nd|rd|th))\s+(?:fl|floor)\b|penthouse", re.I)
    rows = sorted(load("place", ["names", "basic_category", "confidence", "sources", "operating_status", "addresses"]), key=lambda r: -(r["confidence"] or 0))
    for r in rows:
        n = name(r); c = CAT.get(r["basic_category"])
        if not n or not c or (r["confidence"] or 0) < .77 or r["operating_status"] == "permanently_closed" or any(s["dataset"] == "BrightQuery" for s in r["sources"]) or not area.contains(r["g"]): continue
        if re.search(r"\b(apt|apartment|bdr|bedroom|condo|sublet|airbnb|private home|atm|online|access point|donation center)\b", n, re.I): continue
        ad0 = (r["addresses"] or [{}])[0].get("freeform") or ""
        if blocked(n, r["basic_category"]) or PRIVATE.search(n) or HOMEADDR.search(ad0) or r["basic_category"] == "hospital" and not hospital_ok(n): cnt["private or medical"] += 1; continue
        n = clean(n)
        if not 2 <= len(n) <= 34: cnt["name unusable"] += 1; continue
        p = np.array([r["g"].x, r["g"].y]); k = re.sub(r"[^a-z0-9]", "", n.lower())
        if any(np.hypot(*(p - q)) < 90 for q in seen[k]): cnt["duplicate"] += 1; continue
        ad = re.sub(r"\b(Ave|St|Blvd|Dr|Rd|Pl)\.? \1\b", r"\1", (r["addresses"] or [{}])[0].get("freeform") or ""); sk = street_of(ad); best = None
        for i in BT.query(Point(p).buffer(18), predicate="intersects"):
            if house[i]: continue
            d0 = Point(p).distance(G[i])
            for w, (a, u, L, nn, hit, lim) in enumerate(faces(i)):
                t = float(np.clip((p - a) @ u, .8, L - .8)); q = a + u * t; cost = np.hypot(*(p - q)) + d0 * 2 + (0 if sk and sk in hit else 12 if hit else 40) + (6 if L < 5 else 0)
                if best is None or cost < best[0]: best = (cost, i, w, t)
        if best is None or best[0] > 75: cnt["no street wall"] += 1; continue
        if GONE.search(n): cnt["chain has closed"] += 1; continue
        # A listing whose address names a street several blocks away has been put in the wrong place.
        if sk and sk in WAYS and WAYS[sk].distance(Point(p)) > 160: cnt["far from its own street"] += 1; continue
        # A listing on a house is shown only on a main street, where houses are often shops.
        if B[best[1]]["sty"] in (0, 8) and not walls[best[1]][best[2]][4] & MAIN: cnt["at a house"] += 1; continue
        seen[k].append(p); put[best[1], best[2]].append((best[3], n, c, r["confidence"], ad, r["basic_category"])); cnt["placed"] += 1

    signs = []; biz = []
    for (i, w), L in put.items():
        a, u, ln, nn, hit, lim = walls[i][w]; L.sort(key=lambda s: -s[3]); room = ln - .5; wid = lambda s: min(9., max(2.4, .36 * len(s[1]) + .7)); keep = []; used = 0
        campus = (info.get(B[i]["id"]) or {}).get("class") in ("university", "college") or "University" in (B[i]["name"] or "")
        for s in L:
            if campus or ":" in s[1] or s[1] == "Aero Theatre": cnt["no storefront sign here"] += 1; continue
            if UP.search(s[4]): cnt["upstairs, no storefront sign"] += 1; continue
            if used + 2.6 <= room: keep.append(s); used += 2.6
        cnt["listed without a sign"] += len(L) - len(keep); keep.sort(); W = np.array([wid(s) for s in keep]); W = np.maximum(np.minimum(W, 2.4), W * min(1, (room - .2 * len(keep)) / W.sum())) if len(W) else W
        x = np.array([s[0] for s in keep]); lo = .25
        for j in range(len(x)): x[j] = max(x[j], lo + W[j] / 2); lo = x[j] + W[j] / 2 + .2
        hi = ln - .25
        for j in range(len(x) - 1, -1, -1): x[j] = min(x[j], hi - W[j] / 2); hi = x[j] - W[j] / 2 - .2
        top = B[i]["parts"][0][1]
        for s, X, ww in zip(keep, x, W):
            q = a + u * X + nn * .16; g = float(terrain_y(lat, q[:1] + nn[:1], q[1:] + nn[1:])[0]); y = min(g + 3.7, top - .55)
            if y < g + 2.75: cnt["wall too low"] += 1; continue
            signs.append([round(q[0] - E0, 2), round(N0 - q[1], 2), round(y, 2), round(nn[0], 3), round(-nn[1], 3), round(float(ww), 2), s[1], list(GROUP).index(s[2])])
        for s in L: q = a + u * s[0] - nn * .8; biz.append([round(q[0] - E0, 1), round(N0 - q[1], 1), s[1], list(GROUP).index(s[2]), s[4].split(",")[0], s[5].replace("_", " ")])

    LIVED = {"apartments", "residential", "house", "detached", "semidetached_house", "terrace", "dormitory", "duplex", "bungalow"}; lived = set(); named = []; addr = []; public = {i for i, _ in put}
    for i, b in enumerate(B):
        r = info.get(b["id"]) or {}; q = b["g"].representative_point(); top = max(p[1] + p[2] for p in b["parts"]); fl = r.get("num_floors") or 0
        if r.get("subtype") not in (None, "residential", "outbuilding"): public.add(i)
        nm = "" if house[i] or PRIVATE.search(b["name"] or "") or b["sty"] in (0, 8) and r.get("subtype") in (None, "residential") else (b["name"] or "")
        # A home never carries an address. Apartment towers are often named by theirs, so those names go too.
        live = (r.get("subtype") == "residential" or r.get("class") in LIVED) and b["sty"] != 2; lived.add(i) if live else None
        if re.search(r"accessories store$", nm, re.I): nm = ""       # a shop's name, given to the whole building
        if live and re.match(r"\d+\s", nm): nm = ""
        if nm or fl: named.append([round(q.x - E0, 1), round(N0 - q.y, 1), round(top, 1), nm, (r.get("class") or r.get("subtype") or "building").replace("_", " "), fl, round(b["g"].area)])
    LT = shapely.STRtree([B[i]["g"] for i in sorted(lived)]) if lived else None
    for x, z, _, _, ad, _ in biz:      # building addresses come from the business listings themselves; the county address file is proprietary
        m = re.match(r"\s*(\d+[\w-]*\s+.+?)(?:\s*(?:,|#|\bste\b|\bsuite\b|\bunit\b|\bapt\b|\bfl\b).*)?$", ad, re.I)
        if m and LT is not None and len(LT.query(Point(E0 + x, N0 - z), predicate="intersects")): cnt["address on a residential building, dropped"] += 1; continue
        if m: addr.append((x, z, m.group(1).strip()))
    uniq = {}
    for a in addr: uniq.setdefault(a[2], a)
    print(len(signs), "signs;", len(biz), "businesses;", sum(1 for n in named if n[3]), "named buildings;", len(uniq), "business addresses;", dict(cnt), f"{time.time()-t0:.0f}s")
    dump("labels.json.gz", dict(groups=list(GROUP), signs=signs, biz=biz, buildings=named, addr=[list(a) for a in uniq.values()]))
if __name__ == "__main__": main()
