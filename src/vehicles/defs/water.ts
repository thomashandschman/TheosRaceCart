import type { VehicleDef } from '../VehicleDef';

/** Jumps highest and turns tightest — the stunt car. */
const water: VehicleDef = {
  id: 'water',
  nameDe: 'Wasserauto',
  driverDe: 'Wasserfahrer',
  element: 'water',
  handling: {
    maxSpeedMul: 1.0,
    accelMul: 1.02,
    brakeMul: 1.02,
    gripMul: 1.04,
    driftGripMul: 1.0,
    steerMul: 1.05,
    jumpMul: 1.16,
    massMul: 1.0,
    healthMul: 1.0,
  },
  visual: { body: 'boat', topper: 'waves', wheelRadius: 0.42, scale: 1.0 },
  blurbDe: 'Springt am höchsten und fährt die engsten Kurven.',
};

export default water;
