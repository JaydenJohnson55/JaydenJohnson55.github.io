/** Finds where a typed street address is from block ranges. The data holds blocks, never a list of homes. */
export interface AddressData { names: string[]; blocks: number[][] }
export interface Spot { name: string; x: number; z: number; exact: boolean; /** Unit vector from the street towards the address, or null when the side is unknown. */ face: [number, number] | null; near: boolean; /** House numbers between this and the closest block. */ gap: number }
/** The player's own area comes first. Another area only wins when the local street misses the number by a good part of a block. */
export const order = (l: Spot[]) => l.sort((a, b) => +(a.gap > 30) - +(b.gap > 30));
const DIR = /^(north|south|east|west|n|s|e|w) /;
export class Addresses {
  private by = new Map<number, number[][]>(); private keys: string[];
  constructor(public data: AddressData, private norm: (s: string) => string) { for (const b of data.blocks) { const l = this.by.get(b[0]); l ? l.push(b) : this.by.set(b[0], [b]); } this.keys = data.names.map(n => norm(n)); }
  /** Lowest and highest house number on a street. */
  range(name: string): [number, number] | null { const l = this.by.get(this.keys.indexOf(this.norm(name))); if (!l) return null; const a = l.flatMap(b => [b[1], b[2]]).filter(n => n > 1); return a.length ? [Math.min(...a), Math.max(...a)] : null; }
  /** When the street exists but the number does not. */
  outOf(text: string): { street: string; lo: number; hi: number } | null { const m = /^\s*(\d{1,6})\s+([a-z0-9].*)$/i.exec(text); if (!m) return null; const s = this.norm(m[2]).trim(), i = this.keys.findIndex(k => k === s || k.replace(DIR, '') === s.replace(DIR, '')); if (i < 0) return null; const r = this.range(this.data.names[i]); return r && { street: this.data.names[i], lo: r[0], hi: r[1] }; }
  /** "12602 matteson", "1111 pico blvd, santa monica 90405". Null when the text is not an address. */
  find(text: string, limit = 5): Spot[] | null {
    const m = /^\s*(\d{1,5})(?:\s*[a-z])?(?:\s+1\/2)?\s+([a-z0-9].*)$/i.exec(text); if (!m) return null; const n = +m[1], raw = m[2].split(/,|#|\b(?:apt|unit|suite|ste)\b/i)[0], tidy = (t: string) => { const q = this.norm(t).trim(); return q === 'pacific coast highway' ? 'palisades beach road' : q; };      // the city's own name for it
    // "1900 Westwood Blvd" is a street before it is a city, so the city is only cut off when the whole text names no street.
    const known = (q: string) => this.keys.some(k => k.startsWith(q) || k.replace(DIR, '').startsWith(q.replace(DIR, ''))); let s = tidy(raw); if (!known(s)) s = tidy(raw.replace(/\s+(santa monica|los angeles|mar vista|westwood|venice|sawtelle)?\s*,?\s*(ca|california)?\s*\d{0,5}\s*$/i, '')); if (!s) return null; const bare = s.replace(DIR, ''), out: [number, Spot][] = [];
    this.keys.forEach((k, i) => { const b = k.replace(DIR, ''), rank = k === s ? 0 : b === bare ? 1 : k.startsWith(s) || b.startsWith(bare) ? 2 : 9; if (rank === 9) return; let best: Spot | null = null, d = 1e9;
      for (const [, u, v, ax, az, bx, bz, side, exact] of this.by.get(i) ?? []) { const lo = Math.min(u, v), hi = Math.max(u, v), off = n < lo ? lo - n : n > hi ? n - hi : 0, parity = exact && (u - n) % 2 !== 0 ? 1.5 : 0; if (off + parity >= d) continue; d = off + parity; const l = Math.hypot(bx - ax, bz - az) || 1, edge = Math.min(.35, 16 / l), f = u === v ? .5 : Math.max(edge, Math.min(1 - edge, (n - u) / (v - u))), dx = (bx - ax) / l, dz = (bz - az) / l; best = { name: `${n} ${this.data.names[i]}`, x: ax + (bx - ax) * f, z: az + (bz - az) * f, exact: !!exact && !off, face: side ? [dz * side, -dx * side] : null, near: off > 0, gap: off }; }
      if (best && d < 130) out.push([rank + (d > 2 ? .5 : 0), best]); });
    return out.sort((a, b) => a[0] - b[0]).slice(0, limit).map(o => o[1]);
  }
}
