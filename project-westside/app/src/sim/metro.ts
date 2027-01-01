/** Metro light rail: trains that run a fixed timetable on the surveyed tracks, stop at the real stations and carry the player. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow, lit } from '../landmarks/kit';

/** Tracks come in pairs per line. The second of a pair runs the other way. */
export interface MetroData { step: number; tracks: { line: string; to: string; pts: number[][]; stops: [number, string][] }[] }
/** Seconds between trains each way (the real line runs about every 8 to 10 minutes by day), stop time, and limits in m/s and m/s². */
export const HEADWAY = 240, DWELL = 28, TOP = 24.6, STREET = 15.6, ACC = 1.1, CAR_LEN = 27.2, CARS = 3, LEN = CAR_LEN * CARS;
/** One run: distance along the track for each half second. */
export interface Run { len: number; s: Float32Array; stops: { s: number; name: string; t0: number; t1: number }[]; time: number }

/** Lines and directions leave at different moments. */
export const SHIFT = HEADWAY * .4;
export function timetable(len: number, stops: [number, string][], slow: (s: number) => number): Run {
  // Where the nose of the train stops: the platform is centred on the station point.
  const at = stops.map(([s, n]) => ({ s: Math.max(LEN + 1, Math.min(len - 1, s + LEN / 2)), name: n, t0: 0, t1: 0 })).filter((q, i, a) => !i || q.s - a[i - 1].s > 200), out: number[] = [], dt = .5; let s = LEN + 1, v = 0, k = 0, wait = 0, t = 0;
  while (s < len - .5 && out.length < 20000) {
    out.push(s); const q = at[k];
    if (q && q.s - s < .6 && v < 1.2) { if (!wait) { q.t0 = t; s = q.s; v = 0; } wait += dt; if (wait >= DWELL) { q.t1 = t + dt; k++; wait = 0; } t += dt; continue; }
    const room = q ? q.s - s : 1e9; let want = Math.min(slow(s), Math.sqrt(2 * ACC * .85 * Math.max(0, room)) + .15); for (const d of [30, 70, 130, 200]) { const l = slow(Math.min(len, s + d)); want = Math.min(want, Math.sqrt(l * l + 2 * ACC * .8 * d)); }
    v += Math.max(-ACC * 1.3 * dt, Math.min(ACC * dt, want - v)); v = Math.max(.3, v); s = Math.min(s + v * dt, q ? Math.max(s, q.s) : len); t += dt;
  }
  return { len, s: Float32Array.from(out), stops: at, time: t };
}
export interface Train { track: number; n: number; s: number; v: number; stop: { name: string; left: number } | null; next: string | null }

/** Positions only, no drawing, so tests can run it. */
export class Line {
  tracks: { p: Float32Array; len: number; step: number }[]; runs: Run[];
  constructor(public data: MetroData) {
    this.tracks = data.tracks.map((t, i) => { const P = i % 2 ? [...t.pts].reverse() : t.pts; const a = new Float32Array(P.length * 3); P.forEach((q, k) => a.set(q, k * 3)); return { p: a, len: (P.length - 1) * data.step, step: data.step }; });
    this.runs = data.tracks.map((t, i) => { const T = this.tracks[i], S: [number, string][] = (i % 2 ? [...t.stops].reverse().map(([s, n]) => [T.len - s, n] as [number, string]) : t.stops); return timetable(T.len, S, s => this.limit(i, s)); });
  }
  /** Street running and tight curves are slower. */
  private limit(i: number, s: number) { const a = this.at(i, s - 25), b = this.at(i, s), c = this.at(i, s + 25), h = Math.atan2(b[0] - a[0], b[2] - a[2]), g = Math.atan2(c[0] - b[0], c[2] - b[2]), turn = Math.abs(Math.atan2(Math.sin(g - h), Math.cos(g - h))) / 25; return Math.max(4.5, Math.min(b[0] < 1300 && b[0] > -100 || b[0] > 17300 ? STREET : TOP, Math.sqrt(1.1 / Math.max(turn, 1e-4)))); }
  at(i: number, s: number): [number, number, number] { const T = this.tracks[i], n = T.p.length / 3, k = Math.max(0, Math.min(n - 1.001, s / T.step)), j = Math.floor(k), f = k - j, p = T.p, o = j * 3; return [p[o] + (p[o + 3] - p[o]) * f, p[o + 2] + (p[o + 5] - p[o + 2]) * f, p[o + 1] + (p[o + 4] - p[o + 1]) * f]; }
  train(track: number, n: number, t: number): Train | null {
    const R = this.runs[track], q = t - n * HEADWAY - track * SHIFT; if (q < 0 || q >= R.time - 1) return null; const k = q * 2, j = Math.floor(k), a = R.s[j], b = R.s[Math.min(R.s.length - 1, j + 1)], st = R.stops.find(x => q >= x.t0 && q < x.t1), nx = R.stops.find(x => x.t0 > q);
    return { track, n, s: a + (b - a) * (k - j), v: (b - a) * 2, stop: st ? { name: st.name, left: st.t1 - q } : null, next: nx?.name ?? null };
  }
  trains(t: number): Train[] { const o: Train[] = []; this.runs.forEach((R, i) => { const q = (t - i * SHIFT) / HEADWAY; for (let n = Math.floor(q); n > q - R.time / HEADWAY; n--) { const a = this.train(i, n, t); if (a) o.push(a); } }); return o; }
  /** Seconds until the next train each way stops at a station. */
  due(name: string, t: number) { return this.runs.map((R, i) => { const x = R.stops.find(q => q.name === name); return x ? { track: i, line: this.data.tracks[i].line, to: this.data.tracks[i].to, s: (((x.t0 + i * SHIFT - t) % HEADWAY) + HEADWAY) % HEADWAY } : null; }).filter(q => q !== null); }
}

