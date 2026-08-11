/**
 * Bluetooth / MFi controller support, through the Gamepad API.
 *
 * This is the one input method where the phone's screen may be physically
 * unreachable: clamped into a telescoping controller, the thumbs are on sticks
 * and the on-screen lever is behind a grip. So a connected pad does not merely
 * *add* an input — once it has actually been used it takes the car over
 * completely, the touch HUD hides, and the touch schemes stand down (see
 * `Game.ts`). Anything less means the tilt steering keeps writing `steer` from
 * the whole rig's angle while the stick fights it.
 *
 * THREE THINGS THE GAMEPAD API MAKES YOU LIVE WITH:
 *
 * 1. A pad does not exist until it is used. Safari and Chrome both keep
 *    `getGamepads()` empty until the first button press, as a fingerprinting
 *    defence. There is therefore no connection moment to hang a "controller
 *    paired!" screen off, and no way to offer the pad as a *choice* on the
 *    car-select screen next to the three steering modes — the game cannot know
 *    a pad is there until someone presses something. Polling every frame and
 *    latching on first input IS the whole mechanism.
 * 2. The objects are snapshots. `getGamepads()` has to be called again every
 *    frame; holding on to a `Gamepad` gives stale axes forever.
 * 3. No edge events. A press shorter than one frame is invisible, and no
 *    amount of care changes that — hence rising-edge detection against the
 *    previous poll rather than the keyboard's `keydown`.
 *
 * Rumble is not implemented: Safari ships no `vibrationActuator`, so the crash
 * feedback stays visual and audible for everyone.
 */
import { T } from '../config/tuning';
import { clamp } from '../core/math';
import type { InputState } from '../physics/types';

/**
 * Standard-mapping button indices, which is what every pad worth owning on iOS
 * reports (Xbox Wireless, DualSense, DualShock 4, MFi pads, and the telescoping
 * clamp controllers built on them).
 *
 * A pad with `mapping: ''` may put these anywhere. That is read as best-effort
 * rather than rejected: the axes are near-universally 0/1 for the left stick, so
 * a non-standard pad usually still steers and drives, and refusing to read it at
 * all would be strictly worse than a wrong face button.
 */
const BTN = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  select: 8,
  start: 9,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;

/**
 * Just enough of the DOM `Gamepad` to be faked in a test — a real `Gamepad`
 * satisfies it structurally. The mapping below is the single most breakable
 * thing here (an inverted stick or a throttle on the wrong trigger both ship
 * unnoticed in a headless run), so it has to be exercisable without a browser
 * or a physical pad.
 */
export interface PadSnapshot {
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
  readonly connected?: boolean;
}

export interface PadIntent {
  /** Left stick X, shaped. [-1, 1], positive steers right. */
  stick: number;
  /** D-pad X, digital: -1, 0 or 1. Ramped by the handle, like the screen arrows. */
  dpad: number;
  /** [-1, 1], positive forwards — the drive lever's signed convention. */
  drive: number;
  jump: boolean;
  attack: boolean;
  mega: boolean;
  pause: boolean;
  /** Anything at all being touched. This is what latches `engaged()`. */
  used: boolean;
}

export function neutralIntent(): PadIntent {
  return {
    stick: 0,
    dpad: 0,
    drive: 0,
    jump: false,
    attack: false,
    mega: false,
    pause: false,
    used: false,
  };
}

/**
 * Shapes a raw stick axis: dead band around the centre, then linear to full
 * lock slightly before the rim.
 *
 * Same curve as the drive lever's `driveValue`, on purpose — "push it all the
 * way and you get everything" has to be true of every analog control in the
 * game, or a kid learns it about one of them and is wrong about the others.
 */
export function shapeStick(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const C = T.input;
  const dead = clamp(C.padStickDeadzone, 0, 0.9);
  const full = clamp(C.padStickFullLock, dead + 0.05, 1);

  // Some pads overshoot 1 on a hard deflection.
  const magnitude = Math.min(Math.abs(raw), 1);
  if (magnitude <= dead) return 0;
  return Math.sign(raw) * clamp((magnitude - dead) / (full - dead), 0, 1);
}

/** Shapes an analog trigger to [0, 1], with a dead band for a resting finger. */
export function shapeTrigger(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const dead = clamp(T.input.padTriggerDeadzone, 0, 0.9);
  const value = clamp(raw, 0, 1);
  if (value <= dead) return 0;
  return clamp((value - dead) / (1 - dead), 0, 1);
}

