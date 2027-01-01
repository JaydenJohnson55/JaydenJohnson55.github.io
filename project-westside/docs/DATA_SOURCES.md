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
| City of Santa Monica GIS, gis.santamonica.gov | retrieved 2026-12-26 | Tree positions and species, signal poles, parking meters. Bike network and city limits as checks only. | Public city data. The server states no licence terms. | Surveyed by the city |
| LA County Countywide Statistical Areas, public.gis.lacounty.gov | retrieved December 2026 | Outlines and names of neighborhoods outside Santa Monica | Public county data | Official |
| City of Santa Monica street list | retrieved December 2026 | Speed limits, block numbers, street name check | Public city data | Official |
| City of Los Angeles, maps.lacity.org | retrieved 31 December 2026 | Block numbers, stop signs with direction, regulatory signs, signalled junctions, street name check | Public city data | Official |
| National Weather Service, KSMO and KLAX | live | Sky, wind, fog, rain, temperature now and over the last day | Public domain | Measured |
| National Weather Service forecast, grid LOX 146,45 | live | The same for coming hours | Public domain | Forecast |
| National Weather Service, KCQT and grid LOX 153,44 | live | The same for USC and South Central | Public domain | Measured and forecast |
| USDA NAIP aerial photos, served by the USGS National Map | flown 11 May 2022 | Ground and roof color, satellite map, view from above | Public domain | Photographed, 0.6 m per pixel |
| FAA runway data through airnav.com | effective 2025-11-27 | Independent accuracy check only | US government facts | Surveyed |
| Overpass typeface | npm @fontsource/overpass 6 | Interface and signs | SIL OFL 1.1 | |
| Three.js, earcut | see package-lock.json | Runtime | MIT, ISC | |

## Obligations

- OpenStreetMap credit is always visible in the app and links to the copyright page.
- Files under `westside/data` are a derivative database of OpenStreetMap and are offered under ODbL 1.0. The code that produces them is in `pipeline/`.
- No Google imagery, Street View, proprietary 3D tiles or logos were used. The only photographs are public-domain aerial photos from the US Department of Agriculture.

## Privacy

- Business sources that register home addresses (BrightQuery) are excluded, as are clinics, law offices, agents, consultants and home services.
- Homes never show an address. Address search holds block number ranges, not a list of homes.

## Rejected

The Los Angeles County address layer in Overture is marked proprietary, so it was removed. Building addresses come from the business listings.

## Not used

The city's open data portal refuses automated visits, so its public GIS server was used instead. The Los Angeles bikeway, crosswalk and red curb layers are available on the same server and are not used yet.
