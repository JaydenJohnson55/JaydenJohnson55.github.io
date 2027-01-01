#!/bin/sh
# Rebuild one area: WESTSIDE_REGION=west (default) or south. Downloads land in $WESTSIDE_RAW, intermediates in $WESTSIDE_WORK.
set -e; cd "$(dirname "$0")"
[ "$1" = "--build-only" ] || { python3 s01_fetch_vectors.py; python3 s01b_fetch_city.py; python3 s01c_fetch_communities.py; python3 s01d_fetch_lacity.py; python3 s02_fetch_osm_tags.py; python3 s03_lidar.py; PHOTOS=1; }
rm -f "${WESTSIDE_WORK:-work}/pier.npz"
python3 -W ignore s04_prepare.py && python3 -W ignore s05_tiles.py && python3 -W ignore s06_global.py && python3 -W ignore s07_labels.py && python3 -W ignore s09_zones.py && python3 -W ignore s10_signs.py && python3 -W ignore s11_metro.py && python3 -W ignore s12_addresses.py
[ -z "$PHOTOS" ] || python3 s08_photo.py fetch; python3 s08_photo.py tiles
