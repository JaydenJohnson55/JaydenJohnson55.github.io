/** Hand-modelled buildings. Same contract as Landmarks. */
import * as THREE from 'three';
import type { CollisionWorld } from '../world/collide';
import type { TileRaw } from '../world/format';
import type { Streamer } from '../world/streamer';
export class Heroes { group = new THREE.Group(); constructor(public world: CollisionWorld, public stream: Streamer) {} tile(_raw: TileRaw) {} update(_dt: number, _t: number, _focus: THREE.Vector3, _night: number) {} }
