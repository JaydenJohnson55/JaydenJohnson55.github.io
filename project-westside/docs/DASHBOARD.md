# Dashboard

Status on 2027-01-01. Numbers come from the files in `app/qa/out`, `app/qa/out-south` and `app/public/data/report.json`.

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
| 13 | Independent review | read-only | all | Done. Verdict: ship with fixes. All four serious findings fixed. |
| 14 | Release (lead) | `westside/`, docs | 13 | Waiting for approval to publish |

Agent usage: 06 used about 252,000 tokens in 20 minutes. 05, 06b and 08b used about 317,000, 223,000 and 368,000 tokens in their last sessions, which ran 10 to 17 minutes. Usage is covered by the Claude plan. Nothing was bought and no paid service was used.

## Robot results

| Test | Passed | Notes |
|---|---|---|
| Westside: ride every legal bike segment | 26,947 of 26,974 | 1,762 km, 0 falls through the ground |
| Westside: walk every legal walking segment | 59,840 of 59,888 | 3,295 km, 0 falls through the ground |
| Westside: drive every legal car segment in every legal direction | 48,056 of 48,475 | 2,013 km from standing starts |
| Westside: long drives, both directions | 18 of 20 | Failures: Pier deck to Main Street (return); National at Barrington to Palisades Park (return) |
| USC and South Central: ride every legal bike segment | 17,180 of 17,186 | 1,256 km, 0 falls through the ground |
| USC and South Central: walk every legal walking segment | 36,247 of 36,275 | 2,206 km, 0 falls through the ground |
| USC and South Central: drive every legal car segment in every legal direction | 31,929 of 32,148 | 1,544 km from standing starts |
| USC and South Central: long drives, both directions | 15 of 20 | Failures: Jefferson and Figueroa to Slauson; Vermont and Vernon to Washington and Grand; Vermont and Vernon to Washington and Grand (return); Avalon and Slauson to University Park; Avalon and Slauson to University Park (return) |
| Unit and world tests | 139 of 139 | `npm test` |

The repeat run after the stairs were rebuilt gave the same counts as the run before it. Car segments count as passed here on the first pass only. With one retry, 80,067 of 80,623 pass across both areas. Most failed long drives near USC stop at two places: a 110 ramp at the edge of a bridge, and Adams at Flower. Sidewalk and crosswalk checks were last run on 2026-12-26 for Santa Monica only, and are not repeated here.

Left out of robot tests and disclosed: Westside: left out, private or no access, 1,926 segments; Westside: left out, runs inside a building, 561 segments; Westside: left out, tunnel or covered, 94 segments; USC and South Central: left out, private or no access, 2,819 segments; USC and South Central: left out, runs inside a building, 321 segments; USC and South Central: left out, tunnel or covered, 56 segments.

## Measured accuracy

| Check | Result | Sample |
|---|---|---|
| Westside: street length against true ground distance | 0.018% short, constant | 1,500 segments |
| Westside: mapped runway against FAA survey, end 3 | 2.66 m across, 0.01 m in height | 1 point |
| Westside: mapped runway against FAA survey, end 21 | 2.53 m across, 0.02 m in height | 1 point |
| Westside: street surface against raw lidar | 1 cm typical, 6 cm at the 95th percentile | 3,485 points |
| Westside: building footprint against lidar | 1.118 m typical offset, 2.236 m at the 90th percentile | 140 isolated buildings |
| Westside: building height against mapped height | 0.75 m typical difference | 2,387 buildings |
| USC and South Central: street length against true ground distance | 0.023% short, constant | 1,500 segments |
| USC and South Central: street surface against raw lidar | 1 cm typical, 4 cm at the 95th percentile | 2,985 points |
| USC and South Central: building footprint against lidar | 1.118 m typical offset, 1.781 m at the 90th percentile | 82 isolated buildings |
| USC and South Central: building height against mapped height | 0.66 m typical difference | 1,667 buildings |
| Santa Monica: land area against the city's boundary | 22.03 against 22.03 km², 0.11 km² mismatched | Whole city |

94.8% of buildings across both areas have a measured height. The roof, bike lane and tree checks below are from 2026-12-26 and cover the first area only.

| Check | Result |
|---|---|
| Roof surface against raw lidar | 0.33 m typical error, 1.05 m at the 90th percentile, 2,500 buildings |
| Official bike lanes found in our map | 99.5% |
| Trees with a surveyed species | 33,997 of 120,979 |

## Performance

Measured on a 4-core cloud machine **without a graphics card**, so frame rates below are software rendering and say little about a real laptop.

| Measure | Result |
|---|---|
| Time until you can move | 1.3 s, local server |
| Data for the first area, low graphics | 2.7 MB |
| JavaScript memory after use | about 130 MB |
| Triangles at medium, two test spots | about 2.3 to 2.6 million, up from 1.5 before the December 31 graphics update |
| Frame rate on a real graphics card | **Not measured.** The 30 fps target is unverified. |

Turn on "Show performance" in Settings to read the numbers on your own computer.

## Independent review

A reviewer that built none of this found 12 issues. Fixed: crashes with blocked storage or bad links, health providers and home businesses in the listings, false trees and missing ground at the pier, road surface draped over freeway abutments, claims on the results page that were too generous, missing results, a missing runway, weak search, phone overlaps, missing licence files. Still open: some paint and curb oddities beside retaining walls, because the ground grid is 4 m.

## Milestones

- [x] A. Pier, Ocean Avenue and Promenade slice
- [x] B. All of Santa Monica, with a data-quality map in the app
- [x] C. Mar Vista, with a continuous pier to Venice Boulevard route by bike (8.0 km) and car
- [ ] D. Polish. Still open: frame rate on real hardware, and the backlog below

## Known defects

1. Two long drives fail: a stop sign too close to the lane on Bryn Mawr Avenue (3090, 925), and a house against the lane on Pacific Terrace (71, 796).
2. Six bike and 14 walking segments fail, mostly footbridge ends and driveways that touch a building.
3. About 410 paths squeeze closer than 0.92 m to a wall, usually where the mapped line hugs a building.
4. Ten places on freeways and Ocean Park Boulevard have a step of 35 cm to 1 m.
5. Traffic signals do not light in step with simulated traffic, and simulated cars are not solid.

## Backlog

- Strix security scan, once an AI provider key is available (see [Security](SECURITY.md))
- Official Mar Vista boundary: the layer's server could not be reached
- Benchmark on a laptop and a phone
- Parking structure ramps and tunnels
- Free-standing porch posts, better roofs on irregular buildings
