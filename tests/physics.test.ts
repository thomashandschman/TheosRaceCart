/**
 * Headless driving simulation. No renderer, no AI, no browser — the physics
 * layer is pure by design so the actual feel of the car can be measured rather
 * than eyeballed.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { T, resetTuning } from '../src/config/tuning';
import { angleDelta } from '../src/core/math';
import { FIXED_DT } from '../src/core/loop';
import { createInput, type InputState } from '../src/physics/types';
import { vehicleStep } from '../src/physics/vehicleStep';
import { TrackRuntime } from '../src/track/TrackRuntime';
import jungle01 from '../src/track/tracks/jungle01';
import { createVehicleState, placeVehicle } from '../src/vehicles/createVehicleState';
import lightning from '../src/vehicles/defs/lightning';

interface Frame {
  t: number;
  speedKmh: number;
  height: number;
  airborne: boolean;
  s: number;
  u: number;
}

/** Drives one car from the grid at full throttle and records what happens. */
function driveStraight(seconds: number, input?: Partial<InputState>): Frame[] {
  const track = new TrackRuntime(jungle01, 3);
  const car = createVehicleState(lightning, 0, true);

  const grid = jungle01.startGrid[0]!;
  const spot = track.worldAt(grid.s, grid.u);
  placeVehicle(car, spot.x, spot.y, spot.z, track.spline.headingAt(grid.s));
  track.project(car);

  const inp = createInput();
  inp.throttle = 1;
  Object.assign(inp, input ?? {});

  const frames: Frame[] = [];
  const steps = Math.round(seconds / FIXED_DT);

  for (let i = 0; i < steps; i++) {
    track.update(
      FIXED_DT,
      T.ramp.movingRise,
      T.ramp.movingHold,
      T.ramp.movingFall,
      T.ramp.movingHeight,
    );
    vehicleStep(car, lightning.handling, inp, track, FIXED_DT);
    // jumpPressed is edge-latched by the input layer; never leave it set.
    inp.jumpPressed = false;

    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    frames.push({
      t: i * FIXED_DT,
      speedKmh: Math.abs(car.vel.x * fwdX + car.vel.z * fwdZ) * 3.6,
      height: car.pos.y - T.car.rideHeight - car.groundY,
      airborne: !car.onGround,
      s: car.s,
      u: car.u,
    });
  }

  return frames;
}

beforeEach(() => {
  resetTuning();
});

describe('steering direction', () => {
  /**
   * The convention that everything else depends on: `steer > 0` means RIGHT.
   *
   * It was wrong for a while — three's basis is -Z-forward, so an increasing
   * yaw actually turns LEFT — and the result was that the button and drag
   * schemes steered the opposite way to their own labels. Nothing caught it,
   * because every other test drives in a straight line.
   */
  function headingAfterSteering(steerValue: number): { x: number; z: number } {
    const track = new TrackRuntime(jungle01, 3);
    const car = createVehicleState(lightning, 0, true);
    // Dead centre of the straight, not a grid slot: the grid is offset to one
    // side, so one direction would reach the barrier long before the other and
    // the comparison would measure the wall rather than the steering.
    const START_S = 0.06;
    const spot = track.worldAt(START_S, 0);
    placeVehicle(car, spot.x, spot.y, spot.z, track.spline.headingAt(START_S));
    track.project(car);

    const inp = createInput();
    inp.throttle = 1;

    // Get some speed first: steering authority fades out at low speed.
    for (let i = 0; i < 90; i++) vehicleStep(car, lightning.handling, inp, track, FIXED_DT);

    const startX = car.pos.x;
    const startZ = car.pos.z;
    inp.steer = steerValue;
    for (let i = 0; i < 40; i++) vehicleStep(car, lightning.handling, inp, track, FIXED_DT);

    return { x: car.pos.x - startX, z: car.pos.z - startZ };
  }

  it('turns right for a positive steer value', () => {
    // The grid faces +X along the start straight, so "right" is +Z.
    const moved = headingAfterSteering(1);
    expect(moved.z).toBeGreaterThan(0.5);
  });

  it('turns left for a negative steer value', () => {
    const moved = headingAfterSteering(-1);
    expect(moved.z).toBeLessThan(-0.5);
  });

  it('is symmetric', () => {
    const right = headingAfterSteering(1);
    const left = headingAfterSteering(-1);
    expect(right.z).toBeCloseTo(-left.z, 1);
  });
});

