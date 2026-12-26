"""Recover raw OSM tags (lanes, cycleway:*, width, oneway, surface...) that Overture omits.

Overture records the OSM way id of every segment. The OSM planet PBF (AWS Open Data mirror) is
sorted by type and id, so we binary-search it over HTTP range requests and only read the blobs
that hold ways we need, instead of downloading ~96 GB.
"""
import json, struct, sys, time, zlib
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, wait, FIRST_COMPLETED
import duckdb, requests
from requests.adapters import HTTPAdapter
from config import *

KEY = "2026/planet-261221.osm.pbf"
URL = "https://osm-pds.s3.amazonaws.com/"
MARK = b"\x0a\x07OSMData"; CH = 800_000

def varint(b, p):
    r = s = 0
    while True:
        c = b[p]; p += 1; r |= (c & 127) << s
        if c < 128: return r, p
        s += 7

def fields(b, p=0, e=None):
    e = len(b) if e is None else e
    while p < e:
        k, p = varint(b, p); w = k & 7
        if w == 0: v, p = varint(b, p)
        elif w == 2: n, p = varint(b, p); v = (p, p + n); p += n
        elif w == 1: v = None; p += 8
        else: v = None; p += 4
        yield k >> 3, v

def packed(b, s):
    p, e = s; out = []
    while p < e: v, p = varint(b, p); out.append(v)
    return out

def decode(blob, want):
    """-> (kind, first id, last id, {id: tags})"""
    data = None
    for f, v in fields(blob):
        if f == 1: data = blob[v[0]:v[1]]
        elif f == 3: data = zlib.decompress(blob[v[0]:v[1]])
    st = None; groups = []
    for f, v in fields(data):
        if f == 1: st = v
        elif f == 2: groups.append(v)
    first = last = None; hits = {}
    for g in groups:
        for f, v in fields(data, *g):
            if f in (1, 2): return "n", 0, 0, {}
            if f == 4: return "r", 0, 0, {}
            if f == 3:
                wid, _ = varint(data, v[0] + 1)      # field 1 is always first
                if first is None: first = wid
                last = wid
                if wid in want: hits[wid] = v
    if hits:
        strs = [data[a:b].decode("utf8", "replace") for f, (a, b) in fields(data, *st)]
        for wid, v in hits.items():
            ks = vs = []
            for f, x in fields(data, *v):
                if f == 2: ks = packed(data, x)
                elif f == 3: vs = packed(data, x)
            hits[wid] = {strs[k]: strs[q] for k, q in zip(ks, vs)}
    return "w", first, last, hits

def worker(args):
    size, ids = args; sess = requests.Session(); sess.mount("https://", HTTPAdapter(pool_maxsize=32, max_retries=5))
    out = {}; nbytes = [0]
    def get(a, b):
        for i in range(5):
            try:
                r = sess.get(URL + KEY, headers={"Range": f"bytes={a}-{min(b, size)-1}"}, timeout=60); r.raise_for_status()
                nbytes[0] += len(r.content); return r.content
            except requests.RequestException: time.sleep(1 + i)
        raise RuntimeError("range read failed")
    def first_blob(off):
        n = CH
        while True:
            buf = get(off, off + n); i = buf.find(MARK, 4)
            if i >= 0:
                h = i - 4; hl = struct.unpack(">I", buf[h:i])[0]
                dl = next(v for f, v in fields(buf, i, i + hl) if f == 3)
                end = i + hl + dl
                if end <= len(buf): return off + h, off + end, buf[i + hl:end]
            n *= 2
            if off + n > size + CH * 4: return None
    def task(lo, hi, ids):
        """Blobs that START in [lo, hi) hold ids. Probe the middle, split the id list."""
        mid = lo if hi - lo < CH else (lo + hi) // 2
        fb = first_blob(mid)
        if fb is None or fb[0] >= hi: return ([(lo, mid, ids)] if mid > lo else []), {}
        a, b, blob = fb; kind, f, l, hits = decode(blob, set(ids)); nxt = []
        if kind == "n": left, right = [], ids
        elif kind == "r": left, right = ids, []
        else: left, right = [i for i in ids if i < f], [i for i in ids if i > l]
        if left and mid > lo: nxt.append((lo, mid, left))
        if right and b < hi: nxt.append((b, hi, right))
        return nxt, hits
    with ThreadPoolExecutor(24) as ex:
        fut = {ex.submit(task, int(size * .5), size, ids)}
        while fut:
            done, fut = wait(fut, return_when=FIRST_COMPLETED)
            for d in done:
                nxt, hits = d.result(); out.update(hits)
                for n in nxt: fut.add(ex.submit(task, *n))
    return out, nbytes[0]

if __name__ == "__main__":
    t = time.time()
    size = int(requests.head(URL + KEY, timeout=60).headers["Content-Length"])
    ids = [int(r[0]) for r in duckdb.sql(f"""select distinct regexp_extract(s.record_id,'^w([0-9]+)',1) from
        (select unnest(sources) s, class, subclass, subtype from '{RAW}/segment.parquet')
        where subtype='road' and s.record_id like 'w%' and class not in ('footway','steps','unknown') and coalesce(subclass,'')<>'parking_aisle'""").fetchall()]
    ids.sort(); print(len(ids), "ways wanted", flush=True)
    if len(sys.argv) > 1: ids = ids[:int(sys.argv[1])]
    n = 4; chunks = [ids[i * len(ids) // n:(i + 1) * len(ids) // n] for i in range(n)]
    tags = {}; nb = 0
    with ProcessPoolExecutor(n) as ex:
        for o, b in ex.map(worker, [(size, c) for c in chunks]): tags.update(o); nb += b
    (RAW / "osm_tags.json").write_text(json.dumps({"source": KEY, "ways": tags}))
    print(f"{len(tags)}/{len(ids)} found, {nb/1e9:.2f} GB read, {time.time()-t:.0f}s")
