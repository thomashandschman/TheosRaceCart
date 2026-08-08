/**
 * Hit-stop: freeze the simulation for a few frames on a big impact.
 *
 * This is what makes a crash read as *funny* rather than punishing — the pause
 * plus camera shake plus a "BONK!" popup is the whole comedy beat, and it is
 * child-appropriate in a way a realistic collision never is.
 */

let freezeRemaining = 0;

/** Request a freeze. Longer requests win; they do not stack. */
export function hitStop(seconds: number): void {
  if (seconds > freezeRemaining) freezeRemaining = seconds;
}

/**
 * Advances the freeze timer. Returns true if the caller should SKIP this
 * physics step.
 */
export function consumeFreeze(dt: number): boolean {
  if (freezeRemaining <= 0) return false;
  freezeRemaining -= dt;
  return true;
}

export function isFrozen(): boolean {
  return freezeRemaining > 0;
}

export function resetFreeze(): void {
  freezeRemaining = 0;
}
