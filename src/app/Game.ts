/**
 * Owns the renderer, the loop and the state machine, and holds everything the
 * individual states share.
 */
import { T } from '../config/tuning';
import { isDebugEnabled, tickDebug } from '../core/debug';
import { startLoop, type LoopHandle } from '../core/loop';
import { attachGamepad, type GamepadHandle } from '../input/Gamepad';
import { attachKeyboard, type KeyboardHandle } from '../input/Keyboard';
import { TouchControls } from '../input/TouchControls';
import {
  loadSteeringInvert,
  loadSteeringMode,
  saveSteeringInvert,
  saveSteeringMode,
  type SteeringMode,
} from '../input/steering';
import { createInput, resetInput, type InputState } from '../physics/types';
import { createRenderer, type RendererBundle } from '../render/Renderer';
import { createPerfGovernor, type PerfGovernor } from '../render/perf';
import { createScene, type SceneBundle } from '../render/SceneRoot';
import { watchOrientation } from '../pwa/ios';
import { createHud, type HudHandle } from '../ui/hud';
import type { DifficultyId } from '../config/difficulty';
import type { ElementId } from '../vehicles/VehicleDef';
import { loadDifficulty, loadTrackId, loadVehicleId } from './prefs';
import { StateMachine, type GameState } from './StateMachine';
import { MenuState } from './states/MenuState';

export interface SessionConfig {
  vehicleId: ElementId;
  difficulty: DifficultyId;
  trackId: string;
}

export interface GameContext {
  renderer: RendererBundle;
  scene: SceneBundle;
  hud: HudHandle;
  screens: HTMLElement;
  hudRoot: HTMLElement;
  input: InputState;
  touch: TouchControls;
  keyboard: KeyboardHandle;
  gamepad: GamepadHandle;
  machine: StateMachine;
  perf: PerfGovernor;
  loop: LoopHandle;
  session: SessionConfig;
  devFlag: boolean;
  /** `?cheat=1` — start every race with a mega star and full ammo. */
  cheat: boolean;
  /** True while the phone is held in portrait; the race pauses. */
  portrait: boolean;
  go(factory: (ctx: GameContext) => GameState): void;
  /** Switches the steering scheme and remembers the choice. */
  setSteeringMode(mode: SteeringMode): void;
  steeringMode(): SteeringMode;
  /** Flips the tilt axis, for a grip or device where it reads backwards. */
  setSteeringInvert(invert: boolean): void;
  steeringInvert(): boolean;
}

export interface GameOptions {
  canvas: HTMLCanvasElement;
  hud: HTMLElement;
  screens: HTMLElement;
  devFlag: boolean;
  cheat: boolean;
}

