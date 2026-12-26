# Rebuilding the Westside at true scale

**What it is.** All of Santa Monica and Mar Vista in a browser, at one unit to one meter. You can walk, ride or drive every mapped street, with live local time and weather.

**The hard part was the ground.** Lidar cannot see under bridges, and elevation models erase the approaches to them. A bike robot found this by falling off the 4th Street bridge. The fix rebuilds bridge decks from raw lidar, carries roads underneath at a steady grade, and keeps retaining walls out of the lanes.

**Testing with robots.** Walkers, cyclists and drivers use the same physics as the player. They cover about 1,150 km by bike, 2,000 km on foot and 2,300 km by car in minutes, and every failure has a coordinate. A sidewalk inspector checks width, surface and curb ramps.

**Checked against outside sources.** Both airport runway ends land within 2.7 m of the FAA survey. The city's own boundary and bike lanes match at 22.03 km² and 99.5%.

**Honest about what is made up.** Heights, footprints and streets are data. Windows, colors and shop interiors are not. The app has a page that says which is which.

**Built with** TypeScript, Three.js, Python, lidar from USGS, and OpenStreetMap through Overture Maps. AI agents wrote most of the code under direction, with an independent agent reviewing the result. It runs as a static site with no server.

![Main and Hill](images/main-and-hill.jpg)
