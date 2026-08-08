/**
 * Two big arrow buttons — the classic mobile racing layout.
 *
 * The steering value is ramped rather than binary: pressing gives an immediate
 * kick so it feels responsive, then builds toward full lock. A raw on/off
 * would make the car snap and is what makes cheap mobile racers feel awful.
 */
import { T } from '../../config/tuning';
import { clamp } from '../../core/math';
import type { InputState } from '../../physics/types';
import type { SteeringController } from './SteeringController';

export class ButtonSteering implements SteeringController {
  readonly mode = 'buttons' as const;

  private value = 0;
  private readonly held = new Set<HTMLElement>();
  private leftDown = false;
  private rightDown = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly state: InputState,
    left: HTMLElement,
    right: HTMLElement,
  ) {
    this.bind(left, (down) => {
      this.leftDown = down;
    });
    this.bind(right, (down) => {
      this.rightDown = down;
    });
  }

  private bind(el: HTMLElement, onChange: (down: boolean) => void): void {
    const ids = new Set<number>();

    const sync = () => {
      const down = ids.size > 0;
      onChange(down);
      el.classList.toggle('pressed', down);
      if (down) this.held.add(el);
      else this.held.delete(el);
    };

    const onDown = (e: PointerEvent) => {
      ids.add(e.pointerId);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      sync();
      e.preventDefault();
    };

    // pointercancel is not theoretical on iOS: a system gesture, a call or Siri
    // fires it, and without this the button latches on for good.
    const onUp = (e: PointerEvent) => {
      ids.delete(e.pointerId);
      sync();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('lostpointercapture', onUp);

    this.cleanups.push(() => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('lostpointercapture', onUp);
      ids.clear();
      sync();
    });
  }

  update(dt: number): void {
    const C = T.input;
    // Both at once cancels out, rather than the last one pressed winning.
    const target = (this.leftDown ? -1 : 0) + (this.rightDown ? 1 : 0);

    if (target === 0) {
      // Return to centre faster than it builds, so corrections feel crisp.
      const step = C.buttonReturn * dt;
      this.value = Math.abs(this.value) <= step ? 0 : this.value - Math.sign(this.value) * step;
    } else {
      // Immediate kick on the first frame of a press: without it the car feels
      // like it ignores you for a moment.
      if (Math.sign(this.value) !== target) {
        this.value = target * C.buttonKick;
      }
      this.value = clamp(this.value + target * C.buttonRamp * dt, -1, 1);
    }

    this.state.steer = this.value;
  }

  release(): void {
    this.leftDown = false;
    this.rightDown = false;
    this.value = 0;
    this.state.steer = 0;
    for (const el of this.held) el.classList.remove('pressed');
    this.held.clear();
  }

  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
  }
}
