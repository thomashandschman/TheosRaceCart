import { describe, expect, it } from 'vitest';
import { tiltAxis } from '../src/input/steering/TiltSteering';

/**
 * The tilt axis was wrong on the first attempt — tilting the phone left steered
 * right — and no headless test can notice that on its own. These pin the sign
 * that was verified by actually holding a phone, so it cannot drift back.
 *
 * Convention: a positive result means "steer right".
 */
describe('tilt axis', () => {
  // Established on a real device: in landscape at 90°, rolling the phone to the
  // left reports a NEGATIVE beta.
  const ROLLED_LEFT_BETA = -20;

  it('steers left when the phone is tilted left (landscape 90°)', () => {
    expect(tiltAxis(ROLLED_LEFT_BETA, 0, 90)).toBeLessThan(0);
  });

  it('steers right when the phone is tilted right (landscape 90°)', () => {
    expect(tiltAxis(-ROLLED_LEFT_BETA, 0, 90)).toBeGreaterThan(0);
  });

  it('flips sign for the other landscape orientation', () => {
    // The phone is physically upside down relative to 90°, so the same beta has
    // to mean the opposite steering direction.
    expect(Math.sign(tiltAxis(ROLLED_LEFT_BETA, 0, 270))).toBe(
      -Math.sign(tiltAxis(ROLLED_LEFT_BETA, 0, 90)),
    );
  });

  it('falls back to gamma in portrait, so calibration still reacts', () => {
    expect(tiltAxis(0, 15, 0)).toBe(15);
    expect(tiltAxis(0, 15, 180)).toBe(15);
  });

  it('is centred when the phone is held level', () => {
    // Math.abs, because negating a zero yields -0, which is numerically the
    // same thing but not Object.is-equal to +0.
    for (const angle of [0, 90, 180, 270]) {
      expect(Math.abs(tiltAxis(0, 0, angle))).toBe(0);
    }
  });
});
