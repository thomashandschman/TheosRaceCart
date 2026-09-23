/**
 * Physics data types. Plain structs only — no `three` imports anywhere under
 * `src/physics/`, so the hot loop is pure functions over simple objects that
 * can be unit-tested without a browser.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export interface GroundHit {
  hit: boolean;
  /** Surface height at the probe. */
  y: number;
  /** Surface normal. */
  nx: number;
  ny: number;
  nz: number;
  /** Vertical velocity of the surface itself — how moving ramps launch you. */
  surfaceVy: number;
}

export interface InputState {
  /** [-1, 1]; positive steers right. */
  steer: number;
  /** [0, 1] */
  throttle: number;
  /** [0, 1]; doubles as reverse once stopped. */
  brake: number;
  jumpHeld: boolean;
  /** Edge-latched for exactly one fixed step. */
  jumpPressed: boolean;
  attack: boolean;
  attackPressed: boolean;
  mega: boolean;
  megaPressed: boolean;
}

export function createInput(): InputState {
  return {
    steer: 0,
    throttle: 0,
    brake: 0,
    jumpHeld: false,
    jumpPressed: false,
    attack: false,
    attackPressed: false,
    mega: false,
    megaPressed: false,
  };
}

export function resetInput(input: InputState): void {
  input.steer = 0;
  input.throttle = 0;
  input.brake = 0;
  input.jumpHeld = false;
  input.jumpPressed = false;
  input.attack = false;
  input.attackPressed = false;
  input.mega = false;
  input.megaPressed = false;
}

export interface VehicleState {
  id: string;
  /** Index into the race field; 0 is the human player. */
  slot: number;
  isPlayer: boolean;

  pos: Vec3;
  vel: Vec3;
  yaw: number;

  /** Cosmetic only. NEVER fed back into the simulation — that is what makes
   * the car impossible to flip or wedge. */
  visPitch: number;
  visRoll: number;

  onGround: boolean;
  airTime: number;
  groundY: number;
  groundNx: number;
  groundNy: number;
  groundNz: number;
  coyote: number;
  jumpCooldown: number;
  /** Vertical speed of the surface underneath — how a rising ramp launches you. */
  surfaceVy: number;

  drifting: boolean;
  driftCharge: number;
  boostTimer: number;
  surfaceBoost: number;
  /** True while the soft wall is holding the car in. Read by the steering
   *  model so a car pinned against a barrier can still turn out of it. */
  wallContact: boolean;

  /** Track-space position; see track/Spline.ts. */
  s: number;
  u: number;
  splineHint: number;
  lap: number;
  nextCheckpoint: number;
  /** lap + s, monotonic — used to sort the field into race positions. */
  progress: number;
  lapStartTime: number;
  bestLap: number;
  finished: boolean;
  finishTime: number;
  finishPosition: number;

  health: number;
  maxHealth: number;
  ko: boolean;
  koTimer: number;
  repairTimer: number;
  invuln: number;

  mega: boolean;
  megaTimer: number;
  megaCharge: number;
  flying: boolean;

  slowTimer: number;
  slowFactor: number;
  ammo: number;
  attackCooldown: number;

  /** Physical parameters, resolved once from the vehicle def. */
  radius: number;
  mass: number;

  /** Previous-step snapshot for render interpolation. */
  prevX: number;
  prevY: number;
  prevZ: number;
  prevYaw: number;
  prevPitch: number;
  prevRoll: number;
}

export function saveSnapshot(v: VehicleState): void {
  v.prevX = v.pos.x;
  v.prevY = v.pos.y;
  v.prevZ = v.pos.z;
  v.prevYaw = v.yaw;
  v.prevPitch = v.visPitch;
  v.prevRoll = v.visRoll;
}
