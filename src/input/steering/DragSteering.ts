/**
 * Drag-to-steer: put a thumb anywhere on the left half and slide sideways.
 *
 * Analog and precise, and unlike a steering wheel it is a straight-line gesture
 * the thumb can hold indefinitely while the other hand works the throttle.
 *
 * The origin is set wherever the thumb lands rather than at a fixed point, so
 * there is no reaching and no "wrong grip".
 */
import { T } from '../../config/tuning';
import { clamp, deadzone } from '../../core/math';
import type { InputState } from '../../physics/types';
import type { SteeringController } from './SteeringController';

export class DragSteering implements SteeringController {
  readonly mode = 'drag' as const;

  private pointerId: number | null = null;
  private originX = 0;
  private value = 0;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly state: InputState,
    private readonly zone: HTMLElement,
    private readonly knob: HTMLElement,
  ) {
    const onDown = (e: PointerEvent) => {
      if (this.pointerId !== null) return; // first finger owns steering
      this.pointerId = e.pointerId;
      this.originX = e.clientX;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      zone.classList.add('active');
      this.knob.style.opacity = '1';
      e.preventDefault();
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId) return;
      const dx = e.clientX - this.originX;
      const raw = clamp(dx / Math.max(1, T.input.dragFullLockPx), -1, 1);
      this.value = deadzone(raw, T.input.dragDeadzone);
      // If the thumb runs past full lock, walk the origin along with it so the
      // gesture never gets "stuck" against its own limit.
      const overshoot = Math.abs(dx) - T.input.dragFullLockPx;
      if (overshoot > 0) this.originX += Math.sign(dx) * overshoot;
      e.preventDefault();
    };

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

    this.cleanups.push(() => {
      zone.removeEventListener('pointerdown', onDown);
      zone.removeEventListener('pointermove', onMove);
      zone.removeEventListener('pointerup', onUp);
      zone.removeEventListener('pointercancel', onUp);
      zone.removeEventListener('lostpointercapture', onUp);
    });
  }

  update(dt: number): void {
    if (this.pointerId === null) {
      // Spring back to centre on release, frame-rate independently.
      this.value *= Math.exp(-T.input.dragReturn * dt);
      if (Math.abs(this.value) < 0.01) this.value = 0;
      this.knob.style.opacity = '0.35';
    }
    this.state.steer = this.value;
    // transform only, so the knob stays on the compositor.
    this.knob.style.transform = `translateX(${(this.value * 46).toFixed(1)}%)`;
  }

  release(): void {
    this.pointerId = null;
    this.value = 0;
    this.state.steer = 0;
    this.zone.classList.remove('active');
  }

  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
  }
}
