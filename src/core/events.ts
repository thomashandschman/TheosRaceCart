/**
 * Tiny typed event bus. Lets gameplay systems announce things without the
 * render/audio/HUD layers reaching back into physics.
 */

export interface GameEvents {
  crash: { impulse: number; x: number; y: number; z: number; aggressor: boolean };
  wallScrape: { strength: number };
  land: { impact: number; airTime: number };
  ramp: { launchSpeed: number };
  stunt: { name: string; points: number };
  pickup: { kind: string };
  lap: { lap: number; total: number; lapTime: number };
  finish: { position: number };
  hit: { targetId: string; element: string };
  fire: { element: string };
  megaStart: { element: string };
  megaEnd: Record<string, never>;
  destroyed: { id: string };
  repaired: { id: string };
  countdown: { value: number };
}

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

const handlers = new Map<keyof GameEvents, Set<(payload: never) => void>>();

export function on<K extends keyof GameEvents>(key: K, fn: Handler<K>): () => void {
  let set = handlers.get(key);
  if (!set) {
    set = new Set();
    handlers.set(key, set);
  }
  set.add(fn as (payload: never) => void);
  return () => {
    set?.delete(fn as (payload: never) => void);
  };
}

export function emit<K extends keyof GameEvents>(key: K, payload: GameEvents[K]): void {
  const set = handlers.get(key);
  if (!set) return;
  for (const fn of set) (fn as Handler<K>)(payload);
}

/** Drops every listener. Called when a race ends so screens do not leak. */
export function clearEvents(): void {
  handlers.clear();
}
