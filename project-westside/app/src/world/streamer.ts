/** Streams tiles around the player: worker decode, budgeted upload, distance LOD, disposal. */
import * as THREE from 'three';
import './shade';
import { CollisionWorld } from './collide';
import { Q, TILE, decodeTile, heightAt, type TileRaw } from './format';
import type { Built } from './build.worker';
import { applyOverrides } from './overrides';
import type { Geo } from './geo';
import { buildingMaterial } from '../buildings/material';
import { groundMaterial } from './materials';
import { FURNITURE, LEAF, TREES, propMat, sigMat, treeMat } from './props';

interface Live { id: string; tx: number; tz: number; group: THREE.Group; near: THREE.Object3D[]; trees: THREE.InstancedMesh[]; bytes: number; raw: TileRaw; signals?: THREE.InstancedMesh }

export class Streamer {
  group = new THREE.Group(); live = new Map<string, Live>(); index = new Map<string, number>(); radius = 800; detailRadius = 320; treeRadius = 170;
  private workers: Worker[] = []; private busy = new Set<string>(); private ready: { id: string; out: Built }[] = []; private failed = new Map<string, number>(); private rr = 0;
  gmat = groundMaterial(); mmat = groundMaterial(true); bmat = buildingMaterial(); downloaded = 0; hide = new Set<string>();
  onTile?: (raw: TileRaw) => void; onAny?: () => void;
  constructor(public world: CollisionWorld, tiles: number[][], private base: string, private packs?: Record<string, number[]>) {
    for (const [x, z, b] of tiles) this.index.set(`${x}_${z}`, b);
    for (let i = 0; i < 2; i++) { const w = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = e => { this.busy.delete(e.data.id); if (e.data.err) { this.failed.set(e.data.id, performance.now()); console.warn(`tile ${e.data.id}: ${e.data.err}`); } else this.ready.push(e.data); }; this.workers.push(w); }
  }
  private dist(id: string, x: number, z: number) { const [tx, tz] = id.split('_').map(Number); return Math.hypot(Math.max(tx * TILE - x, 0, x - (tx + 1) * TILE), Math.max(tz * TILE - z, 0, z - (tz + 1) * TILE)); }
  get pending() { return this.busy.size + this.ready.length; }

