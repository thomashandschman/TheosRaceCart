/**
 * Desktop keyboard fallback for development.
 *
 * Steering is deliberately ramped rather than binary, so the feel — and
 * therefore every tuning value found at a desk — transfers to the phone.
 */
import type { InputState } from '../physics/types';

export interface KeyboardHandle {
  update(dt: number): void;
  beginFixedStep(): void;
  endFixedStep(): void;
  /** True if a key was touched recently, so touch input can take precedence. */
  active(): boolean;
  dispose(): void;
}

export function attachKeyboard(state: InputState): KeyboardHandle {
  const down = new Set<string>();
  let steer = 0;
  let jumpEdge = false;
  let attackEdge = false;
  let megaEdge = false;
  let lastActivity = -Infinity;

  const TRACKED = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'Space',
    'ShiftLeft',
    'ShiftRight',
    'KeyX',
    'KeyM',
  ]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!TRACKED.has(e.code)) return;
    e.preventDefault();
    lastActivity = performance.now();
    if (e.repeat) return;
    down.add(e.code);
    if (e.code === 'Space') jumpEdge = true;
    if (e.code === 'KeyX') attackEdge = true;
    if (e.code === 'KeyM') megaEdge = true;
  };

  const onKeyUp = (e: KeyboardEvent) => {
    down.delete(e.code);
  };

  const onBlur = () => {
    down.clear();
    steer = 0;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return {
    update(dt) {
      const want =
        (down.has('ArrowLeft') || down.has('KeyA') ? -1 : 0) +
        (down.has('ArrowRight') || down.has('KeyD') ? 1 : 0);

      // Ramp toward the target so the keyboard feels like the wheel: no instant
      // full lock.
      const rate = want === 0 ? 12 : 6;
      steer += (want - steer) * (1 - Math.exp(-rate * dt));

      if (!this.active()) return;

      state.steer = Math.abs(steer) < 0.02 ? 0 : steer;
      state.throttle = down.has('ArrowUp') || down.has('KeyW') ? 1 : 0;
      state.brake =
        down.has('ArrowDown') || down.has('KeyS') || down.has('ShiftLeft') || down.has('ShiftRight')
          ? 1
          : 0;
      state.jumpHeld = down.has('Space');
      state.attack = down.has('KeyX');
      state.mega = down.has('KeyM');
    },

    beginFixedStep() {
      if (jumpEdge) state.jumpPressed = true;
      if (attackEdge) state.attackPressed = true;
      if (megaEdge) state.megaPressed = true;
    },

    endFixedStep() {
      jumpEdge = false;
      attackEdge = false;
      megaEdge = false;
    },

    // 1.5 s window: long enough that holding a key keeps priority, short enough
    // that picking the phone back up hands control straight back to touch.
    active: () => down.size > 0 || performance.now() - lastActivity < 1500,

    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
