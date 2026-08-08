/**
 * Closed centripetal Catmull-Rom spline, resampled to uniform arc length.
 *
 * Deliberately NOT using three's CatmullRomCurve3: this file is imported by the
 * physics layer, which must stay free of `three` so it can be unit-tested
 * without a browser.
 *
 * This one object is the backbone of the whole game. A single projection
 * `project(x, z)` -> `(s, u)` simultaneously powers wall collision, lap
 * counting, checkpoint ordering, race position, the AI racing line, hazard
 * zones and respawn. One data structure, seven features.
 */
import { wrap01 } from '../core/math';

export interface SplineSample {
  /** Position on the centreline. */
  x: number;
  y: number;
  z: number;
  /** Unit tangent (direction of travel), flattened to the XZ plane. */
  tx: number;
  tz: number;
  /** Unit right-hand normal in XZ: right = tangent x up. */
  nx: number;
  nz: number;
  /**
   * Signed heading change per metre. Positive means the track turns LEFT
   * (yaw increasing), so the apex is at negative `u`. Drives the AI racing line.
   */
  curvature: number;
  /** Cumulative arc length up to this sample. */
  dist: number;
}

export interface Projection {
  /** Normalized arc-length position along the loop, [0, 1). */
  s: number;
  /** Lateral offset from the centreline in metres; positive is right. */
  u: number;
  /** Height of the centreline at that point. */
  y: number;
  /** Index of the nearest sample; feed back as the hint next frame. */
  index: number;
}

/** Centripetal Catmull-Rom: no cusps or self-intersections on tight controls. */
function catmullRom(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
  t0: number,
  t1: number,
  t2: number,
  t3: number,
): number {
  // Barry-Goldman pyramidal formulation.
  const a1 = ((t1 - t) / (t1 - t0)) * p0 + ((t - t0) / (t1 - t0)) * p1;
  const a2 = ((t2 - t) / (t2 - t1)) * p1 + ((t - t1) / (t2 - t1)) * p2;
  const a3 = ((t3 - t) / (t3 - t2)) * p2 + ((t - t2) / (t3 - t2)) * p3;
  const b1 = ((t2 - t) / (t2 - t0)) * a1 + ((t - t0) / (t2 - t0)) * a2;
  const b2 = ((t3 - t) / (t3 - t1)) * a2 + ((t - t1) / (t3 - t1)) * a3;
  return ((t2 - t) / (t2 - t1)) * b1 + ((t - t1) / (t2 - t1)) * b2;
}

export class Spline {
  readonly samples: SplineSample[] = [];
  readonly length: number;
  private readonly count: number;

  /**
   * @param controls closed loop of control points
   * @param resolution number of uniform arc-length samples (~2.5 m apart is
   *        plenty for a 1.2 km track)
   */
  constructor(controls: readonly (readonly [number, number, number])[], resolution = 480) {
    if (controls.length < 4) throw new Error('spline needs at least 4 control points');

    // 1. Dense raw sampling of the Catmull-Rom segments.
    const dense = this.sampleDense(controls, 24);

    // 2. Resample uniformly by arc length so `s` is honest distance, which is
    //    what lets lap progress and checkpoint spacing be simple arithmetic.
    let total = 0;
    const cum: number[] = [0];
    for (let i = 1; i < dense.length; i++) {
      const a = dense[i - 1]!;
      const b = dense[i]!;
      total += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      cum.push(total);
    }

    this.length = total;
    this.count = resolution;

    const step = total / resolution;
    let cursor = 0;
    for (let i = 0; i < resolution; i++) {
      const target = i * step;
      while (cursor < cum.length - 2 && (cum[cursor + 1] ?? 0) < target) cursor++;
      const d0 = cum[cursor] ?? 0;
      const d1 = cum[cursor + 1] ?? d0 + 1e-6;
      const f = d1 > d0 ? (target - d0) / (d1 - d0) : 0;
      const a = dense[cursor]!;
      const b = dense[cursor + 1] ?? a;
      this.samples.push({
        x: a[0] + (b[0] - a[0]) * f,
        y: a[1] + (b[1] - a[1]) * f,
        z: a[2] + (b[2] - a[2]) * f,
        tx: 0,
        tz: 0,
        nx: 0,
        nz: 0,
        curvature: 0,
        dist: target,
      });
    }

    this.computeFrames();
  }

  private sampleDense(
    controls: readonly (readonly [number, number, number])[],
    perSegment: number,
  ): [number, number, number][] {
    const n = controls.length;
    const out: [number, number, number][] = [];
    const alpha = 0.5; // centripetal

    for (let i = 0; i < n; i++) {
      const p0 = controls[(i - 1 + n) % n]!;
      const p1 = controls[i]!;
      const p2 = controls[(i + 1) % n]!;
      const p3 = controls[(i + 2) % n]!;

      const knot = (prev: number, a: readonly number[], b: readonly number[]) =>
        prev + Math.pow(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!), alpha);

      const t0 = 0;
      const t1 = knot(t0, p0, p1);
      const t2 = knot(t1, p1, p2);
      const t3 = knot(t2, p2, p3);

      for (let j = 0; j < perSegment; j++) {
        const t = t1 + ((t2 - t1) * j) / perSegment;
        out.push([
          catmullRom(p0[0], p1[0], p2[0], p3[0], t, t0, t1, t2, t3),
          catmullRom(p0[1], p1[1], p2[1], p3[1], t, t0, t1, t2, t3),
          catmullRom(p0[2], p1[2], p2[2], p3[2], t, t0, t1, t2, t3),
        ]);
      }
    }

