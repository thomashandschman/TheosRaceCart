/**
 * ★ THE central config. Every tunable number in the game lives here.
 *
 * Requirement from the brief (§18): a seven-year-old game director must be able
 * to change how the game feels. That is only possible if each knob is ONE
 * scalar in ONE expression — which is also the main reason the physics is
 * hand-written instead of using a rigid-body solver, where "drift strength"
 * would be an emergent property of friction, mass and centre of gravity.
 *
 * TWO RULES:
 *
 * 1. Never destructure tuning into a captured local at construction time.
 *    Read through `T` at the use site, every step. `const C = T.car` inside a
 *    function body is fine — that is per-call. This costs nothing measurable
 *    and means every slider move is felt on the very next frame.
 *
 * 2. Vehicle and track data reference these as MULTIPLIERS, never absolutes.
 *    That way the global "speed" slider moves all four cars together while each
 *    car keeps its own character.
 */

export const DEFAULT_TUNING = {
  sim: {
    /** Physics rate. Changing this changes what every other number means. */
    hz: 60,
    gravity: 26, // 2.6x real: snappy arcade arcs that still look big
  },

  /**
   * Steering feel, per scheme. All three write the same `steer` value, so the
   * car itself never knows which one is in use.
   */
  input: {
    /** Buttons: how fast full lock builds, per second. */
    buttonRamp: 4.2,
    /** Buttons: how fast it returns to centre. Faster than it builds, so
     *  corrections feel crisp. */
    buttonReturn: 9,
    /** Buttons: immediate response on the first frame of a press, so the car
     *  never feels like it ignored you. */
    buttonKick: 0.3,

    /** Drag: thumb travel in CSS pixels for full lock. */
    dragFullLockPx: 95,
    dragDeadzone: 0.05,
    dragReturn: 14,

    /** Tilt: degrees of roll for full lock. */
    tiltFullLockDeg: 26,
    tiltDeadzone: 0.08,
    /** Accelerometers are noisy; this is what stops it feeling twitchy. */
    tiltSmoothing: 12,

    /** Drive lever: fraction of the travel around the middle that does nothing,
     *  so a thumb resting near neutral does not creep the car forward. */
    driveDeadzone: 0.12,
    /** Drive lever: fraction of the travel at which the throttle is already
     *  wide open. Below 1 on purpose — the lever stays analog, but shoving it
     *  forward always gives everything rather than needing a precise end stop. */
    driveFullThrow: 0.72,
    /** Drive lever: how fast it springs back to neutral once let go, per
     *  second. Fast: letting go has to mean the car stops driving. */
    driveReturn: 18,

    /** Controller: slop around the stick's centre. A worn or drifting stick
     *  needs more — and note that stick drift past this band counts as input,
     *  so it is also what stops a drifting pad from hiding the touch HUD. */
    padStickDeadzone: 0.14,
    /** Controller: deflection that already means full lock. Below 1 for the
     *  same reason as `driveFullThrow` — shoving the stick over must give
     *  everything without needing to find the exact rim. */
    padStickFullLock: 0.9,
    /** Controller: trigger travel that does nothing, so a finger resting on
     *  the trigger does not creep the car forward. */
    padTriggerDeadzone: 0.06,
  },

  car: {
    maxSpeed: 34, // -> 122 km/h on the HUD. Fast, still readable.
    maxReverse: 10,
    accel: 26, // tapers toward maxSpeed -> 0-100 km/h in ~2.4 s
    brake: 42, // stops hard; kids brake late
    reverseAccel: 14,
    coastDrag: 6.5, // lift-off deceleration
    dragQuad: 0.01, // v^2 term: what actually caps top speed smoothly

    steerRate: 2.7, // rad/s at full lock, low speed
    /**
     * THE most important kid-friendliness knob. Steering authority falls to
     * this fraction at top speed, which makes spinning out on a straight
     * impossible while keeping the hairpin sharp.
     */
    steerHiScale: 0.42,
    steerMinSpd: 3.5, // below this, steering fades out (no pivoting on the spot)

    gripLat: 11.0, // lateral velocity kill rate while gripping
    gripDrift: 3.0, // ... while drifting. Ratio ~3.7x = visible, controllable slide
    gripAir: 0.4,

    driftYawMul: 1.55, // drifting rotates faster -> feels powerful
    driftEnterSpd: 16,
    driftEnterSteer: 0.55,
    driftExitSteer: 0.3, // hysteresis, or the state strobes
    driftBoostCharge: 0.5, // per second of sustained drift
    driftBoostSpeed: 9,
    driftBoostTime: 1.1,

    jumpV: 11.0, // apex 2.33 m, air time 0.85 s
    jumpFwdKick: 1.5, // forward nudge so jumps clear gaps
    coyote: 0.12, // grace period after leaving the ground
    jumpCooldown: 0.22,
    airSteer: 1.3, // style-only spin while airborne

    /** Landing forgiveness: never punish a kid for a sideways landing. */
    landAlign: 0.55,
    landSpeedKeep: 0.97,

    rideHeight: 0.42,
    snapDist: 0.28, // stick-to-ground tolerance over crests and ramp lips
    probeUp: 2.0,
    probeLen: 6.0,

    radius: 1.05,
    mass: 1,
    wallScrub: 0.94, // speed kept when scraping a soft wall
    wallBounce: 1.6,
  },

  ramp: {
    /** Multiplies the vertical velocity you leave a tilted surface with. */
    launchBoost: 1.15,
    minLaunchSpeed: 6,
    /** Moving stunt ramps: rise out of the ground, hold, drop back. */
    movingRise: 2.2,
    movingHold: 1.4,
    movingFall: 1.6,
    movingHeight: 6,
  },

  crash: {
    restitution: 0.55,
    /** Sideways shove when the aggressor is drifting — the ramp-knock move. */
    shoveForce: 14,
    spin: 2.2,
    damagePerImpulse: 1.6,
    minDamageImpulse: 6,
    aggressorDamageMul: 0.35,
    shake: 1.0,
    hitStop: 0.07, // seconds of freeze on a big hit: comedy, not punishment
  },

  health: {
    max: 100,
    wallDamage: 2.5,
    koFreeze: 1.4, // wreck lies there before the repair star shows up
    repairTime: 1.3, // visible re-assembly animation
    invulnAfterRepair: 2.2,
    invulnAfterStart: 1.0,
  },

  mega: {
    duration: 9,
    speedMul: 1.7,
    accelMul: 1.9,
    crashMul: 4.0,
    flyEnabled: true,
    flyLift: 16,
    flyGravityMul: 0.25,
    flyMaxAltitude: 22,
    flyDrag: 0.9,
    fovBoost: 14,
    transformTime: 0.6,
  },

  attack: {
    cooldown: 1.6,
    projectileSpeed: 42,
    projectileLife: 2.2,
    projectileRadius: 1.4,
    slowFactor: 0.45,
    slowDuration: 1.8,
    damage: 12,
    homing: 2.0,
    maxAmmo: 3,
    /** Landing a hit is one of the ways to earn a mega star. */
    megaChargePerHit: 0.34,
  },

  items: {
    respawn: 6,
    megaStarChance: 0.18,
    pickupRadius: 2.4,
    ammoPerBox: 2,
  },

  race: {
    laps: 3,
    countdown: 3,
    aiCount: 3,
    /** How hard trailing cars are pulled back toward the pack. */
    rubberband: 0.12,
  },

  ai: {
    lookAheadBase: 9,
    lookAheadSpeedMul: 0.32,
    corneringCaution: 1.0,
    /** Fraction of full throttle the AI is willing to use. */
    throttleSkill: 0.85,
    steerSkill: 0.9,
    speedMul: 0.95,
    attackAggression: 0.5,
    shoveAggression: 0.5,
    rampSeekRadius: 18,
    mistakeChance: 0.05,
    reactionDelay: 0.18,
    recoverAfter: 2.5, // seconds stuck before it resets to the racing line
  },

  camera: {
    distance: 7.6,
    height: 3.1,
    lookAhead: 5.5,
    lookAheadSpeedMul: 0.42,
    followRate: 8.5,
    followRateAir: 12,
    yawRate: 7.0,
    yawRateDrift: 3.4, // lag more in a drift: you see the car's flank
    yawRateAir: 9.0,
    fov: 62,
    fovSpeedGain: 18,
    fovDrift: 5,
    shakeDecay: 6,
    roll: 0.35,
  },

  fx: {
    maxParticles: 400,
    driftSparkRate: 60,
    exhaustRate: 30,
    explosionParticles: 44,
    megaFlash: 0.35,
  },

  perf: {
    dprCap: 2,
    dprFloor: 1.0,
    /** Step down if the rolling average stays above this. */
    targetFrameMs: 19.2,
    /** Step back up only if it stays comfortably below this. */
    goodFrameMs: 16.4,
    downgradeAfter: 2.0, // seconds
    upgradeAfter: 10.0, // seconds; asymmetric on purpose, to avoid oscillation
  },
} as const;

/**
 * `as const` above narrows every value to its literal type, which is what we
 * want for deriving the shape but not for the live object — otherwise
 * `T.ai.speedMul = 0.82` would be a type error because the default happens to
 * be 0.95. Widen the leaves back to their base types.
 */
type Widen<T> = T extends number
  ? number
  : T extends boolean
    ? boolean
    : T extends string
      ? string
      : T;

type DeepMutable<T> = {
  -readonly [K in keyof T]: T[K] extends object ? DeepMutable<T[K]> : Widen<T[K]>;
};

export type Tuning = DeepMutable<typeof DEFAULT_TUNING>;

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

export type TuningPatch = DeepPartial<Tuning>;

function cloneTuning(): Tuning {
  return JSON.parse(JSON.stringify(DEFAULT_TUNING)) as Tuning;
}

/**
 * The LIVE object every module reads. Mutated in place by the dev panel, so
 * never hold a reference to a sub-object across frames.
 */
export const T: Tuning = cloneTuning();

export function resetTuning(): void {
  Object.assign(T, cloneTuning());
}
