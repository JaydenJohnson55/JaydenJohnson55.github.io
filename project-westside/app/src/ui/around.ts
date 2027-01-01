/** "Around you": what stands near the player, in plain words, with an arrow, a distance and one tap to look at it. */
import { inside, say, type Zone, type Zones } from '../world/zones';
import type { LabelData } from '../world/labels';
export interface Spot { name: string; what: string; x: number; z: number; weight: number }
export interface Near extends Spot { d: number; turn: number }
const WHAT: Record<string, string> = { college: 'campus building', university: 'campus building', library: 'library', parking: 'parking', retail: 'shop', commercial: 'business', office: 'offices', hotel: 'hotel', hospital: 'hospital', school: 'school', temple: 'temple', church: 'church', civic: 'public building', stadium: 'stadium', apartments: 'apartments', building: '' };
/** Pieces of one place with the same name count once. */
export function spots(d: LabelData, marks: { name: string; x: number; z: number }[]): Spot[] {
  const by = new Map<string, Spot>(); for (const m of marks) by.set(m.name, { name: m.name, what: /^(SMC |UCLA |Santa Monica College)/.test(m.name) ? 'campus building' : 'landmark', x: m.x, z: m.z, weight: 3.2 });
  for (const [x, z, , n, kind, , area] of d.buildings) { if (!n || [...by.values()].some(s => s.weight === 3.2 && Math.abs(s.x - x) < 45 && Math.abs(s.z - z) < 45 && (s.name.includes(n) || n.includes(s.name)))) continue; const w = /parking|kiosk|apartments|residential/.test(kind) ? .5 : /college|university|library|hospital|school|civic|temple|church|stadium|hotel|museum/.test(kind) ? 2.2 : 1.1, k = `${n}|${Math.round(x / 220)}|${Math.round(z / 220)}`, o = by.get(k); if (o && o.weight >= w * Math.min(2, .6 + Math.sqrt(area) / 60)) continue; by.set(k, { name: n, what: WHAT[kind] ?? kind, x, z, weight: w * Math.min(2, .6 + Math.sqrt(area) / 60) }); }
  // Shops, markets, places to eat and worship count everywhere, so an area with few named buildings is not an empty list.
  const use = /library|school|church|worship|museum|theater|theatre|community|park|market|grocery|supermarket|food_and|food and|bakery|coffee|cafe|restaurant|eatery|music|book|hardware|pharmacy|laundr|post office/i;
  for (const b of d.biz) { const [x, z, n] = b, kind = String(b[5] ?? ''), k = `${n}|${Math.round(x / 120)}|${Math.round(z / 120)}`; if (by.has(k) || [...by.values()].some(q => q.name === n || Math.hypot(q.x - x, q.z - z) < 60 && (q.name.startsWith(n) || n.startsWith(q.name)))) continue; by.set(k, { name: n, what: kind.replace(/^food and beverage store$/, 'market').replace(/^christian place of worship$/, 'church').replace(/ and .*store$/, ' store') || 'business', x, z, weight: /library|school|worship|museum|theater|community/i.test(kind) ? 1.9 : use.test(kind) ? 1.25 : .55 }); }
  return [...by.values()];
}
/** The most useful neighbours: close and important first, buildings of the same campus ahead of everything else. */
export function around(all: Spot[], x: number, z: number, yaw: number, zone: Zone | null, n = 6): Near[] {
  const out: [number, Near][] = []; for (const s of all) { const d = Math.hypot(s.x - x, s.z - z); if (d > 420) continue; const own = zone?.[1] === 'campus' && inside(s.x, s.z, zone[3]), a = Math.atan2(-(s.x - x), -(s.z - z)) - yaw; out.push([(d + 25) / (s.weight * (own ? 3 : 1)), { ...s, d, turn: Math.atan2(Math.sin(a), Math.cos(a)) }]); }
  return out.sort((p, q) => p[0] - q[0]).slice(0, n).map(q => q[1]).sort((p, q) => p.d - q.d);
}
const side = (t: number) => Math.abs(t) < .5 ? 'ahead' : Math.abs(t) > 2.5 ? 'behind you' : t > 0 ? 'left' : 'right';
export const far = (d: number, metric: boolean) => metric ? `${Math.max(5, Math.round(d / 5) * 5)} m` : `${Math.max(10, Math.round(d * 3.28084 / 10) * 10)} ft`;
export class Around {
  all: Spot[] = []; open = false; private key = ''; onPick?: (s: Near) => void; private list: HTMLElement; private head: HTMLElement;
  constructor(private el: HTMLElement) { this.list = el.querySelector('ul')!; this.head = el.querySelector('p')!; }
  toggle(on = !this.open) { this.open = on; this.el.hidden = !on; this.key = ''; }
  update(x: number, z: number, yaw: number, zones: Zones | null, metric: boolean) {
    if (!this.open || !this.all.length) return; const zn = zones?.at(x, z) ?? null, L = around(this.all, x, z, yaw, zn); const key = L.map(s => s.name).join('|') + (zn?.[0] ?? '');
    if (key !== this.key) { this.key = key; this.head.textContent = zn ? `You are at ${say(zn[0])}.` : L.length ? 'Closest to you:' : 'Nothing is listed within a few blocks.'; this.list.replaceChildren(...L.map(s => { const li = document.createElement('li'), b = document.createElement('button'), i = document.createElement('i'), t = document.createElement('span'), m = document.createElement('small'); b.type = 'button'; i.setAttribute('aria-hidden', 'true'); t.textContent = s.name; b.append(i, t, m); b.onclick = () => { this.onPick?.(around(this.all, this.at[0], this.at[1], this.at[2], this.zn, 40).find(q => q.name === s.name && q.x === s.x) ?? s); b.blur(); }; li.append(b); return li; })); }
    this.at = [x, z, yaw]; this.zn = zn; [...this.list.children].forEach((li, i) => { const s = L[i]; (li.querySelector('i') as HTMLElement).style.transform = `rotate(${(-s.turn * 180 / Math.PI).toFixed(0)}deg)`; const m = [s.what, far(s.d, metric), side(s.turn)].filter(Boolean).join(', '), q = li.querySelector('small')!; if (q.textContent !== m) q.textContent = m; });
  }
  private at: [number, number, number] = [0, 0, 0]; private zn: Zone | null = null;
}
