/**
 * Owns the renderer, the loop and the state machine, and holds everything the
 * individual states share.
 */
import { T } from '../config/tuning';
import { isDebugEnabled, tickDebug } from '../core/debug';
import { startLoop, type LoopHandle } from '../core/loop';
import { attachKeyboard, type KeyboardHandle } from '../input/Keyboard';
import { TouchControls } from '../input/TouchControls';
import { createInput, resetInput, type InputState } from '../physics/types';
import { createRenderer, type RendererBundle } from '../render/Renderer';
import { createPerfGovernor, type PerfGovernor } from '../render/perf';
import { createScene, type SceneBundle } from '../render/SceneRoot';
import { watchOrientation } from '../pwa/ios';
import { createHud, type HudHandle } from '../ui/hud';
import type { DifficultyId } from '../config/difficulty';
import type { ElementId } from '../vehicles/VehicleDef';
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

  const touch = new TouchControls(input, el('wheel'), el('wheel-img'), {
    gas: el('btn-gas'),
    brake: el('btn-brake'),
    jump: el('btn-jump'),
    attack: el('btn-attack'),
    mega: el('btn-mega'),
  });
  const keyboard = attachKeyboard(input);

  const ctx: GameContext = {
    renderer,
    scene,
    hud,
    screens: options.screens,
    hudRoot: options.hud,
    input,
    touch,
    keyboard,
    machine,
    perf,
    loop: undefined as unknown as LoopHandle, // assigned just below
    session: { vehicleId: 'lightning', difficulty: 'mittel', trackId: 'jungle01' },
    devFlag: options.devFlag,
    cheat: options.cheat,
    portrait: false,
    go(factory) {
      machine.go(() => factory(ctx));
    },
  };

  const loop = startLoop({
    fixed(dt) {
      machine.fixed(dt);
    },
    render(alpha, dt) {
      machine.flush();
      // Touch first, keyboard second: the wheel writes `steer` unconditionally
      // (it has to, to auto-centre), so the keyboard has to get the last word
      // when it is being used. On a phone `keyboard.active()` is never true.
      touch.update(dt);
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
  // is still flat out when the player comes back.
  loop.onPauseChange((paused) => {
    if (paused) resetInput(input);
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
