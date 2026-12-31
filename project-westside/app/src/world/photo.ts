/** Aerial photographs (USDA NAIP, public domain): one 512 px image per 256 m tile, kept on the graphics card for the tiles closest to the camera. */
import * as THREE from 'three';
import { TILE } from './format';
import { U } from './materials';
/** Each photo arrives with its own smaller copies, so adding one never makes the card rebuild the rest. */
const PX = 512, LV = 10;
export class Photos {
  private tex: THREE.DataArrayTexture | null = null; private at: THREE.DataTexture; private map: Uint8Array; private box: number[]; private slot = new Map<string, number>(); private free: number[] = []; private busy = new Set<string>(); private bad = new Set<string>(); private keys: Set<string>; bytes = 0; on = true;
  constructor(private r: THREE.WebGLRenderer, tiles: number[][], private base: string) {
    if (!tiles.length) tiles = [[0, 0]];      // an area whose photos have not arrived
    const xs = tiles.map(t => t[0]), zs = tiles.map(t => t[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0 + 1, h = Math.max(...zs) - z0 + 1; this.box = [x0, z0, w, h]; this.keys = new Set(tiles.length === 1 ? [] : tiles.map(t => `${t[0]}_${t[1]}`)); this.map = new Uint8Array(w * h); this.at = new THREE.DataTexture(this.map, w, h, THREE.RedFormat); this.at.unpackAlignment = 1; this.at.needsUpdate = true; U.uPhotoAt.value = this.at; U.uPhotoBox.value.set(x0, z0, w, h); this.size(1);
  }
  /** How many tiles to hold. Starts over, so call it only when the graphics setting changes. */
  size(n: number) {
    n = Math.min(n, 200, this.r.capabilities.maxTextureSize); if (this.tex?.image.depth === n) return; this.tex?.dispose(); const t = this.tex = new THREE.DataArrayTexture(null as any, PX, PX, n); t.colorSpace = THREE.SRGBColorSpace; t.format = THREE.RGBAFormat; t.generateMipmaps = false; t.mipmaps = Array.from({ length: LV }, () => ({})) as any; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = n < 40 ? 1 : Math.min(4, this.r.capabilities.getMaxAnisotropy()); t.source.dataReady = false; t.needsUpdate = true; U.uPhoto.value = t; this.slot.clear(); this.free = Array.from({ length: n }, (_, i) => n - 1 - i); this.map.fill(0); this.at.needsUpdate = true;
  }
  private dist(id: string, x: number, z: number) { const [a, b] = id.split('_').map(Number); return Math.hypot((a + .5) * TILE - x, (b + .5) * TILE - z); }
  private put(id: string, l: number) { const [a, b] = id.split('_').map(Number); this.map[(b - this.box[1]) * this.box[2] + a - this.box[0]] = l; this.at.needsUpdate = true; }
  update(x: number, z: number, radius: number) {
    if (!this.on || !this.tex) return; const c = Math.ceil(radius / TILE) + 1, px = Math.floor(x / TILE), pz = Math.floor(z / TILE), want: [number, string][] = []; for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) { const id = `${px + i}_${pz + j}`; if (!this.keys.has(id) || this.slot.has(id) || this.busy.has(id) || this.bad.has(id)) continue; const d = this.dist(id, x, z); if (d < radius + 190) want.push([d, id]); }
    want.sort((a, b) => a[0] - b[0]); for (const [d, id] of want) { if (this.busy.size >= 4) break; if (!this.free.length) { let far = '', fd = d + TILE; for (const k of this.slot.keys()) { const q = this.dist(k, x, z); if (q > fd) { fd = q; far = k; } } if (!far) break; this.free.push(this.slot.get(far)!); this.slot.delete(far); this.put(far, 0); } void this.load(id); }
  }
  private async load(id: string) {
    this.busy.add(id); const home = this.tex!; try {
      const q = await fetch(`${this.base}photo/${id}.webp`); if (!q.ok) throw new Error(`HTTP ${q.status}`); const b = await q.blob(); this.bytes += b.size; const img = await createImageBitmap(b, { colorSpaceConversion: 'none' }); const l = this.free.pop(); if (l === undefined || home !== this.tex) { img.close(); if (l !== undefined) this.free.push(l); return; }
      let cur = img; for (let k = 0; k < LV; k++) { if (k) { const n = await createImageBitmap(cur, { resizeWidth: PX >> k, resizeHeight: PX >> k, resizeQuality: 'medium', colorSpaceConversion: 'none' }); cur.close(); cur = n; if (home !== this.tex) { cur.close(); return; } } const s = new THREE.Texture(cur as any); s.colorSpace = THREE.SRGBColorSpace; s.flipY = false; s.generateMipmaps = false; s.minFilter = THREE.LinearFilter; s.needsUpdate = true; this.r.copyTextureToTexture(s, home, null, new THREE.Vector3(0, 0, l), 0, k); s.dispose(); } cur.close(); this.slot.set(id, l); this.put(id, l + 1);
    } catch (e) { this.bad.add(id); console.warn(`photo ${id}: ${e}`); } finally { this.busy.delete(id); }
  }
  get pending() { return this.busy.size; }
  get count() { return this.slot.size; }
}
