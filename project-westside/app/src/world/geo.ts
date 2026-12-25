/** Growable vertex buffer shared by worker-side mesh builders. */
export interface Geo { pos: Float32Array; nor: Int8Array; idx: Uint32Array; a: Uint8Array; b?: Float32Array }

export class Buf {
  p: number[] = []; n: number[] = []; i: number[] = []; a: number[] = []; b: number[] = [];
  get c() { return this.p.length / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, a: number[], b?: number[]) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.a.push(...a); if (b) this.b.push(...b); return this.p.length / 3 - 1; }
  geo(): Geo { return { pos: new Float32Array(this.p), nor: new Int8Array(this.n), idx: new Uint32Array(this.i), a: new Uint8Array(this.a), b: this.b.length ? new Float32Array(this.b) : undefined }; }
}
