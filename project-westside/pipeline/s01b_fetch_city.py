"""City of Santa Monica public GIS (gis.santamonica.gov): street trees with species, bike network, signal poles, parking meters.
Only positions and physical attributes are requested. Address and owner fields are left on the server."""
import json, time
from concurrent.futures import ThreadPoolExecutor
import requests
from config import *

BASE = "https://gis.santamonica.gov/server/rest/services"
LAYERS = {"city_trees": ("Trees/MapServer/0", "objectid,commonname,botanicalname,dbh,height,location_type,canopy_spread__ft_"),
          "city_bike": ("Bike_Network/MapServer/1", "objectid,street,class,class_type,traveldir,protect_bar,green_paint"), "city_signals": ("Traffic_Signals/MapServer/0", "objectid,pole_type,pole_usage,arm_length,arm_type,pole_heigh"),
          "city_meters": ("Parking_Meters_Updates_2026/MapServer/1", "objectid"), "city_boundary": ("City_Boundary/MapServer/0", "objectid"), "city_speed": ("Speed_Limits/MapServer/0", "objectid,fullname,type,speed,jurisd,adlf,adlt,adrf,adrt")}
def get(url, **p):
    for k in range(4):
        r = requests.get(url, params=dict(p, f="json"), timeout=60)
        if r.ok and "error" not in r.json(): return r.json()
        time.sleep(2 ** k)
    raise RuntimeError(f"{url}: {r.status_code} {r.text[:200]}")
def layer(item):
    name, (path, fields) = item; out = RAW / f"{name}.json"
    if out.exists(): return f"{name}: cached"
    n = get(f"{BASE}/{path}/query", where="1=1", returnCountOnly="true")["count"]
    pages = [get(f"{BASE}/{path}/query", where="1=1", outFields=fields, outSR=26911, orderByFields="objectid", resultOffset=o, resultRecordCount=1000, returnGeometry="true") for o in range(0, n, 1000)]
    F = [f for p in pages for f in p["features"]]; out.write_text(json.dumps(dict(source=f"{BASE}/{path}", fetched=time.strftime("%Y-%m-%d"), count=n, features=F))); return f"{name}: {len(F)} of {n}"
if __name__ == "__main__":
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(layer, LAYERS.items()): print(r, flush=True)
