/**
 * Deterministic prop scattering.
 *
 * Tracks describe their world as a handful of BANDS — "conifers from 40 to 120
 * metres out, on both sides, this dense" — instead of hand-placing hundreds of
 * props. The seeded RNG means the world is byte-identical every run, which is
 * what keeps `tests/track.test.ts` meaningful and stops the scenery flickering
 * between two races on the same track.
 *
 * Everything here is authored in spline space `(s, u)`, so reshaping the
 * centreline drags the whole landscape along with it.
 */
import { Rng } from '../core/rng';
import type { PropId, PropPlacement } from './TrackDef';

export interface ScatterKind {
  type: PropId;
  /** Relative likelihood within the band. Defaults to 1. */
  weight?: number;
  /** [min, max] uniform scale. */
  scale?: [number, number];
  /**
   * Per-instance colour multipliers to choose from. Keeps a hundred copies of
   * one geometry from reading as a hundred copies of one geometry.
   */
  tints?: number[];
}

export interface ScatterBand {
  kinds: ScatterKind[];
  /** How many props to place across the whole lap. */
  count: number;
  /** [near, far] distance from the centreline in metres, always positive. */
  u: [number, number];
  /** -1 left only, 1 right only, 0 (default) alternating sides. */
  side?: -1 | 0 | 1;
  /** Restrict to a stretch of the lap, e.g. `[0.3, 0.7]`. */
  s?: [number, number];
  /** Fixed yaw relative to the track tangent; random when omitted. */
  yaw?: number;
  /**
   * Push props further out where the band is dense, so the near edge does not
   * turn into a solid wall. 0 = uniform, 1 = strongly biased outward.
   */
  outwardBias?: number;
}

/** Weighted pick over the band's kinds. */
function pickKind(rng: Rng, kinds: ScatterKind[]): ScatterKind {
  let total = 0;
  for (const kind of kinds) total += kind.weight ?? 1;
  let roll = rng.next() * total;
  for (const kind of kinds) {
    roll -= kind.weight ?? 1;
    if (roll <= 0) return kind;
  }
  return kinds[kinds.length - 1]!;
}

export function scatter(seed: number, bands: ScatterBand[]): PropPlacement[] {
  const rng = new Rng(seed);
  const out: PropPlacement[] = [];

  for (const band of bands) {
    const [s0, s1] = band.s ?? [0, 1];
    const [uNear, uFar] = band.u;
    const bias = band.outwardBias ?? 0;

    for (let i = 0; i < band.count; i++) {
      const kind = pickKind(rng, band.kinds);

      // Walk `s` evenly and jitter, rather than sampling it at random: an even
      // spread with jitter looks natural, pure random clumps and leaves holes.
      const s = (s0 + ((s1 - s0) * (i + rng.range(0.15, 0.85))) / band.count + 1) % 1;

      // sqrt-ish push outward keeps the near edge of a dense band open.
      const f = rng.next();
      const spread = bias > 0 ? f ** (1 - bias * 0.55) : f;
      const dist = uNear + (uFar - uNear) * spread;

      const side = band.side === 0 || band.side === undefined ? (i % 2 === 0 ? 1 : -1) : band.side;
      const [scaleMin, scaleMax] = kind.scale ?? [0.85, 1.25];

      const placement: PropPlacement = {
        type: kind.type,
        s,
        u: side * dist,
        yaw: band.yaw ?? rng.range(0, Math.PI * 2),
        scale: rng.range(scaleMin, scaleMax),
      };

      const tint = kind.tints ? rng.pick(kind.tints) : undefined;
      if (tint !== undefined) placement.tint = tint;

      out.push(placement);
    }
  }

  return out;
}

/** Places one prop type at each of the given `s` values, on both verges. */
export function line(
  type: PropId,
  positions: number[],
  u: number,
  options: { scale?: number; yaw?: number; tint?: number; bothSides?: boolean } = {},
): PropPlacement[] {
  const out: PropPlacement[] = [];
  const sides = options.bothSides === false ? [1] : [-1, 1];
  for (const s of positions) {
    for (const side of sides) {
      const placement: PropPlacement = { type, s, u: side * u };
      if (options.scale !== undefined) placement.scale = options.scale;
      if (options.yaw !== undefined) placement.yaw = options.yaw;
      if (options.tint !== undefined) placement.tint = options.tint;
      out.push(placement);
    }
  }
  return out;
}

/** Gateway arches straddling the track at the given `s` values. */
export function arches(positions: number[], scale = 1): PropPlacement[] {
  return positions.map((s) => ({ type: 'arch' as const, s, u: 0, scale }));
}
