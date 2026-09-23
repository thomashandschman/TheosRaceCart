/**
 * Builds a vehicle's physics state from its definition.
 *
 * Kept out of `Vehicle.ts` because that file imports `three` for the view, and
 * this has to stay importable by the headless physics tests.
 */
import { T } from '../config/tuning';
import { vec3, type VehicleState } from '../physics/types';
import type { VehicleDef } from './VehicleDef';

export function createVehicleState(def: VehicleDef, slot: number, isPlayer: boolean): VehicleState {
  const maxHealth = T.health.max * def.handling.healthMul;

  return {
    id: `${def.id}-${slot}`,
    slot,
    isPlayer,

    pos: vec3(),
    vel: vec3(),
    yaw: 0,
    visPitch: 0,
    visRoll: 0,

    onGround: true,
    airTime: 0,
    groundY: 0,
    groundNx: 0,
    groundNy: 1,
    groundNz: 0,
    coyote: 0,
    jumpCooldown: 0,
    surfaceVy: 0,

    drifting: false,
    driftCharge: 0,
    boostTimer: 0,
    surfaceBoost: 0,
    wallContact: false,

    s: 0,
    u: 0,
    splineHint: -1,
    lap: 0,
    // Cars are deemed to have already crossed the line on the grid, so the
    // first real crossing of checkpoint 0 completes lap 1.
    nextCheckpoint: 1,
    progress: 0,
    lapStartTime: 0,
    bestLap: 0,
    finished: false,
    finishTime: 0,
    finishPosition: 0,

    health: maxHealth,
    maxHealth,
    ko: false,
    koTimer: 0,
    repairTimer: 0,
    invuln: 0,

    mega: false,
    megaTimer: 0,
    megaCharge: 0,
    flying: false,

    slowTimer: 0,
    slowFactor: 1,
    ammo: 0,
    attackCooldown: 0,

    radius: T.car.radius,
    mass: T.car.mass * def.handling.massMul,

    prevX: 0,
    prevY: 0,
    prevZ: 0,
    prevYaw: 0,
    prevPitch: 0,
    prevRoll: 0,
  };
}

/** Places a car on the grid (or back on track) and clears its motion. */
export function placeVehicle(
  state: VehicleState,
  x: number,
  y: number,
  z: number,
  yaw: number,
): void {
  state.pos.x = x;
  state.pos.y = y + T.car.rideHeight;
  state.pos.z = z;
  state.vel.x = 0;
  state.vel.y = 0;
  state.vel.z = 0;
  state.yaw = yaw;
  state.visPitch = 0;
  state.visRoll = 0;
  state.onGround = true;
  state.airTime = 0;
  state.drifting = false;
  state.driftCharge = 0;
  state.boostTimer = 0;
  state.wallContact = false;
  // Force a full spline scan: this is a teleport, so the incremental hint from
  // the previous position is meaningless.
  state.splineHint = -1;
  state.prevX = state.pos.x;
  state.prevY = state.pos.y;
  state.prevZ = state.pos.z;
  state.prevYaw = yaw;
  state.prevPitch = 0;
  state.prevRoll = 0;
}
