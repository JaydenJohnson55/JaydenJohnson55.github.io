/** Deterministic fixed-step walking and cycling. The same class drives the human player and the robot testers. */
import { MSL } from '../world/format';
import type { CollisionWorld } from '../world/collide';

export type Mode = 'walk' | 'bike';
export interface Input { fwd: number; steer: number; strafe: number; brake: boolean; boost: boolean; jump: boolean }
export const idle = (): Input => ({ fwd: 0, steer: 0, strafe: 0, brake: false, boost: false, jump: false });
export const DT = 1 / 60;

const G = 9.81, MASS = 86, CDA = 0.52, RHO = 1.2, CRR = 0.006, WHEELBASE = 1.04;
const POWER = 260, SPRINT = 720;      // watts; ~32 km/h cruising and ~46 km/h sprinting on the flat
const STEP = { walk: 0.62, bike: 0.42 }, RADIUS = { walk: 0.3, bike: 0.36 };

export class Controller {
  x = 0; y = 0; z = 0; vy = 0; yaw = 0;             // yaw 0 faces north (-z); positive turns left
  speed = 0; lean = 0; steerAngle = 0; grounded = true; cls = 0; onDeck = false; pitch = 0; crank = 0;
  blocked = false; distance = 0; mode: Mode = 'bike'; frozen = false;
  private safe = { x: 0, y: 0, z: 0, yaw: 0 }; private safeT = 0;
  constructor(public world: CollisionWorld) {}

  spawn(x: number, z: number, yaw = 0, yHint?: number): boolean {
    const s = this.world.surface(x, z, yHint ?? 1e3, 0.8); if (!s) return false;
    const t = yHint === undefined ? this.world.surface(x, z, -1e3, 0)! : s;
    const r = this.world.resolve(x, z, t.y, RADIUS[this.mode], 1.7);
    this.x = r.x; this.z = r.z; this.y = t.y; this.yaw = yaw; this.speed = this.vy = this.lean = this.steerAngle = 0; this.grounded = true; this.safe = { x: this.x, y: this.y, z: this.z, yaw }; return true;
  }
  reset() { const s = this.safe; this.x = s.x; this.y = s.y; this.z = s.z; this.yaw = s.yaw; this.speed = this.vy = 0; }

