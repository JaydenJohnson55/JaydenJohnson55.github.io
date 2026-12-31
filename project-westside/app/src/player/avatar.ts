/** Procedural bicycle and rider/walker used in third person, plus the first-person cockpit. */
import * as THREE from 'three';
import type { Controller } from './controller';
import { CarModel } from './car';

const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c });
function rod(a: number[], b: number[], r: number, m: THREE.Material) { const A = new THREE.Vector3(...a as [number, number, number]), B = new THREE.Vector3(...b as [number, number, number]), g = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 7), m); g.position.copy(A).add(B).multiplyScalar(.5); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); g.castShadow = true; return g; }

/** Smooth body part from stacked ovals: [height, half width, half depth, sideways, forward]. */
function body(rings: number[][], m: THREE.Material, seg = 14) {
  const P: number[] = [], I: number[] = []; rings.forEach(([y, a, b, x = 0, z = 0]) => { for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2; P.push(x + Math.cos(t) * a, y, z + Math.sin(t) * b); } }); for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, o = r * seg, q = o + seg; I.push(o + i, q + i, o + j, o + j, q + i, q + j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const k = new THREE.Mesh(g, m); (k.material as THREE.MeshLambertMaterial).side = THREE.DoubleSide; k.castShadow = true; return k;
}
/** Head, hair, ears and neck, base of the neck at y 0, facing -z. */
function headOf(skin: THREE.Material, hair: THREE.Material | null) {
  const g = new THREE.Group(); g.add(body([[-.05, .062, .062, 0, .012], [.05, .05, .053, 0, .008], [.085, .054, .064, 0, -.004]], skin), body([[.075, .026, .03, 0, -.052], [.092, .05, .066, 0, -.03], [.125, .067, .087, 0, -.012], [.17, .075, .095, 0, -.002], [.215, .076, .096, 0, .002], [.255, .066, .084, 0, .006], [.285, .042, .055, 0, .008], [.298, .004, .004, 0, .008]], skin));
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.018, 6, 5), skin); e.scale.set(.5, 1.2, .8); e.position.set(s * .076, .172, .006); g.add(e); } const n = new THREE.Mesh(new THREE.ConeGeometry(.013, .04, 5), skin); n.position.set(0, .165, -.099); n.rotation.x = -.35; g.add(n);
  if (hair) g.add(body([[.135, .066, .05, 0, .056], [.175, .082, .083, 0, .026], [.225, .085, .1, 0, .010], [.27, .076, .092, 0, .006], [.302, .046, .058, 0, .006], [.313, .004, .004, 0, .006]], hair)); return g;
}
export class Avatar {
  root = new THREE.Group(); private car = new CarModel(); private tilt = new THREE.Group(); private bike = new THREE.Group(); private bars = new THREE.Group(); private wheels: THREE.Group[] = []; private rider = new THREE.Group(); private legs: THREE.Object3D[][] = []; private walker = new THREE.Group(); private limbs: THREE.Object3D[] = []; private bends: THREE.Object3D[] = []; private spin = 0; private stride = 0;
  constructor() {
    const frame = mat(0x24567f), dark = mat(0x1c1f22), steel = mat(0x9aa2a6), skin = mat(0xa9765a), shirt = mat(0xdedad0), short = mat(0x37424d), shoe = mat(0x2a2a2a), helmet = mat(0xd9683c), T = this.tilt; this.shirt = shirt; this.skin = skin; this.shirtHex = 0xdedad0; this.root.add(T, this.car.root); this.car.root.rotation.order = 'YXZ'; T.add(this.bike, this.rider, this.walker);
    for (const z of [-.52, .52]) { const w = new THREE.Group(); w.position.set(0, .34, z); const t = new THREE.Mesh(new THREE.TorusGeometry(.325, .02, 6, 26), dark); t.rotation.y = Math.PI / 2; t.castShadow = true; w.add(t); for (let i = 0; i < 7; i++) { const s = rod([0, -.31, 0], [0, .31, 0], .0028, steel); s.rotation.x = i * Math.PI / 7; w.add(s); } this.wheels.push(w); }
    this.bike.add(this.wheels[1]); const bb = [0, .29, .1], seat = [0, .86, .26], head = [0, .84, -.36], rear = [0, .34, .52];
    for (const [a, b, r] of [[bb, seat, .017], [bb, [0, .7, -.4], .02], [[0, .78, .24], head, .017], [rear, bb, .01], [rear, [0, .74, .23], .009]] as any) this.bike.add(rod(a, b, r, frame));
    const sd = new THREE.Mesh(new THREE.BoxGeometry(.14, .05, .26), dark); sd.position.set(0, .93, .27); this.bike.add(sd, rod(seat, [0, .92, .27], .013, steel));
    this.bars.position.set(0, 0, -.38); this.bars.add(rod([0, .34, -.14], [0, .72, -.02], .013, frame), rod([0, .72, -.02], [0, 1, .03], .014, dark), rod([-.3, 1.0, .07], [.3, 1.0, .07], .012, steel), rod([-.31, 1.0, .07], [-.2, 1.0, .07], .018, dark), rod([.2, 1.0, .07], [.31, 1.0, .07], .018, dark)); this.wheels[0].position.set(0, .34, -.14); this.bars.add(this.wheels[0]); this.bike.add(this.bars);
    const R = this.rider; R.add(body([[.93, .15, .11, 0, .25], [1.02, .155, .115, 0, .21], [1.15, .15, .105, 0, .13], [1.3, .18, .11, 0, .035], [1.39, .175, .09, 0, -.03], [1.43, .10, .07, 0, -.05], [1.45, .05, .05, 0, -.06]], shirt)); const hd = headOf(skin, null); hd.position.set(0, 1.44, -.07); hd.rotation.x = .12; const hm = body([[.19, .096, .125, 0, 0], [.235, .098, .128, 0, 0], [.28, .086, .112, 0, .004], [.315, .055, .072, 0, .008], [.327, .004, .004, 0, .008]], helmet); hd.add(hm); R.add(hd);
    for (const s of [-1, 1]) { R.add(rod([s * .16, 1.4, -.02], [s * .24, 1.18, -.14], .04, shirt), (() => { const r = rod([s * .24, 1.18, -.14], [s * .25, 1.03, -.3], .032, skin); this.sleeves.push(r); return r; })()); const th = new THREE.Mesh(new THREE.CylinderGeometry(.075, .055, 1, 7), short), sh = new THREE.Mesh(new THREE.CylinderGeometry(.05, .035, 1, 7), skin), ft = new THREE.Mesh(new THREE.BoxGeometry(.08, .06, .24), shoe); R.add(th, sh, ft); this.legs.push([th, sh, ft]); }
    const W = this.walker; const h2 = headOf(skin, mat(0x2a201a)), pack = mat(0x3d5a4a); h2.position.set(0, 1.47, .005);
    W.add(body([[.86, .15, .105], [.93, .165, .115], [1.0, .15, .105], [1.1, .15, .1], [1.25, .178, .112], [1.36, .195, .108], [1.42, .17, .09], [1.465, .09, .068], [1.485, .055, .055, 0, .01]], shirt), body([[.80, .145, .11], [.87, .163, .118], [.95, .158, .112]], short), h2);
    W.add(body([[1.0, .125, .02, 0, .135], [1.02, .135, .06, 0, .165], [1.25, .135, .065, 0, .17], [1.38, .11, .055, 0, .155], [1.42, .06, .03, 0, .14]], pack)); for (const s of [-1, 1]) W.add(rod([s * .105, 1.435, .05], [s * .115, 1.3, -.112], .014, pack), rod([s * .115, 1.3, -.112], [s * .14, 1.05, -.02], .012, pack));
    // legs then arms, each with a lower part that bends
    for (const s of [-1, 1]) for (const arm of [false, true]) {
      const g = new THREE.Group(), lo = new THREE.Group(); g.position.set(s * (arm ? .182 : .085), arm ? 1.4 : .9, 0); lo.position.y = arm ? -.27 : -.42; g.add(lo);
      if (arm) { g.add(body([[.035, .03, .035], [.01, .05, .054], [-.08, .049, .052], [-.17, .046, .047]], shirt)); const u = body([[-.15, .041, .041], [-.27, .035, .036]], skin), fore = body([[.02, .036, .037], [-.09, .035, .036], [-.22, .027, .031]], skin); g.add(u); lo.add(fore, body([[-.215, .024, .028], [-.27, .021, .038], [-.33, .018, .042], [-.385, .012, .03]], skin)); this.sleeves.push(u, fore); }
      else { g.add(body([[.02, .083, .095], [-.12, .082, .09], [-.3, .066, .07], [-.42, .056, .06]], short)); lo.add(body([[.02, .056, .06], [-.1, .055, .062, 0, .006], [-.3, .047, .05], [-.40, .05, .056]], short), body([[-.37, .036, .04], [-.405, .042, .06, 0, -.01], [-.435, .046, .12, 0, -.055], [-.465, .05, .135, 0, -.065], [-.478, .049, .134, 0, -.065]], shoe)); }
      W.add(g); this.limbs.push(g); this.bends.push(lo);
    }
  }
  /** Long dark sleeves and jacket when it is cold. */
  private coat?: boolean; private shirt!: THREE.MeshLambertMaterial; private skin!: THREE.MeshLambertMaterial; private shirtHex = 0; private sleeves: THREE.Mesh[] = [];
  dress(cold: boolean) { if (this.coat === cold) return; this.coat = cold; this.shirt.color.setHex(cold ? 0x2c3a4d : this.shirtHex); for (const m of this.sleeves) m.material = cold ? this.shirt : this.skin; }
  update(c: Controller, dt: number, visible: boolean) {
    this.root.visible = visible; const bike = c.mode === 'bike', car = c.mode === 'car'; this.bike.visible = this.rider.visible = bike; this.walker.visible = c.mode === 'walk'; this.car.root.visible = car;
    this.root.position.set(c.x, c.y, c.z); this.root.rotation.set(0, c.yaw, 0); this.tilt.rotation.set(bike ? c.pitch : 0, 0, bike ? c.lean : 0, 'XYZ');
    if (car) { this.car.root.rotation.set(c.pitch, 0, c.roll); this.car.update(c, dt, false); return; }
    if (bike) { this.spin -= c.speed * dt / .345; for (const w of this.wheels) w.rotation.x = this.spin; this.bars.rotation.y = c.steerAngle * .9;
      this.legs.forEach(([th, sh, ft], i) => { const s = i ? 1 : -1, a = c.crank + i * Math.PI, hip = new THREE.Vector3(s * .1, .95, .22), foot = new THREE.Vector3(s * .11, .31 + Math.cos(a) * .165, .08 + Math.sin(a) * -.165), d = hip.distanceTo(foot), L = .44, k = Math.sqrt(Math.max(0, L * L - d * d / 4)), mid = hip.clone().add(foot).multiplyScalar(.5), dir = foot.clone().sub(hip).normalize(), out = new THREE.Vector3(0, dir.z, -dir.y).normalize(); if (out.z > 0) out.negate(); const knee = mid.addScaledVector(out, k); for (const [m, p, q] of [[th, hip, knee], [sh, knee, foot]] as [THREE.Object3D, THREE.Vector3, THREE.Vector3][]) { m.position.copy(p).add(q).multiplyScalar(.5); m.scale.y = p.distanceTo(q); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()); } ft.position.copy(foot).add(new THREE.Vector3(0, -.03, -.05)); });
    } else { this.stride += Math.abs(c.speed) * dt * 3.1; const amp = Math.min(.62, Math.abs(c.speed) * .27), q = Math.sin(this.stride) * amp, cs = Math.cos(this.stride) * amp; this.walker.position.y = Math.abs(Math.cos(this.stride)) * amp * .035; [[0, q, cs], [2, -q, -cs]].forEach(([i, a, k]) => { this.limbs[i].rotation.x = a; this.bends[i].rotation.x = -Math.max(0, k) * 1.25 - .02; this.limbs[i + 1].rotation.x = -a * .8; this.limbs[i + 1].rotation.z = (i ? 1 : -1) * -.07; this.bends[i + 1].rotation.x = .16 + Math.abs(a) * .5; }); }
  }
  /** First person keeps the handlebars and front wheel but hides the rider; the car swaps its windows for a cabin. */
  firstPerson(on: boolean, c: Controller) { if (on) { if (c.mode === 'car') this.car.update(c, 0, true); this.rider.visible = false; this.walker.visible = false; } }
}
