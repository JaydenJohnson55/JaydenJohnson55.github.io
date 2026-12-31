"""Packs the built site into a few dozen files for a private preview page. python3 qa/preview.py <built dir> <out dir>
Neighbouring tiles travel together; a small script in the page answers the app's own requests from the packs."""
import json, os, re, shutil, sys
from collections import defaultdict
from pathlib import Path
from PIL import Image
import io
def small(f):
    """Previews have a size limit, so their aerial photos are softer than the real site's."""
    o = io.BytesIO(); Image.open(f).resize((288, 288), Image.LANCZOS).save(o, "WEBP", quality=60, method=4); return o.getvalue()
A, B = map(Path, sys.argv[1:3]); shutil.rmtree(B, ignore_errors=True); (B / "p").mkdir(parents=True); photos = {}; taken = set()
for area in ("data", "data-south"):
    if not (A / area).exists(): continue
    G = defaultdict(list); tiles = {}; tag = "" if area == "data" else "s"; (B / area / "packs").mkdir(parents=True)
    for f in sorted((A / area).rglob("*")):
        m = re.match(r"(-?\d+)_(-?\d+)\.(bin|webp)$", f.name)
        if m: G[f"{area + '/packs/' if m[3] == 'bin' else 'p/' + tag}{(int(m[1]) // 5 + 9) * 100 + int(m[2]) // 5 + 50}.bin"].append(f); taken.add(f)
    for k, L in G.items():
        mark = b"PACK" if k[0] == "p" else b""; o = len(mark)      # so a host does not take a pack of photos for one picture
        with open(B / k, "wb") as w:
            w.write(mark)
            for f in L:
                b = small(f) if f.suffix == ".webp" else f.read_bytes(); w.write(b)
                if f.suffix == ".bin": tiles[f.stem] = [int(Path(k).stem), o, len(b)]
                else: photos[f.relative_to(A).as_posix()] = [k, o, len(b)]
                o += len(b)
    m = json.loads((A / area / "manifest.json").read_text()); m["packs"] = tiles; (B / area / "manifest.json").write_text(json.dumps(m, separators=(",", ":")))
for f in A.rglob("*"):
    r = f.relative_to(A)
    if f.is_file() and f not in taken and not (B / r).exists(): (B / r).parent.mkdir(parents=True, exist_ok=True); shutil.copy(f, B / r)
(B / "packs.json").write_text(json.dumps(photos, separators=(",", ":")))
shim = """const real=self.fetch.bind(self),root=new URL('./',location.href).href,index=real(root+'packs.json').then(r=>r.json()),packs=new Map();
self.fetch=async(u,o)=>{const s=new URL(typeof u==='string'?u:u.url??u,location.href).href;if(!/^data(-south)?[/]/.test(s.slice(root.length)))return real(u,o);const e=(await index)[s.slice(root.length)];if(!e)return real(u,o);let p=packs.get(e[0]);if(!p){p=real(root+e[0]).then(r=>{if(!r.ok)throw new Error('pack '+r.status);return r.arrayBuffer()});packs.set(e[0],p);p.catch(()=>packs.delete(e[0]));if(packs.size>14)packs.delete(packs.keys().next().value)}return new Response((await p).slice(e[1],e[1]+e[2]))};
"""
(B / "packs.js").write_text(shim); h = (B / "index.html").read_text(); h = h.replace("<script type=\"module\"", '<script src="./packs.js"></script><script type="module"', 1)
h = h.replace("</title>", '</title><meta name="claude:search" content="A private preview of an explorable 3D map of Santa Monica, Westwood, UCLA, USC and South Central. Walk, bike, drive or ride the train through real streets with real buildings, signs and traffic. A 3D open-world map game.">', 1); (B / "index.html").write_text(h)
F = [f for f in B.rglob("*") if f.is_file()]; print(len(F), "files", round(sum(f.stat().st_size for f in F) / 1e6, 1), "MB, largest", max((f.stat().st_size, f.name) for f in F))
