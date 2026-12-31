"""City of Los Angeles public map data (maps.lacity.org): street centerlines with block numbers, stop signs, regulatory signs, signal locations."""
import json, time
from concurrent.futures import ThreadPoolExecutor
import requests
from config import RAW, WINDOW
B = "https://maps.lacity.org/lahub/rest/services/"
LAYERS = dict(la_streets=("Street_Information/MapServer/36", "OBJECTID,TDIR,STNAME,STSFX,ADLF,ADLT,ADRF,ADRT"), la_stops=("LADOT/MapServer/19", "*"), la_signs=("LADOT/MapServer/18", "OBJECTID,STKNUMBER,DESCRIPTIO,SIZE"), la_signals=("LADOT/MapServer/30", "*"))
def ask(url, **p):
    for k in range(5):
        try:
            r = requests.get(url, params=dict(p, f="json"), timeout=70).json()
            if "error" not in r: return r
        except (requests.RequestException, ValueError): pass
        time.sleep(2 ** k)
    raise RuntimeError(url)
def layer(item):
    n, (path, fields) = item; out = RAW / f"{n}.json"
    if out.exists(): return f"{n}: cached"
    q = dict(where="1=1", geometry=",".join(map(str, WINDOW)), geometryType="esriGeometryEnvelope", inSR=26911, spatialRel="esriSpatialRelIntersects"); ids = sorted(ask(f"{B}{path}/query", returnIdsOnly="true", **q).get("objectIds") or []); F = []
    for i in range(0, len(ids), 400): F += requests.post(f"{B}{path}/query", data=dict(objectIds=",".join(map(str, ids[i:i + 400])), outFields=fields, outSR=26911, returnGeometry="true", f="json"), timeout=90).json()["features"]
    out.write_text(json.dumps(dict(source=B + path, fetched=time.strftime("%Y-%m-%d"), features=F))); return f"{n}: {len(F)} of {len(ids)}"
if __name__ == "__main__":
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(layer, LAYERS.items()): print(r, flush=True)