    // Close the loop for the cumulative-length pass.
    const first = out[0]!;
    out.push([first[0], first[1], first[2]]);
    return out;
  }

  private computeFrames(): void {
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const prev = this.samples[(i - 1 + n) % n]!;
      const next = this.samples[(i + 1) % n]!;
      const cur = this.samples[i]!;

      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;

      cur.tx = tx;
      cur.tz = tz;
      // right = tangent x up(0,1,0)  ->  (-tz, 0, tx)
      cur.nx = -tz;
      cur.nz = tx;
    }

    // Curvature from the heading change per metre.
    for (let i = 0; i < n; i++) {
      const prev = this.samples[(i - 1 + n) % n]!;
      const next = this.samples[(i + 1) % n]!;
      const cur = this.samples[i]!;
      const headPrev = Math.atan2(prev.tx, prev.tz);
      const headNext = Math.atan2(next.tx, next.tz);
      let d = headNext - headPrev;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      const arc = (2 * this.length) / n;
      cur.curvature = d / arc;
    }
  }

  /** Sample at a normalized arc-length position, interpolating between samples. */
  sample(s: number): SplineSample {
    const t = wrap01(s) * this.count;
    const i = Math.floor(t) % this.count;
    const j = (i + 1) % this.count;
    const f = t - Math.floor(t);
    const a = this.samples[i]!;
    const b = this.samples[j]!;

    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      z: a.z + (b.z - a.z) * f,
      tx: a.tx + (b.tx - a.tx) * f,
      tz: a.tz + (b.tz - a.tz) * f,
      nx: a.nx + (b.nx - a.nx) * f,
      nz: a.nz + (b.nz - a.nz) * f,
      curvature: a.curvature + (b.curvature - a.curvature) * f,
      dist: a.dist + (b.dist - a.dist) * f,
    };
  }

  sampleAt(index: number): SplineSample {
    return this.samples[((index % this.count) + this.count) % this.count]!;
  }

  get sampleCount(): number {
    return this.count;
  }

  /**
   * Nearest point on the centreline.
   *
   * Searches a window around `hint` — a car cannot teleport, so seeding from
   * last frame's index makes this O(1) instead of O(n). `hint < 0` forces a
   * full scan, which is what a fresh spawn or a respawn wants.
   */
  project(x: number, z: number, hint = -1, window = 16): Projection {
    const n = this.count;
    let bestIdx = 0;
    let bestDist = Infinity;

    if (hint < 0) {
      for (let i = 0; i < n; i++) {
        const p = this.samples[i]!;
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    } else {
      for (let k = -window; k <= window; k++) {
        const i = ((hint + k) % n + n) % n;
        const p = this.samples[i]!;
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }

    // Refine along the segment toward whichever neighbour is closer, so `s` is
    // continuous rather than quantized to the sample spacing.
    const cur = this.samples[bestIdx]!;
    const next = this.samples[(bestIdx + 1) % n]!;
    const prev = this.samples[(bestIdx - 1 + n) % n]!;

    const along = (a: SplineSample, b: SplineSample) => {
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const lenSq = ex * ex + ez * ez;
      if (lenSq < 1e-9) return 0;
      return ((x - a.x) * ex + (z - a.z) * ez) / lenSq;
    };

    let baseIdx = bestIdx;
    let f = along(cur, next);
    if (f < 0) {
      baseIdx = (bestIdx - 1 + n) % n;
      f = along(prev, cur);
    }
    f = f < 0 ? 0 : f > 1 ? 1 : f;

    const a = this.samples[baseIdx]!;
    const b = this.samples[(baseIdx + 1) % n]!;
    const px = a.x + (b.x - a.x) * f;
    const pz = a.z + (b.z - a.z) * f;
    const py = a.y + (b.y - a.y) * f;
    const nx = a.nx + (b.nx - a.nx) * f;
    const nz = a.nz + (b.nz - a.nz) * f;
    const nLen = Math.hypot(nx, nz) || 1;

    const u = ((x - px) * nx + (z - pz) * nz) / nLen;
    const s = wrap01((baseIdx + f) / n);

    return { s, u, y: py, index: baseIdx };
  }

  /** World position of a track-space coordinate. */
  toWorld(s: number, u: number, out: { x: number; y: number; z: number }): void {
    const p = this.sample(s);
    const nLen = Math.hypot(p.nx, p.nz) || 1;
    out.x = p.x + (p.nx / nLen) * u;
    out.y = p.y;
    out.z = p.z + (p.nz / nLen) * u;
  }

  /** Heading (yaw) of the centreline at `s`, in the game's -Z-forward convention. */
  headingAt(s: number): number {
    const p = this.sample(s);
    return Math.atan2(-p.tx, -p.tz);
  }
}
