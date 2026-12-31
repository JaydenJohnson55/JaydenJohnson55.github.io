# Project Westside

A 1:1 model of Santa Monica and Mar Vista that you can walk, ride or drive through in a browser. Streets, footprints, hills and building heights come from open map data and aerial lidar. One unit is one meter.

![City Hall](docs/images/city-hall.jpg)

- Play: `https://jaydenjohnson55.github.io/westside/` (after it is published to `main`)
- [Architecture](docs/ARCHITECTURE.md) · [Data sources and licenses](docs/DATA_SOURCES.md) · [Limitations](docs/LIMITATIONS.md) · [Dashboard, tests and backlog](docs/DASHBOARD.md) · [Security](docs/SECURITY.md) · [Write-up](docs/WRITEUP.md)

## Run it

Needs Node 22 or newer.

```sh
cd project-westside/app
npm ci
npm run data     # copies the built map data from /westside/data
npm run dev      # http://localhost:5173
```

`npm run build` writes the static site to `/westside`. `npm test` runs the unit and world tests.

## Test it

```sh
npm run robots      # every legal bike and walking segment
npm run sidewalks   # inspects every sidewalk, crosswalk and footpath
npm run drive       # every legal car street, driveway and parking entrance
```

Robots use the same physics and collision code as the player.

## Rebuild the map from source data

Needs Python 3.11 or newer and about 15 GB of free disk. Downloads come from public buckets and need no keys. The build takes about 7 minutes on 4 cores after about 15 minutes of downloads.

```sh
cd project-westside/pipeline
pip install -r requirements.txt
sh run_all.sh
```

## Controls

W A S D or arrows to move, Shift to sprint, Space to brake, E to change how you travel, V for the view, M for the map, L for names, R to reset. Click a building to identify it.

The sun, moon, light and weather all follow one clock. Live, that is Santa Monica right now. Move the time in Settings and you see that hour's measured weather or official forecast. Press B to see the city from above over real aerial photos.
