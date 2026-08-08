/**
 * The drive lever — one control for going forwards and backwards.
 *
 * It replaced a separate GAS and BREMSE button, and the reason is the thumb:
 * two pedals mean the thumb has to leave one target and find another to change
 * direction, which a seven-year-old does by looking down at the screen. A lever
 * is one target that is never left. Push it up to drive, pull it down to go
 * back, let go and the car does nothing.
 *
 * The mapping is ABSOLUTE rather than relative-to-touchdown: wherever the thumb
 * lands on the slab IS the lever position, so a tap at the top is instantly
 * full throttle. A relative gesture would mean touching the lever does nothing
 * until you also move, which reads as a dead control.
 *
 * Analog on purpose — half up is half throttle — but the top of the travel
 * saturates well before the end (see `driveFullThrow`), so "shove it forward"
 * always gives everything the car has.
 */
import { T } from '../config/tuning';
import { clamp } from '../core/math';
import type { InputState } from '../physics/types';

export interface DriveLeverElements {
  /** The slab the thumb sits on. */
  zone: HTMLElement;
  /** The part that slides; moved with a transform only. */
  knob: HTMLElement;
}

/**
 * Maps thumb travel from the lever's centre to a signed drive value.
 *
 * `dy` is in CSS pixels and points DOWN (the direction clientY grows), so it is
 * negated here: up is forwards. `halfTravel` is how far the lever can be pushed
 * either way. Result is [-1, 1], positive meaning forwards.
 *
 * Exported so a test can pin the sign and the saturation without a DOM — an
 * inverted lever is exactly the kind of thing that ships unnoticed.
 */
export function driveValue(dy: number, halfTravel: number): number {
  const raw = clamp(-dy / Math.max(1, halfTravel), -1, 1);
  const C = T.input;
  const dead = clamp(C.driveDeadzone, 0, 0.9);
  const full = clamp(C.driveFullThrow, dead + 0.05, 1);

  const magnitude = Math.abs(raw);
  if (magnitude <= dead) return 0;
  return Math.sign(raw) * clamp((magnitude - dead) / (full - dead), 0, 1);
}

export class DriveLever {
  /** [-1, 1]; positive is forwards. */
  private value = 0;
  private pointerId: number | null = null;
  private halfTravel = 60;
  private centreY = 0;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly state: InputState,
    private readonly zone: HTMLElement,
    private readonly knob: HTMLElement,
  ) {
    const grab = (e: PointerEvent) => {
      this.measure();
      this.apply(e.clientY);
    };

    const onDown = (e: PointerEvent) => {
      if (this.pointerId !== null) return; // first finger owns the lever
      this.pointerId = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      zone.classList.add('active');
      grab(e);
      e.preventDefault();
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId) return;
      this.apply(e.clientY);
      e.preventDefault();
    };

    // pointercancel is not theoretical on iOS: a system gesture, a call or Siri
    // fires it. Without this the lever latches wherever it was and the car
    // drives into a wall for good.
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = null;
      zone.classList.remove('active');
    };

    zone.addEventListener('pointerdown', onDown);
    zone.addEventListener('pointermove', onMove);
    zone.addEventListener('pointerup', onUp);
    zone.addEventListener('pointercancel', onUp);
    zone.addEventListener('lostpointercapture', onUp);

    const onResize = () => this.measure();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    this.cleanups.push(() => {
      zone.removeEventListener('pointerdown', onDown);
      zone.removeEventListener('pointermove', onMove);
      zone.removeEventListener('pointerup', onUp);
      zone.removeEventListener('pointercancel', onUp);
      zone.removeEventListener('lostpointercapture', onUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    });

    this.measure();
  }

  /**
   * Caches the geometry. Read on touchdown and on resize rather than per move,
   * because a layout read inside a pointer handler that fires at the touch
   * sampling rate is a guaranteed jank source on iOS.
   */
  private measure(): void {
    const rect = this.zone.getBoundingClientRect();
    if (rect.height <= 0) return;
    this.centreY = rect.top + rect.height / 2;

    // The knob must not hang off the ends, nor slide over the VOR / ZURÜCK
    // labels — a lever whose own legend disappears the moment it is used tells
    // a kid nothing about which way they are pushing it.
    const knobHeight = this.knob.getBoundingClientRect().height || rect.height * 0.22;
    const label = this.zone.querySelector('.drive-label');
    const labelHeight = label ? label.getBoundingClientRect().height : 0;
    this.halfTravel = Math.max(24, (rect.height - knobHeight) / 2 - labelHeight);
  }

  update(dt: number): void {
    if (this.pointerId === null) {
      // Spring back to neutral, frame-rate independently. Nothing pressed has
      // to mean the car does nothing, and quickly.
      this.value *= Math.exp(-T.input.driveReturn * dt);
      if (Math.abs(this.value) < 0.02) this.value = 0;
    }

    this.write();
  }

  private apply(clientY: number): void {
    this.value = driveValue(clientY - this.centreY, this.halfTravel);
    this.write();
  }

  private write(): void {
    const value = this.value;
    this.state.throttle = value > 0 ? value : 0;
    // `brake` doubles as reverse once the car has stopped — see vehicleStep.
    this.state.brake = value < 0 ? -value : 0;

    // transform only, so the knob stays on the compositor.
    this.knob.style.transform = `translate(-50%, -50%) translateY(${(-value * this.halfTravel).toFixed(1)}px)`;
    this.zone.classList.toggle('fwd', value > 0);
    this.zone.classList.toggle('rev', value < 0);
  }

  release(): void {
    this.pointerId = null;
    this.value = 0;
    this.zone.classList.remove('active');
    this.write();
  }

  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
  }
}
