/** Collects accuracy.json, robot results and test counts into public/data/report.json for the public page. Missing inputs are reported as missing, never filled in. */
import fs from 'node:fs';
const J = (f: string) => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null, A = J('public/accuracy.json') ?? J('public/data/accuracy.json'), M = J('public/data/manifest.json'), n = (v: number) => v.toLocaleString('en-US');
const R: any = { made: new Date().toISOString(), text: { share: `${(A.buildings.share_measured * 100).toFixed(1)}%`, overture: M?.sources?.overture ?? '' }, accuracy: [], qa: [] };
const s = A.scale, t = A.terrain_vs_raw_lidar_on_streets_m, f = A.footprint_vs_lidar_offset_m, h = A.height_vs_osm_m;
R.accuracy.push(['Street length against true ground distance', `${((1 - s.world_over_geodesic_median) * 100).toFixed(3)}% short, constant`, `${n(s.samples)} segments`]);
for (const r of A.faa_runway_ends ?? []) R.accuracy.push([`FAA surveyed end of runway ${r.runway}`, `${r.horizontal_error_m} m across, ${Math.abs(r.height_error_m)} m in height`, '1 point']);
R.accuracy.push(['Street surface against raw lidar', `${(t.abs_p50_p90_p95[0] * 100).toFixed(0)} cm typical, ${(t.abs_p50_p90_p95[2] * 100).toFixed(0)} cm at the 95th percentile`, `${n(t.samples)} points`]);
R.accuracy.push(['Building footprint against lidar', `${f.median_abs} m typical offset, ${f.p90} m at the 90th percentile`, `${n(f.samples)} isolated buildings`]);
R.accuracy.push(['Building height against mapped height', `${Math.abs(h.p10_p25_p50_p75_p90[2])} m typical difference`, `${n(h.samples)} buildings`]);
if (A.roofs) R.accuracy.push(['Roof surface against raw lidar', `${A.roofs.median_rmse_m} m typical error`, `${n(A.roofs.samples)} buildings`]);
const read = (re: RegExp) => fs.readdirSync('qa/out').filter(x => re.test(x)).map(x => J('qa/out/' + x)); let total = 0, ok = 0;
for (const m of ['bike', 'walk']) { const q = read(new RegExp(`^robot-${m}`)), S = (k: string) => q.reduce((a, r) => a + r[k], 0); total += S('edges'); ok += S('passed'); if (q.length !== 8) throw new Error(`${m}: ${q.length} of 8 robot shards present`); R.qa.push([m === 'bike' ? 'Ride every legal bike segment' : 'Walk every legal walking segment', `${n(S('passed'))} of ${n(S('edges'))}`, `${n(Math.round(S('km')))} km, ${S('belowTerrain')} falls through the ground`]); }
const w = J('qa/out/sidewalk-summary.json'); if (w) R.qa.push(...w.report); const d = J('qa/out/drive-summary.json');
if (d?.edges) R.qa.push(['Drive every legal car segment in every legal direction', `${n(d.edges.passed)} of ${n(d.edges.directed)}`, `${n(Math.round(d.edges.km))} km from standing starts`]);
if (d?.trips) R.qa.push(['Long drives across town, both directions', `${d.trips.passed} of ${d.trips.total}`, `Failures: ${d.trips.trips.filter((t: any) => !t.ok).map((t: any) => t.name + (t.back ? ' (return)' : '')).join('; ') || 'none'}`]);
fs.writeFileSync('public/data/report.json', JSON.stringify(R)); console.log(R);
