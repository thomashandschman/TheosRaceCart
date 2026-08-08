/**
 * Minimal state machine. States own their DOM screens and scene contents and
 * must fully clean up in `exit()`, so switching states can never leak meshes,
 * listeners or HUD elements.
 */

export interface GameState {
  readonly name: string;
  enter(): void;
  exit(): void;
  /** Fixed-timestep update. `dt` is always FIXED_DT. */
  fixed?(dt: number): void;
  /** Variable-dt update, before the render call. */
  update?(alpha: number, dt: number): void;
}

export class StateMachine {
  private current: GameState | null = null;
  private queued: (() => GameState) | null = null;

  get currentName(): string {
    return this.current?.name ?? 'none';
  }

  /**
   * Queues a transition. Deferred to the top of the next frame so a state can
   * safely request a switch from inside its own update.
   */
  go(factory: () => GameState): void {
    this.queued = factory;
  }

  /** Applies a queued transition. Call once at the start of each frame. */
  flush(): void {
    if (!this.queued) return;
    const factory = this.queued;
    this.queued = null;

    this.current?.exit();
    this.current = factory();
    this.current.enter();
  }

  fixed(dt: number): void {
    this.current?.fixed?.(dt);
  }

  update(alpha: number, dt: number): void {
    this.current?.update?.(alpha, dt);
  }

  dispose(): void {
    this.current?.exit();
    this.current = null;
    this.queued = null;
  }
}
