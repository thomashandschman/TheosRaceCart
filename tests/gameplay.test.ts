/**
 * Mega mode, destruction/repair, and car-vs-car crashes.
 *
 * These are the features that are hardest to check by playing — you have to
 * engineer the situation — so they are the ones most worth pinning down here.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { T, resetTuning } from '../src/config/tuning';
import { FIXED_DT } from '../src/core/loop';
import { resetFreeze } from '../src/core/time';
import { clearEvents } from '../src/core/events';
import { resolveCollisions } from '../src/physics/collision';
import { createInput, type VehicleState } from '../src/physics/types';
import { vehicleStep } from '../src/physics/vehicleStep';
import { activateMega, canActivateMega, updateMega } from '../src/modes/MegaMode';
import { updateDestruction } from '../src/modes/Destruction';
import { TrackRuntime } from '../src/track/TrackRuntime';
import jungle01 from '../src/track/tracks/jungle01';
import { createVehicleState, placeVehicle } from '../src/vehicles/createVehicleState';
import lightning from '../src/vehicles/defs/lightning';
import slime from '../src/vehicles/defs/slime';
import type { VehicleDef } from '../src/vehicles/VehicleDef';

/** Particle sink, so the modes can be exercised without a renderer. */
const noParticles = {
  object: null as never,
  spawn: () => {},
  burst: () => {},
  update: () => {},
  clear: () => {},
  dispose: () => {},
};

function spawn(track: TrackRuntime, def: VehicleDef, slot: number, s: number, u: number) {
  const car = createVehicleState(def, slot, slot === 0);
  const spot = track.worldAt(s, u);
  placeVehicle(car, spot.x, spot.y, spot.z, track.spline.headingAt(s));
  track.project(car);
  return car;
}

/** Runs the car forward at full throttle for a while. */
function run(
  car: VehicleState,
  def: VehicleDef,
  track: TrackRuntime,
  seconds: number,
  each?: (t: number) => void,
) {
  const inp = createInput();
  inp.throttle = 1;
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    vehicleStep(car, def.handling, inp, track, FIXED_DT);
    each?.(i * FIXED_DT);
  }
}

beforeEach(() => {
  resetTuning();
  resetFreeze();
  clearEvents();
});

describe('mega mode', () => {
  it('needs a charge, then makes the car dramatically faster', () => {
    const track = new TrackRuntime(jungle01, 3);

    const plain = spawn(track, lightning, 0, 0.06, 0);
    run(plain, lightning, track, 6);
    const plainSpeed = Math.hypot(plain.vel.x, plain.vel.z);

    const mega = spawn(track, lightning, 0, 0.06, 0);
    expect(canActivateMega(mega)).toBe(false); // no star yet

    mega.megaCharge = 1;
    expect(activateMega(mega, 'lightning')).toBe(true);
    expect(mega.mega).toBe(true);
    expect(mega.megaCharge).toBe(0); // the star is consumed

    run(mega, lightning, track, 6, () => updateMega(mega, 'lightning', noParticles, FIXED_DT));
    const megaSpeed = Math.hypot(mega.vel.x, mega.vel.z);

    expect(megaSpeed).toBeGreaterThan(plainSpeed * 1.35);
  });

  it('lets the car fly, and brings it back down when it runs out', () => {
    const track = new TrackRuntime(jungle01, 3);
    const car = spawn(track, lightning, 0, 0.06, 0);
    car.megaCharge = 1;
    activateMega(car, 'lightning');

    const inp = createInput();
    inp.throttle = 1;
    inp.jumpHeld = true; // hold to climb

    let peak = 0;
    // Long enough to outlast the mega timer and land again.
    for (let i = 0; i < Math.round((T.mega.duration + 6) / FIXED_DT); i++) {
      vehicleStep(car, lightning.handling, inp, track, FIXED_DT);
      updateMega(car, 'lightning', noParticles, FIXED_DT);
      peak = Math.max(peak, car.pos.y - car.groundY);
    }

    expect(peak).toBeGreaterThan(10); // genuinely flying, not just a big jump
    expect(car.mega).toBe(false); // the timer ran out
    expect(car.flying).toBe(false);
    expect(car.onGround).toBe(true); // and it came back down
  });

  it('is not slowed by an attack while it is running', () => {
    const car = createVehicleState(lightning, 0, true);
    car.megaCharge = 1;
    car.slowTimer = 5;
    activateMega(car, 'lightning');
    expect(car.slowTimer).toBe(0);
  });
});

