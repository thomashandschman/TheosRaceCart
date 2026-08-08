import { describe, expect, it } from 'vitest';
import { TrackRuntime } from '../src/track/TrackRuntime';
import jungle01 from '../src/track/tracks/jungle01';
import type { GroundHit } from '../src/physics/types';

const hit = (): GroundHit => ({ hit: false, y: 0, nx: 0, ny: 1, nz: 0, surfaceVy: 0 });

describe('jungle01 geometry', () => {
  const track = new TrackRuntime(jungle01, 3);

  it('is roughly a kilometre round', () => {
    expect(track.spline.length).toBeGreaterThan(700);
    expect(track.spline.length).toBeLessThan(1600);
  });

  it('has a dead straight start, so a car with no steering stays on it', () => {
    // The grid, the finish line, the big ramp and its landing zone all have to
    // share one heading, or a kid who never touches the wheel drifts into a
    // barrier before reaching the jump.
    const h0 = track.spline.headingAt(0.09);
    for (let s = 0.052; s <= 0.184; s += 0.004) {
      expect(Math.abs(track.spline.headingAt(s) - h0)).toBeLessThan(0.03);
    }
  });

  it('keeps the grid, finish line, big ramp and landing zone on that straight', () => {
    const STRAIGHT_START = 0.052;
    const STRAIGHT_END = 0.184;

    for (const slot of jungle01.startGrid) {
      expect(slot.s).toBeGreaterThan(STRAIGHT_START);
      expect(slot.s).toBeLessThan(jungle01.finishS);
    }
    expect(jungle01.finishS).toBeLessThan(STRAIGHT_END);

    const big = jungle01.ramps?.find((r) => r.big);
    expect(big).toBeDefined();
    if (!big) return;

    expect(big.s).toBeGreaterThan(jungle01.finishS);
    const rampEndS = big.s + big.size[0] / track.spline.length;
    expect(rampEndS).toBeLessThan(STRAIGHT_END);
    // The landing zone has to be long enough to actually land the jump in.
    const landingMetres = (STRAIGHT_END - rampEndS) * track.spline.length;
    expect(landingMetres).toBeGreaterThan(60);
  });

  it('projects a point back to the track coordinate it came from', () => {
    for (const [s, u] of [
      [0.05, -3.4],
      [0.3, 2.0],
      [0.62, -5.0],
      [0.91, 0],
    ] as const) {
      const world = track.worldAt(s, u);
      const back = track.spline.project(world.x, world.z, -1);
      expect(Math.abs(back.s - s)).toBeLessThan(0.01);
      expect(back.u).toBeCloseTo(u, 0);
    }
  });
});

describe('ground probe', () => {
  const track = new TrackRuntime(jungle01, 3);

  it('finds the road under a car on the racing line', () => {
    const out = hit();
    const p = track.worldAt(0.05, -3.4);
    track.groundAt(p.x, p.y + 2, p.z, -1, out);
    expect(out.hit).toBe(true);
    expect(out.y).toBeCloseTo(p.y, 1);
    expect(out.ny).toBeGreaterThan(0.9); // essentially flat
  });

  it('finds the big ramp and reports a climbing surface', () => {
    const ramp = track.ramps.find((r) => r.def.big);
    expect(ramp).toBeDefined();
    if (!ramp) return;

    const out = hit();
    const heights: number[] = [];

    // Walk up the ramp's centre line, in the ramp's own local space.
    for (let t = 0.05; t <= 1; t += 0.05) {
      const lx = t * ramp.len;
      const x = ramp.x + ramp.ax * lx;
      const z = ramp.z + ramp.az * lx;
      track.groundAt(x, 6, z, -1, out);
      heights.push(out.y);
    }

    // It must actually rise, and reach close to the authored lip height.
    expect(heights[0]!).toBeLessThan(0.6);
    expect(heights[heights.length - 1]!).toBeGreaterThan(ramp.height * 0.9);
    for (let i = 1; i < heights.length; i++) {
      expect(heights[i]!).toBeGreaterThanOrEqual(heights[i - 1]! - 1e-6);
    }
  });

  it('puts the big ramp where a car leaving the grid will actually drive', () => {
    const ramp = track.ramps.find((r) => r.def.big);
    expect(ramp).toBeDefined();
    if (!ramp) return;

    // Grid slot 0, driven straight ahead: does it pass through the footprint?
    const grid = jungle01.startGrid[0]!;
    const start = track.worldAt(grid.s, grid.u);
    const heading = track.spline.headingAt(grid.s);
    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);

    let bestHeight = 0;
    const out = hit();
    for (let d = 0; d < 400; d += 0.5) {
      const x = start.x + fwdX * d;
      const z = start.z + fwdZ * d;
      track.groundAt(x, 8, z, -1, out);
      bestHeight = Math.max(bestHeight, out.y);
    }

    expect(bestHeight).toBeGreaterThan(ramp.height * 0.8);
  });
});

describe('soft walls', () => {
  const track = new TrackRuntime(jungle01, 3);

  it('pushes a car back inside without stopping it dead', () => {
    const halfW = track.halfWidthAt(0.05);
    const p = track.worldAt(0.05, halfW + 4);
    const heading = track.spline.headingAt(0.05);

    const car = {
      pos: { x: p.x, y: p.y, z: p.z },
      vel: { x: -Math.sin(heading) * 25, y: 0, z: -Math.cos(heading) * 25 },
      radius: 1.05,
      s: 0.05,
      u: halfW + 4,
      splineHint: -1,
    } as never as import('../src/physics/types').VehicleState;

    track.project(car);
    track.resolveBounds(car, 0.94, 1.6);

    expect(Math.abs(car.u)).toBeLessThanOrEqual(halfW);
    // Grazing a wall must not scrub the speed away, or a kid gets stuck.
    expect(Math.hypot(car.vel.x, car.vel.z)).toBeGreaterThan(20);
  });
});
