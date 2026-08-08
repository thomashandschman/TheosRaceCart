/**
 * Runtime vehicle entity: physics state + view + the def it came from.
 *
 * The state struct is deliberately plain and `three`-free; this class is the
 * only place the two halves meet.
 */
import type { Object3D } from 'three';
import { lerp, lerpAngle } from '../core/math';
import type { VehicleState } from '../physics/types';
import { saveSnapshot } from '../physics/types';
import type { CarViewHandle } from '../render/CarView';
import { createCarView } from '../render/CarView';
import { createVehicleState, placeVehicle } from './createVehicleState';
import type { VehicleDef } from './VehicleDef';

export class Vehicle {
  readonly def: VehicleDef;
  readonly state: VehicleState;
  readonly view: CarViewHandle;
  shadow: Object3D | null = null;

  constructor(def: VehicleDef, slot: number, isPlayer: boolean) {
    this.def = def;
    this.view = createCarView(def);
    this.state = createVehicleState(def, slot, isPlayer);
  }

  placeAt(x: number, y: number, z: number, yaw: number): void {
    placeVehicle(this.state, x, y, z, yaw);
    saveSnapshot(this.state);
  }

  /** Writes the interpolated transform into the scene object. */
  sync(alpha: number, dt: number): void {
    const s = this.state;
    const root = this.view.root;

    root.position.set(
      lerp(s.prevX, s.pos.x, alpha),
      lerp(s.prevY, s.pos.y, alpha),
      lerp(s.prevZ, s.pos.z, alpha),
    );
    root.rotation.set(
      lerp(s.prevPitch, s.visPitch, alpha),
      lerpAngle(s.prevYaw, s.yaw, alpha),
      lerp(s.prevRoll, s.visRoll, alpha),
      'YXZ',
    );

    const fwdX = -Math.sin(s.yaw);
    const fwdZ = -Math.cos(s.yaw);
    const speed = s.vel.x * fwdX + s.vel.z * fwdZ;
    this.view.updateWheels(speed, 0, dt);
    this.view.setMega(s.mega);
    this.view.setBlink(s.invuln > 0 && !s.ko, performance.now() / 1000);
  }

  /** Interpolated world position, for the camera and effects. */
  renderX(alpha: number): number {
    return lerp(this.state.prevX, this.state.pos.x, alpha);
  }

  renderY(alpha: number): number {
    return lerp(this.state.prevY, this.state.pos.y, alpha);
  }

  renderZ(alpha: number): number {
    return lerp(this.state.prevZ, this.state.pos.z, alpha);
  }

  dispose(): void {
    this.view.dispose();
  }
}
