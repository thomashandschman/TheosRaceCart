import type { VehicleDef } from '../VehicleDef';

/** Fastest top speed, twitchiest steering, lightest — so it gets shoved around. */
const lightning: VehicleDef = {
  id: 'lightning',
  nameDe: 'Blitzauto',
  driverDe: 'Blitzfahrer',
  element: 'lightning',
  handling: {
    maxSpeedMul: 1.08,
    accelMul: 1.05,
    brakeMul: 0.95,
    gripMul: 0.96,
    driftGripMul: 1.0,
    steerMul: 1.08,
    jumpMul: 1.0,
    massMul: 0.9,
    healthMul: 0.92,
  },
  visual: { body: 'wedge', topper: 'bolts', wheelRadius: 0.4, scale: 1.0 },
  blurbDe: 'Am schnellsten geradeaus. Leicht — pass auf beim Rammen!',
};

export default lightning;
