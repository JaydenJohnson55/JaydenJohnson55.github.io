/** Landmark models. tile() fires when a tile mounts; update() animates; group is in world metres.
 *  Each model is built when its home tile loads, because ground height is only known then, and disposed when that tile leaves. */
import * as THREE from 'three';
import type { CollisionWorld } from '../world/collide';
import type { TileRaw } from '../world/format';
import type { Streamer } from '../world/streamer';
import { bulbs, glow, lit, signs, type Kit } from './kit';
import * as P from './pier';
import * as T from './town';
import { LIFEGUARD } from './placements';

export interface LandmarkInfo { name: string; x: number; z: number; basis: string; note?: string }
const OSM = 'position: OSM/Overture; form: approximate', EST = 'position: approximate; form: approximate';
type Make = (y: (x: number, z: number) => number, deck: number) => P.Model;
interface Def extends LandmarkInfo { make: Make }

/** Rides the coaster supports must stay clear of: x, z, radius. */
const RIDES = [[-298.5, 912.5, 4], [-298.5, 904, 4], [-298.5, 921, 4], [-281, 899, 6.5], [-318, 915, 7], [-250.5, 882.5, 4], [-311, 905, 2.6], [-262, 884, 2.6], [-242, 868, 2.6], [-316, 930, 2.6]];
const DEFS: Def[] = [
  { name: 'Santa Monica Pier entrance arch', x: -43.45, z: 579.75, basis: OSM, note: 'Lettering is redrawn. Posts are set to clear the ramp road and footpath.', make: y => P.arch(y) },
  { name: 'Pacific Wheel', x: -298.5, z: 912.5, basis: OSM, note: '26 m to the top rim, 20 gondolas. Light patterns are invented.', make: (_, d) => P.wheel(d) },
  { name: 'West Coaster', x: -285, z: 885, basis: 'position: OSM/Overture station and park bounds; form: approximate', note: 'About 17 m high. Track layout is a plausible circuit, not a survey.', make: (_, d) => P.coaster(d, RIDES) },
  { name: 'Sea Dragon', x: -281, z: 899, basis: OSM, make: (_, d) => P.ship(d) },
  { name: "Inkie's Scrambler", x: -318, z: 915, basis: OSM, make: (_, d) => P.scrambler(d) },
  { name: 'Pacific Park drop tower', x: -250.5, z: 882.5, basis: 'position: tall lidar return, not confirmed; form: approximate', make: (_, d) => P.drop(d) },
  { name: 'Pacific Park booths', x: -270, z: 868, basis: EST, note: 'Four generic booths.', make: (_, d) => P.booths(d) },
  { name: 'Looff Hippodrome', x: -139, z: 708.7, basis: OSM, note: 'Turrets and trim added to the mapped footprint.', make: (_, d) => P.hippodrome(d) },
  { name: 'Route 66 End of the Trail sign', x: -235, z: 766, basis: OSM, make: (_, d) => P.route66(d) },
  { name: 'Stegosaurus topiary fountain', x: -16, z: 209, basis: OSM, make: y => T.stegosaurus(y(-16, 209)) },
  { name: 'Triceratops topiary fountain', x: 1, z: 227, basis: OSM, make: y => T.triceratops(y(1, 227)) },
  { name: 'Santa Monica statue', x: -612, z: -27, basis: OSM, make: y => T.statue(y(-612, -27)) },
  { name: 'Palisades Park pergola', x: -528, z: 79.6, basis: EST, make: y => T.pergola(y) },
  { name: 'Camera Obscura', x: -219, z: 408, basis: 'position: inferred from the building footprint at 1450 Ocean Avenue; form: approximate', make: y => T.obscura(y(-206, 400)) },
  { name: 'Tongva Park overlook, north', x: 48, z: 578, basis: EST, make: y => T.overlook(48, 578, y, 1) },
  { name: 'Tongva Park overlook, south', x: 84, z: 624, basis: EST, make: y => T.overlook(84, 624, y, .85) },
  { name: 'Santa Monica City Hall entrance tower', x: 280.5, z: 531.1, basis: 'position: OSM/Overture footprint; form: approximate', make: y => T.cityHall(y(277.5, 534)) },
  { name: 'Chain Reaction', x: 420, z: 752, basis: OSM, make: y => T.chainReaction(y(420, 752)) },
  { name: 'Clock Tower Building crown', x: -182.8, z: 107.2, basis: 'position: OSM/Overture footprint, lidar roof height; form: approximate', make: () => T.clockTower(66.7) },
  { name: 'Santa Monica College sign', x: 2354.2, z: 115.2, basis: EST, make: y => T.collegeSign(y(2354.2, 115.2)) },
  { name: 'Barker Hangar roof', x: 4167.4, z: 252.3, basis: 'position: OSM/Overture footprint, lidar height; form: approximate', make: () => T.hangar() },
  { name: 'Mar Vista neighborhood sign', x: 5862, z: 1342.5, basis: EST, make: y => T.marVista(y(5862, 1342.5)) },
  { name: 'Los Angeles Memorial Coliseum', x: 19071, z: 531, basis: 'bowl, field and rim: USGS lidar; outer wall, arches and colours: approximate', make: () => T.coliseum() },
  { name: 'Fox Village Theater tower', x: 4452, z: -5060, basis: 'position and height: USGS lidar; form and lettering: approximate', make: y => T.villageTower(y(4472, -5055)) },
  { name: 'Fox Village Theater', x: 4467, z: -5051, basis: 'position: building corner; form: approximate', make: y => T.canopy(4467, -5051, .8, .6, 'VILLAGE', y(4474, -5046)) },
  { name: 'Bruin Theater', x: 4487, z: -5059, basis: 'position: building corner; form: approximate', make: y => T.canopy(4487, -5059, -.7, .7, 'BRUIN', y(4479, -5052)) },
  { name: 'Inverted Fountain', x: 5067, z: -5870, basis: OSM, make: y => T.inverted(y(5067, -5870)) },
  { name: 'Bruin Bear', x: 4678, z: -5972, basis: 'position: OSM; figure: a plain bear of this project, not the sculpture', make: y => T.bear(y(4678, -5972)) },
  { name: 'Tommy Trojan', x: 19334, z: -189, basis: 'position: OSM; figure: a plain soldier of this project, not the sculpture', make: y => T.trojan(y(19334, -189)) },
  { name: 'Rose Garden', x: 19266, z: 190, basis: 'position: OSM garden outline; beds and colours: invented', make: y => T.roses(y) },
  { name: 'Aero Theatre marquee', x: -34.17, z: -1709.04, basis: 'position: business listing on the surveyed wall; form: approximate', make: y => T.aero(y(-37, -1712)) },
  ...LIFEGUARD.map(([x, z], i): Def => ({ name: x === 694 ? 'Lifeguard Tower 26' : `Lifeguard tower (unmapped, ${i + 1})`, x, z, basis: x === 694 ? OSM : 'position: approximate, spaced about 270 m; form: approximate', make: y => T.lifeguard(x, z, y(x, z)) })),
];
export const LANDMARK_INFO: LandmarkInfo[] = [
  ...DEFS.map(({ make: _, ...i }) => i),
  { name: 'Third Street Promenade furniture', x: -216, z: -3, basis: 'position: approximate, checked clear of mapped paths; form: approximate', note: 'Kiosks, benches, planters, bollards and tree lights.' },
  { name: 'Palisades Park bluff rail', x: -900, z: -320, basis: 'position: derived from lidar slope at the bluff edge; form: approximate' },
];
/** Generic massing these models replace. A point selects the building that contains it. */
export const SUPPRESS_AT: [number, number][] = [[-282, 912], [-298.5, 912], [-281.5, 899]];
/** Only the raised upper block here should go; the lower block stays. */
export const SUPPRESS_UPPER_AT: [number, number][] = [[4166, 249]];
/** The pier deck has no trees. Lidar returns from rides and lamps were read as trees there. Polygon in world x, z. */
export const SUPPRESS_TREES: [number, number][] = [[-100, 625], [-60, 680], [-130, 785], [-205, 860], [-310, 955], [-460, 985], [-460, 940], [-190, 690]];

