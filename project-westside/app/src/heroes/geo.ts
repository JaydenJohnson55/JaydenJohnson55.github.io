/** Mesh builder for hero buildings: facades are laid out along measured wall runs, so windows wrap round real curves and corners. */
import * as THREE from 'three';
import earcut from 'earcut';
import { U } from '../world/materials';
import { PHOTO, SKYDEF, SKYREF } from '../world/shade';
import { glow, plate, signs } from '../landmarks/kit';
import type { HeroData } from './data';

export type P2 = [number, number]; type P3 = [number, number, number];
/** Lambert with vertex colours; `gl` marks glazing, which picks up a little sky so it does not read as flat paint. */
export const heroMat = new THREE.MeshLambertMaterial({ vertexColors: true });
heroMat.onBeforeCompile = s => {
  Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float gl; varying float vG; varying vec3 vHw,vHn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=gl; vHw=(modelMatrix*vec4(position,1.)).xyz; vHn=normal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG; varying vec3 vHw,vHn; uniform float uNight; vec3 hMir=vec3(0.);\n' + SKYDEF + SKYREF + PHOTO + 'uniform float uAbove;').replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 V=normalize(vHw-cameraPosition), Nn=normalize(vHn), Rf=reflect(V,Nn); float fr=(.14+.6*pow(1.-abs(dot(V,Nn)),3.))*vG; hMir=(mix(uHaze*.2,skyAt(Rf),smoothstep(-.02,.1,Rf.y)))*fr+min(sunGlint(Rf,700.)*2.2,vec3(9.))*vG; diffuseColor.rgb*=1.-fr; if(vHn.y>.75&&vG<.1){ vec4 h=photo(vHw.xz,0.); diffuseColor.rgb=mix(diffuseColor.rgb,h.rgb,h.a*max(.55,uAbove)); } }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=hMir;');
};
heroMat.customProgramCacheKey = () => 'hero3';

