/**
 * ★ The car physics step. Pure, allocation-free, no `three` import.
 *
 * Model: a point mass with a yaw angle. Velocity is decomposed each step into
 * forward/lateral in the car's basis, then recomposed in the NEW basis after
 * steering. How much lateral velocity survives that recomposition IS the grip
 * model — one exponential decay gives grip, understeer and drift from a single
 * parameter, which is exactly what makes it tunable by a seven-year-old.
 *
 * Convention: three.js objects face local -Z, so with `rotation.y = yaw`
 *   forward = (-sin yaw, 0, -cos yaw)
 *   right   = ( cos yaw, 0, -sin yaw)
 */
import { T } from '../config/tuning';
import { angleDelta, clamp, damp } from '../core/math';
import type { VehicleHandling } from '../vehicles/VehicleDef';
import type { TrackRuntime } from '../track/TrackRuntime';
import type { GroundHit, InputState, VehicleState } from './types';

/** Module-level scratch. No `new` in the hot loop — a GC pause on iOS shows up
 *  as a 40 ms hitch, and it always lands mid-jump. */
const ground: GroundHit = { hit: false, y: 0, nx: 0, ny: 1, nz: 0, surfaceVy: 0 };

export interface StepResult {
  /** Vertical speed at the moment the car left a ramp; 0 if it did not. */
  launched: number;
  /** Impact speed on landing; 0 if it did not land this step. */
  landed: number;
  /** How hard it scraped a wall this step. */
  scraped: number;
}

const result: StepResult = { launched: 0, landed: 0, scraped: 0 };

