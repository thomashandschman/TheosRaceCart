/**
 * Touch controls: the drive lever and the action buttons on one side, plus a
 * pluggable steering scheme on the other (see `steering/` and `DriveLever`).
 *
 * The two failure modes this is built to survive:
 *
 * 1. A stuck control. If a finger slides off a button, `pointerup` fires
 *    elsewhere and the button latches on forever — the car drives into a wall
 *    for good, which is the single most enraging failure mode for a
 *    seven-year-old. Hence pointer capture plus release on `pointerup` AND
 *    `pointercancel` AND `lostpointercapture`. `pointercancel` is not
 *    theoretical on iOS: the system fires it for gesture takeover, a call or Siri.
 *
 * 2. Steering being stolen by a button press. Every control captures its own
 *    pointer, so driving and steering genuinely work at the same time.
 */
import { DriveLever, type DriveLeverElements } from './DriveLever';
import type { InputState } from '../physics/types';
import {
  createSteering,
  type SteeringElements,
  type SteeringHandle,
  type SteeringMode,
  type SteeringPermission,
} from './steering';

export interface TouchButtons {
  jump: HTMLElement;
  attack: HTMLElement;
  mega: HTMLElement;
}

export class TouchControls {
  private steering: SteeringHandle;
  private readonly drive: DriveLever;
  private jumpEdge = false;
  private attackEdge = false;
  private megaEdge = false;
  private readonly releasers: (() => void)[] = [];

  constructor(
    private readonly state: InputState,
    private readonly steeringEls: SteeringElements,
    mode: SteeringMode,
    buttons: TouchButtons,
    driveEls: DriveLeverElements,
  ) {
    this.steering = createSteering(mode, state, steeringEls);
    this.drive = new DriveLever(state, driveEls.zone, driveEls.knob);

    this.bindButton(buttons.jump, (down) => {
      this.state.jumpHeld = down;
      if (down) this.jumpEdge = true;
    });
    this.bindButton(buttons.attack, (down) => {
      this.state.attack = down;
      if (down) this.attackEdge = true;
    });
    this.bindButton(buttons.mega, (down) => {
      this.state.mega = down;
      if (down) this.megaEdge = true;
    });

    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Swaps the steering scheme without disturbing anything else. */
  setMode(mode: SteeringMode): void {
    if (mode === this.steering.mode) return;
    this.steering.dispose();
    this.state.steer = 0;
    this.steering = createSteering(mode, this.state, this.steeringEls);
  }

  get mode(): SteeringMode {
    return this.steering.mode;
  }

  /** Flips the tilt axis. Ignored by the schemes that have no axis. */
  setInvert(invert: boolean): void {
    this.steering.controller.setInvert?.(invert);
  }

  /** True when the scheme cannot steer yet — tilt awaiting permission. */
  steeringBlocked(): boolean {
    return this.steering.controller.blocked?.() ?? false;
  }

  /** True when the active scheme has a neutral pose that can be re-zeroed. */
  canCalibrateSteering(): boolean {
    return typeof this.steering.controller.calibrate === 'function';
  }

  /** Sensor permission for the active scheme; null when it needs none. */
  steeringPermission(): SteeringPermission | null {
    return this.steering.controller.permission?.() ?? null;
  }

  /**
   * Asks for the sensor. MUST be called synchronously from inside a user
   * gesture — iOS rejects `requestPermission()` outright otherwise, silently
   * leaving the steering dead.
   */
  requestSteeringPermission(): Promise<void> {
    return this.steering.controller.requestPermission?.() ?? Promise.resolve();
  }

  /**
   * Takes the pose the phone is being held in right now as straight ahead.
   * Deliberately NOT wired to anything inside the race — see steering/index.ts.
   */
  calibrateSteering(): void {
    this.steering.controller.calibrate?.();
  }

  /**
   * Drops every held control. Pausing from the HUD has to do this, or the
   * finger that was on the gas is still on it when the race resumes.
   */
  release(): void {
    this.releaseAll();
  }

  private readonly onVisibility = (): void => {
    if (document.hidden) this.releaseAll();
  };

  private readonly releaseAll = (): void => {
    for (const release of this.releasers) release();
    this.steering.controller.release();
    this.drive.release();
  };

  private bindButton(el: HTMLElement, onChange: (down: boolean) => void): void {
    const ids = new Set<number>();

    const sync = () => {
      const down = ids.size > 0;
      onChange(down);
      el.classList.toggle('pressed', down);
    };

    el.addEventListener('pointerdown', (e) => {
      if (el.classList.contains('locked')) return;
      ids.add(e.pointerId);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      sync();
      e.preventDefault();
    });

    const up = (e: PointerEvent) => {
      ids.delete(e.pointerId);
      sync();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);

    this.releasers.push(() => {
      ids.clear();
      sync();
    });
  }

  /** Call once per rendered frame with a variable dt. */
  update(dt: number): void {
    this.steering.controller.update(dt);
    this.drive.update(dt);
  }

  /**
   * Latches button edges for exactly one fixed step. A tap between two physics
   * steps must produce exactly one jump — not zero if it lands in a skipped
   * frame, and not five if the frame ran five substeps.
   */
  beginFixedStep(): void {
    this.state.jumpPressed = this.jumpEdge;
    this.state.attackPressed = this.attackEdge;
    this.state.megaPressed = this.megaEdge;
  }

  endFixedStep(): void {
    this.jumpEdge = false;
    this.attackEdge = false;
    this.megaEdge = false;
    this.state.jumpPressed = false;
    this.state.attackPressed = false;
    this.state.megaPressed = false;
  }

  dispose(): void {
    window.removeEventListener('blur', this.releaseAll);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.releaseAll();
    this.steering.dispose();
    this.drive.dispose();
  }
}
