/** Tile file decoding. Shared by the browser worker and the Node robot tester. */
export const TILE = 256, GRID = 4, N = TILE / GRID + 1, Q = 250, CURB = 0.14, MSL = 0.8;
export const CLS = { LOT: 0, ROAD: 1, WALK: 2, GRASS: 3, SAND: 4, PATH: 5, PARKING: 6, PLAZA: 7, PITCH: 8, SCRUB: 9, POOL: 10, PLAY: 11, ALLEY: 12, RAIL: 13, RAMP: 14, YARD: 15, RAMP_TOP: 16 } as const;
export const PART = { OPEN: 1, RIDGE: 2, ESTIMATED: 4, UNDER_DECK: 8, UPPER: 16, ON_PIER: 32, HERO: 64, REMOVED: 128 } as const;

export interface TileRaw {
  tx: number; tz: number;
  height: Int16Array;            // N*N posts, cm NAVD88, row 0 = north
  gpos: Uint16Array; gcls: Uint8Array; gidx: Uint16Array | Uint32Array;
  mark: Uint16Array; markc: Uint8Array; curb: Uint16Array; curbk: Uint8Array;
  dpos: Int32Array; dcls: Uint8Array; didx: Uint32Array; rail: Int32Array;
  bpart: Int32Array; bring: Int32Array; bpts: Int16Array;
  tree: Uint16Array; furn: Uint16Array;
}
const CT: Record<string, any> = { i2: Int16Array, u2: Uint16Array, u1: Uint8Array, i4: Int32Array, u4: Uint32Array };

export async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;      // some hosts decompress .gz transparently
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function gunzipJson<T = any>(buf: ArrayBuffer): Promise<T> { return JSON.parse(new TextDecoder().decode(await gunzip(buf))); }

export function decodeTile(raw: ArrayBuffer): TileRaw {
  const hl = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, hl)));
  if (head.v !== 1) throw new Error(`unsupported tile version ${head.v}`);
  const out: any = { tx: head.t[0], tz: head.t[1] };
  for (const [k, [off, n, t]] of Object.entries<any>(head.s)) out[k] = new CT[t](raw, 4 + hl + off, n);
  return out;
}

/** Terrain height in metres at tile-local x,z using the same NW->SE split the ground mesh was cut on. */
export function heightAt(h: Int16Array, x: number, z: number): number {
  const u = Math.min(Math.max(x / GRID, 0), N - 1 - 1e-6), v = Math.min(Math.max(z / GRID, 0), N - 1 - 1e-6);
  const i = u | 0, j = v | 0, fu = u - i, fv = v - j, o = j * N + i, a = h[o], b = h[o + 1], c = h[o + N], d = h[o + N + 1];
  return (fu >= fv ? a + fu * (b - a) + fv * (d - b) : a + fv * (c - a) + fu * (d - c)) / 100;
}
/** Height of a surface above the terrain grid. Curb ramps slope, so walking on one uses the middle. */
export const lift = (c: number) => c === CLS.ROAD || c === CLS.ALLEY ? 0 : c === CLS.RAMP || c === CLS.RAMP_TOP ? CURB / 2 : CURB;
export const isLow = (c: number) => c === CLS.ROAD || c === CLS.ALLEY;