interface Live { tile: string; g: THREE.Group; kit: Kit; tick?: P.Model['tick']; x: number; z: number; night: THREE.Object3D[] }
const home = (x: number, z: number) => `${Math.floor(x / 256)}_${Math.floor(z / 256)}`;

export class Landmarks {
  group = new THREE.Group(); private live: Live[] = [];
  constructor(public world: CollisionWorld, public stream: Streamer) { this.group.userData.landmarks = this.live; }

  tile(raw: TileRaw) {
    const id = `${raw.tx}_${raw.tz}`; for (const l of this.live) this.collide(l, id);
    const y = (x: number, z: number) => this.world.terrain(x, z) === null ? this.world.terrain(raw.tx * 256 + 128, raw.tz * 256 + 128)! : this.world.surface(x, z, 1e3, 0)!.y;
    const deck = (x: number, z: number) => this.world.surface(x, z, 20, 0)?.y ?? 7.5;
    for (const d of DEFS) if (home(d.x, d.z) === id) this.mount(id, d.make(y, deck(d.x, d.z)));
    for (const m of [T.promenade(raw.tx, raw.tz, y), T.bluff(raw.tx, raw.tz, y)]) if (m) this.mount(id, m);
  }
  private mount(tile: string, m: P.Model) {
    const g = m.kit.finish(), night: THREE.Object3D[] = []; g.traverse(o => { if (o.userData.night) night.push(o); }); this.group.add(g); g.updateMatrixWorld(true);
    const l: Live = { tile, g, kit: m.kit, tick: m.tick, x: m.kit.x, z: m.kit.z, night }; this.live.push(l); for (const id of this.world.tiles.keys()) this.collide(l, id);
  }
  /** Posts belong to the tile they stand in, which can load after the model's home tile. */
  private collide(l: Live, id: string) { for (const [x, z, r, y0, y1] of l.kit.solids) if (home(x, z) === id) this.world.solid(id, x, z, r, y0, y1); }
  private drop(l: Live) {
    this.group.remove(l.g); l.g.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (o instanceof THREE.InstancedMesh) o.dispose(); const mt = m.material as THREE.Material | undefined; if (mt && mt !== lit && mt !== glow && (mt as unknown) !== bulbs) { (mt as THREE.MeshLambertMaterial).map?.dispose(); signs.delete(mt as THREE.MeshLambertMaterial); mt.dispose(); } });
  }
  update(dt: number, t: number, focus: THREE.Vector3, night: number) {
    for (let i = this.live.length - 1; i >= 0; i--) if (!this.stream.live.has(this.live[i].tile)) { this.drop(this.live[i]); this.live.splice(i, 1); }
    for (const m of signs) m.emissiveIntensity = night * .85; glow.color.setScalar(.2 + night);
    for (const l of this.live) { for (const o of l.night) o.visible = night > .25; if (l.tick && Math.hypot(l.x - focus.x, l.z - focus.z) < 1500) l.tick(Math.min(dt, .1), t, night); }
  }
}
