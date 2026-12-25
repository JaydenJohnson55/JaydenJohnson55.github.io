/** Hand-modelled buildings on surveyed footprints. Each mounts when its home tile streams in and is disposed when that tile leaves. */
import * as THREE from 'three';
import type { CollisionWorld } from '../world/collide';
import type { TileRaw } from '../world/format';
import type { Streamer } from '../world/streamer';
import { glow, signs } from '../landmarks/kit';
import type { HeroData } from './data';
import type { B } from './geo';
export { HERO_INFO } from './info';

const home = (x: number, z: number) => `${Math.floor(x / 256)}_${Math.floor(z / 256)}`;
interface Live { tile: string; g: THREE.Group; night: THREE.Object3D[]; posts: number[][] }
/** Surveyed data is a few hundred kilobytes, so it loads as its own chunk. */
interface Lib { DATA: Record<string, HeroData>; make: (k: string) => B; homes: Map<string, string[]> }
export async function loadLib(): Promise<Lib> {
  const [{ DATA }, { SPECS }, { build }] = await Promise.all([import('./data'), import('./specs'), import('./facade')]), homes = new Map<string, string[]>();
  for (const [k, d] of Object.entries(DATA)) { const h = home(d.x, d.z); (homes.get(h) ?? homes.set(h, []).get(h)!).push(k); } return { DATA, homes, make: k => build(DATA[k], SPECS[k]) };
}
export class Heroes {
  group = new THREE.Group(); private live: Live[] = []; private lib?: Lib; private queue: { tile: string; key: string }[] = [];
  constructor(public world: CollisionWorld, public stream: Streamer) { this.group.userData.heroes = this.live; void loadLib().then(l => { this.lib = l; for (const id of this.stream.live.keys()) this.want(id); }).catch(e => console.warn('hero buildings', e)); }
  tile(raw: TileRaw) { const id = `${raw.tx}_${raw.tz}`; for (const l of this.live) this.posts(l, id); this.want(id); }
  private want(tile: string) { for (const key of this.lib?.homes.get(tile) ?? []) this.queue.push({ tile, key }); }
  private posts(l: Live, id: string) { for (const [x, z, y0, y1] of l.posts) if (home(x, z) === id) this.world.solid(id, x, z, .3, y0, y1); }
  private mount(tile: string, key: string) {
    const lib = this.lib!, d = lib.DATA[key], g = lib.make(key).finish(), night: THREE.Object3D[] = []; g.traverse(o => { if (o.userData.night) night.push(o); }); g.name = key; this.group.add(g); g.updateMatrixWorld(true); g.traverse(o => { o.matrixAutoUpdate = false; });
    // Two mall blocks are missing from the map, so nothing else blocks movement there.
    const posts: number[][] = []; if (!d.hits.length) for (const r of d.ring) for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, n = Math.ceil(Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) / .55); for (let k = 0; k < n; k++) posts.push([d.x + r[i] + (r[j] - r[i]) * k / n, d.z + r[i + 1] + (r[j + 1] - r[i + 1]) * k / n, d.base - .5, d.g + 6]); }
    const l = { tile, g, night, posts }; this.live.push(l); for (const id of this.world.tiles.keys()) this.posts(l, id);
  }
  private drop(l: Live) { this.group.remove(l.g); l.g.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); const t = m.material as THREE.MeshLambertMaterial | undefined; if (t && signs.has(t)) { t.map?.dispose(); signs.delete(t); t.dispose(); } }); }
  update(_dt: number, _t: number, _focus: THREE.Vector3, night: number) {
    for (let i = this.live.length - 1; i >= 0; i--) if (!this.stream.live.has(this.live[i].tile)) { this.drop(this.live[i]); this.live.splice(i, 1); }
    const q = this.queue.shift(); if (q && this.stream.live.has(q.tile) && !this.live.some(l => l.tile === q.tile && l.g.name === q.key)) this.mount(q.tile, q.key);   // one per frame keeps streaming smooth
    glow.color.setScalar(.2 + night); for (const l of this.live) for (const o of l.night) o.visible = night > .25;
  }
}
