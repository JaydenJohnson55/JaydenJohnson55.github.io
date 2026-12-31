/** Night light from the mapped street lamps nearest the player. A fixed number of lights keeps shaders from recompiling. */
import * as THREE from 'three';
import { Q, TILE, heightAt } from './format';
import type { Streamer } from './streamer';
/** Points are square by default; bulbs are round. */
export const round = <T extends THREE.PointsMaterial>(m: T) => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('void main() {', 'void main() { if(length(gl_PointCoord-.5)>.5) discard;'); }; return m; };
export class Lamps {
  group = new THREE.Group(); private lights = Array.from({ length: 4 }, () => new THREE.PointLight(0xffdcb4, 0, 42, 1.25)); private heads: THREE.Points; private t = -1e9; private pos = new THREE.BufferAttribute(new Float32Array(3 * 400), 3); private mat = round(new THREE.PointsMaterial({ color: 0xffdca6, size: .7, transparent: true, opacity: 0, depthWrite: false }));
  constructor(private stream: Streamer) { const g = new THREE.BufferGeometry(); g.setAttribute('position', this.pos); this.heads = new THREE.Points(g, this.mat); this.heads.frustumCulled = false; this.group.add(...this.lights, this.heads); }
  update(p: THREE.Vector3, now: number, night: number) {
    this.mat.opacity = night; this.heads.visible = night > .05; for (const l of this.lights) l.intensity = night * (l.userData.on ? 24 : 0); if (night < .05 || now - this.t < 400) return; this.t = now;
    const L: [number, number, number, number][] = []; for (const t of this.stream.live.values()) { const f = t.raw.furn, X = t.tx * TILE, Z = t.tz * TILE; if (Math.hypot(X + 128 - p.x, Z + 128 - p.z) > 520) continue; for (let i = 0; i < f.length; i += 4) if (f[i + 2] === 0 || f[i + 2] === 1 || f[i + 2] === 12) { const x = f[i] / Q, z = f[i + 1] / Q, a = f[i + 3] / 255 * Math.PI * 2, wx = X + x + Math.cos(a) * 2, wz = Z + z + Math.sin(a) * 2; L.push([wx, (f[i + 2] ? -1e4 : 0) + heightAt(t.raw.height, x, z) + 7.1, wz, Math.hypot(wx - p.x, wz - p.z)]); } }
    L.sort((a, b) => a[3] - b[3]); this.lights.forEach((l, i) => { l.userData.on = !!L[i]; if (L[i]) l.position.set(L[i][0], L[i][1] < -999 ? L[i][1] + 1e4 : L[i][1], L[i][2]); }); let n = 0; for (const q of L) if (q[1] > -999 && n < 400) this.pos.setXYZ(n++, q[0], q[1], q[2]); this.pos.needsUpdate = true; this.heads.geometry.setDrawRange(0, n);
  }
}
