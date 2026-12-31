"""Aerial photographs for the ground, the roofs and the satellite map.
Source: USDA National Agriculture Imagery Program (NAIP), 0.6 m, flown 11 May 2022, public domain, served by the USGS National Map.
Usage: python3 s08_photo.py fetch | tiles   (needs data/manifest.json from s06)"""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
import numpy as np
from PIL import Image
from config import E0, N0, OUT, RAW
SRC = RAW / "naip"; DST = OUT / "photo"; URL = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"; BLOCK = 1024
M = json.load(open(OUT / "manifest.json")); Image.MAX_IMAGE_PIXELS = None

def ok(f):
    try: Image.open(f).load(); return True
    except Exception: return False
def get(job):
    n, x0, z0, w, h, px, py = job; f = SRC / f"{n}.jpg"
    for _ in range(4):
        if ok(f): return None
        subprocess.run(["curl", "-s", "-m", "110", "-o", str(f), f"{URL}?bbox={E0+x0},{N0-z0-h},{E0+x0+w},{N0-z0}&bboxSR=26911&imageSR=26911&size={px},{py}&format=jpg&compressionQuality=94&bandIds=0,1,2&interpolation=RSP_BilinearInterpolation&f=image"])
    f.unlink(missing_ok=True) if not ok(f) else None
    return None if f.exists() else n
def jobs():
    b = M["backdrop"]; B = sorted({(t[0] // 4, t[1] // 4) for t in M["tiles"]})
    return [(f"b_{x}_{z}", x * BLOCK, z * BLOCK, BLOCK, BLOCK, 2048, 2048) for x, z in B] + [("wide", b["x"], b["z"], b["step"] * (b["w"] - 1), b["step"] * (b["h"] - 1), round(b["step"] * (b["w"] - 1) / 8), round(b["step"] * (b["h"] - 1) / 8))]
def grade(a):
    """Remove the milky haze of a photo taken from a plane, and soften baked-in shadows so they do not fight the live sun."""
    none = a.max(-1) < 8   # no photo was taken this far out to sea
    a = a.astype(np.float32) / 255; lo, hi = np.array([.20, .25, .27]), np.array([.88, .90, .90]); v = np.clip((a - lo) / (hi - lo), 0, 1) ** 1.12
    y = v @ np.array([.3, .59, .11], np.float32); lift = 1 + .45 * np.clip(.30 - y, 0, .30) / .30; v = v * lift[..., None] + .025; y = v @ np.array([.3, .59, .11], np.float32); v = y[..., None] + (v - y[..., None]) * 1.22
    v[none] = (.045, .15, .215)
    return (np.clip(v * .84, 0, 1) * 255).astype(np.uint8)
def cut(k):
    x, z = k; im = grade(np.asarray(Image.open(SRC / f"b_{x}_{z}.jpg").convert("RGB").resize((2048, 2048), Image.LANCZOS)))
    for t in M["tiles"]:
        if (t[0] // 4, t[1] // 4) == (x, z): i, j = (t[0] - x * 4) * 512, (t[1] - z * 4) * 512; Image.fromarray(im[j:j + 512, i:i + 512]).save(DST / f"{t[0]}_{t[1]}.webp", quality=74, method=5)
    return x, z, np.asarray(Image.fromarray(im).resize((410, 410), Image.LANCZOS))
def tiles():
    # Blocks the photo service would not deliver keep the coarse wide photo; the app is told which tiles those are.
    DST.mkdir(exist_ok=True); K = sorted({(t[0] // 4, t[1] // 4) for t in M["tiles"]}); gone = {k for k in K if not ok(SRC / f"b_{k[0]}_{k[1]}.jpg")}; K = [k for k in K if k not in gone]
    M["nophoto"] = [f"{t[0]}_{t[1]}" for t in M["tiles"] if (t[0] // 4, t[1] // 4) in gone]; (OUT / "manifest.json").write_text(json.dumps(M, separators=(",", ":"))); print(len(gone), "blocks missing,", len(M["nophoto"]), "tiles")
    x0, z0, x1, z1 = M["map"]; s = 2.5
    w = Image.open(SRC / "wide.jpg").convert("RGB"); b = M["backdrop"]; W = Image.fromarray(grade(np.asarray(w))); W.resize((2048, 2048), Image.LANCZOS).save(DST / "wide.webp", quality=72, method=6)
    p = w.width / (b["step"] * (b["w"] - 1)); q = w.height / (b["step"] * (b["h"] - 1)); city = W.crop((int((x0 - b["x"]) * p), int((z0 - b["z"]) * q), int((x1 - b["x"]) * p), int((z1 - b["z"]) * q))).resize((int((x1 - x0) / s), int((z1 - z0) / s)), Image.LANCZOS)
    with ProcessPoolExecutor(3) as ex:
        for x, z, a in ex.map(cut, K): city.paste(Image.fromarray(a), (round((x * BLOCK - x0) / s), round((z * BLOCK - z0) / s)))
    city.save(DST / "city.webp", quality=74, method=6); n = list(DST.glob("*.webp")); print(len(n), "files", round(sum(f.stat().st_size for f in n) / 1e6, 1), "MB")
if __name__ == "__main__":
    SRC.mkdir(exist_ok=True)
    if sys.argv[1:] == ["fetch"]:
        with ThreadPoolExecutor(2) as ex: print("failed:", [f for f in ex.map(get, jobs()) if f])
    else: tiles()
