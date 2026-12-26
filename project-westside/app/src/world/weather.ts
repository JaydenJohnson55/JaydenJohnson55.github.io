/** Live sky for Santa Monica. Clock: real local time. Weather: the National Weather Service station at Santa Monica Airport (KSMO),
 *  with LAX as backup. No key, no account. The request goes from the visitor's browser to api.weather.gov and carries nothing about them. */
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
  const p = j?.properties; if (!p || !p.timestamp || !(now - Date.parse(p.timestamp) < 3 * 36e5)) return null;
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
  for (const s of ['KSMO', 'KLAX']) try { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000), r = await get(`https://api.weather.gov/stations/${s}/observations/latest`, { signal: c.signal, headers: { Accept: 'application/geo+json' }, referrerPolicy: 'no-referrer', credentials: 'omit' }); clearTimeout(t); if (!r.ok) continue; const o = readObservation(await r.json()); if (o) return o; } catch { /* try the next station */ }
  return null;
}
/** Local clock in Santa Monica, wherever the visitor is. */
export function localTime(d = new Date()) {
  const f = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(d).map(p => [p.type, +p.value]));
  const local = Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second); return { hour: f.hour + f.minute / 60 + f.second / 3600, doy: Math.round((Date.UTC(f.year, f.month - 1, f.day) - Date.UTC(f.year, 0, 0)) / 864e5), utcOffset: Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 36e5) };
}

export class Weather {
  group = new THREE.Group(); choice: Choice = 'live'; now: Conditions = { ...PRESET.clear }; failed = false; at = 0; onChange?: () => void; private goal: Conditions = { ...PRESET.clear }; private live: Conditions | null = null; private rain: THREE.LineSegments; private mat: THREE.LineBasicMaterial; private last = -1e9; private busy = false; private first = true;
  constructor() {
    const n = 2600, p = new Float32Array(n * 6), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * 40, y = Math.random() * 20, z = Math.random() * 40; p.set([x, y, z, x, y, z], i * 6); s[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('tip', new THREE.BufferAttribute(s, 1)); this.mat = new THREE.LineBasicMaterial({ color: 0xc9d6df, transparent: true, opacity: 0, depthWrite: false });
    this.mat.onBeforeCompile = m => { Object.assign(m.uniforms, { uTime: U.uTime, uWindV: U.uWindV }); m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nattribute float tip; uniform float uTime; uniform vec2 uWindV;').replace('#include <begin_vertex>', `vec3 o=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; vec3 fall=vec3(uWindV.x*.5,-9.,uWindV.y*.5); vec3 q=position+fall*uTime; q=mod(q-o,vec3(40.,20.,40.))-vec3(20.,6.,20.); vec3 transformed=q+fall*.045*tip;`); };
    this.rain = new THREE.LineSegments(g, this.mat); this.rain.frustumCulled = false; this.rain.visible = false; this.group.add(this.rain);
  }
  set(c: Choice) { this.choice = c; this.last = -1e9; this.goal = c === 'live' ? this.live ?? { ...PRESET.clear } : { ...PRESET[c] }; this.onChange?.(); }
  private async refresh() { this.busy = true; const o = await fetchLive(); this.busy = false; this.failed = !o; if (o) { this.live = o; this.at = Date.now(); } else if (Date.now() - this.at > 3 * 36e5) this.live = null; if (this.choice === 'live') { this.goal = this.live ?? { ...PRESET.clear }; if (this.first && o) { this.now = { ...this.goal }; this.first = false; } } this.onChange?.(); }
  /** One line for the screen. */
  label(us = true) { const g = this.goal, t = g.tempC; if (this.choice === 'live' && !this.live) return this.failed ? 'Live weather unavailable' : ''; return (t === null ? '' : us ? `${Math.round(t * 1.8 + 32)}°F, ` : `${Math.round(t)}°C, `) + (t === null ? g.text : g.text.toLowerCase()); }
  update(dt: number, now: number, cam: THREE.Vector3) {
    if (this.choice === 'live' && !this.busy && now - this.last > (this.failed ? 12e4 : 6e5) && !document.hidden) { this.last = now; void this.refresh(); }
    const k = Math.min(1, dt * .5), a = this.now, b = this.goal; for (const q of ['cover', 'fog', 'rain', 'wind'] as const) a[q] += (b[q] - a[q]) * k; a.dir = b.dir;
    const th = a.dir * Math.PI / 180; U.uWindV.value.set(-Math.sin(th) * a.wind, Math.cos(th) * a.wind); U.uWet.value += ((a.rain > .05 ? 1 : 0) - U.uWet.value) * Math.min(1, dt * .25);
    this.rain.visible = a.rain > .02; this.mat.opacity = .12 + .3 * a.rain; this.rain.geometry.setDrawRange(0, Math.floor(2600 * Math.min(1, .25 + a.rain)) * 2); this.rain.position.copy(cam);
  }
}
