"""USGS 3DEP lidar (EPT) -> 1 m rasters in world CRS: surface model (max return) and mid canopy evidence."""
import io, json, time, itertools
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import laspy, numpy as np, requests
from pyproj import Transformer
from requests.adapters import HTTPAdapter
from config import *
from area import tiles, tile_box

BASE = f"https://usgs-lidar-public.s3.amazonaws.com/{EPT[0]}/"
DEPTH = 12            # ~0.5 m point spacing
X0, Y0, X1, Y1 = 359424, 3761408, 371200, 3769088      # raster window, UTM
W, H = X1 - X0, Y1 - Y0

def worker(keys):
    s = requests.Session(); s.mount("https://", HTTPAdapter(pool_maxsize=16, max_retries=5))
    t = Transformer.from_crs(3857, CRS, always_xy=True)
    top = np.full(H * W, -999, np.float32); low = np.full(H * W, 9999, np.float32); mult = np.zeros(H * W, np.uint16); cnt = np.zeros(H * W, np.uint16)
    def get(k):
        for i in range(5):
            r = s.get(BASE + f"ept-data/{k}.laz", timeout=60)
            if r.ok: return r.content
            time.sleep(1 + i)
        raise RuntimeError(k)
    nb = n = 0
    with ThreadPoolExecutor(10) as ex:
        for buf in ex.map(get, keys):
            nb += len(buf); l = laspy.read(io.BytesIO(buf), laz_backend=laspy.LazBackend.Lazrs)
            c = np.asarray(l.classification); ok = (c != 7) & (c != 18)
            x, y = t.transform(np.asarray(l.x)[ok], np.asarray(l.y)[ok]); z = np.asarray(l.z)[ok].astype(np.float32)
            nr = np.asarray(l.number_of_returns)[ok]
            i = np.floor(x - X0).astype(int); j = np.floor(Y1 - y).astype(int)
            m = (i >= 0) & (i < W) & (j >= 0) & (j < H) & (z > -10) & (z < 300)
            q = j[m] * W + i[m]; z = z[m]; n += len(q)
            np.maximum.at(top, q, z); np.minimum.at(low, q, z)
            np.add.at(cnt, q, 1); np.add.at(mult, q, (nr[m] > 1).astype(np.uint16))
    return top, low, mult, cnt, nb, n

if __name__ == "__main__":
    t0 = time.time(); info = json.loads(requests.get(BASE + "ept.json", timeout=60).text); b = info["bounds"]; span = b[3] - b[0]
    to = Transformer.from_crs(CRS, 3857, always_xy=True)
    cx, cy = to.transform([X0, X1, X0, X1], [Y0, Y0, Y1, Y1]); bx = (min(cx), min(cy), max(cx), max(cy))
    # Only fetch octree nodes that overlap a study tile (checked on a 256 m index in EPSG:3857).
    tb = np.array([tile_box(*t).bounds for t in tiles()])
    a = to.transform(tb[:, 0] - 5, tb[:, 1] - 5); c = to.transform(tb[:, 2] + 5, tb[:, 3] + 5)
    def hit(k):
        d, x, y, z = map(int, k.split("-")); s = span / 2 ** d
        if d > DEPTH: return False
        x0, y0 = b[0] + x * s, b[1] + y * s
        return bool(np.any((x0 < c[0]) & (x0 + s > a[0]) & (y0 < c[1]) & (y0 + s > a[1])))
    keys = {}; todo = ["0-0-0-0"]
    while todo:
        with ThreadPoolExecutor(24) as ex: pages = list(ex.map(lambda k: requests.get(BASE + f"ept-hierarchy/{k}.json", timeout=60).json(), todo))
        todo = []
        for p in pages:
            for k, v in p.items():
                if hit(k):
                    if v == -1: todo.append(k)
                    elif v > 0: keys[k] = v
    ks = sorted(keys); print(len(ks), "nodes", sum(keys.values()) / 1e6, "M points", flush=True)
    N = 4; res = []
    with ProcessPoolExecutor(N) as ex: res = list(ex.map(worker, [ks[i::N] for i in range(N)]))
    top = np.max([r[0] for r in res], 0).reshape(H, W); low = np.min([r[1] for r in res], 0).reshape(H, W)
    mult = np.sum([r[2] for r in res], 0).reshape(H, W); cnt = np.sum([r[3] for r in res], 0).reshape(H, W)
    np.savez(WORK / "lidar.npz", top=top, low=low, mult=mult.astype(np.uint16), cnt=cnt.astype(np.uint16), win=[X0, Y0, X1, Y1])
    print(f"{sum(r[4] for r in res)/1e9:.2f} GB, {sum(r[5] for r in res)/1e6:.0f} M pts, coverage {np.mean(cnt>0):.3f}, {time.time()-t0:.0f}s")
