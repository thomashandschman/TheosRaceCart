import './styles.css';

import { bootstrapTuning } from './config/tuningRuntime';
import { T } from './config/tuning';
import { initDebug, installCrashTrap, isDebugEnabled, toggleDebug } from './core/debug';
import { installGestureGuards } from './input/gestures';
import { isStandalone } from './pwa/ios';
import { registerServiceWorker } from './pwa/register';
import { startGame } from './app/Game';

function requireEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id} in index.html`);
  return el as T;
}

async function boot(): Promise<void> {
  // Before anything else: on a phone there is no console, so a failure after
  // this point has to be visible on screen.
  installCrashTrap(requireEl('crash'));
  installGestureGuards();

  const params = new URLSearchParams(location.search);
  initDebug(requireEl('debug'), params.has('debug'));

  requireEl('btn-debug').addEventListener('click', () => {
    toggleDebug();
  });
  // Four-finger tap opens the dev panel in production without it ever being hit
  // by accident mid-race.
  window.addEventListener('touchstart', (e) => {
    if (e.touches.length >= 4) toggleDebug();
  });

  await bootstrapTuning(import.meta.env.BASE_URL);

  if (import.meta.env.PROD) registerServiceWorker();

  console.info(
    `[mega-racers] standalone=${isStandalone()} dpr=${window.devicePixelRatio} ` +
      `cap=${T.perf.dprCap} debug=${isDebugEnabled()}`,
  );

  startGame({
    canvas: requireEl<HTMLCanvasElement>('gl'),
    hud: requireEl('hud'),
    screens: requireEl('screens'),
    devFlag: params.has('dev'),
    // Test aid, and a fine toy for the game director: skip the hunt for items.
    cheat: params.has('cheat') || params.has('mega'),
  });
}

void boot();
