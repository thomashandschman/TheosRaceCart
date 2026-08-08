/**
 * Destruction and the repair mega star.
 *
 * The brief is explicit: running out of health must NOT end the race. The car
 * explodes (spectacularly and comically, never gruesomely), the driver pops
 * out, a repair mega star appears, the car is visibly re-assembled, and the
 * driver gets back in.
 *
 * Sequence: alive -> ko (wreck lies there) -> repairing (star + rebuild) -> alive
 */
import { T } from '../config/tuning';
import { emit } from '../core/events';
import type { VehicleState } from '../physics/types';
import type { CarViewHandle } from '../render/CarView';
import type { ParticleSystem } from '../render/Particles';
import type { TrackRuntime } from '../track/TrackRuntime';
import { ELEMENTS, type ElementId } from '../vehicles/VehicleDef';

export type DestructionEvent = 'none' | 'destroyed' | 'repairStar' | 'repaired';

export function updateDestruction(
  car: VehicleState,
  element: ElementId,
  track: TrackRuntime,
  particles: ParticleSystem,
  dt: number,
): DestructionEvent {
  const fx = ELEMENTS[element].fx;

  /* ------------------------------------------------------------ destroy --- */

  if (!car.ko && car.health <= 0) {
    car.ko = true;
    car.koTimer = T.health.koFreeze;
    car.repairTimer = 0;
    car.mega = false;
    car.flying = false;
    car.megaTimer = 0;
    car.drifting = false;
    // Kill the motion so the wreck stops where it died, rather than coasting
    // invisibly into the next corner.
    car.vel.x *= 0.2;
    car.vel.z *= 0.2;

    particles.burst(car.pos.x, car.pos.y + 0.7, car.pos.z, fx, T.fx.explosionParticles, 16, 0.9);
    particles.burst(car.pos.x, car.pos.y + 0.7, car.pos.z, 0xffffff, 14, 11, 0.7);
    emit('destroyed', { id: car.id });
    return 'destroyed';
  }

  if (!car.ko) return 'none';

  /* ------------------------------------------------------------- wreck --- */

  if (car.koTimer > 0) {
    car.koTimer -= dt;
    car.vel.x *= Math.exp(-4 * dt);
    car.vel.z *= Math.exp(-4 * dt);

    if (car.koTimer <= 0) {
      // The repair star appears at the wreck: place it back on the racing line
      // so the rebuilt car is not left facing a wall.
      const spot = track.respawnAt(car);
      car.pos.x = spot.x;
      car.pos.y = spot.y + T.car.rideHeight;
      car.pos.z = spot.z;
      car.yaw = spot.yaw;
      car.vel.x = 0;
      car.vel.y = 0;
      car.vel.z = 0;
      car.splineHint = -1;
      car.repairTimer = T.health.repairTime;
      return 'repairStar';
    }
    return 'none';
  }

  /* ------------------------------------------------------------ repair --- */

  car.repairTimer -= dt;

  // Sparkles spiralling inward: the car is visibly being put back together.
  const t = 1 - car.repairTimer / T.health.repairTime;
  const angle = t * Math.PI * 6;
  const radius = 3.2 * (1 - t);
  particles.spawn(
    car.pos.x + Math.cos(angle) * radius,
    car.pos.y + 0.4 + t * 1.6,
    car.pos.z + Math.sin(angle) * radius,
    -Math.cos(angle) * 3,
    1.5,
    -Math.sin(angle) * 3,
    fx,
    0.8,
    0.35,
  );

  if (car.repairTimer <= 0) {
    car.ko = false;
    car.health = car.maxHealth;
    car.invuln = T.health.invulnAfterRepair;
    car.repairTimer = 0;
    particles.burst(car.pos.x, car.pos.y + 0.7, car.pos.z, 0xffffff, 22, 10, 0.8);
    emit('repaired', { id: car.id });
    return 'repaired';
  }

  return 'none';
}

/**
 * Drives the visual side: the wreck vanishes, the driver is flung clear, and
 * the car scales back up as it is rebuilt.
 */
export function applyDestructionVisuals(car: VehicleState, view: CarViewHandle): void {
  if (!car.ko) {
    view.setVisible(true);
    view.root.scale.setScalar(1);
    view.driver.visible = true;
    view.driver.position.set(0, 0.78, 0.3);
    return;
  }

  if (car.koTimer > 0) {
    // Wreck phase: car gone, driver tumbling through the air. Funny, not grim.
    view.setVisible(true);
    const t = 1 - car.koTimer / T.health.koFreeze;
    view.root.scale.setScalar(Math.max(0.001, 1 - t * 1.2));
    view.driver.visible = true;
    view.driver.position.set(0, 0.78 + Math.sin(t * Math.PI) * 6, 0.3 - t * 3);
    view.driver.rotation.set(t * 12, t * 7, 0);
    return;
  }

  // Repair phase: the car grows back with a little overshoot.
  const t = 1 - car.repairTimer / T.health.repairTime;
  const pop = t < 0.85 ? t / 0.85 : 1 + Math.sin((t - 0.85) / 0.15 * Math.PI) * 0.18;
  view.setVisible(true);
  view.root.scale.setScalar(Math.max(0.001, pop));
  view.driver.visible = t > 0.55;
  view.driver.position.set(0, 0.78, 0.3);
  view.driver.rotation.set(0, 0, 0);
}
