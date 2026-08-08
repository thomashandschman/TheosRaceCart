/**
 * Steering is pluggable: the rest of the game only ever reads
 * `InputState.steer`, so swapping the scheme touches nothing outside this
 * folder.
 *
 * The first attempt was an on-screen steering wheel. It reads well in a
 * screenshot and is genuinely bad to use: it needs a rotational drag, which is
 * an indirect gesture and hard to hold while also pressing the throttle. Real
 * mobile racing games essentially never use one — hence these three.
 */
export type SteeringMode = 'buttons' | 'tilt' | 'drag';

/**
 * Sensor permission, for the schemes that need one. `needed` is the iOS 13+
 * case: the sensor is silent until `requestPermission()` is called from inside
 * a user gesture.
 */
export type SteeringPermission = 'unsupported' | 'needed' | 'granted' | 'denied';

export interface SteeringController {
  readonly mode: SteeringMode;
  /** Variable-dt update, once per rendered frame. Writes `state.steer`. */
  update(dt: number): void;
  /** Drops every held input, e.g. when the app is backgrounded. */
  release(): void;
  dispose(): void;
  /** True while the scheme cannot work yet (tilt before permission). */
  blocked?(): boolean;
  /** Only tilt implements this — grip and device vary, so it stays adjustable. */
  setInvert?(invert: boolean): void;
  /**
   * Takes the current pose as straight ahead. Only tilt has a neutral pose to
   * re-zero; the others report `undefined` so the UI can leave the option out.
   */
  calibrate?(): void;
  /** Only tilt needs a sensor permission; the others report `undefined`. */
  permission?(): SteeringPermission;
  /** Must be called from inside a user gesture on iOS. */
  requestPermission?(): Promise<void>;
}

export const STEERING_LABELS: Record<SteeringMode, string> = {
  buttons: 'Tasten',
  tilt: 'Neigen',
  drag: 'Wischen',
};

export const STEERING_HINTS: Record<SteeringMode, string> = {
  buttons: 'Zwei große Pfeiltasten links, Fahrhebel rechts.',
  // Nothing on screen steers, so the buttons move over to the free left thumb.
  // The lever stays put — it is the same place in every mode.
  tilt: 'Handy kippen wie ein Lenkrad. Knöpfe links, Fahrhebel wie immer rechts.',
  drag: 'Daumen links aufsetzen und ziehen, Fahrhebel rechts.',
};

/**
 * What the in-race panel says. Permission is asked for before the race now, so
 * seeing `needed` in here means it was skipped or declined — hence the pointer
 * at the pause menu rather than a button the thumb is already resting on.
 */
export const TILT_STATUS: Record<SteeringPermission, string> = {
  granted: 'Handy kippen zum Lenken',
  needed: 'Neigung ist nicht erlaubt — im Pause-Menü erlauben',
  denied: 'Neigung wurde abgelehnt — in den Safari-Einstellungen erlauben',
  unsupported: 'Dieses Gerät hat keinen Neigungssensor',
};

const MODE_KEY = 'megaracers.steering.v1';
const INVERT_KEY = 'megaracers.steering.invert.v1';

export function loadSteeringMode(): SteeringMode {
  try {
    const raw = localStorage.getItem(MODE_KEY);
    if (raw === 'buttons' || raw === 'tilt' || raw === 'drag') return raw;
  } catch {
    /* private mode */
  }
  // Buttons by default: they need no gesture skill, no sensor permission and
  // no explanation, which is what a seven-year-old picking the game up wants.
  return 'buttons';
}

export function saveSteeringMode(mode: SteeringMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function loadSteeringInvert(): boolean {
  try {
    return localStorage.getItem(INVERT_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSteeringInvert(invert: boolean): void {
  try {
    localStorage.setItem(INVERT_KEY, invert ? '1' : '0');
  } catch {
    /* ignore */
  }
}
