# Architecture

```mermaid
flowchart LR
  subgraph Sources
    OV[Overture Maps<br>roads, footprints, places]
    OSM[OpenStreetMap planet<br>detailed tags]
    LID[USGS lidar<br>point cloud + 1 m DEM]
  end
  subgraph Pipeline[Python pipeline]
    S1[s01-s03 fetch and grid] --> S4[s04 ground, bridges,<br>buildings, trees]
    S4 --> S5[s05 256 m tiles]
    S4 --> S6[s06 road graph, map, coverage]
    S4 --> S7[s07 signs and labels]
  end
  OV --> S1
  OSM --> S1
  LID --> S1
  S5 --> T[(560 tile files)]
  S6 --> G[(nav, map, manifest)]
  S7 --> L[(labels)]
  subgraph Runtime
    W[Worker: decode, build meshes] --> ST[Streamer]
    ST --> CW[CollisionWorld]
    CW --> C[Controller 60 Hz]
    C --> V[Three.js view]
    CW --> R[Node robots]
    C --> R
  end
  T --> W
  G --> V
  G --> R
  L --> V
```

## Why these choices

| Option | Verdict |
|---|---|
| Three.js + TypeScript | Chosen. Small download, full control of tiles and collision, runs on static hosting. |
| CesiumJS | Built for globes and 3D Tiles. Street-level collision and riding would still be custom. |
| Babylon.js | Would also work. No feature here needed it, and its bundle is larger. |
| Unity or Godot web export | Large first download and weaker mobile browser support. |

## Coordinates

Source data is WGS84. The pipeline projects it to UTM zone 11N (EPSG:26911). Game `x` is easting minus 361984, `z` is 3764992 minus northing (south is positive) and `y` is NAVD88 height. All are meters. The area is about 8 km wide, so tile-local vertices plus double-precision matrices keep sub-millimeter precision without a floating origin.

## Tile format (version 1)

A gzip file: `u32` header length, JSON header `{v, t:[tx,tz], s:{name:[offset,count,type]}}`, then typed arrays.

| Section | Content |
|---|---|
| `height` | 65 x 65 `i16` ground posts in cm. Edge posts are shared with the neighbor, so seams match exactly. |
| `gpos gcls gidx` | Ground surface split into non-overlapping classes (road, sidewalk, grass, sand and others) |
| `mark markc curb` | Lane paint, crosswalks, curb edges |
| `dpos dcls didx rail` | Bridges, stairs and pier decks, with guard rails |
| `bpart bring bpts` | Building parts: footprint, base, eave, roof rise, style, flags |
| `tree furn` | Tree and street furniture instances |

## One physics engine for players and robots

`Controller` advances in fixed 1/60 s steps with no browser dependency. The browser and the Node robots import the same file and load the same tiles, so a robot failure is a player failure.

## Streaming

Two workers fetch and mesh tiles. One tile is uploaded per frame, nearest first. Fine detail and furniture are drawn only near the player, and trees switch to simpler shapes with distance. Graphics steps down automatically if frame time stays high.

## Areas

The map is split into areas that share one origin: the Westside in `data/` and USC with South Central in `data-south/`. One area is in memory at a time. Going to the other one stores the destination for the session and reloads the page. Each area is built with `WESTSIDE_REGION=west` or `south` and `pipeline/run_all.sh`. The list of areas is in `app/src/regions.ts` and `pipeline/config.py`. Build one area at a time: two together ran out of memory on a 16 GB machine.
