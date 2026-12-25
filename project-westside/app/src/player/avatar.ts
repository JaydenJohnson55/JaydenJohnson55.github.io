/** Procedural bicycle and rider/walker used in third person, plus the first-person cockpit. */
import * as THREE from 'three';
import type { Controller } from './controller';
import { CarModel } from './car';

const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c });
function rod(a: number[], b: number[], r: number, m: THREE.Material) { const A = new THREE.Vector3(...a as [number, number, number]), B = new THREE.Vector3(...b as [number, number, number]), g = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 7), m); g.position.copy(A).add(B).multiplyScalar(.5); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); g.castShadow = true; return g; }

export class Avatar {
  root = new THREE.Group(); private car = new CarModel(); private tilt = new THREE.Group(); private bike = new THREE.Group(); private bars = new THREE.Group(); private wheels: THREE.Group[] = []; private rider = new THREE.Group(); private legs: THREE.Object3D[][] = []; private walker = new THREE.Group(); private limbs: THREE.Object3D[] = []; private spin = 0; private stride = 0;
  constructor() {
    const frame = mat(0x24567f), dark = mat(0x1c1f22), steel = mat(0x9aa2a6), skin = mat(0xa9765a), shirt = mat(0xdedad0), short = mat(0x37424d), shoe = mat(0x2a2a2a), helmet = mat(0xd9683c), T = this.tilt; this.root.add(T, this.car.root); this.car.root.rotation.order = 'YXZ'; T.add(this.bike, this.rider, this.walker);
    for (const z of [-.52, .52]) { const w = new THREE.Group(); w.position.set(0, .34, z); const t = new THREE.Mesh(new THREE.TorusGeometry(.325, .02, 6, 26), dark); t.rotation.y = Math.PI / 2; t.castShadow = true; w.add(t); for (let i = 0; i < 7; i++) { const s = rod([0, -.31, 0], [0, .31, 0], .0028, steel); s.rotation.x = i * Math.PI / 7; w.add(s); } this.wheels.push(w); }
    this.bike.add(this.wheels[1]); const bb = [0, .29, .1], seat = [0, .86, .26], head = [0, .84, -.36], rear = [0, .34, .52];
    for (const [a, b, r] of [[bb, seat, .017], [bb, [0, .7, -.4], .02], [[0, .78, .24], head, .017], [rear, bb, .01], [rear, [0, .74, .23], .009]] as any) this.bike.add(rod(a, b, r, frame));
    const sd = new THREE.Mesh(new THREE.BoxGeometry(.14, .05, .26), dark); sd.position.set(0, .93, .27); this.bike.add(sd, rod(seat, [0, .92, .27], .013, steel));
    this.bars.position.set(0, 0, -.38); this.bars.add(rod([0, .34, -.14], [0, .72, -.02], .013, frame), rod([0, .72, -.02], [0, 1, .03], .014, dark), rod([-.3, 1.0, .07], [.3, 1.0, .07], .012, steel), rod([-.31, 1.0, .07], [-.2, 1.0, .07], .018, dark), rod([.2, 1.0, .07], [.31, 1.0, .07], .018, dark)); this.wheels[0].position.set(0, .34, -.14); this.bars.add(this.wheels[0]); this.bike.add(this.bars);
    const R = this.rider; R.add(rod([0, .98, .24], [0, 1.42, -.03], .13, shirt)); const hd = new THREE.Mesh(new THREE.SphereGeometry(.105, 12, 10), skin); hd.position.set(0, 1.62, -.12); const hm = new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 8, 0, 6.3, 0, 1.7), helmet); hm.position.set(0, 1.64, -.11); hm.scale.z = 1.2; R.add(hd, hm);
    for (const s of [-1, 1]) { R.add(rod([s * .16, 1.4, -.02], [s * .24, 1.18, -.14], .04, shirt), rod([s * .24, 1.18, -.14], [s * .25, 1.03, -.3], .032, skin)); const th = new THREE.Mesh(new THREE.CylinderGeometry(.075, .055, 1, 7), short), sh = new THREE.Mesh(new THREE.CylinderGeometry(.05, .035, 1, 7), skin), ft = new THREE.Mesh(new THREE.BoxGeometry(.08, .06, .24), shoe); R.add(th, sh, ft); this.legs.push([th, sh, ft]); }
    const W = this.walker; const tor = rod([0, .92, 0], [0, 1.45, 0], .15, shirt), h2 = hd.clone(); h2.position.set(0, 1.65, 0); W.add(tor, h2);
    for (const s of [-1, 1]) for (const arm of [false, true]) { const g = new THREE.Group(); g.position.set(s * (arm ? .2 : .09), arm ? 1.42 : .92, 0); g.add(rod([0, 0, 0], [0, arm ? -.58 : -.88, 0], arm ? .042 : .07, arm ? skin : short)); W.add(g); this.limbs.push(g); }
  }
  update(c: Controller, dt: number, visible: boolean) {
    this.root.visible = visible; const bike = c.mode === 'bike', car = c.mode === 'car'; this.bike.visible = this.rider.visible = bike; this.walker.visible = c.mode === 'walk'; this.car.root.visible = car;
    this.root.position.set(c.x, c.y, c.z); this.root.rotation.set(0, c.yaw, 0); this.tilt.rotation.set(bike ? c.pitch : 0, 0, bike ? c.lean : 0, 'XYZ');
    if (car) { this.car.root.rotation.set(c.pitch, 0, c.roll); this.car.update(c, dt, false); return; }
    if (bike) { this.spin -= c.speed * dt / .345; for (const w of this.wheels) w.rotation.x = this.spin; this.bars.rotation.y = c.steerAngle * .9;
      this.legs.forEach(([th, sh, ft], i) => { const s = i ? 1 : -1, a = c.crank + i * Math.PI, hip = new THREE.Vector3(s * .1, .95, .22), foot = new THREE.Vector3(s * .11, .31 + Math.cos(a) * .165, .08 + Math.sin(a) * -.165), d = hip.distanceTo(foot), L = .44, k = Math.sqrt(Math.max(0, L * L - d * d / 4)), mid = hip.clone().add(foot).multiplyScalar(.5), dir = foot.clone().sub(hip).normalize(), out = new THREE.Vector3(0, dir.z, -dir.y).normalize(); if (out.z > 0) out.negate(); const knee = mid.addScaledVector(out, k); for (const [m, p, q] of [[th, hip, knee], [sh, knee, foot]] as [THREE.Object3D, THREE.Vector3, THREE.Vector3][]) { m.position.copy(p).add(q).multiplyScalar(.5); m.scale.y = p.distanceTo(q); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()); } ft.position.copy(foot).add(new THREE.Vector3(0, -.03, -.05)); });
    } else { this.stride += Math.abs(c.speed) * dt * 3.1; const q = Math.sin(this.stride) * Math.min(.6, Math.abs(c.speed) * .25); this.limbs[0].rotation.x = q; this.limbs[1].rotation.x = -q; this.limbs[2].rotation.x = -q; this.limbs[3].rotation.x = q; }
  }
  /** First person keeps the handlebars and front wheel but hides the rider; the car swaps its windows for a cabin. */
  firstPerson(on: boolean, c: Controller) { if (on) { if (c.mode === 'car') this.car.update(c, 0, true); this.rider.visible = false; this.walker.visible = false; } }
}