export function vehicleStep(
  v: VehicleState,
  h: VehicleHandling,
  inp: InputState,
  track: TrackRuntime,
  dt: number,
): StepResult {
  const C = T.car;
  result.launched = 0;
  result.landed = 0;
  result.scraped = 0;

  const sy = Math.sin(v.yaw);
  const cy = Math.cos(v.yaw);
  let fx = -sy;
  let fz = -cy;
  let rx = cy;
  let rz = -sy;

  let vf = v.vel.x * fx + v.vel.z * fz;
  let vr = v.vel.x * rx + v.vel.z * rz;
  const absVf = Math.abs(vf);

  const slow = v.slowTimer > 0 ? v.slowFactor : 1;
  const megaSpeed = v.mega ? T.mega.speedMul : 1;
  const megaAccel = v.mega ? T.mega.accelMul : 1;

  /* ------------------------------------------------------ longitudinal --- */

  // Mega flight is POWERED flight: throttle, brakes and steering all keep
  // working. Gating these on `onGround` alone made a mega car coast to a halt
  // in mid-air — the exact opposite of "jetzt bin ich MEGA".
  const powered = (v.onGround || v.flying) && !v.ko;

  if (powered) {
    if (inp.throttle > 0) {
      // Taper toward top speed instead of clamping: no discontinuity at the top.
      const headroom = Math.max(0, 1 - vf / (C.maxSpeed * h.maxSpeedMul * megaSpeed));
      vf += C.accel * h.accelMul * megaAccel * inp.throttle * headroom * slow * dt;
    }

    if (inp.brake > 0) {
      if (vf > 0.5) vf -= C.brake * h.brakeMul * inp.brake * dt;
      else vf -= C.reverseAccel * inp.brake * dt; // brake doubles as reverse
    }

    if (inp.throttle === 0 && inp.brake === 0 && absVf > 0.05) {
      const drop = C.coastDrag * dt;
      vf = absVf <= drop ? 0 : vf - Math.sign(vf) * drop;
    }

    if (v.surfaceBoost > 0 && vf > 0) vf += v.surfaceBoost * dt;
  }

  vf -= Math.sign(vf) * C.dragQuad * vf * vf * dt;

  const boost = v.boostTimer > 0 ? C.driftBoostSpeed : 0;
  const topSpeed = (C.maxSpeed * h.maxSpeedMul * megaSpeed + boost) * slow;
  vf = clamp(vf, -C.maxReverse, topSpeed);

  /* -------------------------------------------------------------- drift --- */

  const steerAbs = Math.abs(inp.steer);
  if (!v.drifting) {
    v.drifting =
      v.onGround &&
      !v.ko &&
      absVf > C.driftEnterSpd &&
      steerAbs > C.driftEnterSteer &&
      (inp.brake > 0 || steerAbs > 0.85);
  } else {
    // Hysteresis, or the state strobes on and off at the threshold.
    v.drifting = v.onGround && !v.ko && absVf > 8 && steerAbs > C.driftExitSteer;
  }

  /* ----------------------------------------------------------- steering --- */

  const speedRatio = clamp(absVf / (C.maxSpeed * h.maxSpeedMul), 0, 1);
  let yawRate: number;

  if (v.ko) {
    yawRate = 0;
  } else if (powered) {
    // Authority falls off with speed. THE kid-friendliness knob: spinning out
    // on a straight becomes impossible while the hairpin stays sharp.
    const authority = 1 - speedRatio + C.steerHiScale * speedRatio;

    // Steering fades out below `steerMinSpd` so the car cannot pirouette on the
    // spot. That fade is also what used to make a barrier a trap: nose into the
    // wall, the wall cancels the forward speed every step, `fadeIn` reads that
    // as "stopped" and takes the steering away — so there is no input left that
    // frees the car, and reversing is the only way out. A pinned or stalled car
    // therefore keeps a floor of PIVOT authority: it can always turn itself
    // away from what it is stuck on. Cruising slowly is unaffected, because the
    // floor only applies when the wall is holding the car or the player is
    // asking for movement it is not getting.
    const fadeIn = clamp(absVf / C.steerMinSpd, 0, 1);
    const stalled = v.wallContact || inp.throttle > 0 || inp.brake > 0;
    const lowSpeed = stalled ? Math.max(fadeIn, C.pivotSteer) : fadeIn;

    // Reversing inverts the wheel, as in a real car — but only with the gas
    // off. A car bouncing off a barrier is briefly travelling backwards on
    // nearly every frame, and letting that flip the steering made the wheel
    // fight itself: the nose swung one way, then the other, and the car never
    // got round. On the gas, the wheel always points the nose.
    const reversing = vf < -0.5 && inp.throttle === 0;

    yawRate =
      C.steerRate *
      h.steerMul *
      inp.steer *
      authority *
      lowSpeed *
      (reversing ? -1 : 1) *
      (v.drifting ? C.driftYawMul : 1) *
      (v.mega ? 1.12 : 1);
  } else {
    yawRate = C.airSteer * inp.steer; // style spin only; velocity is unaffected
  }

  // Sign convention: `steer > 0` means STEER RIGHT.
  //
  // With three's -Z-forward basis, forward = (-sin yaw, -cos yaw), so an
  // INCREASING yaw swings the nose toward -X — i.e. to the left. The yaw
  // integration is therefore negated, so that the value every controller
  // produces means what its name says. Getting this backwards silently
  // inverted the button and drag schemes, and it is not the kind of thing a
  // headless test notices unless it is asserted outright — see
  // tests/physics.test.ts.
  v.yaw -= yawRate * dt;

  /* --------------------------------------------------------------- grip --- */

  // Rebuild the basis after steering, then decay the lateral component. The
  // surviving sideways velocity IS the slide.
  const sy2 = Math.sin(v.yaw);
  const cy2 = Math.cos(v.yaw);
  fx = -sy2;
  fz = -cy2;
  rx = cy2;
  rz = -sy2;

  if (v.onGround) {
    const surface = track.gripMulAt(v.s);
    const grip = v.drifting ? C.gripDrift * h.driftGripMul : C.gripLat * h.gripMul * surface;
    vr *= Math.exp(-grip * dt);
  } else if (v.flying) {
    // Flying should feel like steering a jet, not skidding through the sky.
    vr *= Math.exp(-C.gripLat * 0.6 * dt);
  } else {
    vr *= Math.exp(-C.gripAir * dt);
  }

  const vy = v.vel.y;
  v.vel.x = fx * vf + rx * vr;
  v.vel.z = fz * vf + rz * vr;
  v.vel.y = vy;

  /* --------------------------------------------------------------- jump --- */

  v.jumpCooldown = Math.max(0, v.jumpCooldown - dt);
  v.coyote = v.onGround ? C.coyote : Math.max(0, v.coyote - dt);

  if (inp.jumpPressed && !v.ko && v.coyote > 0 && v.jumpCooldown === 0 && !v.flying) {
    v.vel.y = C.jumpV * h.jumpMul;
    v.vel.x += fx * C.jumpFwdKick;
    v.vel.z += fz * C.jumpFwdKick;
    v.onGround = false;
    v.coyote = 0;
    v.jumpCooldown = C.jumpCooldown;
    v.drifting = false;
  }

  /* ----------------------------------------------------------- vertical --- */

  if (v.flying) {
    // Mega flight: hold jump to climb, otherwise sink slowly. Three lines,
    // which is the whole reason for not using a rigid-body vehicle controller.
    const lift = inp.jumpHeld || inp.throttle > 0 ? T.mega.flyLift : -T.sim.gravity * T.mega.flyGravityMul;
    v.vel.y += lift * dt;
    v.vel.y *= Math.exp(-T.mega.flyDrag * dt);
    if (v.pos.y > v.groundY + T.mega.flyMaxAltitude) v.vel.y = Math.min(v.vel.y, 0);
    v.onGround = false;
  } else if (!v.onGround) {
    v.vel.y -= T.sim.gravity * dt;
    v.airTime += dt;
  }

  v.pos.x += v.vel.x * dt;
  v.pos.y += v.vel.y * dt;
  v.pos.z += v.vel.z * dt;

  /* --------------------------------------------------------- ground probe --- */

  v.splineHint = track.groundAt(v.pos.x, v.pos.y + C.probeUp, v.pos.z, v.splineHint, ground);
  v.groundY = ground.y;

  const targetY = ground.y + C.rideHeight;
  const wasAirborne = !v.onGround;

  // Landing needs the car to be DESCENDING, or a jump would re-ground itself on
  // the frame it started. But a car that is already on the ground must stay on
  // it whatever its vertical velocity: the plane projection below leaves
  // `vel.y` positive whenever the surface climbs, so testing the sign
  // unconditionally would make every hill and banked corner read as airborne.
  const canGround = !wasAirborne || v.vel.y <= 0.001;

  if (!v.flying && v.pos.y <= targetY + C.snapDist && canGround) {
    // --- on the ground, or landing on it ---
    v.pos.y = targetY;
    v.groundNx = ground.nx;
    v.groundNy = ground.ny;
    v.groundNz = ground.nz;

    const landing = wasAirborne;
    if (landing) {
      result.landed = -Math.min(0, v.vel.y);
      onLand(v, C.landAlign, C.landSpeedKeep);
    }

    v.onGround = true;
    v.airTime = 0;
    // Remembered so it can be handed to the car at the moment it leaves a
    // rising stunt ramp — which is how a moving ramp throws you.
    v.surfaceVy = ground.surfaceVy;

    // Project the velocity onto the ground plane.
    //
    // This is the entire ramp mechanic, and the speed handling is the subtle
    // part. Landing: drop the normal component and DO NOT restore the
    // magnitude, or a long fall would fire the car forward on touchdown.
    // Rolling: restore it, so meeting a slope converts forward speed into
    // upward speed once. Restoring on every step without keeping `vel.y` would
    // instead re-flatten the velocity and charge a cos(slope) toll 60 times a
    // second, which brings a car to a crawl halfway up any ramp.
    const speed = Math.hypot(v.vel.x, v.vel.y, v.vel.z);
    const dot = v.vel.x * ground.nx + v.vel.y * ground.ny + v.vel.z * ground.nz;
    v.vel.x -= ground.nx * dot;
    v.vel.y -= ground.ny * dot;
    v.vel.z -= ground.nz * dot;

    if (!landing) {
      const projected = Math.hypot(v.vel.x, v.vel.y, v.vel.z);
      if (projected > 1e-4 && speed > 1e-4) {
        const k = speed / projected;
        v.vel.x *= k;
        v.vel.y *= k;
        v.vel.z *= k;
      }
    }
  } else {
    if (!wasAirborne) {
      // Leaving the ground: inherit whatever the surface itself was doing, then
      // apply the tunable launch kick.
      v.vel.y += v.surfaceVy;
      if (v.vel.y > T.ramp.minLaunchSpeed * 0.35) {
        v.vel.y *= T.ramp.launchBoost;
        result.launched = v.vel.y;
      }
    }
    v.surfaceVy = 0;
    v.onGround = false;
    // Level the visual attitude out while airborne.
    v.groundNx = damp(v.groundNx, 0, 6, dt);
    v.groundNy = damp(v.groundNy, 1, 6, dt);
    v.groundNz = damp(v.groundNz, 0, 6, dt);
  }

  /* ---------------------------------------------------------- track space --- */

  track.project(v);
  v.surfaceBoost = v.onGround ? track.boostAt(v.s) : 0;

  // Soft walls only while grounded or low: yanking a car sideways mid-flight
  // after a big jump over the rails looks broken.
  if (!v.flying && (v.onGround || v.pos.y < track.roadHeight(v.s, v.u) + 4)) {
    result.scraped = track.resolveBounds(
      v,
      C.wallScrub,
      C.wallBounce,
      C.wallRelease,
      C.wallReleaseSpd,
    );
  } else {
    v.wallContact = false;
  }

  /* ---------------------------------------------------------- cosmetics --- */

  // Attitude is purely visual and never feeds back into the simulation, which
  // is what makes the car impossible to flip or wedge.
  const pitchTarget = v.onGround
    ? Math.asin(clamp(-(v.groundNx * fx + v.groundNz * fz), -1, 1))
    : clamp(-v.vel.y * 0.03, -0.5, 0.5);
  const rollTarget = clamp((v.drifting ? -0.3 : -0.12) * (vr / 12), -0.5, 0.5);

  v.visPitch = damp(v.visPitch, pitchTarget, v.onGround ? 10 : 4, dt);
  v.visRoll = damp(v.visRoll, rollTarget, 8, dt);

  /* -------------------------------------------------------- drift boost --- */

  if (v.drifting) {
    v.driftCharge = Math.min(1, v.driftCharge + C.driftBoostCharge * dt);
  } else if (v.driftCharge > 0.99) {
    v.boostTimer = C.driftBoostTime;
    v.driftCharge = 0;
  } else {
    v.driftCharge = Math.max(0, v.driftCharge - dt * 0.8);
  }

  v.boostTimer = Math.max(0, v.boostTimer - dt);
  v.slowTimer = Math.max(0, v.slowTimer - dt);
  v.invuln = Math.max(0, v.invuln - dt);
  v.attackCooldown = Math.max(0, v.attackCooldown - dt);

  return result;
}

/**
 * Landing forgiveness. A seven-year-old must never be punished for landing
 * sideways: the car snaps part-way toward its actual direction of travel, pays
 * 3% speed, and can jump again immediately. No crash, no reset, no stop.
 */
function onLand(v: VehicleState, align: number, speedKeep: number): void {
  const flatSq = v.vel.x * v.vel.x + v.vel.z * v.vel.z;
  if (flatSq > 16) {
    const velYaw = Math.atan2(-v.vel.x, -v.vel.z);
    v.yaw += angleDelta(v.yaw, velYaw) * align;
  }
  v.vel.x *= speedKeep;
  v.vel.z *= speedKeep;
  v.jumpCooldown = 0;
}