describe('driving', () => {
  it('accelerates briskly and settles at a readable top speed', () => {
    const frames = driveStraight(6);

    const at2s = frames.find((f) => f.t >= 2)!;
    expect(at2s.speedKmh).toBeGreaterThan(70);

    const top = Math.max(...frames.map((f) => f.speedKmh));
    // Fast enough to feel fast, slow enough that the HUD number stays readable.
    expect(top).toBeGreaterThan(90);
    expect(top).toBeLessThan(190);
  });

  it('stays on the straight with no steering input', () => {
    const frames = driveStraight(5);
    const halfW = track_halfWidth();
    for (const frame of frames) {
      expect(Math.abs(frame.u)).toBeLessThan(halfW);
    }
  });

  it('never goes airborne on flat ground', () => {
    // Regression: the ground test used to require a non-positive vertical
    // velocity, which made every climb and banked corner read as a jump.
    const frames = driveStraight(2.5);
    expect(frames.some((f) => f.airborne)).toBe(false);
  });
});

describe('the big stunt ramp', () => {
  it('launches the car high and far', () => {
    const frames = driveStraight(12);

    const airborne = frames.filter((f) => f.airborne);
    expect(airborne.length).toBeGreaterThan(0);

    const apex = Math.max(...frames.map((f) => f.height));
    // "Several car heights up" — the whole point of the headline jump.
    expect(apex).toBeGreaterThan(3.5);

    // Longest continuous stretch of air.
    let best = 0;
    let run = 0;
    for (const frame of frames) {
      run = frame.airborne ? run + FIXED_DT : 0;
      if (run > best) best = run;
    }
    expect(best).toBeGreaterThan(1.0);
    // Long enough to say "wooow", short enough that a kid does not get bored.
    expect(best).toBeLessThan(3.5);
  });

  it('keeps the car fast through the jump instead of killing its speed', () => {
    const frames = driveStraight(12);
    const firstAir = frames.findIndex((f) => f.airborne);
    expect(firstAir).toBeGreaterThan(0);

    const approach = frames[firstAir - 1]!.speedKmh;
    // Find the frame it lands on.
    let landing = firstAir;
    while (landing < frames.length && frames[landing]!.airborne) landing++;

    const after = frames[Math.min(landing + 6, frames.length - 1)]!.speedKmh;
    expect(approach).toBeGreaterThan(70);
    // The plane projection preserves speed, so a clean jump should cost little.
    expect(after).toBeGreaterThan(approach * 0.6);
  });

  it('lands the car back on the track, not in the scenery', () => {
    const frames = driveStraight(12);
    const halfW = track_halfWidth();
    const last = frames[frames.length - 1]!;
    expect(Math.abs(last.u)).toBeLessThan(halfW);
    expect(last.airborne).toBe(false);
  });
});

describe('jumping', () => {
  it('produces a clear hop on flat ground', () => {
    const track = new TrackRuntime(jungle01, 3);
    const car = createVehicleState(lightning, 0, true);
    const grid = jungle01.startGrid[0]!;
    const spot = track.worldAt(grid.s, grid.u);
    placeVehicle(car, spot.x, spot.y, spot.z, track.spline.headingAt(grid.s));
    track.project(car);

    const inp = createInput();
    inp.throttle = 1;
    inp.jumpPressed = true;

    let apex = 0;
    for (let i = 0; i < 90; i++) {
      vehicleStep(car, lightning.handling, inp, track, FIXED_DT);
      inp.jumpPressed = false;
      apex = Math.max(apex, car.pos.y - T.car.rideHeight - car.groundY);
    }

    expect(apex).toBeGreaterThan(1.5);
    expect(apex).toBeLessThan(6);
    expect(car.onGround).toBe(true); // and it comes back down
  });
});

/**
 * Nose-first into the barrier, gas held. The wall cancels the forward speed
 * every step, so this is the state a seven-year-old actually gets into: parked
 * against the rail, foot down, going nowhere.
 */
function wedgeIntoWall(seconds = 2.5) {
  const track = new TrackRuntime(jungle01, 3);
  const car = createVehicleState(lightning, 0, true);

  // Middle of the start straight, turned 90° so the car drives at the wall
  // rather than along it.
  const START_S = 0.06;
  const spot = track.worldAt(START_S, 0);
  placeVehicle(car, spot.x, spot.y, spot.z, track.spline.headingAt(START_S) - Math.PI / 2);
  track.project(car);

  const inp = createInput();
  inp.throttle = 1;
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
    vehicleStep(car, lightning.handling, inp, track, FIXED_DT);
  }

  return { track, car, inp };
}

