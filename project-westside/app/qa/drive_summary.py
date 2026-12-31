"""Roll up qa/out/drive-*.json. python3 qa/drive_summary.py [N failures to list]"""
import collections, glob, json, os, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "out-south" if os.environ.get("AREA") == "south" else "out")); L = lambda p: [json.load(open(f)) for f in sorted(glob.glob(p))]
N = int(sys.argv[1]) if len(sys.argv) > 1 else 0; E = L("drive-edges-*.json"); T = L("drive-tours-*.json"); s = lambda d, k: round(sum(x[k] for x in d), 1); out = {}
fam = lambda e: f'{e["reason"]} / {e["by"]}' if e.get("by") else e["reason"]
if E:
    c = collections.defaultdict(lambda: [0, 0, 0.0]); F = [x for e in E for x in e["fails"]]
    for e in E:
        for k, v in e["byClass"].items():
            for i in range(3): c[k][i] = round(c[k][i] + v[i], 1)
    out["edges"] = dict({k: s(E, k) for k in ("directed", "passed", "edges", "edgesAllDirections", "km", "kmPassed", "tinySkipped", "stoppedShortAtDeadEnd", "easedPastObstacle", "kerbKm", "simHours")}, byClass={k: dict(passed=v[0], directed=v[1], km=v[2]) for k, v in sorted(c.items())}, reasons=dict(collections.Counter(map(fam, F)).most_common()), roadUnderGround=[x for e in E for x in e['roadUnderGround']], kerbInLane=[x for e in E for x in e['kerbInLane']], fails=F)
if T:
    F = [x for e in T for x in e["fails"]]; out["tours"] = dict({k: s(T, k) for k in ("directed", "covered", "tours", "respawnsAfterFailure", "km", "junctionMoves", "uTurns", "simHours")}, longestKm=max(t["longestKm"] for t in T), reasons=dict(collections.Counter(map(fam, F)).most_common()), fails=F)
    if E:
        f = {(x["edge"], x["dir"]) for x in out["edges"]["fails"]}; g = {(d >> 1, "b>a" if d & 1 else "a>b") for t in T for d in t["uncovered"]}; out["bothPassesFailed"] = len(f & g); out["eitherPassed"] = round(s(E, "directed") - len(f & g))
for n in ("trips", "network"):
    if os.path.exists(f"drive-{n}.json"): out[n] = json.load(open(f"drive-{n}.json"))
json.dump(out, open("drive-summary.json", "w"))
for k in ("edges", "tours"):
    if k in out: print(k, {a: b for a, b in out[k].items() if a not in ("fails", "kerbInLane", "roadUnderGround")})
print({k: out[k] for k in ("bothPassesFailed", "eitherPassed") if k in out})
if "trips" in out: print("trips", out["trips"]["passed"], "/", out["trips"]["total"])
if "network" in out: print("network", {k: v for k, v in out["network"].items() if k in ("streets", "highways", "access", "strongParts", "turnBans", "excluded", "accessPoints", "parking", "mappedGatesAndBollards")}, {k: v for k, v in out["network"]["garagePortals"].items() if k != "fails"})
if N:
    G = collections.OrderedDict()
    for x in (x for k in ("edges", "tours") if k in out for x in out[k]["fails"]): G.setdefault((round(x["at"][0] / 8), round(x["at"][2] / 8)), []).append(x)
    print(len(G), "distinct places"); [print(len(v), fam(v[0]), v[0]["cls"], v[0]["name"], "edge", v[0]["edge"], v[0]["dir"], "fl", v[0]["fl"], "w", v[0]["w"], "len", v[0]["len"], "at", v[0]["at"], "s", v[0]["progress"], "off", v[0]["off"], v[0]["offRoad"]) for v in sorted(G.values(), key=lambda v: -len(v))[:N]]