/**
 * Turns one polled pad into what the player is asking for. Pure, so the whole
 * mapping is testable — see `tests/gamepad.test.ts`.
 *
 * The mapping is deliberately forgiving rather than minimal. Every action has
 * more than one way to reach it, because a seven-year-old handed a controller
 * presses things to find out what they do:
 *
 *   steer     left stick X, or the D-pad left/right
 *   forwards  RT, or D-pad up
 *   back      LT, B, or D-pad down
 *   jump      A, or RB
 *   attack    X, or LB
 *   mega      Y
 *   pause     Start, or Select
 */
export function readPad(pad: PadSnapshot): PadIntent {
  const pressed = (index: number): boolean => pad.buttons[index]?.pressed === true;

  /** Analog where the pad offers it, digital where it does not. */
  const analog = (index: number): number => {
    const button = pad.buttons[index];
    if (!button) return 0;
    // Many MFi pads have digital shoulder triggers: value stays 0 while
    // `pressed` goes true. Reading only `value` makes those pads undrivable.
    if (button.value > 0) return button.value;
    return button.pressed ? 1 : 0;
  };

  const stick = shapeStick(pad.axes[0] ?? 0);
  // Both directions at once cancels, rather than the lower index winning.
  const dpad = (pressed(BTN.left) ? -1 : 0) + (pressed(BTN.right) ? 1 : 0);

  const forward = Math.max(shapeTrigger(analog(BTN.rt)), pressed(BTN.up) ? 1 : 0);
  const back = Math.max(
    shapeTrigger(analog(BTN.lt)),
    pressed(BTN.b) || pressed(BTN.down) ? 1 : 0,
  );
  // Brake wins when both are held, rather than the two cancelling into a coast:
  // pressing the brake has to brake, always. Downstream this is the same signed
  // value the drive lever produces, so `brake` doubles as reverse once stopped.
  const drive = back > 0 ? -back : forward;

  const jump = pressed(BTN.a) || pressed(BTN.rb);
  const attack = pressed(BTN.x) || pressed(BTN.lb);
  const mega = pressed(BTN.y);
  const pause = pressed(BTN.start) || pressed(BTN.select);

  return {
    stick,
    dpad,
    drive,
    jump,
    attack,
    mega,
    pause,
    used:
      stick !== 0 ||
      dpad !== 0 ||
      drive !== 0 ||
      jump ||
      attack ||
      mega ||
      pause ||
      // Any other button counts too: a kid pressing an unmapped one is still
      // telling us the pad is the thing in their hands.
      pad.buttons.some((button) => button.pressed),
  };
}

export interface GamepadHandle {
  update(dt: number): void;
  beginFixedStep(): void;
  endFixedStep(): void;
  /**
   * True once a pad has actually been used. While this holds, the pad owns the
   * car outright: the touch schemes are not updated and the on-screen controls
   * are hidden. Latched rather than momentary — a player resting their thumbs
   * for a straight must not make the HUD flicker back in.
   */
  engaged(): boolean;
  /** True while a pad is visible to the browser at all. */
  connected(): boolean;
  /** Fires on the first input from a pad. Returns an unsubscribe. */
  onEngage(cb: () => void): () => void;
  /** Start / Select, edge-triggered. Returns an unsubscribe. */
  onPause(cb: () => void): () => void;
  /** Drops everything held, for a pause or a background. */
  release(): void;
  dispose(): void;
}

