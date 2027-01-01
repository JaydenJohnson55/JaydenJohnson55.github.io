/** Areas of the map. All share one coordinate system; each keeps its data in its own folder and only one is in memory at a time. */
export interface SpotDef { n: string; d: string; x: number; z: number; yaw: number; walk?: boolean }
export interface Region { key: string; title: string; dir: string; covers: string; /** Raster window in world metres. */ box: [number, number, number, number]; stations: string[]; grid: string; place: string; spots: SpotDef[] }
export const REGIONS: Region[] = [
  { key: 'west', title: 'Santa Monica and Westwood', dir: 'data/', covers: 'Santa Monica, Mar Vista, West LA and Westwood', box: [-2560, -8192, 9216, 3584], stations: ['KSMO', 'KLAX'], grid: 'gridpoints/LOX/146,45', place: 'Santa Monica Airport, two miles inland, so the beach can differ', spots: [
    { n: 'Santa Monica Pier', d: 'Ocean and Colorado, facing the pier entrance', x: -10, z: 541, yaw: 2.34 },
    { n: 'Third Street Promenade', d: 'The car-free blocks, north of Broadway', x: -96, z: 128, yaw: .76 },
    { n: 'Palisades Park', d: 'Bluff-top path above the Pacific', x: -761, z: -200, yaw: .5 },
    { n: 'Santa Monica College', d: 'On foot in the main quad, by the Library', x: 2213, z: 14, yaw: .12, walk: true },
    { n: 'Mar Vista', d: 'Venice Boulevard near Grand View', x: 5798, z: 1394, yaw: 2.12 },
    { n: 'UCLA', d: 'On foot in the quad between Royce Hall and Powell Library', x: 4939, z: -6082, yaw: 0, walk: true },
    { n: 'Westwood Village', d: 'Broxton Avenue, two blocks from campus', x: 4490, z: -5000, yaw: 0, walk: true } ] },
  { key: 'south', title: 'USC and South Central', dir: 'data-south/', covers: 'USC, Exposition Park, West Adams, Jefferson Park, Vermont Square, South Park and Central Avenue', box: [14848, -2816, 24320, 3840], stations: ['KCQT', 'KHHR', 'KLAX'], grid: 'gridpoints/LOX/153,44', place: 'the downtown Los Angeles station on the USC campus', spots: [
    { n: 'USC', d: 'On foot in Alumni Park, by Bovard and Doheny Library', x: 19410, z: -190, yaw: 1.2, walk: true },
    { n: 'Exposition Park', d: 'On foot in the Rose Garden, facing the Natural History Museum', x: 19165, z: 190, yaw: 1.55, walk: true },
    { n: 'The Coliseum', d: 'On foot at the arches, above the field', x: 19262, z: 533, yaw: 1.57, walk: true },
    { n: 'Central Avenue', d: 'Across from the Dunbar Hotel', x: 21996, z: 1364, yaw: 1.57, walk: true },
    { n: 'Vernon and Central', d: 'Markets and shops, by the Vernon Library', x: 21990, z: 1795, yaw: 2.2, walk: true },
    { n: 'West Adams', d: 'Adams Boulevard at Hoover, by St. Vincent de Paul', x: 20130, z: -1040, yaw: -.8, walk: true } ] },
];
export const regionAt = (x: number, z: number) => REGIONS.find(r => x >= r.box[0] && x < r.box[2] && z >= r.box[1] && z < r.box[3]);
export interface Go { area: string; x?: number; z?: number; yaw?: number; mode?: string; ride?: number; note?: string }
const KEY = 'westside-go';
/** Opens another area: the page starts again there, so the first area's memory is freed. */
export function open(g: Go) { try { sessionStorage.setItem(KEY, JSON.stringify(g)); location.reload(); } catch { const q = new URLSearchParams(location.search); q.set('area', g.area); q.set('play', ''); if (g.x !== undefined) q.set('at', [g.x, g.z, g.yaw ?? 0].join(',')); if (g.mode) q.set('mode', g.mode); location.search = q.toString(); } }
export function arrival(): Go | null { try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); sessionStorage.removeItem(KEY); return v && typeof v === 'object' && REGIONS.some(r => r.key === v.area) ? v : null; } catch { return null; } }
