import type { VehicleDef } from '../VehicleDef';

/** Best acceleration, loves to drift, decent weight. The all-rounder brawler. */
const fire: VehicleDef = {
  id: 'fire',
  nameDe: 'Feuerauto',
  driverDe: 'Feuerfahrer',
  element: 'fire',
  handling: {
    maxSpeedMul: 1.02,
    accelMul: 1.14,
    brakeMul: 1.0,
    gripMul: 0.92,
    driftGripMul: 1.12,
    steerMul: 0.98,
    jumpMul: 1.0,
    massMul: 1.05,
    healthMul: 1.0,
  },
  visual: { body: 'muscle', topper: 'flames', wheelRadius: 0.44, scale: 1.02 },
  blurbDe: 'Zieht am besten an und driftet super weit.',
};

export default fire;