describe('destruction and the repair mega star', () => {
  it('never ends the race: the car explodes, is rebuilt, and drives on', () => {
    const track = new TrackRuntime(jungle01, 3);
    const car = spawn(track, lightning, 0, 0.3, 2);
    // Get it somewhere well away from the racing line first.
    run(car, lightning, track, 1);

    car.health = 0;
    const first = updateDestruction(car, 'lightning', track, noParticles, FIXED_DT);
    expect(first).toBe('destroyed');
    expect(car.ko).toBe(true);

    // Wreck phase, then the repair star, then the rebuild.
    let sawRepairStar = false;
    let sawRepaired = false;
    const steps = Math.round((T.health.koFreeze + T.health.repairTime + 1) / FIXED_DT);
    for (let i = 0; i < steps; i++) {
      const event = updateDestruction(car, 'lightning', track, noParticles, FIXED_DT);
      if (event === 'repairStar') sawRepairStar = true;
      if (event === 'repaired') sawRepaired = true;
    }

    expect(sawRepairStar).toBe(true);
    expect(sawRepaired).toBe(true);
    expect(car.ko).toBe(false);
    expect(car.health).toBe(car.maxHealth);
    // Brief mercy window so it is not immediately destroyed again.
    expect(car.invuln).toBeGreaterThan(0);

    // And it is back on the track facing the right way, not stuck in scenery.
    track.project(car);
    expect(Math.abs(car.u)).toBeLessThan(track.halfWidthAt(car.s));

    run(car, lightning, track, 2);
    expect(Math.hypot(car.vel.x, car.vel.z)).toBeGreaterThan(5);
  });

  it('leaves the driver visible during the wreck phase', () => {
    const track = new TrackRuntime(jungle01, 3);
    const car = spawn(track, lightning, 0, 0.3, 0);
    car.health = 0;
    updateDestruction(car, 'lightning', track, noParticles, FIXED_DT);
    expect(car.koTimer).toBeGreaterThan(0);
  });
});

describe('crashes', () => {
  it('pushes two overlapping cars apart', () => {
    const track = new TrackRuntime(jungle01, 3);
    const a = spawn(track, lightning, 0, 0.1, 0);
    const b = spawn(track, slime, 1, 0.1, 0.6); // deliberately overlapping

    const before = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
    a.vel.x = 12;
    b.vel.x = -12;
    resolveCollisions([a, b]);
    const after = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);

    expect(after).toBeGreaterThan(before);
  });

  it('lets the lighter car be shoved harder than the heavier one', () => {
    const track = new TrackRuntime(jungle01, 3);
    // Slime is the heavyweight, lightning the featherweight.
    const heavy = spawn(track, slime, 0, 0.1, 0);
    const light = spawn(track, lightning, 1, 0.1, 1.2);

    heavy.vel.x = 20;
    light.vel.x = 0;
    resolveCollisions([heavy, light]);

    expect(Math.abs(light.vel.x)).toBeGreaterThan(Math.abs(heavy.vel.x - 20));
  });

  it('shoves a drifting aggressor’s victim sideways — the ramp-knock move', () => {
    const track = new TrackRuntime(jungle01, 3);

    const measure = (drifting: boolean) => {
      const a = spawn(track, slime, 0, 0.1, 0);
      const b = spawn(track, lightning, 1, 0.1, 1.4);
      a.drifting = drifting;
      a.driftCharge = 1;
      a.vel.x = 14;
      resolveCollisions([a, b]);
      // Lateral component in the aggressor's own frame.
      const rx = Math.cos(a.yaw);
      const rz = -Math.sin(a.yaw);
      return Math.abs(b.vel.x * rx + b.vel.z * rz);
    };

    expect(measure(true)).toBeGreaterThan(measure(false) + 5);
  });

  it('does no damage while a car is invulnerable', () => {
    const track = new TrackRuntime(jungle01, 3);
    const a = spawn(track, slime, 0, 0.1, 0);
    const b = spawn(track, lightning, 1, 0.1, 1.2);
    b.invuln = 2;
    const health = b.health;

    a.vel.x = 30;
    resolveCollisions([a, b]);
    expect(b.health).toBe(health);
  });
});

describe('difficulty', () => {
  it('only ever scales the opponents, never the player’s own car', async () => {
    const { DIFFICULTIES } = await import('../src/config/difficulty');
    for (const difficulty of DIFFICULTIES) {
      expect(difficulty.patch.car).toBeUndefined();
      expect(difficulty.patch.mega).toBeUndefined();
      expect(difficulty.patch.ramp).toBeUndefined();
    }
  });
});
