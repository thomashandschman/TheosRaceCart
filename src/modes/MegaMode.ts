/**
 * Mega mode.
 *
 * "Jetzt bin ich MEGA!" is the design target, so this deliberately changes
 * several things at once: speed, acceleration, crash force, flight, the car's
 * materials, the camera FOV and a constant stream of aura particles.
 *
 * Flight is three lines here because the physics is kinematic — which is a
 * large part of why there is no rigid-body engine in this project.
 */
import { T } from '../config/tuning';
import { emit } from '../core/events';
import type { VehicleState } from '../physics/types';
import type { ParticleSystem } from '../render/Particles';
import { ELEMENTS, type ElementId } from '../vehicles/VehicleDef';

export function canActivateMega(car: VehicleState): boolean {
  return car.megaCharge >= 1 && !car.mega && !car.ko;
}

export function activateMega(car: VehicleState, element: ElementId): boolean {
  if (!canActivateMega(car)) return false;

  car.mega = true;
  car.megaTimer = T.mega.duration;
  car.megaCharge = 0;
  car.flying = false;
  // Mega cars shrug off attacks; being slowed while mega would undo the point.
  car.slowTimer = 0;
  car.invuln = Math.max(car.invuln, T.mega.transformTime);

  emit('megaStart', { element });
  return true;
}

/** Advances the timer and emits the aura. Call once per fixed step. */
export function updateMega(
  car: VehicleState,
  element: ElementId,
  particles: ParticleSystem,
  dt: number,
): void {
  if (!car.mega) {
    car.flying = false;
    return;
  }

  car.megaTimer -= dt;

  if (car.megaTimer <= 0) {
    car.mega = false;
    car.flying = false;
    car.megaTimer = 0;
    emit('megaEnd', {});
    return;
  }

  // Flight is available for the whole mega window, which is what turns skill
  // into shortcuts: fly over an obstacle, clear a chasm, skip a bad line.
  car.flying = T.mega.flyEnabled;

  const fx = ELEMENTS[element].fx;
  // Trail behind the car rather than at it, so it reads as speed.
  const fwdX = -Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  particles.spawn(
    car.pos.x - fwdX * 2.2,
    car.pos.y + 0.6,
    car.pos.z - fwdZ * 2.2,
    -car.vel.x * 0.15 + Math.sin(car.megaTimer * 31) * 2,
    2.4,
    -car.vel.z * 0.15 + Math.cos(car.megaTimer * 27) * 2,
    fx,
    1.1,
    0.45,
  );
}

/** 0..1, for the HUD gauge. */
export function megaProgress(car: VehicleState): number {
  if (car.mega) return car.megaTimer / T.mega.duration;
  return car.megaCharge;
}