export function attachGamepad(state: InputState): GamepadHandle {
  let dpadSteer = 0;
  let isEngaged = false;
  let isConnected = false;

  // Which axes the pad is currently driving. Same rule as Keyboard.ts: claim
  // only what is actually being asked for, release each one as it settles. It
  // matters in the window between a pad appearing and it being used, where the
  // touch controls are still live.
  let ownsSteer = false;
  let ownsThrottle = false;
  let ownsBrake = false;
  let ownsJump = false;
  let ownsAttack = false;
  let ownsMega = false;

  let jumpEdge = false;
  let attackEdge = false;
  let megaEdge = false;

  let prev = neutralIntent();

  const engageCbs = new Set<() => void>();
  const pauseCbs = new Set<() => void>();

  const getPads = (): readonly (PadSnapshot | null)[] =>
    typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];

  const read = (): PadIntent => {
    let fallback: PadIntent | null = null;
    let active: PadIntent | null = null;

    for (const pad of getPads()) {
      if (!pad || pad.connected === false) continue;
      const intent = readPad(pad);
      // Two pads paired to the phone is not exotic (a sibling's, a spare left
      // switched on). The one being touched is the one that means something, so
      // an idle second pad must not shadow it.
      if (intent.used && !active) active = intent;
      if (!fallback) fallback = intent;
    }

    isConnected = fallback !== null;
    return active ?? fallback ?? neutralIntent();
  };

  const releaseOwned = (): void => {
    if (ownsSteer) state.steer = 0;
    if (ownsThrottle) state.throttle = 0;
    if (ownsBrake) state.brake = 0;
    if (ownsJump) state.jumpHeld = false;
    if (ownsAttack) state.attack = false;
    if (ownsMega) state.mega = false;
    ownsSteer = false;
    ownsThrottle = false;
    ownsBrake = false;
    ownsJump = false;
    ownsAttack = false;
    ownsMega = false;
  };

  /** Drives `set` while held, releases the axis once it is not. */
  const claim = (wanted: boolean, owned: boolean, set: (value: boolean) => void): boolean => {
    if (wanted) {
      set(true);
      return true;
    }
    if (owned) set(false);
    return false;
  };

  return {
    update(dt) {
      const intent = read();

      if (!isConnected) {
        // Switched off or out of range mid-race. Hand everything straight back,
        // or the car keeps driving on whatever the last poll asked for.
        if (isEngaged) {
          isEngaged = false;
          releaseOwned();
          dpadSteer = 0;
        }
        prev = neutralIntent();
        return;
      }

      if (intent.used && !isEngaged) {
        isEngaged = true;
        for (const cb of engageCbs) cb();
      }

      // The D-pad is the same control as the two on-screen arrows, so it gets
      // the same ramp and the same tuning knobs — an immediate kick, then a
      // build toward full lock, faster back to centre than out to it.
      const C = T.input;
      const target = intent.dpad;
      if (target === 0) {
        const step = C.buttonReturn * dt;
        dpadSteer =
          Math.abs(dpadSteer) <= step ? 0 : dpadSteer - Math.sign(dpadSteer) * step;
      } else {
        if (Math.sign(dpadSteer) !== target) dpadSteer = target * C.buttonKick;
        dpadSteer = clamp(dpadSteer + target * C.buttonRamp * dt, -1, 1);
      }

      // The stick is analog and wins whenever it is off centre; the ramped
      // D-pad is what is left when it is not.
      const steer = intent.stick !== 0 ? intent.stick : dpadSteer;

      if (steer !== 0) {
        ownsSteer = true;
        state.steer = steer;
      } else if (ownsSteer) {
        state.steer = 0;
        ownsSteer = false;
      }

      const throttle = intent.drive > 0 ? intent.drive : 0;
      const brake = intent.drive < 0 ? -intent.drive : 0;

      if (throttle > 0) {
        ownsThrottle = true;
        state.throttle = throttle;
      } else if (ownsThrottle) {
        state.throttle = 0;
        ownsThrottle = false;
      }

      if (brake > 0) {
        ownsBrake = true;
        state.brake = brake;
      } else if (ownsBrake) {
        state.brake = 0;
        ownsBrake = false;
      }

      ownsJump = claim(intent.jump, ownsJump, (v) => (state.jumpHeld = v));
      ownsAttack = claim(intent.attack, ownsAttack, (v) => (state.attack = v));
      ownsMega = claim(intent.mega, ownsMega, (v) => (state.mega = v));

      // Rising edges against the previous poll. A press and release inside one
      // frame is lost — unavoidable with a polled API, and the reason the held
      // booleans above exist alongside these.
      if (intent.jump && !prev.jump) jumpEdge = true;
      if (intent.attack && !prev.attack) attackEdge = true;
      if (intent.mega && !prev.mega) megaEdge = true;
      if (intent.pause && !prev.pause) for (const cb of pauseCbs) cb();

      prev = intent;
    },

    // OR into the latches rather than assigning them, because TouchControls
    // writes the same three fields by assignment and runs first. Assigning here
    // would cancel a touch tap in the same step.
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

    engaged: () => isEngaged,
    connected: () => isConnected,

    onEngage(cb) {
      engageCbs.add(cb);
      return () => engageCbs.delete(cb);
    },

    onPause(cb) {
      pauseCbs.add(cb);
      return () => pauseCbs.delete(cb);
    },

    release() {
      releaseOwned();
      dpadSteer = 0;
      jumpEdge = false;
      attackEdge = false;
      megaEdge = false;
      // `prev` is deliberately kept: the Start button that opened the pause menu
      // is still physically down, and forgetting that fires a second toggle on
      // the very next poll, closing the menu again.
    },

    dispose() {
      releaseOwned();
      engageCbs.clear();
      pauseCbs.clear();
    },
  };
}
