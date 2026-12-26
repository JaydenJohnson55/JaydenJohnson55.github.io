/** Collects accuracy.json, robot results and test counts into public/data/report.json for the public page. Missing inputs are reported as missing, never filled in. */
import fs from 'node:fs'; import zlib from 'node:zlib';
const J0 = (f: string) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString());
const J = (f: string) => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null, A = J('public/accuracy.json') ?? J('public/data/accuracy.json'), M = J('public/data/manifest.json'), n = (v: number) => v.toLocaleString('en-US');
const R: any = { made: new Date().toISOString(), text: { share: `${(A.buildings.share_measured * 100).toFixed(1)}%`, overture: M?.sources?.overture ?? '' }, accuracy: [], qa: [] };
const s = A.scale, t = A.terrain_vs_raw_lidar_on_streets_m, f = A.footprint_vs_lidar_offset_m, h = A.height_vs_osm_m;
R.accuracy.push(['Street length against true ground distance', `${((1 - s.world_over_geodesic_median) * 100).toFixed(3)}% short, constant`, `${n(s.samples)} segments`]);
for (const r of A.faa_runway_ends ?? []) R.accuracy.push([`Mapped runway against FAA survey, end ${r.runway}`, `${r.horizontal_error_m} m across, ${Math.abs(r.height_error_m)} m in height`, '1 point']);
R.accuracy.push(['Street surface against raw lidar', `${(t.abs_p50_p90_p95[0] * 100).toFixed(0)} cm typical, ${(t.abs_p50_p90_p95[2] * 100).toFixed(0)} cm at the 95th percentile`, `${n(t.samples)} points`]);
R.accuracy.push(['Building footprint against lidar', `${f.median_abs} m typical offset, ${f.p90} m at the 90th percentile`, `${n(f.samples)} isolated buildings`]);
R.accuracy.push(['Building height against mapped height', `${h.median_abs} m typical difference`, `${n(h.samples)} buildings`]);
const C = J('public/city_check.json'); if (C) R.accuracy.push(['Santa Monica land area against the city\'s boundary', `${C.boundary.ours_km2} against ${C.boundary.city_km2} km², ${C.boundary.mismatch_km2} km² mismatched`, 'Whole city'], ['Official bike lanes, protected lanes and paths found in our map', `${(C.bike.lanes.share * 100).toFixed(1)}%, ${(C.bike.protected.share * 100).toFixed(1)}% and ${(C.bike.paths.share * 100).toFixed(1)}%`, `${n(C.bike.lanes.points + C.bike.protected.points + C.bike.paths.points)} points`], ['Trees with a surveyed species', `${n(C.trees.species_known)} of ${n(C.trees.total)}`, 'City inventory']);
if (A.roofs) R.accuracy.push(['Roof surface against raw lidar', `${A.roofs.median_rmse_m} m typical error`, `${n(A.roofs.samples)} buildings`]);
const read = (re: RegExp) => fs.readdirSync('qa/out').filter(x => re.test(x)).map(x => J('qa/out/' + x)); let total = 0, ok = 0;
for (const m of ['bike', 'walk']) { const q = read(new RegExp(`^robot-${m}`)), S = (k: string) => q.reduce((a, r) => a + r[k], 0); total += S('edges'); ok += S('passed'); if (q.length !== 8) throw new Error(`${m}: ${q.length} of 8 robot shards present`); R.qa.push([m === 'bike' ? 'Ride every legal bike segment' : 'Walk every legal walking segment', `${n(S('passed'))} of ${n(S('edges'))}`, `${n(Math.round(S('km')))} km, ${S('belowTerrain')} falls through the ground`]); }
const w = J('qa/out/sidewalk-summary.json'); if (w) R.qa.push(...w.report); const d = J('qa/out/drive-summary.json');
if (d?.edges) R.qa.push(['Drive every legal car segment in every legal direction', `${n(d.edges.passed)} of ${n(d.edges.directed)}`, `${n(Math.round(d.edges.km))} km from standing starts`]);
if (d?.tours) R.qa.push(['Continuous drives through junctions', `${n(d.tours.covered)} of ${n(d.tours.directed)} segments`, `${n(Math.round(d.tours.km))} km. The car was put back on the road ${n(d.tours.respawnsAfterFailure)} times after a failure.`]);
if (d?.trips) R.qa.push(['Long drives across town, both directions', `${d.trips.passed} of ${d.trips.total}`, `Failures: ${d.trips.trips.filter((t: any) => !t.ok).map((t: any) => t.name + (t.back ? ' (return)' : '')).join('; ') || 'none'}`]);
const E = J0('public/data/nav.json.gz').edges, bit = (b: number) => E.filter((e: any) => e[4] & b), km = (l: any[]) => Math.round(l.reduce((a, e) => a + e[5], 0) / 1000);
for (const [t, b] of [['Left out: private or no access', 64], ['Left out: runs inside a building', 128], ['Left out: tunnel or covered', 16]] as [string, number][]) R.qa.push([t, `${n(bit(b).length)} segments`, `${km(bit(b))} km`]);
fs.writeFileSync('public/data/report.json', JSON.stringify(R)); console.log(R);
