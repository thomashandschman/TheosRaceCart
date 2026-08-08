/**
 * Element attacks.
 *
 * One projectile system, four data-driven flavours. A getting-hit car is
 * SLOWED, never stopped — the brief is explicit that attacks brake an opponent,
 * and for a seven-year-old being brought to a standstill is just miserable.
 *
 * One InstancedMesh per element keeps the whole thing at four draw calls no
 * matter how many shots are in the air.
 */
import {
  IcosahedronGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  type BufferGeometry,
} from 'three';
import { T } from '../config/tuning';
import { emit } from '../core/events';
import type { VehicleState } from '../physics/types';
import { ELEMENTS, ELEMENT_ORDER, type ElementId } from '../vehicles/VehicleDef';
import type { ParticleSystem } from '../render/Particles';

const MAX_PER_ELEMENT = 8;

interface ElementBehaviour {
  /** Multiplier on the base projectile speed. */
  speed: number;
  /** Upward launch component, for lobbed shots. */
  arc: number;
  /** Gravity applied in flight. */
  gravity: number;
  /** How strongly it steers toward its target. */
  homing: number;
  radius: number;
  /** Extra sideways shove on hit — the water jet's signature. */
  sideways: number;
  slowMul: number;
}

const BEHAVIOUR: Record<ElementId, ElementBehaviour> = {
  // Fast and flat: hard to dodge, easy to miss with.
  lightning: { speed: 1.35, arc: 0, gravity: 0, homing: 1.4, radius: 1.2, sideways: 0, slowMul: 0.9 },
  // Arcs slightly and hits hard.
  fire: { speed: 1.0, arc: 3.5, gravity: 9, homing: 1.0, radius: 1.5, sideways: 0, slowMul: 1.0 },
  // Lobbed and fat: easiest to land, longest slow.
  slime: { speed: 0.78, arc: 8.5, gravity: 16, homing: 0.5, radius: 2.0, sideways: 0, slowMul: 1.35 },
  // Shoves the victim off the racing line as well as slowing them.
  water: { speed: 1.1, arc: 1.5, gravity: 5, homing: 0.9, radius: 1.6, sideways: 11, slowMul: 0.85 },
};

interface Projectile {
  active: boolean;
  element: ElementId;
  ownerSlot: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  targetSlot: number;
}

export interface ProjectileSystem {
  object: Object3D;
  /** Returns false if the car had no ammo or was still on cooldown. */
  fire(car: VehicleState, element: ElementId, field: VehicleState[]): boolean;
  update(dt: number, field: VehicleState[]): void;
  clear(): void;
  dispose(): void;
}

