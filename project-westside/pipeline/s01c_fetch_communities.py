"""LA County's Countywide Statistical Areas: official outlines for Westwood and the neighborhoods that join it to Santa Monica."""
import json, time
import requests
from config import RAW, WINDOW
URL = "https://public.gis.lacounty.gov/public/rest/services/LACounty_Dynamic/Political_Boundaries/MapServer/23/query"
BOX = ",".join(map(str, WINDOW))
if __name__ == "__main__":
    out = RAW / "communities.json"
    if not out.exists():
        r = requests.get(URL, params=dict(where="1=1", geometry=BOX, geometryType="esriGeometryEnvelope", inSR=26911, outSR=26911, outFields="*", returnGeometry="true", f="json"), timeout=90).json()
        assert r.get("features"), r.get("error"); out.write_text(json.dumps(dict(source=URL, fetched=time.strftime("%Y-%m-%d"), features=r["features"])))
    for f in json.loads(out.read_text())["features"]: print({k: v for k, v in f["attributes"].items() if isinstance(v, str)}, sum(map(len, f["geometry"]["rings"])))
