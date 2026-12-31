"""Shared constants. Every pipeline stage and the runtime agree on these."""
import os
from pathlib import Path

RELEASE = "2026-12-16.0"                       # Overture Maps release
BBOX = (-118.530, 33.980, -118.395, 34.098)    # WGS84 lon/lat download window
CRS = 26911                                    # NAD83 / UTM zone 11N, metres
# World origin in UTM. Game x = E - E0 (east +), game z = N0 - N (south +), y = NAVD88 metres.
E0, N0 = 361984.0, 3764992.0
TILE = 256.0                                   # tile edge, metres
GRID = 4.0                                     # terrain post spacing, metres
CURB = 0.14                                    # non-road surfaces sit this far above the DEM (estimated)

WINDOW = (359424, 3761408, 371200, 3773184)     # raster window, UTM metres; edges sit on tile lines

HERE = Path(__file__).resolve().parent
RAW = Path(os.environ.get("WESTSIDE_RAW", HERE / "raw"))      # downloads, not committed
WORK = Path(os.environ.get("WESTSIDE_WORK", HERE / "work"))   # intermediates, not committed
OUT = Path(os.environ.get("WESTSIDE_OUT", HERE.parent / "app" / "public" / "data"))
for p in (RAW, WORK, OUT):
    p.mkdir(parents=True, exist_ok=True)

# Lidar: USGS 3DEP point cloud (public domain) and DEM (public domain)
EPT = ["CA_LosAngeles_1_B23", "CA_LosAngeles_2_B23"]
DEM_TILES = ["x35y377", "x35y378", "x36y376", "x36y377", "x36y378", "x37y376", "x37y377", "x37y378"]
DEM_URL = ("https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/"
           "CA_LosAngeles_B23/TIFF/USGS_1M_11_{t}_CA_LosAngeles_B23.tif")