const C = new THREE.Color(), cache = new Map<number, P3>();
const rgb = (h: number): P3 => { let c = cache.get(h); if (!c) { C.setHex(h); c = [C.r, C.g, C.b]; cache.set(h, c); } return c; };
/** Repeatable pseudo random 0..1. */
export const rnd = (a: number, b = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

/** A chain of wall segments that a facade flows along. m[i] is the outward miter at vertex i. */
export interface Run { p: P2[]; s: number[]; n: P2[]; m: P2[]; L: number; kind: number; bot: number[]; top: number[]; gy: number; nx: number; nz: number; h: number }

export class B {
  pos: number[] = []; nor: number[] = []; col: number[] = []; gl: number[] = []; idx: number[] = []; lp: number[] = []; lc: number[] = []; li: number[] = [];
  text: { t: string; fg: string; bg: string | null; w: number; h: number; x: number; y: number; z: number; nx: number; nz: number }[] = [];
  runs: Run[] = []; g: number; main: number;
  constructor(public d: HeroData) { this.g = d.g; this.runs = runsOf(d); this.main = Math.max(...d.roofs.filter(r => !r[0]).map(r => area(r[2][0]) > 60 ? r[1][2] : 0), 0) || d.g + 5; }
  /** Quad seen counter-clockwise from outside. */
  quad(a: P3, b: P3, c: P3, d: P3, hex: number, gl = 0, k = 1) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-7) return; x /= l; y /= l; z /= l;
    const o = this.pos.length / 3, q = rgb(hex); for (const p of [a, b, c, d]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(x, y, z); this.col.push(q[0] * k, q[1] * k, q[2] * k); this.gl.push(gl); } this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  tri(a: P3, b: P3, c: P3, hex: number) { const o = this.pos.length / 3; this.quad(a, b, c, c, hex); if (this.pos.length / 3 > o) this.idx.length -= 3; }
  light(a: P3, b: P3, c: P3, d: P3, hex: number) { const o = this.lp.length / 3, q = rgb(hex); for (const p of [a, b, c, d]) { this.lp.push(...p); this.lc.push(...q); } this.li.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  /** Box standing on y0, w along `ang` (radians, world x towards z), d across it. */
  box(x: number, z: number, w: number, d: number, y0: number, y1: number, hex: number, ang = this.d.ang * Math.PI / 180, bottom = false) { this.prism(rect(x, z, w, d, ang), y0, y1, hex, hex, bottom); }
  /** Vertical prism over a simple ring. */
  prism(r: P2[], y0: number, y1: number, side: number, top = side, bottom = false, y1f?: (p: P2) => number) {
    r = ccw(r); const t = y1f ?? (() => y1); for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; this.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], t(a), a[1]], [b[0], t(b), b[1]], side); } this.cap([r], t, top); if (bottom) this.cap([r], () => y0, side, true);
  }
  cap(rs: P2[][], y: (p: P2) => number, hex: number, down = false, gl = 0) {
    const f: number[] = [], h: number[] = [], P: P2[] = []; rs.forEach((r, i) => { if (i) h.push(P.length); for (const p of r) { P.push(p); f.push(p[0], p[1]); } }); const t = earcut(f, h.length ? h : undefined);
    const o = this.pos.length / 3, q = rgb(hex); if (P.length < 3) return; const [p0, p1, p2] = [t[0], t[1], t[2]].map(i => P[i] ?? P[0]), e = [p1[0] - p0[0], y(p1) - y(p0), p1[1] - p0[1]], g = [p2[0] - p0[0], y(p2) - y(p0), p2[1] - p0[1]]; let n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; const l = (Math.hypot(...n) || 1) * (n[1] < 0 ? -1 : 1) * (down ? -1 : 1); n = n.map(v => v / l);
    for (const p of P) { this.pos.push(p[0], y(p), p[1]); this.nor.push(n[0], n[1], n[2]); this.col.push(...q); this.gl.push(gl); }
    for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [P[t[i]], P[t[i + 1]], P[t[i + 2]]], w = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (w > 0 !== down) this.idx.push(o + t[i], o + t[i + 2], o + t[i + 1]); else this.idx.push(o + t[i], o + t[i + 1], o + t[i + 2]); }
  }
  cyl(x: number, z: number, r0: number, r1: number, y0: number, y1: number, hex: number, n = 10, topcap = true) { for (let i = 0; i < n; i++) { const a = -i / n * 6.2832, b = -(i + 1) / n * 6.2832; this.quad([x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0], [x + Math.cos(b) * r0, y0, z + Math.sin(b) * r0], [x + Math.cos(b) * r1, y1, z + Math.sin(b) * r1], [x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1], hex); if (topcap && r1 > .01) this.tri([x, y1, z], [x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1], [x + Math.cos(b) * r1, y1, z + Math.sin(b) * r1], hex); } }
  dome(x: number, z: number, r: number, y0: number, h: number, hex: number, n = 14) { const m = 4; for (let j = 0; j < m; j++) { const a = j / m * Math.PI / 2, b = (j + 1) / m * Math.PI / 2; this.cyl(x, z, Math.cos(a) * r, Math.max(.001, Math.cos(b) * r), y0 + Math.sin(a) * h, y0 + Math.sin(b) * h, hex, n, false); } }

  // ---- along a run: u metres from its start, o metres outward
  at(r: Run, u: number, o = 0): P2 { let i = 0; while (i < r.s.length - 2 && u > r.s[i + 1] + 1e-6) i++; const l = r.s[i + 1] - r.s[i], t = Math.min(1, Math.max(0, (u - r.s[i]) / l)), a = r.p[i], b = r.p[i + 1]; let n: P2 = r.n[i]; if (t < 1e-4) n = r.m[i]; else if (t > 1 - 1e-4) n = r.m[i + 1]; return [a[0] + (b[0] - a[0]) * t + n[0] * o, a[1] + (b[1] - a[1]) * t + n[1] * o]; }
  private cuts(r: Run, u0: number, u1: number) { const c = [u0]; for (const s of r.s) if (s > u0 + .01 && s < u1 - .01) c.push(s); c.push(u1); return c; }
  yTop(r: Run, u: number) { return lerpAt(r.s, r.top, u); } yBot(r: Run, u: number) { return lerpAt(r.s, r.bot, u); }
  /** Upright strip on the facade. y1 may follow the wall top. */
  strip(r: Run, u0: number, u1: number, y0: number | ((u: number) => number), y1: number | ((u: number) => number), o: number, hex: number, gl = 0, k = 1, back = false) { const c = this.cuts(r, u0, u1), f = (y: number | ((u: number) => number), u: number) => typeof y === 'number' ? y : y(u); for (let i = 0; i < c.length - 1; i++) { const a = this.at(r, c[i], o), b = this.at(r, c[i + 1], o); const q: P3[] = [[b[0], f(y0, c[i + 1]), b[1]], [a[0], f(y0, c[i]), a[1]], [a[0], f(y1, c[i]), a[1]], [b[0], f(y1, c[i + 1]), b[1]]]; if (back) q.reverse(); this.quad(q[0], q[1], q[2], q[3], hex, gl, k); } }
  glowStrip(r: Run, u0: number, u1: number, y0: number, y1: number, o: number, hex: number) { const c = this.cuts(r, u0, u1); for (let i = 0; i < c.length - 1; i++) { const a = this.at(r, c[i], o), b = this.at(r, c[i + 1], o); this.light([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], hex); } }
  /** Level surface between two offsets. */
  shelf(r: Run, u0: number, u1: number, y: number, o0: number, o1: number, hex: number, up = true) { const c = this.cuts(r, u0, u1); for (let i = 0; i < c.length - 1; i++) { const a = this.at(r, c[i], o1), b = this.at(r, c[i + 1], o1), e = this.at(r, c[i + 1], o0), d = this.at(r, c[i], o0), q: P3[] = [[a[0], y, a[1]], [b[0], y, b[1]], [e[0], y, e[1]], [d[0], y, d[1]]]; if (up) this.quad(q[3], q[2], q[1], q[0], hex); else this.quad(q[0], q[1], q[2], q[3], hex); } }
  /** Side face of a pier or slab end, facing along (+1) or against (-1) the run. */
  end(r: Run, u: number, y0: number, y1: number, o0: number, o1: number, hex: number, dir: number) { const a = this.at(r, u, o0), b = this.at(r, u, o1), q: P3[] = [[b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]]; if (dir < 0) this.quad(q[0], q[1], q[2], q[3], hex); else this.quad(q[1], q[0], q[3], q[2], hex); }
  /** Projecting bar: front, top, underside and ends. */
  rib(r: Run, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, hex: number, ends = true) { this.strip(r, u0, u1, y0, y1, o1, hex); this.shelf(r, u0, u1, y1, o0, o1, hex); this.shelf(r, u0, u1, y0, o0, o1, hex, false); if (ends) { this.end(r, u0, y0, y1, o0, o1, hex, -1); this.end(r, u1, y0, y1, o0, o1, hex, 1); } }
  /** Text plate facing outward from a run. */
  sign(t: string, r: Run, u: number, y: number, h: number, w: number, fg: string, bg: string | null = null, o = .14) { const p = this.at(r, u, o), i = Math.max(0, r.s.findIndex(s => s > u) - 1), n = r.n[Math.min(i, r.n.length - 1)]; this.text.push({ t, fg, bg, w, h, x: p[0], y, z: p[1], nx: n[0], nz: n[1] }); }
  /** Longest outer wall facing (dx,dz), at least partly taller than `h` above ground. */
  wall(dx: number, dz: number, h = 0, kind = 0): Run { const l = Math.hypot(dx, dz); let best = this.runs[0], s = -1e9; for (const r of this.runs) { if (kind >= 0 && r.kind !== kind || r.h - this.g < h) continue; let q = 0; r.n.forEach((n, i) => { const c = (n[0] * dx + n[1] * dz) / l; if (c > .8) q += c * (r.s[i + 1] - r.s[i]); }); if (q > s) { s = q; best = r; } } return best; }

  /** Straight stand-in wall across every run that faces (dx,dz) with a top between lo and hi, set at the outermost one. */
  across(dx: number, dz: number, lo: number, hi: number): Run { const l = Math.hypot(dx, dz), n: P2 = [dx / l, dz / l], t: P2 = [-n[1], n[0]]; let o = -1e9, a = 1e9, b = -1e9, y0 = 0, y1 = 0; for (const r of this.runs) if (r.h - this.g > lo && r.h - this.g < hi && r.nx * n[0] + r.nz * n[1] > .75) { for (const p of r.p) { o = Math.max(o, p[0] * n[0] + p[1] * n[1]); const u = p[0] * t[0] + p[1] * t[1]; a = Math.min(a, u); b = Math.max(b, u); } y1 = r.h; y0 = Math.max(...r.bot); } const at = (u: number): P2 => [n[0] * o + t[0] * u, n[1] * o + t[1] * u]; return { p: [at(a), at(b)], s: [0, b - a], n: [n], m: [n, n], L: b - a, kind: 1, bot: [y0, y0], top: [y1, y1], gy: this.g, nx: n[0], nz: n[1], h: y1 }; }

  finish(): THREE.Group {
    const G = new THREE.Group(); G.position.set(this.d.x, 0, this.d.z);
    const mk = (p: number[], c: number[], i: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(i, 1) : new THREE.Uint16BufferAttribute(i, 1)); return g; };
    const g = mk(this.pos, this.col, this.idx); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('gl', new THREE.Float32BufferAttribute(this.gl, 1)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, heroMat); m.castShadow = m.receiveShadow = true; G.add(m);
    if (this.li.length) { const q = new THREE.Mesh(mk(this.lp, this.lc, this.li), glow); q.userData.night = true; q.visible = false; G.add(q); }
    if (this.text.length && typeof document !== 'undefined') G.add(this.letters()); return G;
  }
  /** Every sign on the building shares one texture and one draw. */
  private letters() {
    const n = this.text.length, W = 1024, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H * n; const c = cv.getContext('2d')!, p: number[] = [], uv: number[] = [], nn: number[] = [], ix: number[] = [];
    this.text.forEach((t, i) => { c.save(); c.beginPath(); c.rect(0, i * H, W, H); c.clip(); c.translate(0, i * H); const k = t.w / t.h / (W / H); c.scale(1 / Math.max(k, .01), 1); plate([[t.t, .86]], t.fg, t.bg)(c, W * k, H); c.restore();
      const ax = t.nz, az = -t.nx, o = p.length / 3; for (const [u, v] of [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]]) { p.push(t.x + ax * u * t.w, t.y + v * t.h, t.z + az * u * t.w); nn.push(t.nx, 0, t.nz); uv.push(u + .5, 1 - (i + 1 - v) / n); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); });
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const m = new THREE.MeshLambertMaterial({ map: tx, transparent: true, alphaTest: .08, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0 }); signs.add(m);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return new THREE.Mesh(g, m);
  }
}
export const area = (f: number[]) => { let a = 0; for (let i = 0, n = f.length; i < n; i += 2) { const j = (i + 2) % n; a += f[i] * f[j + 1] - f[j] * f[i + 1]; } return Math.abs(a) / 2; };
export const ring = (f: number[]): P2[] => { const o: P2[] = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
/** Rings whose walls face out when walked a to b with outward (bz-az, ax-bx). */
export const ccw = (r: P2[]) => { let a = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a > 0 ? r : [...r].reverse(); };
export const rect = (x: number, z: number, w: number, d: number, a: number): P2[] => { const c = Math.cos(a), s = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * w / 2 * c - j * d / 2 * s, z + i * w / 2 * s + j * d / 2 * c]); };
const lerpAt = (s: number[], v: number[], u: number) => { let i = 0; while (i < s.length - 2 && u > s[i + 1]) i++; const t = Math.min(1, Math.max(0, (u - s[i]) / (s[i + 1] - s[i]))); return v[i * 2] + (v[i * 2 + 1] - v[i * 2]) * t; };

