/**
 * Chase camera.
 *
 * Yaw LAG is what sells drifting: the camera trails the car's heading, so in a
 * slide you see the car's flank. It lags more while drifting and less in the
 * air — mid-jump you want a stable horizon or it reads as nausea.
 *
 * Every smoothing term is `1 - exp(-k*dt)`, never a bare `lerp(a, b, 0.1)`:
 * the latter behaves differently at 60 and 120 Hz.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import { T } from '../config/tuning';
import { angleDelta, clamp } from '../core/math';
import type { VehicleState } from '../physics/types';

const _desired = new Vector3();
const _offset = new Vector3();
const _target = new Vector3();
const _dir = new Vector3();
const UP = new Vector3(0, 1, 0);

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export class ChaseCamera {
  private camYaw = 0;
  private look = new Vector3();
  private fov: number;
  private shake = 0;
  private shakeSeed = 0;

  constructor(private readonly camera: PerspectiveCamera) {
    this.fov = T.camera.fov;
    camera.fov = this.fov;
  }

  /** Snaps behind the car with no interpolation. Use on spawn and respawn. */
  reset(car: VehicleState, carY: number): void {
    this.camYaw = car.yaw;
    this.fov = T.camera.fov;
    this.shake = 0;
    _offset
      .set(0, T.camera.height, T.camera.distance)
      .applyAxisAngle(UP, this.camYaw);
    this.camera.position.set(car.pos.x + _offset.x, carY + _offset.y, car.pos.z + _offset.z);
    this.look.set(car.pos.x, carY + 1.15, car.pos.z);
    this.camera.lookAt(this.look);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }

  /** Adds a shake impulse; magnitude is roughly "metres of wobble". */
  addShake(amount: number): void {
    this.shake = Math.min(1.6, this.shake + amount * T.crash.shake);
  }

  update(dt: number, car: VehicleState, renderX: number, renderY: number, renderZ: number): void {
    const C = T.camera;

    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    const fwdSpeed = car.vel.x * fwdX + car.vel.z * fwdZ;
    const speed = Math.abs(fwdSpeed);
    const ratio = clamp(speed / T.car.maxSpeed, 0, 1);

    // --- heading ---
    const yawRate = car.onGround ? (car.drifting ? C.yawRateDrift : C.yawRate) : C.yawRateAir;
    this.camYaw += angleDelta(this.camYaw, car.yaw) * damp(yawRate, dt);

    // --- desired position: rise and pull back with speed, rise more mid-jump
    //     so the landing zone stays on screen (the whole point of the ramp) ---
    const air = clamp(car.airTime / 0.5, 0, 1);
    _offset.set(0, C.height + 0.5 * ratio + 2.2 * air, C.distance + 1.8 * ratio + 1.2 * air);
    _offset.applyAxisAngle(UP, this.camYaw);
    _desired.set(renderX + _offset.x, renderY + _offset.y, renderZ + _offset.z);

    this.camera.position.lerp(_desired, damp(car.onGround ? C.followRate : C.followRateAir, dt));
    // Never let the camera drop below the car.
    this.camera.position.y = Math.max(this.camera.position.y, renderY + 0.9);

    // --- look-ahead: aim at where we will BE. Using the travel direction
    //     rather than the heading keeps the corner in frame during a drift.
    //     Never in reverse, though: there the travel direction points at the
    //     camera, dragging the look target under it and pitching the view
    //     into the ground. Keep looking out over the nose instead ---
    const reversing = fwdSpeed < -0.5;
    const ahead = C.lookAhead + C.lookAheadSpeedMul * (reversing ? 0 : speed);
    if (!reversing && car.vel.x * car.vel.x + car.vel.z * car.vel.z > 4) {
      _dir.set(car.vel.x, 0, car.vel.z).normalize();
    } else {
      _dir.set(fwdX, 0, fwdZ);
    }
    _target.set(renderX + _dir.x * ahead, renderY + 1.15, renderZ + _dir.z * ahead);
    this.look.lerp(_target, damp(9, dt));
    this.camera.lookAt(this.look);

    // --- shake: cheap, and the main reason a crash reads as funny ---
    if (this.shake > 0.001) {
      this.shakeSeed += dt * 47;
      const k = this.shake;
      this.camera.position.x += Math.sin(this.shakeSeed * 1.7) * k * 0.42;
      this.camera.position.y += Math.sin(this.shakeSeed * 2.3) * k * 0.3;
      this.camera.position.z += Math.cos(this.shakeSeed * 1.9) * k * 0.42;
      this.shake *= Math.exp(-C.shakeDecay * dt);
    }

    // --- FOV kick: 62 -> 80 with speed, plus a mega punch. Cheap, and the
    //     strongest "fast" cue we have ---
    const targetFov =
      C.fov +
      C.fovSpeedGain * ratio * ratio +
      (car.drifting ? C.fovDrift : 0) +
      (car.mega ? T.mega.fovBoost : 0);
    this.fov += (targetFov - this.fov) * damp(5, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.05) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix(); // guarded: not free every frame
    }

    // --- a little roll into the drift. Two degrees is plenty; more nauseates ---
    const rollTarget = -car.visRoll * C.roll;
    this.camera.rotation.z += (rollTarget - this.camera.rotation.z) * damp(6, dt);
  }
}