type G = THREE.BufferGeometry;
const tint = (g: G, hex: number) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
/** One articulated car, nose towards -z. Plain silver and grey: no operator markings. */
function carBody(): G {
  const L = CAR_LEN - .5, W = 2.65, g: G[] = [], shell = new THREE.Shape(); shell.moveTo(-W / 2, .95); shell.lineTo(-W / 2, 3.05); shell.quadraticCurveTo(-W / 2, 3.55, -W / 2 + .55, 3.6); shell.lineTo(W / 2 - .55, 3.6); shell.quadraticCurveTo(W / 2, 3.55, W / 2, 3.05); shell.lineTo(W / 2, .95); shell.lineTo(-W / 2, .95);
  // Openings are left where the windows are, so riders can see out: lower wall, posts and roof are separate pieces.
  for (const s of [-1, 1]) { const x = s * W / 2; g.push(box(.08, .95, L, x, 1.1, 0, 0xc9cdcf), box(.09, .16, L, x, 1.05, 0, 0xd2a43a), box(.08, .55, L, x, 3.05, 0, 0xc9cdcf)); for (let i = 0; i <= 12; i++) { const z = -L / 2 + L * i / 12, door = i % 4 === 2; g.push(box(.085, 1.25, door ? .9 : .28, x, 2.16, z, door ? 0x8f979b : 0x3b4246)); } }
  g.push(box(W, .14, L, 0, .72, 0, 0x4a5054), box(W - .1, .12, L, 0, 3.38, 0, 0xbfc4c6), box(1.7, .32, L * .7, 0, 3.6, 0, 0x9ba1a4), box(W - .5, .5, 3, 0, .45, -L * .3, 0x2a2d2f), box(W - .5, .5, 3, 0, .45, L * .3, 0x2a2d2f), box(.08, 1.3, 1.1, .5, 4.3, 1, 0x33383a), box(1.6, .06, .3, .1, 4.95, 1, 0x33383a));
  for (const s of [-1, 1]) g.push(box(W, 1.1, .1, 0, 1.2, s * L / 2, 0xc9cdcf), box(W, .5, .1, 0, 3.1, s * L / 2, 0xc9cdcf), box(.22, 1.2, .1, -W / 2 + .1, 2.2, s * L / 2, 0x3b4246), box(.22, 1.2, .1, W / 2 - .1, 2.2, s * L / 2, 0x3b4246), box(.35, .18, .06, -.85, 1.25, s * (L / 2 + .04), 0xf2f0e6), box(.35, .18, .06, .85, 1.25, s * (L / 2 + .04), 0xf2f0e6));
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const z = -L / 2 + 2.4 + i * 2.7; if (i % 3 === 1) { g.push(box(.05, 2, .05, s * .75, 1.8, z, 0xb9a045)); continue; } g.push(box(.95, .1, .5, s * .78, 1.25, z, 0x35506b), box(.95, .75, .08, s * .78, 1.62, z + .26, 0x35506b), box(.7, .45, .4, s * .78, .98, z, 0x3c4144)); }
  return mergeGeometries(g)!;
}
const lamps = () => { const g: G[] = []; for (let i = 0; i < 7; i++) g.push(box(.35, .04, 2.2, 0, 3.28, -10.5 + i * 3.5, 0xfff0d2)); return mergeGeometries(g)!; };

