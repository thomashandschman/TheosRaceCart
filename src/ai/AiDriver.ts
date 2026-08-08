/**
 * Computer driver.
 *
 * It aims at a point on the DERIVED racing line — the line is never authored,
 * it falls out of the spline's curvature — so a brand-new track has competent
 * opponents the moment its control points exist.
 *
 * Difficulty scales skill, aggression, reaction delay and mistake rate through
 * `T.ai`, so all four levels come from the same behaviour.
 */
import { T } from '../config/tuning';
import { angleDelta, clamp, wrap01 } from '../core/math';
import { Rng } from '../core/rng';
import type { InputState, VehicleState } from '../physics/types';
import { createInput } from '../physics/types';
import type { TrackRuntime } from '../track/TrackRuntime';

export class AiDriver {
  readonly input: InputState = createInput();

  private readonly rng: Rng;
  private reaction = 0;
  private steerNoise = 0;
  private mistakeTimer = 0;
  private stuckTimer = 0;
  private jumpTimer = 0;
  private lastS = 0;
  /** Which rival this driver is currently trying to hit. */
  private targetSlot = -1;
  private retargetTimer = 0;

  constructor(
    private readonly car: VehicleState,
    private readonly track: TrackRuntime,
    seed: number,
  ) {
    this.rng = new Rng(seed);
    this.lastS = car.s;
  }

  update(dt: number, field: VehicleState[]): void {
    const A = T.ai;
    const car = this.car;
    const inp = this.input;

    inp.jumpPressed = false;
    inp.attackPressed = false;
    inp.megaPressed = false;

    if (car.ko) {
      inp.throttle = 0;
      inp.brake = 0;
      inp.steer = 0;
      return;
    }

    // Reaction delay: the AI only re-decides every so often, which is what
    // makes an easy opponent feel human rather than merely slow.
    this.reaction -= dt;
    const decide = this.reaction <= 0;
    if (decide) this.reaction = A.reactionDelay;

    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    const speed = car.vel.x * fwdX + car.vel.z * fwdZ;

    /* ------------------------------------------------------- racing line --- */

    const lookAheadMeters = A.lookAheadBase + A.lookAheadSpeedMul * Math.max(0, speed);
    const lookAheadS = lookAheadMeters / this.track.spline.length;
    const targetS = wrap01(car.s + lookAheadS);
    const targetU = this.track.racingLineU(targetS, A.corneringCaution);

    const target = this.track.worldAt(targetS, targetU + this.steerNoise);
    const desiredYaw = Math.atan2(-(target.x - car.pos.x), -(target.z - car.pos.z));
    const error = angleDelta(car.yaw, desiredYaw);

    if (decide) {
      // Mistakes are a lateral drift off the line, not random steering jerks —
      // it reads as "took the corner badly" rather than "the AI is broken".
      if (this.rng.chance(A.mistakeChance)) {
        this.mistakeTimer = this.rng.range(0.5, 1.4);
        this.steerNoise = this.rng.spread(4.5);
      }
      this.retargetTimer -= A.reactionDelay;
      if (this.retargetTimer <= 0) {
        this.retargetTimer = 1.5;
        this.targetSlot = this.pickTarget(field);
      }
    }

    this.mistakeTimer -= dt;
    if (this.mistakeTimer <= 0) this.steerNoise *= Math.exp(-3 * dt);

    // Negated because `steer > 0` means right, while a positive yaw error
    // means the target is to the left (see the note in vehicleStep).
    inp.steer = clamp(-error * 1.9 * A.steerSkill, -1, 1);

    /* ---------------------------------------------------------- throttle --- */

    // Slow for what is coming, not for where we are.
    const aheadCurve = Math.abs(this.track.spline.sample(wrap01(car.s + lookAheadS * 0.6)).curvature);
    const cornerLimit = clamp(1.15 - aheadCurve * 260 * (1 / A.corneringCaution), 0.35, 1);
    const targetSpeed = T.car.maxSpeed * A.speedMul * cornerLimit * this.rubberband(field);

    if (speed < targetSpeed) {
      inp.throttle = A.throttleSkill;
      inp.brake = 0;
    } else if (speed > targetSpeed * 1.12) {
      inp.throttle = 0;
      inp.brake = 0.6;
    } else {
      inp.throttle = A.throttleSkill * 0.4;
      inp.brake = 0;
    }

    // Drift through the tight stuff: brake plus lock is the drift gate.
    if (Math.abs(inp.steer) > 0.6 && speed > T.car.driftEnterSpd * 1.2) {
      inp.brake = Math.max(inp.brake, 0.55);
      inp.throttle = A.throttleSkill;
    }

    /* -------------------------------------------------------------- jump --- */

    this.jumpTimer -= dt;
    if (this.jumpTimer <= 0 && car.onGround) {
      // Ramps are analytic, so the AI can simply ask how far the next one is.
      for (const ramp of this.track.ramps) {
        const dx = ramp.x - car.pos.x;
        const dz = ramp.z - car.pos.z;
        if (dx * dx + dz * dz < A.rampSeekRadius * A.rampSeekRadius) {
          inp.jumpPressed = true;
          this.jumpTimer = 1.2;
          break;
        }
      }
    }

    /* ------------------------------------------------------------ combat --- */

    if (car.ammo > 0 && car.attackCooldown <= 0 && this.rng.chance(A.attackAggression * dt * 4)) {
      const victim = field[this.targetSlot];
      if (victim && this.inFrontOf(car, victim, fwdX, fwdZ)) inp.attackPressed = true;
    }

    // Use mega the moment it is available — that is what a kid does, and being
    // out-mega'd by an opponent is far more exciting than a careful AI.
    if (car.megaCharge >= 1 && !car.mega) inp.megaPressed = true;

    /* ----------------------------------------------------------- recover --- */

    const progressed = Math.abs(angleDeltaS(this.lastS, car.s));
    this.lastS = car.s;
    if (progressed < 0.00002 && !car.ko) this.stuckTimer += dt;
    else this.stuckTimer = 0;

    if (this.stuckTimer > A.recoverAfter) {
      // Reverse out and re-aim, rather than teleporting: less jarring to watch.
      inp.throttle = 0;
      inp.brake = 1;
      inp.steer = -inp.steer;
      if (this.stuckTimer > A.recoverAfter + 1.6) this.stuckTimer = 0;
    }
  }

