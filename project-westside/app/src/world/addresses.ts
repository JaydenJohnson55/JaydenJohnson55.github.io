/** Finds where a typed street address is from block ranges. The data holds blocks, never a list of homes. */
export interface AddressData { names: string[]; blocks: number[][] }
export interface Spot { name: string; x: number; z: number; exact: boolean; /** Unit vector from the street towards the address, or null when the side is unknown. */ face: [number, number] | null; near: boolean }
const DIR = /^(north|south|east|west|n|s|e|w) /;
export class Addresses {
  private by = new Map<number, number[][]>(); private keys: string[];
  constructor(public data: AddressData, private norm: (s: string) => string) { for (const b of data.blocks) { const l = this.by.get(b[0]); l ? l.push(b) : this.by.set(b[0], [b]); } this.keys = data.names.map(n => norm(n)); }
  /** Lowest and highest house number on a street. */
  range(name: string): [number, number] | null { const l = this.by.get(this.keys.indexOf(this.norm(name))); if (!l) return null; const a = l.flatMap(b => [b[1], b[2]]).filter(n => n > 1); return a.length ? [Math.min(...a), Math.max(...a)] : null; }
  /** "12602 matteson", "1111 pico blvd, santa monica 90405". Null when the text is not an address. */
  find(text: string, limit = 5): Spot[] | null {
    const m = /^\s*(\d{1,5})(?:\s*[a-z])?(?:\s+1\/2)?\s+([a-z0-9].*)$/i.exec(text); if (!m) return null; const n = +m[1]; let s = this.norm(m[2].split(/,|#|\b(?:apt|unit|suite|ste)\b/i)[0].replace(/\b(santa monica|los angeles|mar vista|westwood|venice|ca|california)\b.*$/i, '')).trim(); if (!s) return null; if (s === 'pacific coast highway') s = 'palisades beach road';      // the city's own name for it
    const bare = s.replace(DIR, ''), out: [number, Spot][] = [];
    this.keys.forEach((k, i) => { const b = k.replace(DIR, ''), rank = k === s ? 0 : b === bare ? 1 : k.startsWith(s) || b.startsWith(bare) ? 2 : 9; if (rank === 9) return; let best: Spot | null = null, d = 1e9;
      for (const [, u, v, ax, az, bx, bz, side, exact] of this.by.get(i) ?? []) { const lo = Math.min(u, v), hi = Math.max(u, v), off = n < lo ? lo - n : n > hi ? n - hi : 0, parity = exact && (u - n) % 2 !== 0 ? 1.5 : 0; if (off + parity >= d) continue; d = off + parity; const l = Math.hypot(bx - ax, bz - az) || 1, edge = Math.min(.35, 16 / l), f = u === v ? .5 : Math.max(edge, Math.min(1 - edge, (n - u) / (v - u))), dx = (bx - ax) / l, dz = (bz - az) / l; best = { name: `${n} ${this.data.names[i]}`, x: ax + (bx - ax) * f, z: az + (bz - az) * f, exact: !!exact && !off, face: side ? [dz * side, -dx * side] : null, near: off > 0 }; }
      if (best && d < 130) out.push([rank + (d > 2 ? .5 : 0), best]); });
    return out.sort((a, b) => a[0] - b[0]).slice(0, limit).map(o => o[1]);
  }
}
