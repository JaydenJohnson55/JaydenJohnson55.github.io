import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { applyOverrides } from '../src/world/overrides'; import { TILE, decodeTile } from '../src/world/format'; import { CollisionWorld } from '../src/world/collide'; import { Nav } from '../src/world/nav';
export const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public', process.env.AREA === 'south' ? 'data-south' : 'data');
/** Results of one area never mix with another's. */
export const QA_OUT = process.env.AREA === 'south' ? 'qa/out-south' : 'qa/out';
export const gz = (f: string) => { const b = zlib.gunzipSync(fs.readFileSync(path.join(DATA, f))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
export const json = (f: string) => JSON.parse(Buffer.from(f.endsWith('.gz') ? new Uint8Array(gz(f)) : fs.readFileSync(path.join(DATA, f))).toString());
export const loadNav = () => new Nav(json('nav.json.gz'));
export function loadWorld(keep: (tx: number, tz: number) => boolean = () => true) { const w = new CollisionWorld(); let n = 0; for (const [x, z] of json('manifest.json').tiles) if (keep(x, z)) { w.add(applyOverrides(decodeTile(gz(`tiles/${x}_${z}.bin`)))); n++; } return { world: w, n }; }
export const near = (x: number, z: number, r: number) => (tx: number, tz: number) => Math.hypot(Math.max(tx * TILE - x, 0, x - (tx + 1) * TILE), Math.max(tz * TILE - z, 0, z - (tz + 1) * TILE)) < r;
/** Both areas in one world; they share coordinates. */
export function loadAll() { const { world } = loadWorld(), base = path.resolve(DATA, '../data-south'); for (const [x, z] of JSON.parse(fs.readFileSync(path.join(base, 'manifest.json'), 'utf8')).tiles) { const b = zlib.gunzipSync(fs.readFileSync(path.join(base, `tiles/${x}_${z}.bin`))); world.add(applyOverrides(decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer))); } return world; }
