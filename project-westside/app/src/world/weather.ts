/** Live sky for Santa Monica. One moment in time decides everything: past hours use what the National Weather Service station at
 *  Santa Monica Airport (KSMO, with LAX as backup) measured, and coming hours use the official forecast for Santa Monica. No key, no account. The request goes from the visitor's browser to api.weather.gov and carries nothing about them. */
import * as THREE from 'three';
import { U } from './materials';
export interface Conditions { cover: number; fog: number; rain: number; wind: number; dir: number; tempC: number | null; text: string }
export type Choice = 'live' | 'clear' | 'cloudy' | 'fog' | 'rain';
export const PRESET: Record<Exclude<Choice, 'live'>, Conditions> = {
  clear: { cover: .06, fog: 0, rain: 0, wind: 2.5, dir: 250, tempC: null, text: 'Clear' }, cloudy: { cover: .85, fog: 0, rain: 0, wind: 4, dir: 250, tempC: null, text: 'Cloudy' },
  fog: { cover: 1, fog: .8, rain: 0, wind: 1, dir: 230, tempC: null, text: 'Fog' }, rain: { cover: 1, fog: .22, rain: .7, wind: 7, dir: 170, tempC: null, text: 'Rain' } };
const COVER: Record<string, number> = { SKC: 0, CLR: 0, FEW: .2, SCT: .42, BKN: .75, OVC: 1, VV: 1 };

