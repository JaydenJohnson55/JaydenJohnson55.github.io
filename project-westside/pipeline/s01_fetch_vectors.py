"""Download the Overture Maps themes for the study window (anonymous S3)."""
import os, sys, time
from concurrent.futures import ThreadPoolExecutor
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq
from config import *

# The address theme is left out: for Los Angeles it is marked proprietary.
TYPES = {"transportation": ["segment", "connector"], "buildings": ["building", "building_part"],
         "places": ["place"], "base": ["infrastructure", "land", "land_use", "water"],
         "divisions": ["division_area", "division"]}
kw = {}
if os.environ.get("HTTPS_PROXY"): kw["proxy_options"] = os.environ["HTTPS_PROXY"]
if os.environ.get("SSL_CERT_FILE"): fs.initialize_s3(fs.S3LogLevel.Off); kw["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **kw)

def grab(theme, typ):
    t = time.time(); out = RAW / f"{typ}.parquet"
    if out.exists(): return f"{typ}: cached"
    d = ds.dataset(f"overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={typ}/", filesystem=s3, format="parquet")
    w, s, e, n = BBOX
    f = ((pc.field("bbox", "xmin") < e) & (pc.field("bbox", "xmax") > w) &
         (pc.field("bbox", "ymin") < n) & (pc.field("bbox", "ymax") > s))
    tab = d.to_table(filter=f); pq.write_table(tab, out)
    return f"{typ}: {tab.num_rows} rows in {time.time()-t:.0f}s"

if __name__ == "__main__":
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(lambda a: grab(*a), [(k, v) for k, vs in TYPES.items() for v in vs]): print(r, flush=True)
