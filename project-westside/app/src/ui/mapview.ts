/** Minimap and full map, drawn from the same pre-rendered 2 m/px overview. */
import { gunzipJson } from '../world/format';
export interface Manifest { version: number; origin: number[]; tile: number; tiles: number[][]; packs?: Record<string, number[]>; map: number[]; backdrop: any; bounds: { santa_monica: number[][][]; mar_vista: number[][][] }; sources: Record<string, string> }
export const inRing = (x: number, z: number, r: number[][]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
export interface Marks { x: number; z: number; yaw: number; route?: number[][]; dest?: number[] }

export class MapView {
  img = new Image(); layer: 'streets' | 'photo' | 'data' = 'streets'; private city = new Image(); private pics = new Map<string, HTMLImageElement>(); private has: Set<string>; private cov?: any; private cx = 0; private cz = 0; private s = .2; private drag?: { x: number; y: number; m: boolean }; onPick?: (x: number, z: number) => void; marks: Marks = { x: 0, z: 0, yaw: 0 }; private ptr = new Map<number, [number, number]>();
  constructor(private man: Manifest, private base: string, private mini: HTMLCanvasElement, private big: HTMLCanvasElement, private north: HTMLElement) {
    this.img.src = base + 'map.png'; this.has = new Set(man.tiles.map(t => `${t[0]}_${t[1]}`)); this.city.onload = () => this.drawBig();
    big.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * .0015), e.offsetX, e.offsetY); }, { passive: false });
    big.addEventListener('pointerdown', e => { big.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, [e.offsetX, e.offsetY]); this.drag = { x: e.offsetX, y: e.offsetY, m: this.ptr.size > 1 }; });
    big.addEventListener('pointermove', e => { const p = this.ptr.get(e.pointerId); if (!p || !this.drag) return; const o = [...this.ptr].find(([k]) => k !== e.pointerId)?.[1]; if (o) { const a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(e.offsetX - o[0], e.offsetY - o[1]); this.zoom(b / (a || 1), o[0], o[1]); } else { if (Math.hypot(e.offsetX - this.drag.x, e.offsetY - this.drag.y) > 5) this.drag.m = true; if (this.drag.m) { this.cx -= (e.offsetX - p[0]) / this.s; this.cz -= (e.offsetY - p[1]) / this.s; } } this.ptr.set(e.pointerId, [e.offsetX, e.offsetY]); this.drawBig(); });
    const up = (e: PointerEvent) => { this.ptr.delete(e.pointerId); if (this.drag && !this.drag.m && e.type === 'pointerup') { const r = big.getBoundingClientRect(); this.onPick?.((e.offsetX - r.width / 2) / this.s + this.cx, (e.offsetY - r.height / 2) / this.s + this.cz); } if (!this.ptr.size) this.drag = undefined; };
    big.addEventListener('pointerup', up); big.addEventListener('pointercancel', up); new ResizeObserver(() => this.drawBig()).observe(big);
  }
  private zoom(k: number, ox: number, oy: number) { const r = this.big.getBoundingClientRect(), n = Math.max(.05, Math.min(4, this.s * k)), dx = ox - r.width / 2, dy = oy - r.height / 2; this.cx += dx / this.s - dx / n; this.cz += dy / this.s - dy / n; this.s = n; this.drawBig(); }
  open() { this.cx = this.marks.x; this.cz = this.marks.z; const r = this.big.getBoundingClientRect(); this.s = Math.min(r.width, r.height) / 3400; this.drawBig(); }
  async setLayer(l: 'streets' | 'photo' | 'data', legend: HTMLElement) {
    if (l === 'photo' && !this.city.src) this.city.src = this.base + 'photo/city.webp';
    this.layer = l; legend.hidden = l !== 'data';
    if (l === 'data' && !this.cov) this.cov = await gunzipJson(await (await fetch(this.base + 'coverage.json.gz')).arrayBuffer());
    legend.innerHTML = '<i style="background:#2d6a4d"></i>98% or more of building heights measured by lidar<i style="background:#d8a93a"></i>85 to 98%<i style="background:#cf5b2e"></i>Under 85%<i style="background:#9fb0b8"></i>No buildings. Façades, road widths and tree species are approximate everywhere.'; this.drawBig();
  }
  /** Whole-city photo first; when zoomed in, sharper tiles for the part on screen. */
  private photo(g: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number, w: number, h: number) {
    const [x0, z0, x1, z1] = this.man.map; g.imageSmoothingEnabled = true; if (this.city.complete && this.city.naturalWidth) g.drawImage(this.city, X(x0), Z(z0), (x1 - x0) * this.s, (z1 - z0) * this.s); if (this.s < .55) return;
    for (let i = Math.floor((this.cx - w / 2 / this.s) / 256); i * 256 < this.cx + w / 2 / this.s; i++) for (let j = Math.floor((this.cz - h / 2 / this.s) / 256); j * 256 < this.cz + h / 2 / this.s; j++) { const k = `${i}_${j}`; if (!this.has.has(k)) continue; let m = this.pics.get(k); if (!m) { m = new Image(); m.onload = () => this.drawBig(); m.src = `${this.base}photo/${k}.webp`; this.pics.set(k, m); if (this.pics.size > 160) this.pics.delete(this.pics.keys().next().value!); } if (m.complete && m.naturalWidth) g.drawImage(m, X(i * 256), Z(j * 256), 256 * this.s + .6, 256 * this.s + .6); }
  }
  private path(g: CanvasRenderingContext2D, pts: number[][], X: (x: number) => number, Z: (z: number) => number) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))); }
  drawBig() {
    const c = this.big, r = c.getBoundingClientRect(); if (!r.width) return; const d = Math.min(2, devicePixelRatio), g = c.getContext('2d')!; if (c.width !== Math.round(r.width * d)) c.width = Math.round(r.width * d); if (c.height !== Math.round(r.height * d)) c.height = Math.round(r.height * d);
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#dfe5e6'; g.fillRect(0, 0, r.width, r.height); const X = (x: number) => (x - this.cx) * this.s + r.width / 2, Z = (z: number) => (z - this.cz) * this.s + r.height / 2, [x0, z0, x1, z1] = this.man.map;
    g.imageSmoothingEnabled = this.s < 1; if (this.img.complete && this.img.naturalWidth) g.drawImage(this.img, X(x0), Z(z0), (x1 - x0) * this.s, (z1 - z0) * this.s);
    if (this.layer === 'photo') this.photo(g, X, Z, r.width, r.height);
    if (this.layer === 'data' && this.cov) for (const w of this.cov.rows) { const q = w[3] ? w[4] / w[3] : -1; g.fillStyle = q < 0 ? '#9fb0b866' : q >= .98 ? '#2d6a4d77' : q >= .85 ? '#d8a93a88' : '#cf5b2e88'; g.fillRect(X(w[0] * 256), Z(w[1] * 256), 256 * this.s + .5, 256 * this.s + .5); }
    g.lineWidth = 2; g.setLineDash([7, 5]); for (const [rs, col, n] of [[this.man.bounds.santa_monica, '#1d4e7a', 'Santa Monica'], [this.man.bounds.mar_vista, '#7a4a1d', 'Mar Vista (approximate boundary)']] as [number[][][], string, string][]) { g.strokeStyle = col; for (const k of rs) { this.path(g, k, X, Z); g.closePath(); g.stroke(); } const b = rs.reduce((a, k) => k.length > a.length ? k : a, rs[0]); let sx = 0, sz = 0; for (const p of b) { sx += p[0]; sz += p[1]; } g.font = '800 17px Overpass'; g.textAlign = 'center'; g.lineWidth = 4; g.setLineDash([]); g.strokeStyle = '#f6f9fad0'; g.strokeText(n, X(sx / b.length), Z(sz / b.length)); g.fillStyle = col; g.fillText(n, X(sx / b.length), Z(sz / b.length)); g.lineWidth = 2; g.setLineDash([7, 5]); }
    g.setLineDash([]); const m = this.marks; if (m.route) { this.path(g, m.route, X, Z); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#cf5b2e'; g.stroke(); }
    if (m.dest) { g.beginPath(); g.arc(X(m.dest[0]), Z(m.dest[1]), 8, 0, 7); g.fillStyle = '#cf5b2e'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); } this.arrow(g, X(m.x), Z(m.z), -m.yaw, 11);
  }
  private arrow(g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -s); g.lineTo(s * .75, s * .85); g.lineTo(0, s * .4); g.lineTo(-s * .75, s * .85); g.closePath(); g.fillStyle = '#1d4e7a'; g.lineWidth = s * .35; g.strokeStyle = '#fff'; g.stroke(); g.fill(); g.restore(); }
  drawMini() {
    const c = this.mini, g = c.getContext('2d')!, w = c.width, m = this.marks, s = w / 420, [x0, z0, x1, z1] = this.man.map; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#b0cbd6'; g.fillRect(0, 0, w, w); g.translate(w / 2, w / 2); g.rotate(m.yaw); g.scale(s, s); g.translate(-m.x, -m.z);
    if (this.img.complete && this.img.naturalWidth) { const k = 2, a = 320, sx = Math.max(0, (m.x - a - x0) / k), sz = Math.max(0, (m.z - a - z0) / k), ex = Math.min(this.img.naturalWidth, (m.x + a - x0) / k), ez = Math.min(this.img.naturalHeight, (m.z + a - z0) / k); if (ex > sx && ez > sz) g.drawImage(this.img, sx, sz, ex - sx, ez - sz, x0 + sx * k, z0 + sz * k, (ex - sx) * k, (ez - sz) * k); } void x1; void z1;
    if (m.route) { this.path(g, m.route, x => x, z => z); g.lineWidth = 7; g.lineJoin = 'round'; g.strokeStyle = '#cf5b2e'; g.stroke(); } if (m.dest) { g.beginPath(); g.arc(m.dest[0], m.dest[1], 9, 0, 7); g.fillStyle = '#cf5b2e'; g.fill(); }
    g.setTransform(1, 0, 0, 1, w / 2, w / 2); this.arrow(g, 0, 0, 0, 19); this.north.style.transform = `translate(${Math.sin(m.yaw) * 46}cqw,0)`; const R = c.clientWidth / 2 - 2; this.north.style.transform = `translate(${Math.sin(m.yaw) * R}px,${-Math.cos(m.yaw) * R}px)`;
  }
}
