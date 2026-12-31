"""Heat map of every place a test robot got stuck. python3 qa/heatmap.py [south]   writes docs/stuck-<area>.png and prints the worst clusters."""
import collections as C, glob, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi
A = "south" if sys.argv[1:] == ["south"] else "west"; R = Path(__file__).resolve().parent.parent; D = R / "public" / ("data-south" if A == "south" else "data"); O = R / "qa" / ("out-south" if A == "south" else "out")
x0, z0, x1, z1 = json.loads((D / "manifest.json").read_text())["map"]; P = C.defaultdict(list)
for f in glob.glob(str(O / "robot-*of12.json")):
    for q in json.load(open(f))["fails"]: P[q["mode"]].append((q["at"][0], q["at"][-1], q["name"] or q["cls"]))
both = C.defaultdict(list)
for f in glob.glob(str(O / "drive-edges-*.json")):
    for q in json.load(open(f))["fails"]: both[q["edge"]].append(q)
for L in both.values(): P["car"].append((L[0]["at"][0], L[0]["at"][-1], L[0]["name"] or L[0]["cls"]))
m = Image.open(D / "map.png").convert("L").convert("RGB"); s = 1800 / max(m.size); m = m.resize((int(m.width * s), int(m.height * s)), Image.LANCZOS); W, H = m.size; k = W / (x1 - x0); base = np.asarray(m).astype(float) * .55 + 105; h = np.zeros((H, W))
for L in P.values():
    for x, z, _ in L:
        i, j = int((x - x0) * k), int((z - z0) * k)
        if 0 <= i < W and 0 <= j < H: h[j, i] += 1
g = ndi.gaussian_filter(h, 13); g /= g.max() or 1; a = np.clip(g * 1.6, 0, .85)[..., None]; hot = np.stack([np.full_like(g, 225), 190 - 160 * g, 60 - 40 * g], -1); im = Image.fromarray((base * (1 - a) + hot * a).clip(0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); INK = dict(car="#7a1420", bike="#1d4e7a", walk="#1f6b3a")
for mode, L in P.items():
    for x, z, _ in L: X, Z = (x - x0) * k, (z - z0) * k; d.ellipse([X - 3, Z - 3, X + 3, Z + 3], fill=INK[mode], outline="white")
try: F = ImageFont.truetype("DejaVuSans-Bold.ttf", 26)
except OSError: F = ImageFont.load_default(26)
y = 18
for mode in ("car", "bike", "walk"): d.ellipse([20, y + 4, 40, y + 24], fill=INK[mode], outline="white"); d.text((50, y), f"{dict(car='Cars', bike='Bikes', walk='Walkers')[mode]}: {len(P[mode])} places", fill="#15202a", font=F); y += 38
out = R.parent / "docs" / f"stuck-{A}.png"; im.save(out, optimize=True); print(out.name, {m: len(L) for m, L in P.items()})
pts = [(x, z, n) for L in P.values() for x, z, n in L]; T = np.array([p[:2] for p in pts]) if pts else np.zeros((0, 2)); left = set(range(len(pts)))
for _ in range(8):
    if not left: break
    c = max(left, key=lambda i: sum(np.hypot(*(T[i] - T[j])) < 120 for j in left)); near = {j for j in left if np.hypot(*(T[c] - T[j])) < 120}
    if len(near) < 3: break
    print(len(near), "within 120 m of", tuple(T[c].round()), C.Counter(pts[j][2] for j in near).most_common(3)); left -= near