/** Turns one station report into what the sky needs. Null when the report is missing, unusable or more than three hours old. */
export function readObservation(j: any, now = Date.now()): Conditions | null {
  const p = j?.properties; if (!p || !p.timestamp || !(Math.abs(now - Date.parse(p.timestamp)) < 3 * 36e5)) return null;
  const v = (q: any) => typeof q?.value === 'number' && Number.isFinite(q.value) ? q.value as number : null, text = String(p.textDescription ?? '').trim(), layers = Array.isArray(p.cloudLayers) ? p.cloudLayers : [], pw = Array.isArray(p.presentWeather) ? p.presentWeather : [];
  if (!text && !layers.length && v(p.temperature) === null) return null;
  const said = /overcast/i.test(text) ? 1 : /mostly cloudy/i.test(text) ? .75 : /^cloudy/i.test(text) ? .9 : /partly/i.test(text) ? .4 : /mostly (clear|sunny)|few clouds|fair/i.test(text) ? .15 : /clear|sunny/i.test(text) ? .03 : null;
  const cover = layers.length ? Math.max(...layers.map((l: any) => COVER[l?.amount] ?? 0)) : said ?? .1;
  const wet = pw.find((w: any) => /rain|drizzle|shower|thunder/.test(String(w?.weather))) ?? (/rain|drizzle|shower|thunder/i.test(text) ? { intensity: /light|drizzle/i.test(text) ? 'light' : /heavy/i.test(text) ? 'heavy' : '' } : null), rain = !wet ? 0 : wet.intensity === 'light' ? .35 : wet.intensity === 'heavy' ? 1 : .65;
  // Stations cap visibility at 16 km. Fog starts to matter below about 10 km and is thick under 1 km.
  const vis = v(p.visibility), fog = vis === null ? (/fog|mist|haze/i.test(text) ? .5 : 0) : Math.max(0, Math.min(1, 1 - Math.log10(Math.max(vis, 200) / 200) / 1.7));
  return { cover: Math.max(cover, rain ? .85 : 0), fog, rain, wind: (v(p.windSpeed) ?? 7) / 3.6, dir: v(p.windDirection) ?? 250, tempC: v(p.temperature), text: text || (cover > .9 ? 'Overcast' : cover > .5 ? 'Mostly cloudy' : 'Clear') };
}
export async function fetchLive(get: typeof fetch = fetch): Promise<Conditions | null> {
  for (const s of site.stations) try { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000), r = await get(`https://api.weather.gov/stations/${s}/observations/latest`, { signal: c.signal, headers: { Accept: 'application/geo+json' }, referrerPolicy: 'no-referrer', credentials: 'omit' }); clearTimeout(t); if (!r.ok) continue; const o = readObservation(await r.json()); if (o) return o; } catch { /* try the next station */ }
  return null;
}
const H = 36e5;
let site = { stations: ['KSMO', 'KLAX'], grid: 'gridpoints/LOX/146,45' };
export interface Point { t: number; c: Conditions; kind: 'measured' | 'forecast' }
/** Station reports from the last day, oldest first. Reports with no sky or weather in them are skipped. */
export function readHistory(j: any): Point[] {
  const f = Array.isArray(j?.features) ? j.features : [], out: Point[] = []; for (const q of f) { const t = Date.parse(q?.properties?.timestamp); if (!Number.isFinite(t) || !q.properties.textDescription) continue; const c = readObservation(q, t); if (c) out.push({ t, c, kind: 'measured' }); } return out.sort((a, b) => a.t - b.t);
}
/** The forecast arrives as separate lists, each with its own time spans ("start/PT3H"). Returns one point per hour. */
export function readForecast(j: any, from: number, hours = 36): Point[] {
  const p = j?.properties; if (!p?.skyCover?.values?.length) return [];
  const span = (d: string) => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(d); return m ? (+(m[1] ?? 0) * 24 + +(m[2] ?? 0) + +(m[3] ?? 0) / 60) * H : 0; };
  const list = (k: string) => (Array.isArray(p[k]?.values) ? p[k].values : []).map((v: any) => { const [a, b] = String(v?.validTime).split('/'), t = Date.parse(a), n = span(b ?? ''); return { t, n, v: v?.value }; }).filter((v: any) => Number.isFinite(v.t) && v.n > 0), L = Object.fromEntries(['skyCover', 'temperature', 'windSpeed', 'windDirection', 'probabilityOfPrecipitation', 'quantitativePrecipitation', 'weather', 'visibility'].map(k => [k, list(k)]));
  const at = (k: string, t: number) => L[k].find((v: any) => t >= v.t && t < v.t + v.n), num = (k: string, t: number) => { const v = at(k, t)?.v; return typeof v === 'number' && Number.isFinite(v) ? v : null; }, out: Point[] = [];
  for (let t = Math.ceil(from / H) * H, i = 0; i < hours; i++, t += H) {
    const sky = num('skyCover', t); if (sky === null) continue; const q = at('quantitativePrecipitation', t), mm = q && typeof q.v === 'number' ? q.v / (q.n / H) : 0, pop = num('probabilityOfPrecipitation', t) ?? 0, w = (at('weather', t)?.v ?? []) as any[], likely = w.filter(x => /^(likely|definite|numerous|widespread|occasional|frequent|areas|chance)$/.test(String(x?.coverage)) || x?.coverage == null), wet = pop >= 50 && (mm > .05 || likely.some(x => /rain|drizzle|shower|thunder/.test(String(x?.weather)))), mist = likely.find(x => /fog/.test(String(x?.weather))), vis = num('visibility', t);
    const rain = wet ? Math.max(.25, Math.min(1, .25 + mm / 6)) : 0, cover = Math.max(sky / 100, wet ? .85 : 0), fog = mist ? .6 : vis === null ? rain * .25 : Math.max(0, Math.min(1, 1 - Math.log10(Math.max(vis, 200) / 200) / 1.7));
    out.push({ t, kind: 'forecast', c: { cover, fog, rain, wind: (num('windSpeed', t) ?? 7) / 3.6, dir: num('windDirection', t) ?? 250, tempC: num('temperature', t), text: wet ? mm > 4 ? 'Heavy rain' : mm < .8 ? 'Light rain' : 'Rain' : mist ? 'Fog' : cover > .87 ? 'Cloudy' : cover > .6 ? 'Mostly cloudy' : cover > .3 ? 'Partly cloudy' : 'Clear' } });
  } return out;
}
/** Conditions for a moment, or null when nothing covers it. Reports stand for the hour and a half around them; forecast hours blend into each other. */
export function conditionsAt(P: Point[], t: number, now = Date.now()): Point | null {
  const past = P.filter(p => p.kind === 'measured'), next = P.filter(p => p.kind === 'forecast'); let m: Point | null = null; for (const p of past) if (Math.abs(p.t - t) < 1.5 * H && (!m || Math.abs(p.t - t) < Math.abs(m.t - t))) m = p;
  if (m && t <= Math.max(now, past[past.length - 1].t) + 6e5) return m; let a: Point | null = null, b: Point | null = null; for (const p of next) { if (p.t <= t && t - p.t <= H) a = p; if (p.t > t && !b && p.t - t <= H) b = p; }
  if (!a || !b) return a ?? b ?? m; const k = (t - a.t) / (b.t - a.t), mix = (x: number, y: number) => x + (y - x) * k, near = k < .5 ? a : b; return { t, kind: 'forecast', c: { ...near.c, cover: mix(a.c.cover, b.c.cover), fog: mix(a.c.fog, b.c.fog), rain: mix(a.c.rain, b.c.rain), wind: mix(a.c.wind, b.c.wind), tempC: a.c.tempC === null || b.c.tempC === null ? near.c.tempC : mix(a.c.tempC, b.c.tempC) } };
}
const ask = async (get: typeof fetch, u: string) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); try { const r = await get(`https://api.weather.gov/${u}`, { signal: c.signal, headers: { Accept: 'application/geo+json' }, referrerPolicy: 'no-referrer', credentials: 'omit' }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); } };
export async function fetchTimeline(get: typeof fetch = fetch, now = Date.now()): Promise<Point[]> {
  const since = new Date(now - 26 * H).toISOString().slice(0, 19) + 'Z', [h, f] = await Promise.all([ask(get, `stations/${site.stations[0]}/observations?start=${encodeURIComponent(since)}`), ask(get, site.grid)]); return [...readHistory(h), ...readForecast(f, now - H)];
}