  /** Trailing cars get a small push, leading cars a small drag. */
  private rubberband(field: VehicleState[]): number {
    if (T.race.rubberband <= 0) return 1;
    let best = -Infinity;
    for (const other of field) if (other.progress > best) best = other.progress;
    const behind = clamp(best - this.car.progress, 0, 1);
    return 1 + behind * T.race.rubberband;
  }

  private pickTarget(field: VehicleState[]): number {
    const A = T.ai;
    let bestSlot = -1;
    let bestScore = -Infinity;

    for (const other of field) {
      if (other.slot === this.car.slot || other.ko) continue;
      const dx = other.pos.x - this.car.pos.x;
      const dz = other.pos.z - this.car.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 90) continue;

      // Prefer whoever is just ahead; at high aggression, prefer the player.
      let score = 90 - dist;
      if (other.progress > this.car.progress) score += 30;
      if (other.isPlayer) score += 60 * A.attackAggression;
      if (score > bestScore) {
        bestScore = score;
        bestSlot = other.slot;
      }
    }

    return bestSlot;
  }

  private inFrontOf(car: VehicleState, other: VehicleState, fwdX: number, fwdZ: number): boolean {
    const dx = other.pos.x - car.pos.x;
    const dz = other.pos.z - car.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    return (dx / dist) * fwdX + (dz / dist) * fwdZ > 0.72;
  }
}

/** Signed difference between two normalized track positions. */
function angleDeltaS(from: number, to: number): number {
  let d = to - from;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}