export function startGame(options: GameOptions): GameContext {
  const renderer = createRenderer(options.canvas, T.perf.dprCap);
  const scene = createScene();
  const hud = createHud(options.hud);
  const machine = new StateMachine();
  const perf = createPerfGovernor(renderer);
  const input = createInput();

  const el = (id: string): HTMLElement => {
    const found = document.getElementById(id);
    if (!found) throw new Error(`missing #${id}`);
    return found;
  };

  const steeringEls = {
    root: el('steer'),
    leftButton: el('btn-left'),
    rightButton: el('btn-right'),
    dragZone: el('steer-drag'),
    dragKnob: el('steer-drag-knob'),
    tiltStatus: el('steer-tilt-status'),
  };

  const touch = new TouchControls(
    input,
    steeringEls,
    loadSteeringMode(),
    {
      jump: el('btn-jump'),
      attack: el('btn-attack'),
      mega: el('btn-mega'),
    },
    { zone: el('drive'), knob: el('drive-knob') },
  );
  const keyboard = attachKeyboard(input);
  const gamepad = attachGamepad(input);

  // A pad is invisible to the browser until it is pressed, so "is it even
  // seeing my controller?" is otherwise unanswerable from the phone itself.
  // Outside a race the HUD is hidden and this toast simply goes unseen, which
  // is the right amount of noise for something that needs saying once.
  gamepad.onEngage(() => hud.toast('🎮 CONTROLLER!', '#7de23a'));

  const ctx: GameContext = {
    renderer,
    scene,
    hud,
    screens: options.screens,
    hudRoot: options.hud,
    input,
    touch,
    keyboard,
    gamepad,
    machine,
    perf,
    loop: undefined as unknown as LoopHandle, // assigned just below
    session: {
      vehicleId: loadVehicleId(),
      difficulty: loadDifficulty(),
      trackId: loadTrackId(),
    },
    devFlag: options.devFlag,
    cheat: options.cheat,
    portrait: false,
    go(factory) {
      machine.go(() => factory(ctx));
    },
    setSteeringMode(mode) {
      touch.setMode(mode);
      saveSteeringMode(mode);
      // A freshly built controller reads the stored value itself, but an
      // already-running one has to be told.
      touch.setInvert(loadSteeringInvert());
    },
    steeringMode: () => touch.mode,
    setSteeringInvert(invert) {
      saveSteeringInvert(invert);
      touch.setInvert(invert);
    },
    steeringInvert: () => loadSteeringInvert(),
  };

  /** Only written when it changes; this runs every frame. */
  let hudShowsPad = false;

  const loop = startLoop({
    fixed(dt) {
      machine.fixed(dt);
    },
    render(alpha, dt) {
      machine.flush();

      // A pad that has been used owns the car OUTRIGHT: the touch schemes are
      // not updated at all while it does. Axis ownership alone is not enough
      // here, because tilt steering writes `steer` from the device's angle every
      // single frame — and a phone clamped into a controller tilts with the
      // player's hands, so leaving it running means the rig fights the stick.
      // Hiding the on-screen controls is the other half of the same decision,
      // see styles.css.
      //
      // The switchover is handled BEFORE the pad is read, i.e. one frame after
      // it engaged, which is deliberate: `touch.release()` writes zeros, and
      // running it after `gamepad.update` would blank what the pad just asked
      // for on that one frame.
      if (gamepad.engaged() !== hudShowsPad) {
        hudShowsPad = gamepad.engaged();
        options.hud.classList.toggle('gamepad', hudShowsPad);
        // A finger can be mid-press when the button under it is hidden, and
        // `pointercancel` is not guaranteed for that. Without this the car
        // jumps forever on a control nobody can see.
        if (hudShowsPad) touch.release();
      }

      // Touch first, then pad, then keyboard: the touch schemes write `steer`,
      // `throttle` and `brake` unconditionally (they have to, to spring back to
      // neutral), so whatever comes after gets the last word when it is being
      // used. On a phone `keyboard.active()` is never true.
      if (!hudShowsPad) touch.update(dt);
      gamepad.update(dt);
      keyboard.update(dt);
      machine.update(alpha, dt);
      if (!renderer.isContextLost()) {
        renderer.renderer.render(scene.scene, renderer.camera);
      }
      perf.update(dt);
      tickDebug(dt);
    },
  });
  ctx.loop = loop;

  // iOS cannot lock orientation, so this is the actual mechanism: pause and
  // prompt, never hard-block.
  watchOrientation((portrait) => {
    ctx.portrait = portrait;
    if (portrait) {
      resetInput(input);
      loop.setPaused(true);
    } else {
      renderer.resize();
      loop.setPaused(false);
    }
  });

  // Any pause caused by backgrounding must also drop held controls, or the car
  // is still flat out when the player comes back. The pad is re-read on the
  // first frame after resuming, so a trigger genuinely still held stays held.
  loop.onPauseChange((paused) => {
    if (paused) {
      gamepad.release();
      resetInput(input);
    }
  });

  renderer.onContextLost(() => {
    loop.setPaused(true);
  });
  renderer.onContextRestored(() => {
    loop.setPaused(false);
  });

  if (isDebugEnabled()) console.info('[mega-racers] debug overlay on');

  ctx.go((c) => new MenuState(c));
  return ctx;
}