  step(inp: Input, dt = DT) {
    const w = this.world; this.blocked = false;
    if (!w.has(this.x, this.z)) { this.frozen = true; return; } this.frozen = false;
    const bike = this.mode === 'bike'; let dx: number, dz: number;
    const s0 = w.surface(this.x, this.z, this.y, STEP[this.mode])!, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), grade = this.grounded ? s0.sx * fx + s0.sz * fz : 0;
    this.pitch += (Math.atan(grade) - this.pitch) * Math.min(1, dt * 10);
    if (bike) {
      const v = this.speed; let a = -G * Math.sin(Math.atan(grade)) - Math.sign(v) * (CRR * G + (0.5 * RHO * CDA * v * v) / MASS);
      if (Math.abs(v) < 0.05 && Math.abs(grade) < 0.04) a = 0;
      const soft = s0.cls === 4 && !s0.deck ? 4 : s0.cls === 3 || s0.cls === 9 ? 1.6 : 1; if (soft > 1) a -= Math.sign(v) * CRR * G * (soft - 1) * 5;
      if (inp.fwd > 0) a += Math.min(3.2, ((inp.boost ? SPRINT : POWER) * inp.fwd + (grade > .02 ? 260 : 0)) / (MASS * Math.max(1.2, v)));
      if (inp.fwd < 0) a += v > 0.3 ? -5 : v > -1.2 ? -1.6 : 0;
      let nv = v + a * dt; if (inp.brake) nv = Math.sign(v) * Math.max(0, Math.abs(v) - 6.5 * dt); if (inp.fwd === 0 && Math.abs(v) < .3 && v * nv <= 0) nv = 0;
      this.speed = Math.max(-1.5, Math.min(19, nv));
      // Steering lock shrinks with speed so lateral acceleration stays under ~0.45 g.
      const lim = Math.min(0.75, Math.atan((4.4 * WHEELBASE) / Math.max(0.4, this.speed * this.speed)));
      this.steerAngle += (inp.steer * lim - this.steerAngle) * Math.min(1, dt * 9);
      const rate = (this.speed * Math.tan(this.steerAngle)) / WHEELBASE; this.yaw += rate * dt;
      this.lean += (Math.atan((this.speed * rate) / G) - this.lean) * Math.min(1, dt * 7); this.crank += Math.max(0, inp.fwd) * Math.min(1, this.speed / 5) * dt * 8.5;
      dx = -Math.sin(this.yaw) * this.speed * dt; dz = -Math.cos(this.yaw) * this.speed * dt;
    } else {
      const top = inp.boost ? 4.6 : 1.9, m = Math.hypot(inp.fwd, inp.strafe) || 1, tf = (inp.fwd / Math.max(1, m)) * top, ts = (inp.strafe / Math.max(1, m)) * top;
      this.speed += (tf - this.speed) * Math.min(1, dt * 10); this.yaw += inp.steer * 2.2 * dt; this.lean *= .8; this.steerAngle = 0;
      dx = (fx * this.speed - fz * ts) * dt; dz = (fz * this.speed + fx * ts) * dt;
      if (inp.jump && this.grounded) { this.vy = 3.4; this.grounded = false; }
    }
    this.move(dx, dz, dt, bike);
  }

  private move(dx: number, dz: number, dt: number, bike: boolean) {
    const w = this.world, r = RADIUS[this.mode], step = STEP[this.mode]; let nx = this.x + dx, nz = this.z + dz;
    if (w.crosses(this.x, this.z, nx, nz, this.y)) { nx = this.x; nz = this.z; this.hit(-dx, -dz, bike); }
    const c = w.resolve(nx, nz, this.y, r, 1.7);
    if (c.hit) { this.hit(c.nx, c.nz, bike); nx = c.x; nz = c.z; }
    let s = w.surface(nx, nz, this.y, step);
    const run = Math.hypot(nx - this.x, nz - this.z), maxUp = bike ? 0.75 : 1.35;
    const bad = (q: typeof s) => !q || q.y > this.y + step || (!q.deck && q.y < MSL - 1.1 && q.y < this.y) || (this.grounded && run > 1e-5 && !q.deck && q.y - this.y > .02 && (q.sx * (nx - this.x) + q.sz * (nz - this.z)) / run > maxUp);
    if (bad(s)) {
      // slide along whichever axis is still free before giving up
      const sx = w.surface(nx, this.z, this.y, step), sz = w.surface(this.x, nz, this.y, step);
      if (!bad(sx) && Math.abs(dx) > Math.abs(dz)) { nz = this.z; s = sx; } else if (!bad(sz)) { nx = this.x; s = sz; } else { nx = this.x; nz = this.z; s = w.surface(nx, nz, this.y, step); }
      this.blocked = true; this.speed *= 1 - 4 * dt;
    }
    this.distance += Math.hypot(nx - this.x, nz - this.z); this.x = nx; this.z = nz; if (!s) return;
    if (this.grounded && this.y - s.y < 0.45 + run) { this.y = s.y; this.vy = 0; }
    else { this.grounded = false; this.vy -= G * dt; this.y += this.vy * dt; if (this.y <= s.y) { this.y = s.y; this.vy = 0; this.grounded = true; } }
    this.cls = s.cls; this.onDeck = s.deck;
    if (this.grounded && !this.blocked && (this.safeT += dt) > 2 && Math.abs(s.sx) + Math.abs(s.sz) < .3) { this.safeT = 0; this.safe = { x: this.x, y: this.y, z: this.z, yaw: this.yaw }; }
  }
  private hit(nx: number, nz: number, bike: boolean) {
    this.blocked = true; const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), d = -(fx * nx + fz * nz) / (Math.hypot(nx, nz) || 1);
    if (d > 0) this.speed *= bike ? Math.max(0, 1 - d * (this.speed > 3 ? .5 : .08)) : 1 - d * .5;
  }
}
