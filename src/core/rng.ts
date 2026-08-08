/**
 * Seeded PRNG (mulberry32). Deterministic item rolls and AI jitter mean a
 * replay of the same inputs produces the same race, which is what makes the
 * physics regression tests worth anything.
 */

export class Rng {
  private state: number;

  constructor(seed = 0x9e3779b9) {
    this.state = seed >>> 0;
  }

  /** [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max) */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** [-spread, spread) */
  spread(spread: number): number {
    return this.range(-spread, spread);
  }

  int(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T | undefined {
    if (items.length === 0) return undefined;
    return items[this.int(items.length)];
  }

  reseed(seed: number): void {
    this.state = seed >>> 0;
  }
}

/** Shared instance for non-critical jitter. */
export const rng = new Rng();
