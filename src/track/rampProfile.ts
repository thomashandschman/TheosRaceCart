/**
 * The shape of a ramp's driving surface, shared by the physics probe and the
 * mesh builder so the two can never disagree.
 *
 * It has to be an EASE-IN curve: gentle where the car meets it (a pure triangle
 * kicks hard and the lip clips the nose) and steepest at the lip, because the
 * slope at the lip is what the launch angle is made of. An ease-in-OUT curve
 * such as smoothstep flattens off at the top, so the car just rolls over a hump
 * and barely leaves the ground.
 */

/** Exponent: higher means a flatter approach and a steeper, more violent lip. */
export const RAMP_EXPONENT = 2.0;

/** @param t 0 at the ramp's foot, 1 at the lip. Returns 0..1 of its height. */
export function rampProfile(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.pow(x, RAMP_EXPONENT);
}

/** d(height fraction)/dt — the slope, in units of height per length. */
export function rampSlope(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return RAMP_EXPONENT * Math.pow(x, RAMP_EXPONENT - 1);
}