export function createProjectiles(particles: ParticleSystem): ProjectileSystem {
  const root = new Object3D();
  const pool: Projectile[] = [];
  const meshes = new Map<ElementId, InstancedMesh>();
  const geometries: BufferGeometry[] = [];
  const materials: MeshBasicMaterial[] = [];

  for (const id of ELEMENT_ORDER) {
    const element = ELEMENTS[id];
    // Slime gets a lumpy shape; the others are round. Cheap silhouette variety.
    const geo =
      id === 'slime' ? new IcosahedronGeometry(1, 0) : new SphereGeometry(1, 7, 5);
    const mat = new MeshBasicMaterial({ color: element.fx });
    const mesh = new InstancedMesh(geo, mat, MAX_PER_ELEMENT);
    mesh.count = 0;
    mesh.frustumCulled = false;
    root.add(mesh);
    meshes.set(id, mesh);
    geometries.push(geo);
    materials.push(mat);

    for (let i = 0; i < MAX_PER_ELEMENT; i++) {
      pool.push({
        active: false,
        element: id,
        ownerSlot: -1,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        targetSlot: -1,
      });
    }
  }

  const dummy = new Object3D();
  let time = 0;

  const pickTarget = (car: VehicleState, field: VehicleState[]): number => {
    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    let best = -1;
    let bestScore = 0.55; // must be roughly ahead of us

    for (const other of field) {
      if (other.slot === car.slot || other.ko) continue;
      const dx = other.pos.x - car.pos.x;
      const dz = other.pos.z - car.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 110 || dist < 0.001) continue;
      const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
      if (dot > bestScore) {
        bestScore = dot;
        best = other.slot;
      }
    }
    return best;
  };

  return {
    object: root,

    fire(car, element, field) {
      if (car.ammo <= 0 || car.attackCooldown > 0 || car.ko) return false;

      const slot = pool.find((p) => !p.active && p.element === element);
      if (!slot) return false;

      const b = BEHAVIOUR[element];
      const fwdX = -Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      const speed = T.attack.projectileSpeed * b.speed;

      slot.active = true;
      slot.ownerSlot = car.slot;
      slot.x = car.pos.x + fwdX * 2.4;
      slot.y = car.pos.y + 0.9;
      slot.z = car.pos.z + fwdZ * 2.4;
      // Inherit the shooter's velocity so a shot from a fast car is fast.
      slot.vx = car.vel.x + fwdX * speed;
      slot.vy = b.arc;
      slot.vz = car.vel.z + fwdZ * speed;
      slot.life = T.attack.projectileLife;
      slot.targetSlot = pickTarget(car, field);

      car.ammo--;
      car.attackCooldown = T.attack.cooldown;
      emit('fire', { element });
      return true;
    },

    update(dt, field) {
      time += dt;
      const counts = new Map<ElementId, number>();
      for (const id of ELEMENT_ORDER) counts.set(id, 0);

      for (const p of pool) {
        if (!p.active) continue;
        const b = BEHAVIOUR[p.element];

        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }

        // Gentle homing: enough that a seven-year-old lands shots, not enough
        // that it feels automatic.
        const target = field[p.targetSlot];
        if (target && !target.ko && b.homing > 0) {
          const dx = target.pos.x - p.x;
          const dy = target.pos.y + 0.6 - p.y;
          const dz = target.pos.z - p.z;
          const dist = Math.hypot(dx, dy, dz) || 1;
          const k = T.attack.homing * b.homing * dt;
          p.vx += (dx / dist) * k * 30;
          p.vy += (dy / dist) * k * 12;
          p.vz += (dz / dist) * k * 30;
        }

        p.vy -= b.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        const element = ELEMENTS[p.element];
        particles.spawn(p.x, p.y, p.z, 0, 0.6, 0, element.fx, 0.5, 0.28);

        // --- hit test ---
        for (const car of field) {
          if (car.slot === p.ownerSlot || car.ko || car.invuln > 0) continue;
          const dx = car.pos.x - p.x;
          const dy = car.pos.y - p.y;
          const dz = car.pos.z - p.z;
          const reach = b.radius + car.radius;
          if (dx * dx + dy * dy + dz * dz > reach * reach) continue;

          car.slowTimer = T.attack.slowDuration * b.slowMul;
          car.slowFactor = T.attack.slowFactor;
          car.health -= T.attack.damage;

          if (b.sideways > 0) {
            // Push perpendicular to the victim's heading, so a water hit costs
            // you the racing line as well as speed.
            const rx = Math.cos(car.yaw);
            const rz = -Math.sin(car.yaw);
            const side = Math.sign(rx * dx + rz * dz) || 1;
            car.vel.x += rx * side * b.sideways;
            car.vel.z += rz * side * b.sideways;
          }

          const owner = field[p.ownerSlot];
          if (owner) owner.megaCharge = Math.min(1, owner.megaCharge + T.attack.megaChargePerHit);

          particles.burst(p.x, p.y, p.z, element.fx, 16, 9, 0.7);
          emit('hit', { targetId: car.id, element: p.element });
          p.active = false;
          break;
        }

        if (!p.active) continue;

        const index = counts.get(p.element) ?? 0;
        const mesh = meshes.get(p.element);
        if (mesh && index < MAX_PER_ELEMENT) {
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(time * 3, time * 4, 0);
          dummy.scale.setScalar(b.radius);
          dummy.updateMatrix();
          mesh.setMatrixAt(index, dummy.matrix);
          counts.set(p.element, index + 1);
        }
      }

      dummy.scale.setScalar(1);
      for (const [id, mesh] of meshes) {
        mesh.count = counts.get(id) ?? 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    },

    clear() {
      for (const p of pool) p.active = false;
      for (const mesh of meshes.values()) mesh.count = 0;
    },

    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      root.clear();
    },
  };
}
