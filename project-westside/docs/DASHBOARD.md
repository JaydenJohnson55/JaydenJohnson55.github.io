# Dashboard

Status on 2026-12-25. Numbers come from the files in `app/qa/out` and `app/public/data/report.json`.

## Agents

| # | Agent | Owns | Depends on | Status |
|---|---|---|---|---|
| 01, 02, 04, 07, 10, 11 | Lead: architecture, data, terrain, roads, trees, streaming, interface | `pipeline/` (except buildings), `app/src/world`, `app/src/ui`, `app/src/main.ts` | Source data | Done |
| 03 | Terrain and bridges (lead) | `s04_prepare.py` | 02 | Done, listed defects open |
| 05 | Buildings | `pipeline/buildings.py`, `app/src/buildings` | 02, 03 | Done |
| 06 | Landmarks | `app/src/landmarks` | 05 | Done, forms approximate |
| 06b | Notable buildings | `app/src/heroes` | 05 | Done, 64 models |
| 08 | Walking and cycling (lead) | `app/src/player` | 03, 04 | Done |
| 08b | Driving and road-access robot | `app/src/player/car*`, `app/qa/drive*` | 04, 08 | Done |
| 09 | City life | `app/src/sim` | 04 | Done, limits listed |
| 12 | Robot QA (lead) | `app/qa` | all | Done |
| 13 | Independent review | read-only | all | See review section |
| 14 | Release (lead) | `westside/`, docs | 13 | Waiting for approval to publish |

Agent usage: 06 used about 252,000 tokens in 20 minutes. 05, 06b and 08b used about 317,000, 223,000 and 368,000 tokens in their last sessions, which ran 10 to 17 minutes. Usage is covered by the Claude plan. Nothing was bought and no paid service was used.

## Robot results

| Test | Passed | Total |
|---|---|---|
| Bike segments | 17,424 | 17,430 |
| Walking segments | 36,500 | 36,512 |
| Sidewalks clean | 6,172 | 6,381 |
| Crosswalks clean | 4,011 | 4,026 |
| Footpaths clean | 7,477 | 7,691 |
| Car segments, each legal direction | 31,213 | 31,409 |
| Long drives across town | 18 | 20 |
| Unit and world tests | 85 | 85 |

Left out of robot tests and disclosed: paths through buildings, private roads and tunnels. For cars that is 1,017 private, 190 closed, 33 covered and 47 indoor segments. 194 mapped gates and bollards are not modeled.

## Measured accuracy

| Check | Result |
|---|---|
| FAA survey of both runway ends | 2.5 and 2.7 m across, 1 and 2 cm in height |
| Street surface against raw lidar | 1 cm typical, 6 cm at the 95th percentile, 2,219 points |
| Footprints against lidar | 1.1 m typical offset, 2.1 m at the 90th percentile, 69 isolated buildings |
| Roof surface against raw lidar | 0.33 m typical error, 1.05 m at the 90th percentile, 2,500 buildings |
| Building heights measured | 95.5% of 43,806 |

## Performance

Measured on a 4-core cloud machine **without a graphics card**, so frame rates below are software rendering and say little about a real laptop.

| Measure | Result |
|---|---|
| Time until you can move | 1.3 s, local server |
| Data for the first area, low graphics | 2.7 MB |
| JavaScript memory after use | about 130 MB |
| Triangles, low / medium / high | about 0.7 / 1.5 / 1.8 million |
| Frame rate on a real graphics card | **Not measured.** The 30 fps target is unverified. |

Turn on "Show performance" in Settings to read the numbers on your own computer.

## Milestones

- [x] A. Pier, Ocean Avenue and Promenade slice
- [x] B. All of Santa Monica, with a data-quality map in the app
- [x] C. Mar Vista, with a continuous pier to Venice Boulevard route by bike (8.0 km) and car
- [ ] D. Polish. Still open: frame rate on real hardware, and the backlog below

## Known defects

1. Two long drives fail: a stop sign too close to the lane on Bryn Mawr Avenue (3090, 925), and a house against the lane on Pacific Terrace (71, 796).
2. Six bike and 12 walking segments fail, mostly footbridge ends and driveways that touch a building.
3. About 300 paths squeeze closer than 0.92 m to a wall, usually where the mapped line hugs a building.
4. Traffic signals do not light in step with simulated traffic, and simulated cars are not solid.

## Backlog

- City tree species, bike network and official Mar Vista boundary, once those servers can be reached
- Benchmark on a laptop and a phone
- Parking structure ramps and tunnels
- Free-standing porch posts, better roofs on irregular buildings
