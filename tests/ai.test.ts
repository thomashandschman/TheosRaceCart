/**
 * The AI has to steer TOWARD the racing line. That sounds too obvious to test —
 * but it depends on the same sign convention that was inverted for the player's
 * controls, and an AI steering the wrong way would look like "bad AI" rather
 * than like a bug.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { AiDriver } from '../src/ai/AiDriver';
import { T, resetTuning } from '../src/config/tuning';
import { FIXED_DT } from '../src/core/loop';
import { vehicleStep } from '../src/physics/vehicleStep';
import { TrackRuntime } from '../src/track/TrackRuntime';
import jungle01 from '../src/track/tracks/jungle01';
import { createVehicleState, placeVehicle } from '../src/vehicles/createVehicleState';
import fire from '../src/vehicles/defs/fire';

function spawnAi(startS: number, startU: number) {
  const track = new TrackRuntime(jungle01, 3);
  const car = createVehicleState(fire, 1, false);
  const spot = track.worldAt(startS, startU);
  placeVehicle(car, spot.x, spot.y, spot.z, track.spline.headingAt(startS));
  track.project(car);
  const driver = new AiDriver(car, track, 4242);
  return { track, car, driver };
}

function run(
  seconds: number,
  ctx: ReturnType<typeof spawnAi>,
  each?: () => void,
): void {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    ctx.driver.update(FIXED_DT, [ctx.car]);
    vehicleStep(ctx.car, fire.handling, ctx.driver.input, ctx.track, FIXED_DT);
    each?.();
  }
}

beforeEach(() => {
  resetTuning();
});

describe('ai driver', () => {
  it('steers back toward the middle when it starts off to one side', () => {
    for (const startU of [-6, 6]) {
      const ctx = spawnAi(0.06, startU);
      run(4, ctx);
      // It should have closed most of the gap rather than drifting further out.
      expect(Math.abs(ctx.car.u)).toBeLessThan(Math.abs(startU));
    }
  });

  it('drives forward and makes progress around the track', () => {
    const ctx = spawnAi(0.06, 0);
    const startS = ctx.car.s;
    run(6, ctx);
    expect(ctx.car.s).toBeGreaterThan(startS);
    expect(Math.hypot(ctx.car.vel.x, ctx.car.vel.z)).toBeGreaterThan(10);
  });

  it('stays on the track through a full lap', () => {
    const ctx = spawnAi(0.06, 0);
    let worstOffset = 0;
    // Long enough to get well past the first corners.
    run(45, ctx, () => {
      worstOffset = Math.max(worstOffset, Math.abs(ctx.car.u) - ctx.track.halfWidthAt(ctx.car.s));
    });
    // Never more than a car's width outside the barriers, and still moving.
    expect(worstOffset).toBeLessThan(1.5);
    expect(ctx.car.s).not.toBe(0.06);
    expect(Math.hypot(ctx.car.vel.x, ctx.car.vel.z)).toBeGreaterThan(5);
  });

  it('slows down for corners rather than holding full throttle everywhere', () => {
    const ctx = spawnAi(0.28, 0); // in the right-hand sweeper
    let sawPartialThrottle = false;
    run(6, ctx, () => {
      if (ctx.driver.input.throttle < T.ai.throttleSkill) sawPartialThrottle = true;
    });
    expect(sawPartialThrottle).toBe(true);
  });
});