/** Draws the trains near the camera and keeps the rider in place. */
export class Metro {
  group = new THREE.Group(); t = 0; ride: { track: number; n: number; seat: number } | null = null; now: Train[] = []; private pool: THREE.Group[] = []; private body = carBody(); private light = lamps();
  constructor(public line: Line, seconds: number) { this.t = seconds; }
  private car(i: number) { let g = this.pool[i]; if (!g) { g = new THREE.Group(); const b = new THREE.Mesh(this.body, lit); b.castShadow = b.receiveShadow = true; g.add(b, new THREE.Mesh(this.light, glow)); this.pool[i] = g; this.group.add(g); } return g; }
  /** Where one car of a train is: middle, heading and slope. */
  pose(tr: Train, k: number) { const s = tr.s - k * CAR_LEN - CAR_LEN / 2, a = this.line.at(tr.track, s + 9), b = this.line.at(tr.track, s - 9), dx = a[0] - b[0], dz = a[2] - b[2], l = Math.hypot(dx, dz) || 1; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(a[1] - b[1], l) }; }
  update(dt: number, cam: THREE.Vector3, night: number) {
    this.t += dt; this.now = this.line.trains(this.t); let n = 0;
    for (const tr of this.now) { const m = this.line.at(tr.track, tr.s - LEN / 2); if (Math.hypot(m[0] - cam.x, m[2] - cam.z) > 1100) continue; for (let k = 0; k < CARS; k++) { const p = this.pose(tr, k), g = this.car(n++); g.visible = true; g.position.set(p.x, p.y + .1, p.z); g.rotation.set(p.pitch, p.yaw, 0, 'YXZ'); g.children[1].visible = night > .2; } }
    for (; n < this.pool.length; n++) this.pool[n].visible = false;
  }
  /** A train standing at a platform within reach of the player. */
  near(x: number, y: number, z: number): Train | null { for (const t of this.now) if (t.stop && t.stop.left > 1.5 && Math.abs(this.line.at(t.track, t.s - LEN / 2)[1] - y) < 5) for (let s = 0; s <= LEN; s += 5) { const p = this.line.at(t.track, t.s - s); if (Math.hypot(p[0] - x, p[2] - z) < 9) return t; } return null; }
  station(x: number, z: number, r = 130): string | null { for (let i = 0; i < this.line.runs.length; i++) for (const q of this.line.runs[i].stops) { const p = this.line.at(i, q.s - LEN / 2); if (Math.hypot(p[0] - x, p[2] - z) < r) return q.name; } return null; }
  /** Where to step to when a train would run through someone on the track bed. Platforms are higher and not affected. */
  clear(x: number, y: number, z: number): [number, number] | null { for (const t of this.now) { const m = this.line.at(t.track, t.s - LEN / 2); if (Math.hypot(m[0] - x, m[2] - z) > LEN) continue; for (let s = -4; s <= LEN; s += 2) { const p = this.line.at(t.track, t.s - s), d = Math.hypot(p[0] - x, p[2] - z); if (d > 1.9 || Math.abs(p[1] - y) > .7) continue; const a = this.line.at(t.track, t.s - s + 2), l = Math.hypot(a[0] - p[0], a[2] - p[2]) || 1, rx = -(a[2] - p[2]) / l, rz = (a[0] - p[0]) / l, k = Math.sign((x - p[0]) * rx + (z - p[2]) * rz) || 1; return [p[0] + rx * k * 2.1, p[2] + rz * k * 2.1]; } } return null; }
  board(t: Train) { this.ride = { track: t.track, n: t.n, seat: 0 }; }
  riding(): Train | null { return this.ride && this.line.train(this.ride.track, this.ride.n, this.t); }
  /** Points along moving trains and just ahead of them, which road traffic waits for. */
  hazards(x: number, z: number): { x: number; y: number; z: number }[] { const o: { x: number; y: number; z: number }[] = []; for (const t of this.now) { const m = this.line.at(t.track, t.s - LEN / 2); if (Math.hypot(m[0] - x, m[2] - z) > 420) continue; const ahead = t.stop ? 0 : t.v * 7; for (let s = -LEN; s <= ahead; s += 3) { const p = this.line.at(t.track, t.s + s); o.push({ x: p[0], y: p[1], z: p[2] }); } } return o; }
}
