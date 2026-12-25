# Data sources

| Source | Version | Used for | License | Confidence |
|---|---|---|---|---|
| Overture Maps, transportation | 2026-12-16.0 | Road graph, bridges, access rules | ODbL 1.0 (OpenStreetMap) | Mapped |
| Overture Maps, buildings | 2026-12-16.0 | Footprints, names, classes | ODbL 1.0 (OpenStreetMap, Microsoft) | Mapped |
| Overture Maps, places | 2026-12-16.0 | Business names, categories | CDLA-Permissive-2.0, Apache-2.0, CC0-1.0 by contributor | Listing, may be stale |
| Overture Maps, base and divisions | 2026-12-16.0 | Land use, water, city boundary | ODbL 1.0 | Mapped |
| OpenStreetMap planet file | planet-261221 | Lane, bicycle and crossing tags not kept by Overture | ODbL 1.0 | Mapped |
| USGS 3DEP lidar, CA_LosAngeles_1_B23 | 2023 collection | Building heights, roofs, trees, bridge decks | Public domain | Measured |
| USGS 3DEP 1 m DEM, CA_LosAngeles_B23 | 2023 collection | Ground | Public domain | Measured |
| FAA runway data through airnav.com | effective 2025-11-27 | Independent accuracy check only | US government facts | Surveyed |
| Overpass typeface | npm @fontsource/overpass 6 | Interface and signs | SIL OFL 1.1 | |
| Three.js, earcut | see package-lock.json | Runtime | MIT, ISC | |

## Obligations

- OpenStreetMap credit is always visible in the app and links to the copyright page.
- Files under `westside/data` are a derivative database of OpenStreetMap and are offered under ODbL 1.0. The code that produces them is in `pipeline/`.
- No Google imagery, Street View, proprietary 3D tiles, logos or photographs were used.

## Privacy

- Business sources that register home addresses (BrightQuery) are excluded, as are clinics, law offices, agents, consultants and home services.
- Homes never show an address.

## Rejected

The Los Angeles County address layer in Overture is marked proprietary, so it was removed. Building addresses come from the business listings.

## Not used yet

The Santa Monica open data portal, the city tree inventory, the city bike network service and LA GeoHub could not be reached from the build machine. Bike lanes come from OpenStreetMap, trees from lidar, and the Mar Vista edge is traced along its bounding streets.
