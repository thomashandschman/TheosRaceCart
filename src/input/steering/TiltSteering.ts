/**
 * Tilt steering — hold the phone in landscape and roll it like a wheel.
 *
 * Three things make this work rather than merely exist:
 *
 *  1. iOS 13+ requires DeviceOrientationEvent.requestPermission(), and it only
 *     works from inside a user gesture — hence an explicit button, asked for
 *     BEFORE the race rather than over a running countdown. See CarSelectState.
 *  2. Nobody holds a phone perfectly level, so the neutral angle is CALIBRATED
 *     from however it is being held rather than assumed to be zero.
 *  3. Which axis and sign correspond to "roll" depends on which way the phone
 *     was turned into landscape, so the axis is picked from the screen
 *     orientation — and there is a manual invert on top, because the grip a
 *     seven-year-old uses is not something to guess at.
 */
import { T } from '../../config/tuning';
import { clamp, damp, deadzone } from '../../core/math';
import type { InputState } from '../../physics/types';
import type { SteeringController, SteeringPermission } from './SteeringController';

type PermissionState = SteeringPermission;

interface OrientationEventCtor {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export class TiltSteering implements SteeringController {
  readonly mode = 'tilt' as const;

  private raw = 0;
  private zero = 0;
  private value = 0;
  private permissionState: PermissionState = 'unsupported';
  private listening = false;
  private hasReading = false;
  private invert: boolean;

  constructor(
    private readonly state: InputState,
    private readonly onPermissionChange: (state: PermissionState) => void,
    invert: boolean,
  ) {
    this.invert = invert;

    const ctor = window.DeviceOrientationEvent as unknown as OrientationEventCtor | undefined;
    if (!ctor) {
      this.permissionState = 'unsupported';
    } else if (typeof ctor.requestPermission === 'function') {
      this.permissionState = 'needed'; // iOS 13+
    } else {
      this.permissionState = 'granted'; // Android and older iOS
      this.listen();
    }
    onPermissionChange(this.permissionState);
  }

  /** Must be called from inside a user gesture on iOS. */
  async requestPermission(): Promise<void> {
    const ctor = window.DeviceOrientationEvent as unknown as OrientationEventCtor | undefined;
    if (!ctor?.requestPermission) return;
    try {
      const result = await ctor.requestPermission();
      this.permissionState = result === 'granted' ? 'granted' : 'denied';
      if (this.permissionState === 'granted') this.listen();
    } catch {
      this.permissionState = 'denied';
    }
    this.onPermissionChange(this.permissionState);
  }

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('deviceorientation', this.onOrientation);
  }

  private readonly onOrientation = (e: DeviceOrientationEvent): void => {
    this.raw = tiltAxis(e.beta ?? 0, e.gamma ?? 0, screenAngle());
    if (!this.hasReading) {
      // First reading becomes neutral: whatever way it is being held is centre.
      this.zero = this.raw;
      this.hasReading = true;
    }
  };

  /** Takes the current pose as straight ahead. */
  calibrate(): void {
    this.zero = this.raw;
  }

  setInvert(invert: boolean): void {
    this.invert = invert;
  }

  permission(): PermissionState {
    return this.permissionState;
  }

  blocked(): boolean {
    return this.permissionState !== 'granted' || !this.hasReading;
  }

  update(dt: number): void {
    if (this.blocked()) {
      this.state.steer = 0;
      return;
    }

    const C = T.input;
    let degrees = this.raw - this.zero;
    // Wrap, so a calibration near +/-180 does not flip the sign.
    if (degrees > 180) degrees -= 360;
    if (degrees < -180) degrees += 360;

    const raw = clamp(degrees / Math.max(1, C.tiltFullLockDeg), -1, 1);
    const target = deadzone(raw, C.tiltDeadzone) * (this.invert ? -1 : 1);

    // Accelerometer output is noisy; smoothing is what separates "analog and
    // precise" from "twitchy".
    this.value = damp(this.value, target, C.tiltSmoothing, dt);
    this.state.steer = this.value;
  }

  release(): void {
    this.value = 0;
    this.state.steer = 0;
  }

  dispose(): void {
    if (this.listening) window.removeEventListener('deviceorientation', this.onOrientation);
    this.listening = false;
  }
}

/**
 * Picks the roll axis out of a device-orientation reading.
 *
 * In landscape the phone's long axis is horizontal, so rolling it like a wheel
 * shows up in `beta` — and the sign genuinely flips between the two landscape
 * orientations, because the phone is physically the other way up. In portrait
 * the race is paused anyway, but `gamma` keeps the calibration panel alive.
 *
 * Positive result means "steer right", matching every other input scheme.
 *
 * The signs were established on a real device rather than derived: at screen
 * angle 90 a leftward roll reports a NEGATIVE beta, which is already "steer
 * left", so it maps straight through. Extracted and exported purely so a test
 * can pin that down — a headless environment has no sensors and cannot catch
 * an inverted axis on its own.
 */
export function tiltAxis(beta: number, gamma: number, screenAngleDeg: number): number {
  if (screenAngleDeg === 90) return beta;
  if (screenAngleDeg === 270) return -beta;
  return gamma;
}

function screenAngle(): number {
  const angle = screen.orientation?.angle;
  if (typeof angle === 'number') return ((angle % 360) + 360) % 360;
  // Safari fallback.
  const legacy = (window as unknown as { orientation?: number }).orientation;
  if (typeof legacy === 'number') return ((legacy % 360) + 360) % 360;
  return 0;
}