/** Local clock in Santa Monica, wherever the visitor is. */
export function localTime(d = new Date()) {
  const f = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(d).map(p => [p.type, +p.value]));
  const local = Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second); return { year: f.year, hour: f.hour + f.minute / 60 + f.second / 3600, doy: Math.round((Date.UTC(f.year, f.month - 1, f.day) - Date.UTC(f.year, 0, 0)) / 864e5), utcOffset: Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 36e5) };
}

export class Weather {
  group = new THREE.Group(); choice: Choice = 'live'; now: Conditions = { ...PRESET.clear }; failed = false; at = 0; onChange?: () => void; goal: Conditions = { ...PRESET.clear }; private live: Conditions | null = null; private line: Point[] = []; private lineAt = -1e9; /** The moment on screen; null means right now. */ when: number | null = null; kind: 'now' | 'measured' | 'forecast' | 'none' = 'now'; private key = ''; private rain: THREE.LineSegments; private mat: THREE.LineBasicMaterial; private last = -1e9; private busy = false; private first = true;
  constructor(at?: { stations: string[]; grid: string }) { if (at) site = at;
    const n = 2600, p = new Float32Array(n * 6), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * 40, y = Math.random() * 20, z = Math.random() * 40; p.set([x, y, z, x, y, z], i * 6); s[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('tip', new THREE.BufferAttribute(s, 1)); this.mat = new THREE.LineBasicMaterial({ color: 0xc9d6df, transparent: true, opacity: 0, depthWrite: false });
    this.mat.onBeforeCompile = m => { Object.assign(m.uniforms, { uTime: U.uTime, uWindV: U.uWindV }); m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nattribute float tip; uniform float uTime; uniform vec2 uWindV;').replace('#include <begin_vertex>', `vec3 o=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; vec3 fall=vec3(uWindV.x*.5,-9.,uWindV.y*.5); vec3 q=position+fall*uTime; q=mod(q-o,vec3(40.,20.,40.))-vec3(20.,6.,20.); vec3 transformed=q+fall*.045*tip;`); };
    this.rain = new THREE.LineSegments(g, this.mat); this.rain.frustumCulled = false; this.rain.visible = false; this.group.add(this.rain);
  }
  private pick() {
    if (this.choice !== 'live') { this.goal = { ...PRESET[this.choice] }; this.kind = 'now'; } else if (this.when === null) { this.goal = this.live ?? { ...PRESET.clear }; this.kind = 'now'; }
    else { const p = conditionsAt(this.line, this.when); this.goal = p ? { ...p.c } : { ...PRESET.clear }; this.kind = p ? p.kind : 'none'; }
    const k = this.kind + this.goal.text + Math.round(this.goal.tempC ?? 99); if (k !== this.key) { this.key = k; this.onChange?.(); }
  }
  set(c: Choice) { this.choice = c; this.last = -1e9; this.pick(); this.onChange?.(); }
  private async refresh() {
    this.busy = true; const o = await fetchLive(); this.failed = !o; if (o) { this.live = o; this.at = Date.now(); } else if (Date.now() - this.at > 3 * H) this.live = null; if (this.choice === 'live') { this.pick(); if (this.first && o) { this.now = { ...this.goal }; this.first = false; } } this.onChange?.();
    if (Date.now() - this.lineAt > 18e5) { const l = await fetchTimeline(); if (l.length) { this.line = l; this.lineAt = Date.now(); this.pick(); this.onChange?.(); } } this.busy = false;
  }
  /** One line for the screen. */
  label(us = true) { const g = this.goal, t = g.tempC; if (this.choice === 'live' && this.when !== null && this.kind === 'none') return this.lineAt < 0 && !this.failed ? '' : 'no weather record for this hour'; if (this.choice === 'live' && this.when === null && !this.live) return this.failed ? 'Live weather unavailable' : ''; return (t === null ? '' : us ? `air ${Math.round(t * 1.8 + 32)}°F, ` : `air ${Math.round(t)}°C, `) + (t === null ? g.text : g.text.toLowerCase()); }
  update(dt: number, now: number, cam: THREE.Vector3) {
    if (this.choice === 'live' && !this.busy && now - this.last > (this.failed ? 12e4 : 6e5) && !document.hidden) { this.last = now; void this.refresh(); }
    this.pick(); const k = Math.min(1, dt * (this.when === null ? .5 : 1.6)), a = this.now, b = this.goal; for (const q of ['cover', 'fog', 'rain', 'wind'] as const) a[q] += (b[q] - a[q]) * k; a.dir = b.dir;
    if (this.choice !== 'live' && this.first) { Object.assign(a, b); U.uWet.value = a.rain > .05 ? 1 : 0; this.first = false; } const th = a.dir * Math.PI / 180; U.uWindV.value.set(-Math.sin(th) * a.wind, Math.cos(th) * a.wind); U.uWet.value += ((a.rain > .05 ? 1 : 0) - U.uWet.value) * Math.min(1, dt * .25);
    this.rain.visible = a.rain > .02; this.mat.opacity = .12 + .3 * a.rain; this.rain.geometry.setDrawRange(0, Math.floor(2600 * Math.min(1, .25 + a.rain)) * 2); this.rain.position.copy(cam);
  }
}
