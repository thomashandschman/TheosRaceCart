/**
 * Touch controls: a virtual steering wheel that can be dragged WHILE the gas
 * button is held.
 *
 * That requirement is exactly why this uses Pointer Events with explicit
 * pointerId tracking rather than TouchEvent. Three failure modes are designed
 * against:
 *
 * 1. The wheel drag being stolen once the finger travels over the gas button.
 *    -> setPointerCapture on the wheel at pointerdown.
 *
 * 2. A stuck button. If a finger slides off the gas, pointerup fires elsewhere
 *    and the button latches on forever — the car drives into a wall for good,
 *    which is the single most enraging failure mode for a seven-year-old.
 *    -> capture buttons too, and release on pointerup AND pointercancel AND
 *       lostpointercapture. pointercancel is not theoretical on iOS: the system
 *       fires it on gesture takeover, an incoming call, or Siri.
 *
 * 3. Accidental latching across a backgrounding. -> zero everything on blur.
 */
import { clamp, deadzone } from '../core/math';
import type { InputState } from '../physics/types';

/** 135 degrees of lock either way — reachable with one thumb. */
const MAX_WHEEL = 2.356;
const DEADZONE = 0.06;
/** Release -> auto-centre. e-fold per 1/12 s. */
const CENTER_RATE = 12;

export interface TouchButtons {
  gas: HTMLElement;
  brake: HTMLElement;
  jump: HTMLElement;
  attack: HTMLElement;
  mega: HTMLElement;
}

export class TouchControls {
  private wheelAngle = 0;
  private wheelPointer: number | null = null;
  private lastPointerAngle = 0;
  private cx = 0;
  private cy = 0;

  private jumpEdge = false;
  private attackEdge = false;
  private megaEdge = false;

  private readonly releasers: (() => void)[] = [];

  constructor(
    private readonly state: InputState,
    private readonly wheelEl: HTMLElement,
    private readonly wheelImg: HTMLElement,
    buttons: TouchButtons,
  ) {
    this.bindWheel();

    this.bindButton(buttons.gas, (down) => {
      this.state.throttle = down ? 1 : 0;
    });
    this.bindButton(buttons.brake, (down) => {
      this.state.brake = down ? 1 : 0;
    });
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

  private readonly onVisibility = (): void => {
    if (document.hidden) this.releaseAll();
  };

  private readonly releaseAll = (): void => {
    for (const release of this.releasers) release();
    this.wheelPointer = null;
  };

  private bindWheel(): void {
    const el = this.wheelEl;

    el.addEventListener('pointerdown', (e) => {
      if (this.wheelPointer !== null) return; // first finger owns the wheel
      this.wheelPointer = e.pointerId;
      // THE key line: the drag survives the finger travelling anywhere.
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      const r = el.getBoundingClientRect();
      this.cx = r.left + r.width / 2;
      this.cy = r.top + r.height / 2;
      this.lastPointerAngle = Math.atan2(e.clientY - this.cy, e.clientX - this.cx);
      e.preventDefault();
    });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.wheelPointer) return;
      const a = Math.atan2(e.clientY - this.cy, e.clientX - this.cx);
      let d = a - this.lastPointerAngle;
      // Shortest-arc unwrap. Without it the wheel flips to full lock at +/-180.
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      this.lastPointerAngle = a;
      this.wheelAngle = clamp(this.wheelAngle + d, -MAX_WHEEL, MAX_WHEEL);
      e.preventDefault();
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.wheelPointer) return;
      this.wheelPointer = null;
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);

    this.releasers.push(() => {
      this.wheelPointer = null;
    });
  }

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
    el.addEventListener('pointercancel', up); // iOS gesture takeover
    el.addEventListener('lostpointercapture', up); // finger slid away

    this.releasers.push(() => {
      ids.clear();
      sync();
    });
  }

  /** Call once per rendered frame with a variable dt. */
  update(dt: number): void {
    if (this.wheelPointer === null) {
      this.wheelAngle *= Math.exp(-CENTER_RATE * dt);
      if (Math.abs(this.wheelAngle) < 0.01) this.wheelAngle = 0;
    }
    // The wheel angle is authoritative and `steer` is only its view, so the
    // visible rim and the physics input can never disagree.
    this.state.steer = deadzone(this.wheelAngle / MAX_WHEEL, DEADZONE);
    this.wheelImg.style.transform = `rotate(${this.wheelAngle}rad)`;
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
  }
}
