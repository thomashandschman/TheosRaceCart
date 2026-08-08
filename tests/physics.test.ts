/**
 * Headless driving simulation. No renderer, no AI, no browser — the physics
 * layer is pure by design so the actual feel of the car can be measured rather
 * than eyeballed.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { T, resetTuning } from '../src/config/tuning';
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

function track_halfWidth(): number {
  const track = new TrackRuntime(jungle01, 3);
  return track.halfWidthAt(0.1);
}
