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
  // Which axes the keyboard is currently driving; see update().
  let ownsSteer = false;
  let ownsThrottle = false;
  let ownsBrake = false;
  let ownsJump = false;
  let ownsAttack = false;
  let ownsMega = false;
  let jumpEdge = false;

  /** Drives `set` while the key is held, and releases the axis once it is not. */
  const claim = (wanted: boolean, owned: boolean, set: (value: boolean) => void): boolean => {
    if (wanted) {
      set(true);
      return true;
    }
    if (owned) set(false);
    return false;
  };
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
      const wantSteer =
        (down.has('ArrowLeft') || down.has('KeyA') ? -1 : 0) +
        (down.has('ArrowRight') || down.has('KeyD') ? 1 : 0);
      const wantThrottle = down.has('ArrowUp') || down.has('KeyW');
      const wantBrake =
        down.has('ArrowDown') ||
        down.has('KeyS') ||
        down.has('ShiftLeft') ||
        down.has('ShiftRight');

      // Ramp rather than snapping to full lock, so the keyboard feels close
      // enough to the touch schemes that tuning found at a desk transfers.
      const rate = wantSteer === 0 ? 12 : 6;
      steer += (wantSteer - steer) * (1 - Math.exp(-rate * dt));
      if (Math.abs(steer) < 0.02) steer = 0;

      // The keyboard claims ONLY the axes it is actually driving, and releases
      // each one as soon as it settles. Writing every axis unconditionally
      // meant that holding the throttle key zeroed the touch steering — the two
      // input methods have to be able to coexist, which also matters for an
      // iPad with a keyboard attached.
      if (wantSteer !== 0 || steer !== 0) {
        ownsSteer = true;
        state.steer = steer;
      } else if (ownsSteer) {
        state.steer = 0;
        ownsSteer = false;
      }

      if (wantThrottle) {
        ownsThrottle = true;
        state.throttle = 1;
      } else if (ownsThrottle) {
        state.throttle = 0;
        ownsThrottle = false;
      }

      if (wantBrake) {
        ownsBrake = true;
        state.brake = 1;
      } else if (ownsBrake) {
        state.brake = 0;
        ownsBrake = false;
      }

      // Same ownership rule for the held booleans: the touch buttons set these
      // from their own events rather than every frame, so writing `false`
      // unconditionally here would cancel a finger that is holding one down.
      ownsJump = claim(down.has('Space'), ownsJump, (v) => (state.jumpHeld = v));
      ownsAttack = claim(down.has('KeyX'), ownsAttack, (v) => (state.attack = v));
      ownsMega = claim(down.has('KeyM'), ownsMega, (v) => (state.mega = v));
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
