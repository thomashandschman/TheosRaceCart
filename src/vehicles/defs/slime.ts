import type { VehicleDef } from '../VehicleDef';

/** Heaviest, grippiest, most health — wins every collision, slowest on top end. */
const slime: VehicleDef = {
  id: 'slime',
  nameDe: 'Schleimauto',
  driverDe: 'Schleimfahrer',
  element: 'slime',
  handling: {
    maxSpeedMul: 0.95,
    accelMul: 0.98,
    brakeMul: 1.08,
    gripMul: 1.14,
    driftGripMul: 0.88,
    steerMul: 0.94,
    jumpMul: 0.95,
    massMul: 1.28,
    healthMul: 1.18,
  },
  visual: { body: 'blob', topper: 'bubbles', wheelRadius: 0.46, scale: 1.05 },
  blurbDe: 'Schwer und klebt an der Strecke. Schubst alle weg.',
};

export default slime;
