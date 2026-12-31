"""Shared constants. Every pipeline stage and the runtime agree on these."""
import os
from pathlib import Path

RELEASE = "2026-12-16.0"                       # Overture Maps release
CRS = 26911                                    # NAD83 / UTM zone 11N, metres
# World origin in UTM. Game x = E - E0 (east +), game z = N0 - N (south +), y = NAVD88 metres.
E0, N0 = 361984.0, 3764992.0
TILE = 256.0                                   # tile edge, metres
GRID = 4.0                                     # terrain post spacing, metres
CURB = 0.14                                    # non-road surfaces sit this far above the DEM (estimated)

# Every area shares one world origin, so pieces built separately line up and can be joined later.
# bbox: WGS84 download window. window: raster window in UTM metres, edges on tile lines. far: extent of the coarse horizon terrain.
# parts: LA County Countywide Statistical Areas as key: (county label, name shown on signs).
REGIONS = dict(
    west=dict(title="Santa Monica and the Westside", bbox=(-118.530, 33.980, -118.395, 34.098), window=(359424, 3761408, 371200, 3773184), far=(358000, 3758000, 379000, 3779900),
              dem=["x35y377", "x35y378", "x36y376", "x36y377", "x36y378", "x37y376", "x37y377", "x37y378"], santa_monica=True,
              parts=dict(mar_vista=("Los Angeles - Mar Vista", "Mar Vista"), west_la=("Los Angeles - West Los Angeles", "West Los Angeles"), va=("Unincorporated - West LA", "West LA VA campus"), westwood=("Los Angeles - Westwood", "Westwood"))),
    south=dict(title="USC and South Central", bbox=(-118.3355, 33.9830, -118.2295, 34.0455), window=(376832, 3761152, 386304, 3767808), far=(371000, 3754000, 391000, 3779900),
               dem=["x37y376", "x37y377", "x37y378", "x38y376", "x38y377", "x38y378", "x39y376", "x39y377", "x39y378"], santa_monica=False,
               parts=dict(university_park=("Los Angeles - University Park", "University Park"), exposition_park=("Los Angeles - Exposition Park", "Exposition Park"), west_adams=("Los Angeles - West Adams", "West Adams"),
                          adams_normandie=("Los Angeles - Adams-Normandie", "Adams-Normandie"), jefferson_park=("Los Angeles - Jefferson Park", "Jefferson Park"), west_vernon=("Los Angeles - West Vernon", "West Vernon"),
                          vermont_square=("Los Angeles - Vermont Square", "Vermont Square"), south_park=("Los Angeles - South Park", "South Park"), central=("Los Angeles - Central", "Central-Alameda"), vernon_central=("Los Angeles - Vernon Central", "Historic South Central"))),
)
REGION = os.environ.get("WESTSIDE_REGION", "west"); RINFO = REGIONS[REGION]
BBOX, WINDOW, FAR, DEM_TILES, PARTS, HAS_SM = RINFO["bbox"], RINFO["window"], RINFO["far"], RINFO["dem"], RINFO["parts"], RINFO["santa_monica"]

HERE = Path(__file__).resolve().parent
RAW = Path(os.environ.get("WESTSIDE_RAW", HERE / "raw"))      # downloads, not committed
WORK = Path(os.environ.get("WESTSIDE_WORK", HERE / "work"))   # intermediates, not committed
OUT = Path(os.environ.get("WESTSIDE_OUT", HERE.parent / "app" / "public" / "data"))
for p in (RAW, WORK, OUT):
    p.mkdir(parents=True, exist_ok=True)

# Lidar: USGS 3DEP point cloud (public domain) and DEM (public domain)
EPT = ["CA_LosAngeles_1_B23", "CA_LosAngeles_2_B23"]
DEM_URL = ("https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/"
           "CA_LosAngeles_B23/TIFF/USGS_1M_11_{t}_CA_LosAngeles_B23.tif")