function runsOf(d: HeroData): Run[] {
  interface S { a: P2; b: P2; n: P2; l: number; w: number[]; used?: boolean }
  const key = (p: P2) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`, segs: S[] = d.walls.map(w => { const a: P2 = [w[0], w[1]], b: P2 = [w[2], w[3]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; return { a, b, n: [(b[1] - a[1]) / l, (a[0] - b[0]) / l] as P2, l, w }; }).filter(s => s.l > .02);
  const from = new Map<string, S[]>(), to = new Map<string, S[]>(); for (const s of segs) { (from.get(key(s.a)) ?? from.set(key(s.a), []).get(key(s.a))!).push(s); (to.get(key(s.b)) ?? to.set(key(s.b), []).get(key(s.b))!).push(s); }
  const dot = (p: S, q: S) => p.n[0] * q.n[0] + p.n[1] * q.n[1], same = (p: S, q: S) => p.w[8] === q.w[8] && Math.abs(p.w[7] - q.w[6]) < .3 && (p.w[8] === 0 || Math.abs(p.w[5] - q.w[4]) < .3);
  const next = (s: S) => from.get(key(s.b))?.find(q => q !== s && same(s, q)), prev = (s: S) => to.get(key(s.a))?.find(q => q !== s && same(q, s)), join = (p: S | undefined, q: S | undefined) => p && q && dot(p, q) > .83;
  const miter = (p: P2, q?: P2): P2 => { if (!q) return p; const c = p[0] * q[0] + p[1] * q[1]; return c < -.6 ? p : [(p[0] + q[0]) / (1 + c), (p[1] + q[1]) / (1 + c)]; }, out: Run[] = [];
  for (const s0 of segs) {
    if (s0.used) continue; let s = s0; for (let k = 0; k < 400; k++) { const p = prev(s); if (!p || p.used || p === s0 || !join(p, s)) break; s = p; }
    const c: S[] = []; let q: S | undefined = s; while (q && !q.used) { c.push(q); q.used = true; const n = next(q); q = join(q, n) ? n : undefined; }
    const st = [0]; for (const e of c) st.push(st[st.length - 1] + e.l); const L = st[st.length - 1], n = c.map(e => e.n), m: P2[] = [miter(n[0], prev(c[0])?.n)]; for (let i = 1; i < c.length; i++) m.push(miter(n[i - 1], n[i])); m.push(miter(n[n.length - 1], next(c[c.length - 1])?.n));
    const nx = c.reduce((a, e) => a + e.n[0] * e.l, 0) / L, nz = c.reduce((a, e) => a + e.n[1] * e.l, 0) / L;
    out.push({ p: [c[0].a, ...c.map(e => e.b)], s: st, n, m, L, kind: c[0].w[8], bot: c.flatMap(e => [e.w[4], e.w[5]]), top: c.flatMap(e => [e.w[6], e.w[7]]), gy: Math.max(...c.map(e => e.w[9])), nx, nz, h: Math.max(...c.flatMap(e => [e.w[6], e.w[7]])) });
  }
  return out;
}
