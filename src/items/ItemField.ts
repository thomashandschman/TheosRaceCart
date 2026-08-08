/**
 * Item boxes and mega stars.
 *
 * Placements come straight from the track data in `(s, u)` space, so moving the
 * centreline moves every pickup with it.
 *
 * Mega stars are rendered in the PLAYER's element colour, as the brief asks —
 * the star takes on the colour of the chosen car.
 */
import {
  BoxGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  type Group,
} from 'three';
import { T } from '../config/tuning';
import { emit } from '../core/events';
import type { VehicleState } from '../physics/types';
import type { TrackRuntime } from '../track/TrackRuntime';

export type PickupKind = 'box' | 'megaStar';

interface ItemInstance {
  kind: PickupKind;
  x: number;
  y: number;
  z: number;
  respawn: number;
  /** Seconds until it comes back; 0 means it is available. */
  timer: number;
}

export interface ItemFieldHandle {
  object: Object3D;
  /** Checks every car against every item and applies the pickups. */
  update(dt: number, cars: VehicleState[]): void;
  dispose(): void;
}

export function createItemField(track: TrackRuntime, megaColor: number): ItemFieldHandle {
  const root = new Object3D();
  const items: ItemInstance[] = [];

  for (const placement of track.def.items ?? []) {
    const p = track.worldAt(placement.s, placement.u);
    items.push({
      kind: placement.kind,
      x: p.x,
      y: p.y + 1.2,
      z: p.z,
      respawn: placement.respawn ?? T.items.respawn,
      timer: 0,
    });
  }

  const boxes = items.filter((i) => i.kind === 'box');
  const stars = items.filter((i) => i.kind === 'megaStar');

  const boxGeo = new BoxGeometry(1.6, 1.6, 1.6);
  const boxMat = new MeshLambertMaterial({ color: 0xf2c53d, emissive: 0x553d00 });
  const boxMesh = new InstancedMesh(boxGeo, boxMat, Math.max(1, boxes.length));
  boxMesh.frustumCulled = false;
  root.add(boxMesh);

  const starGeo = new IcosahedronGeometry(1.25, 0);
  // Unlit and bright: a mega star has to shout across the whole track.
  const starMat = new MeshBasicMaterial({ color: megaColor });
  const starMesh = new InstancedMesh(starGeo, starMat, Math.max(1, stars.length));
  starMesh.frustumCulled = false;
  root.add(starMesh);

  const dummy = new Object3D();
  let time = 0;

  const refresh = (mesh: InstancedMesh, list: ItemInstance[], spin: number, bob: number) => {
    for (let i = 0; i < list.length; i++) {
      const item = list[i]!;
      if (item.timer > 0) {
        // Shrink to nothing rather than toggling visibility: one draw call, and
        // the pop when it returns is free feedback.
        dummy.scale.setScalar(0.001);
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, 0, 0);
      } else {
        dummy.position.set(item.x, item.y + Math.sin(time * bob + i) * 0.25, item.z);
        dummy.rotation.set(time * spin * 0.6, time * spin, 0);
        dummy.scale.setScalar(1);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    object: root,

    update(dt, cars) {
      time += dt;
      const radius = T.items.pickupRadius;

      for (const item of items) {
        if (item.timer > 0) {
          item.timer -= dt;
          continue;
        }

        for (const car of cars) {
          if (car.ko) continue;
          const dx = car.pos.x - item.x;
          const dy = car.pos.y - item.y;
          const dz = car.pos.z - item.z;
          if (dx * dx + dy * dy + dz * dz > radius * radius) continue;

          if (item.kind === 'megaStar') {
            car.megaCharge = 1;
          } else {
            car.ammo = Math.min(T.attack.maxAmmo, car.ammo + T.items.ammoPerBox);
            // A box occasionally also hands out a mega charge, so mega mode
            // still shows up for someone who never finds a star.
            if (car.megaCharge < 1 && Math.abs(Math.sin(time * 37 + car.slot)) < T.items.megaStarChance) {
              car.megaCharge = 1;
            }
          }

          item.timer = item.respawn;
          if (car.isPlayer) emit('pickup', { kind: item.kind });
          break;
        }
      }

      refresh(boxMesh, boxes, 1.4, 2.2);
      refresh(starMesh, stars, 2.6, 3.0);
    },

    dispose() {
      boxGeo.dispose();
      boxMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      root.clear();
    },
  };
}

/** Repair star: spawned where a car was destroyed, and it rebuilds the car. */
export function createRepairStar(color: number): { mesh: Mesh; dispose(): void } {
  const geo = new IcosahedronGeometry(1.4, 0);
  const mat = new MeshBasicMaterial({ color });
  const mesh = new Mesh(geo, mat);
  return {
    mesh,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export type { Group };
