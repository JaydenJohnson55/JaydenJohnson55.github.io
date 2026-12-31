"""Packs the built site into a few dozen files for a private preview page. python3 qa/preview.py <built dir> <out dir>
Neighbouring tiles travel together; a small script in the page answers the app's own requests from the packs."""
import json, os, re, shutil, sys
from collections import defaultdict
from pathlib import Path
A, B = map(Path, sys.argv[1:3]); shutil.rmtree(B, ignore_errors=True); (B / "p").mkdir(parents=True); (B / "data/packs").mkdir(parents=True); tiles = {}
G = defaultdict(list)
for f in sorted((A / "data").rglob("*")):
    m = re.match(r"(-?\d+)_(-?\d+)\.(bin|webp)$", f.name)
    if m: G[f"{'data/packs' if m[3] == 'bin' else 'p'}/{(int(m[1]) // 5 + 9) * 100 + int(m[2]) // 5 + 50}.bin"].append(f)
idx = {}
for k, L in G.items():
    mark = b"PACK" if k[0] == "p" else b""; o = len(mark)      # so a host does not take a pack of photos for one picture
    with open(B / k, "wb") as w:
        w.write(mark)
        for f in L: b = f.read_bytes(); w.write(b); idx[f.relative_to(A).as_posix()] = [k, o, len(b)]; f.suffix == '.bin' and tiles.update({f.stem: [int(Path(k).stem), o, len(b)]}); o += len(b)
for f in A.rglob("*"):
    r = f.relative_to(A)
    if f.is_file() and r.as_posix() not in idx: (B / r).parent.mkdir(parents=True, exist_ok=True); shutil.copy(f, B / r)
m = json.loads((B / "data/manifest.json").read_text()); m["packs"] = tiles; (B / "data/manifest.json").write_text(json.dumps(m, separators=(",", ":"))); idx = {k: v for k, v in idx.items() if k.endswith("webp")}
(B / "packs.json").write_text(json.dumps(idx, separators=(",", ":")))
shim = """const real=self.fetch.bind(self),root=new URL('./',location.href).href,index=real(root+'packs.json').then(r=>r.json()),packs=new Map();
self.fetch=async(u,o)=>{const s=new URL(typeof u==='string'?u:u.url??u,location.href).href;if(!s.startsWith(root+'data/'))return real(u,o);const e=(await index)[s.slice(root.length)];if(!e)return real(u,o);let p=packs.get(e[0]);if(!p){p=real(root+e[0]).then(r=>{if(!r.ok)throw new Error('pack '+r.status);return r.arrayBuffer()});packs.set(e[0],p);p.catch(()=>packs.delete(e[0]));if(packs.size>14)packs.delete(packs.keys().next().value)}return new Response((await p).slice(e[1],e[1]+e[2]))};
"""
(B / "packs.js").write_text(shim); h = (B / "index.html").read_text(); h = h.replace("<script type=\"module\"", '<script src="./packs.js"></script><script type="module"', 1)
h = h.replace("</title>", '</title><meta name="claude:search" content="A private preview of an explorable 3D map of Santa Monica, Mar Vista, Westwood and UCLA. Walk, bike or drive through real streets with real buildings, signs and traffic. A 3D open-world map game.">', 1); (B / "index.html").write_text(h)
F = [f for f in B.rglob("*") if f.is_file()]; print(len(F), "files", round(sum(f.stat().st_size for f in F) / 1e6, 1), "MB, largest", max((f.stat().st_size, f.name) for f in F))
