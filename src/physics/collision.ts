/**
 * Car-vs-car collisions. One sphere per car, six pairs per step with a field
 * of four — there is nothing here that needs a general solver.
 *
 * The headline move from the brief, "drift into someone on a ramp and shove
 * them off the side", needs NO special case. The sideways shove pushes the
 * victim past the edge of the ramp surface; on the next step its ground probe
 * no longer finds the ramp but the ground far below, so it goes airborne with
 * the collision spin already running and tumbles off. It is an emergent
 * property of the model rather than a feature.
 */
import { T } from '../config/tuning';
import { emit } from '../core/events';
import { hitStop } from '../core/time';
import type { VehicleState } from './types';

export interface CrashInfo {
  impulse: number;
  x: number;
  y: number;
  z: number;
}

/** Resolves every pair once. Returns the largest impulse seen, for the camera. */
export function resolveCollisions(cars: VehicleState[]): number {
  let strongest = 0;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i]!;
      const b = cars[j]!;
      if (a.ko || b.ko) continue;
      const impulse = resolvePair(a, b);
      if (impulse > strongest) strongest = impulse;
    }
  }
  return strongest;
}

function resolvePair(a: VehicleState, b: VehicleState): number {
  const dx = a.pos.x - b.pos.x;
  // Vertical separation counts for less: a car passing overhead on a ramp
  // should not be shoved by the one underneath it, but near-misses should
  // still connect rather than sliding through each other.
  const dy = (a.pos.y - b.pos.y) * 0.5;
  const dz = a.pos.z - b.pos.z;

  const dist = Math.hypot(dx, dy, dz);
  const overlap = a.radius + b.radius - dist;
  if (overlap <= 0 || dist < 1e-4) return 0;

  const nx = dx / dist;
  const ny = dy / dist;
  const nz = dz / dist;

  const ma = a.mass;
  const mb = b.mass;
  const wa = mb / (ma + mb);
  const wb = ma / (ma + mb);

  a.pos.x += nx * overlap * wa;
  a.pos.z += nz * overlap * wa;
  b.pos.x -= nx * overlap * wb;
  b.pos.z -= nz * overlap * wb;

  const rvx = a.vel.x - b.vel.x;
  const rvy = a.vel.y - b.vel.y;
  const rvz = a.vel.z - b.vel.z;
  const vn = rvx * nx + rvy * ny + rvz * nz;
  if (vn >= 0) return 0; // separating already

  let j = (-(1 + T.crash.restitution) * vn) / (1 / ma + 1 / mb);
  // Mega mode is "huge crash force": it hands out four times the punch and
  // takes a quarter of it.
  if (a.mega) j *= T.mega.crashMul;
  if (b.mega) j /= T.mega.crashMul;

  a.vel.x += (nx * j) / ma;
  a.vel.y += (ny * j) / ma;
  a.vel.z += (nz * j) / ma;
  b.vel.x -= (nx * j) / mb;
  b.vel.y -= (ny * j) / mb;
  b.vel.z -= (nz * j) / mb;

  // The brief's headline move: drifting into someone shoves them SIDEWAYS.
  applyShove(a, b, nx, nz);
  applyShove(b, a, -nx, -nz);

  applyDamage(b, j * (a.mega ? 1.6 : 1));
  applyDamage(a, j * T.crash.aggressorDamageMul);

  if (j > T.crash.minDamageImpulse) {
    hitStop(T.crash.hitStop * Math.min(2, j / T.crash.minDamageImpulse));
    emit('crash', {
      impulse: j,
      x: (a.pos.x + b.pos.x) * 0.5,
      y: (a.pos.y + b.pos.y) * 0.5,
      z: (a.pos.z + b.pos.z) * 0.5,
      aggressor: a.isPlayer || b.isPlayer,
    });
  }

  return j;
}

/** `nx/nz` points from the aggressor toward... itself, so we invert for the push. */
function applyShove(
  aggressor: VehicleState,
  victim: VehicleState,
  nx: number,
  nz: number,
): void {
  if (!aggressor.drifting) return;

  const rx = Math.cos(aggressor.yaw);
  const rz = -Math.sin(aggressor.yaw);
  // Which way is the victim, relative to the aggressor's right axis?
  const side = Math.sign(rx * -nx + rz * -nz) || 1;
  const strength = T.crash.shoveForce * (0.35 + 0.65 * aggressor.driftCharge);

  victim.vel.x += rx * side * strength;
  victim.vel.z += rz * side * strength;
  victim.yaw += T.crash.spin * side * 0.08;
}

export function applyDamage(v: VehicleState, impulse: number): void {
  if (v.invuln > 0 || v.ko) return;
  if (impulse <= T.crash.minDamageImpulse) return;
  v.health -= (impulse - T.crash.minDamageImpulse) * T.crash.damagePerImpulse;
}