/** Runs the sim on for `seconds` with whatever input is currently set. */
function run(
  ctx: ReturnType<typeof wedgeIntoWall>,
  seconds: number,
): ReturnType<typeof wedgeIntoWall> {
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
    vehicleStep(ctx.car, lightning.handling, ctx.inp, ctx.track, FIXED_DT);
  }
  return ctx;
}

describe('stuck against a wall', () => {
  it('really does end up pinned there', () => {
    const { track, car } = wedgeIntoWall();
    const limit = track.halfWidthAt(car.s) - car.radius * 0.5;

    expect(Math.abs(car.u)).toBeGreaterThan(limit - 0.5);
    // Going nowhere: the barrier eats the throttle as fast as it is applied.
    expect(Math.hypot(car.vel.x, car.vel.z)).toBeLessThan(5);
  });

  it('can still steer out of it, which is the whole point', () => {
    // Regression: steering authority faded with forward speed, and a car
    // buried in a wall HAS no forward speed — so the one input that could free
    // it was the one the wall had already taken away. Gas plus full lock left
    // the car sitting there, and reverse was the only way out.
    const ctx = wedgeIntoWall();
    const stuckYaw = ctx.car.yaw;
    const stuckX = ctx.car.pos.x;
    const stuckZ = ctx.car.pos.z;

    // Full lock, gas still down — exactly what a kid does.
    ctx.inp.steer = 1;
    run(ctx, 1.2);
    expect(Math.abs(angleDelta(stuckYaw, ctx.car.yaw))).toBeGreaterThan(0.8);

    // ... and having turned, it drives off under its own throttle.
    run(ctx, 0.8);
    expect(Math.hypot(ctx.car.pos.x - stuckX, ctx.car.pos.z - stuckZ)).toBeGreaterThan(10);
    expect(Math.hypot(ctx.car.vel.x, ctx.car.vel.z)).toBeGreaterThan(8);
  });

  it('turns both ways', () => {
    const right = wedgeIntoWall();
    const rightStart = right.car.yaw;
    right.inp.steer = 1;
    run(right, 1.0);

    const left = wedgeIntoWall();
    const leftStart = left.car.yaw;
    left.inp.steer = -1;
    run(left, 1.0);

    const turnedRight = angleDelta(rightStart, right.car.yaw);
    const turnedLeft = angleDelta(leftStart, left.car.yaw);
    expect(Math.sign(turnedRight)).toBe(-Math.sign(turnedLeft));
    expect(Math.abs(turnedRight)).toBeGreaterThan(0.5);
    expect(Math.abs(turnedLeft)).toBeGreaterThan(0.5);
  });

  it('is off by default-tuning value pivotSteer = 0', () => {
    // The knob is a knob: a game director can put the old behaviour back.
    T.car.pivotSteer = 0;
    T.car.wallRelease = 0;

    const ctx = wedgeIntoWall();
    const stuckYaw = ctx.car.yaw;
    ctx.inp.steer = 1;
    run(ctx, 1.2);

    expect(Math.abs(angleDelta(stuckYaw, ctx.car.yaw))).toBeLessThan(0.2);
  });

  it('does not let a stopped car pirouette in the middle of the road', () => {
    // The pivot floor must not turn into free on-the-spot spinning: with no
    // throttle and no wall, a stationary car still ignores the wheel.
    const track = new TrackRuntime(jungle01, 3);
    const car = createVehicleState(lightning, 0, true);
    const spot = track.worldAt(0.06, 0);
    placeVehicle(car, spot.x, spot.y, spot.z, track.spline.headingAt(0.06));
    track.project(car);

    const inp = createInput();
    inp.steer = 1;
    const startYaw = car.yaw;
    for (let i = 0; i < 90; i++) vehicleStep(car, lightning.handling, inp, track, FIXED_DT);

    expect(Math.abs(angleDelta(startYaw, car.yaw))).toBeLessThan(0.05);
  });
});

function track_halfWidth(): number {
  const track = new TrackRuntime(jungle01, 3);
  return track.halfWidthAt(0.1);
}
