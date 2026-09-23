/**
 * Slider ranges for the dev panel, keyed by dotted path.
 *
 * Anything not listed here falls back to [v * 0.1, v * 3], which is a
 * reasonable default. The entries below exist where that default would be
 * wrong — booleans, values whose useful range does not scale with the default,
 * and knobs where a seven-year-old should be allowed to go somewhere silly.
 */

export interface RangeDef {
  min: number;
  max: number;
  step: number;
}

export const RANGES: Record<string, RangeDef> = {
  // Let the game director make the car genuinely ridiculous.
  'car.maxSpeed': { min: 10, max: 90, step: 1 },
  'car.accel': { min: 5, max: 90, step: 1 },
  'car.brake': { min: 5, max: 120, step: 1 },
  'car.jumpV': { min: 3, max: 34, step: 0.5 },
  'car.steerRate': { min: 0.5, max: 6, step: 0.05 },
  'car.steerHiScale': { min: 0.05, max: 1, step: 0.01 },
  // 0 restores the old behaviour: no turning at all once you are stopped.
  'car.pivotSteer': { min: 0, max: 1, step: 0.05 },
  'car.wallRelease': { min: 0, max: 6, step: 0.1 },
  'car.wallReleaseSpd': { min: 0, max: 10, step: 0.5 },
  'car.gripLat': { min: 1, max: 26, step: 0.25 },
  'car.gripDrift': { min: 0.2, max: 12, step: 0.1 },
  'car.driftYawMul': { min: 1, max: 3.5, step: 0.05 },
  'car.landAlign': { min: 0, max: 1, step: 0.05 },

  'sim.gravity': { min: 4, max: 70, step: 0.5 },
  'sim.hz': { min: 30, max: 120, step: 30 },

  'ramp.launchBoost': { min: 1, max: 3, step: 0.05 },
  'ramp.movingHeight': { min: 1, max: 18, step: 0.5 },

  'crash.shoveForce': { min: 0, max: 45, step: 0.5 },
  'crash.restitution': { min: 0, max: 1.2, step: 0.02 },
  'crash.hitStop': { min: 0, max: 0.35, step: 0.01 },

  'mega.duration': { min: 2, max: 40, step: 0.5 },
  'mega.speedMul': { min: 1, max: 4, step: 0.05 },
  'mega.crashMul': { min: 1, max: 15, step: 0.25 },
  'mega.flyEnabled': { min: 0, max: 1, step: 1 },
  'mega.flyMaxAltitude': { min: 3, max: 70, step: 1 },

  'attack.slowFactor': { min: 0.1, max: 1, step: 0.05 },
  'attack.maxAmmo': { min: 1, max: 12, step: 1 },

  'race.laps': { min: 1, max: 9, step: 1 },
  'race.aiCount': { min: 0, max: 3, step: 1 },
  'race.countdown': { min: 0, max: 6, step: 1 },
  'race.rubberband': { min: 0, max: 0.6, step: 0.02 },

  'ai.speedMul': { min: 0.4, max: 1.4, step: 0.02 },
  'ai.corneringCaution': { min: 0.4, max: 2, step: 0.05 },
  'ai.mistakeChance': { min: 0, max: 0.5, step: 0.01 },

  'perf.dprCap': { min: 1, max: 3, step: 0.25 },

  'input.buttonRamp': { min: 1, max: 14, step: 0.1 },
  'input.buttonReturn': { min: 1, max: 25, step: 0.5 },
  'input.buttonKick': { min: 0, max: 1, step: 0.02 },
  'input.dragFullLockPx': { min: 25, max: 260, step: 5 },
  'input.dragReturn': { min: 1, max: 30, step: 0.5 },
  'input.tiltFullLockDeg': { min: 8, max: 60, step: 1 },
  'input.tiltSmoothing': { min: 2, max: 30, step: 0.5 },
  'input.driveDeadzone': { min: 0, max: 0.4, step: 0.01 },
  'input.driveFullThrow': { min: 0.3, max: 1, step: 0.02 },
  'input.driveReturn': { min: 2, max: 40, step: 0.5 },
};

/** Sections the panel shows first — the ones a game director actually wants. */
export const SECTION_ORDER = [
  'input',
  'car',
  'mega',
  'ramp',
  'crash',
  'race',
  'attack',
  'items',
  'health',
  'ai',
  'camera',
  'sim',
  'fx',
  'perf',
];

/** German labels, so the panel is usable by the person it is built for. */
export const SECTION_LABELS: Record<string, string> = {
  input: '🕹️ Steuerung',
  car: '🚗 Auto',
  mega: '⭐ Mega-Modus',
  ramp: '🛹 Rampen',
  crash: '💥 Crashs',
  race: '🏁 Rennen',
  attack: '🎯 Attacken',
  items: '📦 Items',
  health: '❤️ Leben',
  ai: '🤖 Gegner',
  camera: '🎥 Kamera',
  sim: '🌍 Physik',
  fx: '✨ Effekte',
  perf: '⚙️ Leistung',
};

export function rangeFor(path: string, value: number): RangeDef {
  const explicit = RANGES[path];
  if (explicit) return explicit;

  if (value === 0) return { min: 0, max: 1, step: 0.01 };
  const max = Math.abs(value) * 3;
  const min = value < 0 ? max * -1 : 0;
  const step = max > 20 ? 0.5 : max > 2 ? 0.05 : 0.005;
  return { min, max, step };
}
