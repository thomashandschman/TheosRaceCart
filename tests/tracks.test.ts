/**
 * Rules every world has to obey, applied to the whole registry.
 *
 * The point of this file is that "a new world is one new data file" stays true:
 * drop a track into `src/track/tracks/` and it is held to the same standards as
 * the first one, without anybody remembering to write tests for it.
 */
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/track/registry';
import { TrackRuntime } from '../src/track/TrackRuntime';
import type { GroundHit } from '../src/physics/types';

const hit = (): GroundHit => ({ hit: false, y: 0, nx: 0, ny: 1, nz: 0, surfaceVy: 0 });

it('registers more than one track, so the picker has something to pick', () => {
  expect(TRACKS.length).toBeGreaterThan(1);
  expect(new Set(TRACKS.map((t) => t.id)).size).toBe(TRACKS.length);
});

describe.each(TRACKS.map((def) => [def.id, def] as const))('%s', (_id, def) => {
  const track = new TrackRuntime(def, 3);

  it('has a name, an emoji and a blurb for the selection screen', () => {
    expect(def.nameDe.length).toBeGreaterThan(2);
    expect(def.emoji.length).toBeGreaterThan(0);
    expect(def.blurbDe.length).toBeGreaterThan(10);
  });

  it('is a race-length lap', () => {
    expect(track.spline.length).toBeGreaterThan(700);
    expect(track.spline.length).toBeLessThan(1600);
  });

  it('never folds back on itself', () => {
    // A centreline that comes close to itself breaks the single projection the
    // whole game is built on: lap counting, walls and the AI line would all
    // start snapping to the wrong side of the track.
    for (let s = 0; s < 1; s += 0.01) {
      for (const u of [-5, 0, 5]) {
        const world = track.worldAt(s, u);
        const back = track.spline.project(world.x, world.z, -1);
        const ds = Math.min(Math.abs(back.s - s), 1 - Math.abs(back.s - s));
        expect(ds).toBeLessThan(0.02);
      }
    }
  });

  it('starts the grid on a straight, behind the finish line', () => {
    const finishHeading = track.spline.headingAt(def.finishS);
    for (const slot of def.startGrid) {
      expect(slot.s).toBeGreaterThan(0);
      expect(slot.s).toBeLessThan(def.finishS);
      // A car that never touches the wheel has to stay on the road.
      expect(Math.abs(track.spline.headingAt(slot.s) - finishHeading)).toBeLessThan(0.05);
      expect(Math.abs(slot.u)).toBeLessThan(track.halfWidthAt(slot.s));
    }
  });

  it('puts the big ramp where a car leaving the grid will drive into it', () => {
    const ramp = track.ramps.find((r) => r.def.big);
    expect(ramp).toBeDefined();
    if (!ramp) return;

    const grid = def.startGrid[0]!;
    const start = track.worldAt(grid.s, grid.u);
    const heading = track.spline.headingAt(grid.s);
    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);

    let bestHeight = 0;
    const out = hit();
    for (let d = 0; d < 400; d += 0.5) {
      track.groundAt(start.x + fwdX * d, 8, start.z + fwdZ * d, -1, out);
      bestHeight = Math.max(bestHeight, out.y);
    }
    expect(bestHeight).toBeGreaterThan(ramp.height * 0.8);
  });

  it('leaves a straight landing zone after the big ramp', () => {
    const big = def.ramps?.find((r) => r.big);
    expect(big).toBeDefined();
    if (!big) return;

    const rampEndS = big.s + big.size[0] / track.spline.length;
    const heading = track.spline.headingAt(rampEndS);

    // Walk forward until the track turns; that is where the landing zone ends.
    let straightMetres = 0;
    for (let d = 0; d < 200; d += 2) {
      const s = rampEndS + d / track.spline.length;
      if (Math.abs(track.spline.headingAt(s) - heading) > 0.06) break;
      straightMetres = d;
    }
    expect(straightMetres).toBeGreaterThan(60);
  });

  it('keeps every item and prop in a sane place', () => {
    for (const item of def.items ?? []) {
      expect(item.s).toBeGreaterThanOrEqual(0);
      expect(item.s).toBeLessThan(1);
      // Pickups must be reachable without leaving the road.
      expect(Math.abs(item.u)).toBeLessThan(track.halfWidthAt(item.s));
    }
    for (const prop of def.props ?? []) {
      expect(prop.s).toBeGreaterThanOrEqual(0);
      expect(prop.s).toBeLessThan(1);
      // ... and scenery must never be ON the road.
      if (prop.type !== 'arch') {
        expect(Math.abs(prop.u)).toBeGreaterThan(track.halfWidthAt(prop.s));
      }
    }
  });

  it('stays inside the draw-call budget for props', () => {
    // One InstancedMesh per prop type, so the type COUNT is a draw-call count.
    const types = new Set((def.props ?? []).map((p) => p.type));
    expect(types.size).toBeLessThanOrEqual(9);
  });

  it('derives enough checkpoints to block driving the lap backwards', () => {
    expect(def.checkpointCount).toBeGreaterThanOrEqual(4);
  });
});