  update(x: number, z: number) {
    const want: [number, string][] = [], c = Math.ceil(this.radius / TILE), px = Math.floor(x / TILE), pz = Math.floor(z / TILE);
    for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) { const id = `${px + i}_${pz + j}`; if (!this.index.has(id) || this.live.has(id) || this.busy.has(id) || this.ready.some(r => r.id === id)) continue; const d = this.dist(id, x, z); if (d < this.radius && performance.now() - (this.failed.get(id) ?? -1e9) > 5000) want.push([d, id]); }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, id] of want) { if (this.busy.size >= 6) break; this.busy.add(id); this.workers[this.rr++ % this.workers.length].postMessage({ id, url: this.packs?.[id] ? `${this.base}packs/${this.packs[id][0]}.bin#${this.packs[id][1]},${this.packs[id][2]}` : `${this.base}tiles/${id}.bin` }); }
    if (this.ready.length) { this.ready.sort((a, b) => this.dist(a.id, x, z) - this.dist(b.id, x, z)); const r = this.ready.shift()!; if (this.dist(r.id, x, z) < this.radius + TILE) this.mount(r.id, r.out); }
    for (const t of this.live.values()) {
      const d = this.dist(t.id, x, z); if (d > this.radius + TILE * .75) { this.unmount(t); continue; }
      const near = d < this.detailRadius; for (const o of t.near) o.visible = near;
      const close = d < this.treeRadius; t.trees.forEach((m, i) => { if (i % 2) m.userData.close = close; else m.visible = close; });
    }
  }
  /** Junction timing for a signal pole: [green a, green b, offset, group], or null where no simulated junction is near. */
  timing?: (x: number, z: number, dx: number, dz: number) => number[] | null;
  setTiming(f: NonNullable<Streamer['timing']>) { this.timing = f; for (const l of this.live.values()) if (l.signals) this.time(l.signals); }
  private time(m: THREE.InstancedMesh) { if (!this.timing) return; const a = m.geometry.attributes.sig as THREE.InstancedBufferAttribute; (m.userData.poles as number[][]).forEach(([x, z, r], i) => { const t = this.timing!(x, z, -Math.sin(r), Math.cos(r)); a.setXYZW(i, t?.[0] ?? 0, t?.[1] ?? 0, t?.[2] ?? 0, t?.[3] ?? 0); }); a.needsUpdate = true; }
  private mesh(g: Geo, mat: THREE.Material, y0: number, y1: number) {
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(g.pos, 3)); b.setAttribute('normal', new THREE.BufferAttribute(g.nor, 4, true)); b.setAttribute('a', new THREE.BufferAttribute(g.a, 4)); if (g.b) b.setAttribute('b', new THREE.BufferAttribute(g.b, 4));
    b.setIndex(new THREE.BufferAttribute(g.pos.length / 3 < 65536 ? Uint16Array.from(g.idx) : g.idx, 1)); b.computeBoundingSphere(); const m = new THREE.Mesh(b, mat); m.matrixAutoUpdate = false; return m;
  }
  private mount(id: string, o: Built) {
    const raw = applyOverrides(decodeTile(o.raw)), group = new THREE.Group(), L: Live = { id, tx: raw.tx, tz: raw.tz, group, near: [], trees: [], bytes: this.index.get(id) ?? 0, raw }; this.downloaded += L.bytes;
    group.position.set(raw.tx * TILE, 0, raw.tz * TILE);
    const g = this.mesh(o.ground, this.gmat, o.y0, o.y1); g.receiveShadow = true; g.renderOrder = 2; group.add(g);
    if (o.marks.idx.length) { const m = this.mesh(o.marks, this.mmat, 0, 0); m.receiveShadow = true; group.add(m); L.near.push(m); }
    if (o.bld.idx.length) { const m = this.mesh(o.bld, this.bmat, 0, 0); m.castShadow = m.receiveShadow = true; group.add(m); }
    if (o.det.idx.length) { const m = this.mesh(o.det, this.bmat, 0, 0); m.castShadow = m.receiveShadow = true; group.add(m); L.near.push(m); }
    if (o.deck.idx.length) { const m = this.mesh(o.deck, this.gmat, 0, 0); m.castShadow = m.receiveShadow = true; group.add(m); }
    const q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), mx = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    const forms: number[][] = TREES.map(() => []); for (let i = 0; i < raw.tree.length; i += 5) { const k = raw.tree[i + 4]; forms[k & 1 && !(k >> 1 & 7) ? 1 : k >> 1 & 7]?.push(i); }
    forms.forEach((ids, form) => {
      if (!ids.length) return; const hi = new THREE.InstancedMesh(TREES[form][0], treeMat, ids.length), lo = new THREE.InstancedMesh(TREES[form][1], treeMat, ids.length);
      ids.forEach((i, k) => { const x = raw.tree[i] / Q, z = raw.tree[i + 1] / Q, h = raw.tree[i + 2] / 5, r = raw.tree[i + 3] / 20, palm = form === 1 || form === 2, w = palm ? Math.max(form === 2 ? 2 : 1.5, r) : r * 1.12, leaf = LEAF[raw.tree[i + 4] >> 4 & 7] ?? LEAF[0]; q.setFromAxisAngle(up, (i * 2.399) % 6.28); mx.compose(v.set(x, heightAt(raw.height, x, z) + .05, z), q, s.set(w, h, w)); hi.setMatrixAt(k, mx); hi.setColorAt(k, palm ? LEAF[0][2] : leaf[(i / 5) % leaf.length]); });
      lo.instanceMatrix = hi.instanceMatrix; lo.instanceColor = hi.instanceColor; /* The simple tree always casts the shadow. Up close the detailed one is drawn in its place. */ lo.castShadow = true; lo.onBeforeRender = () => { if (lo.userData.close) lo.count = 0; }; lo.onAfterRender = () => { lo.count = ids.length; }; for (const m of [hi, lo]) { m.renderOrder = 1; m.computeBoundingSphere(); m.matrixAutoUpdate = false; group.add(m); } hi.visible = false; L.trees.push(hi, lo);
    });
    const by: number[][] = FURNITURE.map(() => []); for (let i = 0; i < raw.furn.length; i += 4) by[raw.furn[i + 2]]?.push(i);
    by.forEach((ids, k) => { if (!ids.length) return; const light = k === 1, geo = light ? FURNITURE[k].clone() : FURNITURE[k], m = new THREE.InstancedMesh(geo, light ? sigMat : propMat, ids.length); if (light) { geo.setAttribute('sig', new THREE.InstancedBufferAttribute(new Float32Array(ids.length * 4), 4)); m.userData.poles = ids.map(i => [raw.tx * TILE + raw.furn[i] / Q, raw.tz * TILE + raw.furn[i + 1] / Q, raw.furn[i + 3] / 255 * Math.PI * 2]); L.signals = m; this.time(m); } ids.forEach((i, n) => { const x = raw.furn[i] / Q, z = raw.furn[i + 1] / Q; q.setFromAxisAngle(up, -raw.furn[i + 3] / 255 * Math.PI * 2); mx.compose(v.set(x, heightAt(raw.height, x, z) + .1, z), q, s.set(1, 1, 1)); m.setMatrixAt(n, mx); }); m.castShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false; group.add(m); L.near.push(m); });
    this.group.add(group); group.updateMatrixWorld(true); this.live.set(id, L); this.world.add(raw); this.onTile?.(raw); this.onAny?.();
  }
  private unmount(t: Live) { this.group.remove(t.group); t.group.traverse(o => { if (o instanceof THREE.InstancedMesh) { if (o.userData.poles) o.geometry.dispose(); o.dispose(); } else if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.world.remove(t.id); this.live.delete(t.id); }
}
