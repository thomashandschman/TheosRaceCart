import { describe, expect, it } from 'vitest';
import { driveValue } from '../src/input/DriveLever';
import { T } from '../src/config/tuning';

/**
 * The lever replaced a separate gas and brake button, and it has exactly one
 * way to be catastrophically wrong: inverted. Pushing up would then reverse the
 * car into the field on the start line, and nothing in a headless run notices
 * that on its own. Hence the sign assertions.
 *
 * `dy` is measured the way the DOM measures it — clientY grows DOWNWARDS — so
 * a negative dy means the thumb is ABOVE the middle of the lever.
 */
describe('drive lever', () => {
  const HALF = 50;

  it('does nothing when the thumb is in the middle', () => {
    expect(driveValue(0, HALF)).toBe(0);
  });

  it('drives forwards when pushed up', () => {
    expect(driveValue(-HALF, HALF)).toBeGreaterThan(0);
  });

  it('reverses when pulled down', () => {
    expect(driveValue(HALF, HALF)).toBeLessThan(0);
  });

  it('reaches full throw at both ends', () => {
    expect(driveValue(-HALF, HALF)).toBe(1);
    expect(driveValue(HALF, HALF)).toBe(-1);
  });

  it('saturates before the end stop, so a shove always gives everything', () => {
    // Everything past `driveFullThrow` of the travel is already full.
    const justInside = -HALF * (T.input.driveFullThrow + 0.01);
    expect(driveValue(justInside, HALF)).toBe(1);
  });

  it('has a neutral band, so a resting thumb does not creep the car forward', () => {
    const insideDeadzone = -HALF * (T.input.driveDeadzone * 0.5);
    expect(driveValue(insideDeadzone, HALF)).toBe(0);
  });

  it('is analog in between', () => {
    const half = driveValue(-HALF * ((T.input.driveDeadzone + T.input.driveFullThrow) / 2), HALF);
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.7);
  });

  it('clamps beyond the end of the slab rather than running away', () => {
    expect(driveValue(-HALF * 10, HALF)).toBe(1);
    expect(driveValue(HALF * 10, HALF)).toBe(-1);
  });

  it('survives a zero-height lever, which is what an unlaid-out DOM reports', () => {
    expect(Number.isFinite(driveValue(0, 0))).toBe(true);
  });
});
