/**
 * Fixed-timestep game loop with interpolated rendering.
 *
 * Physics runs at a fixed 60 Hz so every tuning number means the same thing on
 * a 60 Hz iPhone SE and a 120 Hz ProMotion device. Rendering runs on every
 * animation frame and interpolates between the last two physics states, so a
 * 120 Hz phone stays smooth on 60 Hz physics.
 *
 * The camera deliberately integrates in `render` with a variable dt —
 * critically damped exponential smoothing is dt-correct, and that is what keeps
 * the camera glass-smooth when the physics substeps hitch.
 */

export const FIXED_DT = 1 / 60;

/** ≥83 ms of debt: drop the time rather than spiral. */
const MAX_SUBSTEPS = 5;

/** Coming back from a 30 s tab switch is not 30 s of physics. */
const MAX_FRAME_DT = 0.25;

export interface LoopHandlers {
  /** Physics. `dt` is always exactly FIXED_DT. */
  fixed(dt: number): void;
  /** Rendering. `alpha` is in [0,1) between the previous and current state. */
  render(alpha: number, dt: number): void;
}

export interface LoopHandle {
  stop(): void;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
  /** Fires whenever the loop pauses or resumes itself (backgrounding, blur). */
  onPauseChange(cb: (paused: boolean) => void): void;
}

export function startLoop(h: LoopHandlers): LoopHandle {
  let last = performance.now() / 1000;
  let acc = 0;
  let paused = false;
  let raf = 0;
  const listeners: ((paused: boolean) => void)[] = [];

  const frame = (nowMs: number) => {
    raf = requestAnimationFrame(frame);

    const now = nowMs / 1000;
    let dt = now - last;
    last = now;

    if (paused) return;
    if (dt > MAX_FRAME_DT) dt = MAX_FRAME_DT;
    if (dt < 0) dt = 0;

    acc += dt;
    let steps = 0;
    while (acc >= FIXED_DT && steps < MAX_SUBSTEPS) {
      h.fixed(FIXED_DT);
      acc -= FIXED_DT;
      steps++;
    }
    // Bail out of accumulated debt rather than trying to catch up forever.
    if (steps === MAX_SUBSTEPS) acc = 0;

    h.render(acc / FIXED_DT, dt);
  };

  const setPaused = (p: boolean) => {
    if (p === paused) return;
    paused = p;
    if (!p) {
      // Discard the gap: otherwise the game simulates the whole time it spent
      // in the background and the car ends up in the scenery.
      last = performance.now() / 1000;
      acc = 0;
    }
    for (const cb of listeners) cb(paused);
  };

  // visibilitychange alone is not enough on iOS: Safari freezes pages for the
  // back-forward cache, and `pageshow` is the only reliable restore signal.
  document.addEventListener('visibilitychange', () => setPaused(document.hidden));
  window.addEventListener('pagehide', () => setPaused(true));
  window.addEventListener('pageshow', () => setPaused(document.hidden));
  window.addEventListener('blur', () => setPaused(true));
  window.addEventListener('focus', () => setPaused(false));

  raf = requestAnimationFrame(frame);

  return {
    stop: () => cancelAnimationFrame(raf),
    setPaused,
    isPaused: () => paused,
    onPauseChange: (cb) => listeners.push(cb),
  };
}
