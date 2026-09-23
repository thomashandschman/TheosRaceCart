/**
 * Live per-race track object: ground queries, soft walls, laps, hazards, ramps.
 *
 * No `three` import — the physics step runs against this, and keeping it pure
 * means the whole driving model is unit-testable without a browser.
 *
 * The road surface is ANALYTIC rather than a triangle mesh: because the road is
 * a ribbon derived from the spline, its height at any point is
 * `splineY(s) + u * tan(bank(s))`. That is exact, allocation-free and cannot
 * produce the seam-catching bugs a triangle-soup raycast does. Ramps are
 * separate analytic wedges layered on top.
 */
import { clamp, delta01, lerp, smoothstep, wrap01 } from '../core/math';
import type { GroundHit, VehicleState } from '../physics/types';
import { rampProfile, rampSlope } from './rampProfile';
import { Spline } from './Spline';
import {
  SURFACE_BOOST,
  SURFACE_GRIP,
  type RampPlacement,
  type SurfaceId,
  type TrackDef,
} from './TrackDef';

/** How strongly curvature drives banking; also smooths the sign across inflections. */
const BANK_CURVATURE_GAIN = 40;

export interface RampRuntime {
  def: RampPlacement;
  /** World transform of the ramp's entry point. */
  x: number;
  y: number;
  z: number;
  /**
   * The ramp's local +X axis in world XZ — the direction of travel up the
   * ramp. Stored as an explicit axis rather than a cached cos/sin pair,
   * because with the -Z-forward convention it is far too easy to swap them.
   */
  ax: number;
  az: number;
  /** The ramp's local +Z axis in world XZ (lateral, pointing right). */
  rx: number;
  rz: number;
  len: number;
  height: number;
  halfWidth: number;
  /** Moving ramps: current vertical lift and its rate. */
  lift: number;
  liftVel: number;
  time: number;
}

export interface CheckpointRuntime {
  index: number;
  s: number;
}

export class TrackRuntime {
  readonly def: TrackDef;
  readonly spline: Spline;
  readonly ramps: RampRuntime[] = [];
  readonly checkpoints: CheckpointRuntime[] = [];
  readonly laps: number;

  /** Width sampled at spline resolution, so lookups are an array index. */
  private readonly widths: Float32Array;
  private readonly banks: Float32Array;

  private readonly scratch = { x: 0, y: 0, z: 0 };

  constructor(def: TrackDef, laps: number) {
    this.def = def;
    this.laps = def.laps ?? laps;
    this.spline = new Spline(def.centerline);

    const n = this.spline.sampleCount;
    this.widths = new Float32Array(n);
    this.banks = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const s = i / n;
      this.widths[i] = sampleProfile(def.widthAt, s, def.widthDefault, 'width');
      const maxDeg = sampleProfile(def.bankingAt, s, 0, 'deg');
      const curvature = this.spline.sampleAt(i).curvature;
      const shape = clamp(curvature * BANK_CURVATURE_GAIN, -1, 1);
      this.banks[i] = Math.tan((maxDeg * Math.PI) / 180) * shape;
    }

    // Checkpoints are derived, never authored: evenly spaced from the finish
    // line. Passing them in order is also what blocks reverse-driving cheese.
    const count = Math.max(2, def.checkpointCount);
    for (let i = 0; i < count; i++) {
      this.checkpoints.push({ index: i, s: wrap01(def.finishS + i / count) });
    }

    for (const placement of def.ramps ?? []) {
      this.ramps.push(this.createRamp(placement));
    }
  }

  private createRamp(def: RampPlacement): RampRuntime {
    this.spline.toWorld(def.s, def.u, this.scratch);
    const yaw = this.spline.headingAt(def.s) + (def.yaw ?? 0);
    const [len, height, width] = def.size;

    // Local +X runs along the travel direction. With three's -Z-forward
    // convention that is (-sin yaw, -cos yaw), and the lateral axis is
    // (cos yaw, -sin yaw).
    return {
      def,
      x: this.scratch.x,
      y: this.scratch.y,
      z: this.scratch.z,
      ax: -Math.sin(yaw),
      az: -Math.cos(yaw),
      rx: Math.cos(yaw),
      rz: -Math.sin(yaw),
      len,
      height,
      halfWidth: width * 0.5,
      lift: 0,
      liftVel: 0,
      time: def.phase ?? 0,
    };
  }

  /* ----------------------------------------------------------- profile --- */

  halfWidthAt(s: number): number {
    const n = this.widths.length;
    const t = wrap01(s) * n;
    const i = Math.floor(t) % n;
    const j = (i + 1) % n;
    const f = t - Math.floor(t);
    return lerp(this.widths[i] ?? 15, this.widths[j] ?? 15, f) * 0.5;
  }

  bankAt(s: number): number {
    const n = this.banks.length;
    const t = wrap01(s) * n;
    const i = Math.floor(t) % n;
    const j = (i + 1) % n;
    const f = t - Math.floor(t);
    return lerp(this.banks[i] ?? 0, this.banks[j] ?? 0, f);
  }

  surfaceAt(s: number): SurfaceId {
    for (const band of this.def.surfaces ?? []) {
      if (band.s0 <= band.s1) {
        if (s >= band.s0 && s <= band.s1) return band.type;
      } else if (s >= band.s0 || s <= band.s1) {
        // Band wraps past s = 1.
        return band.type;
      }
    }
    return 'normal';
  }

  gripMulAt(s: number): number {
    return SURFACE_GRIP[this.surfaceAt(s)];
  }

  boostAt(s: number): number {
    return SURFACE_BOOST[this.surfaceAt(s)];
  }

  /** Road height at a track-space coordinate. */
  roadHeight(s: number, u: number): number {
    return this.spline.sample(s).y + u * this.bankAt(s);
  }

  /* ------------------------------------------------------------ update --- */

  /** Advances moving ramps. Call once per fixed step, before the vehicles. */
  update(dt: number, rise: number, hold: number, fall: number, maxHeight: number): void {
    for (const ramp of this.ramps) {
      if (ramp.def.kind !== 'moving') continue;

      const period = ramp.def.period ?? rise + hold + fall + hold;
      ramp.time = (ramp.time + dt) % period;

      const prev = ramp.lift;
      const t = ramp.time;
      if (t < rise) {
        ramp.lift = maxHeight * smoothstep(t / rise);
      } else if (t < rise + hold) {
        ramp.lift = maxHeight;
      } else if (t < rise + hold + fall) {
        ramp.lift = maxHeight * (1 - smoothstep((t - rise - hold) / fall));
      } else {
        ramp.lift = 0;
      }

      // The surface's own vertical velocity is handed to any car standing on
      // it, which is exactly how "the ramp rises and launches you" works.
      ramp.liftVel = dt > 0 ? (ramp.lift - prev) / dt : 0;
    }
  }

  /* ------------------------------------------------------------ ground --- */

  /**
   * Downward ground probe. Returns the highest surface at or below `y + probeUp`.
   *
   * `hint` is the caller's last spline index — a car cannot teleport, so this
   * stays O(1).
   */
  groundAt(x: number, y: number, z: number, hint: number, out: GroundHit): number {
    const proj = this.spline.project(x, z, hint);
    const halfW = this.halfWidthAt(proj.s);
    const bank = this.bankAt(proj.s);

    // Off the road, the verge sits just below road level so a car that flies
    // over the rails can always land and drive back rather than dying.
    const onRoad = Math.abs(proj.u) <= halfW;
    const surfaceU = onRoad ? proj.u : Math.sign(proj.u) * halfW;
    let bestY = proj.y + surfaceU * bank - (onRoad ? 0 : 0.5);

    // Analytic road normal. In the local frame (right, up, forward) the surface
    // is y = bank*u + slope*f, so the normal is (-bank, 1, -slope).
    const sample = this.spline.sample(proj.s);
    const ahead = this.spline.sample(proj.s + 0.004);
    const arc = this.spline.length * 0.004 || 1;
    const slope = (ahead.y - sample.y) / arc;

    const nLen = Math.hypot(sample.nx, sample.nz) || 1;
    const rx = sample.nx / nLen;
    const rz = sample.nz / nLen;

    let nx = -bank * rx - slope * sample.tx;
    let ny = 1;
    let nz = -bank * rz - slope * sample.tz;
    let len = Math.hypot(nx, ny, nz) || 1;

    out.hit = true;
    out.y = bestY;
    out.nx = nx / len;
    out.ny = ny / len;
    out.nz = nz / len;
    out.surfaceVy = 0;

    // Ramps sit on top of the road. Take the highest one the probe can reach.
    const ceiling = y + 2.0;
    for (const ramp of this.ramps) {
      const dx = x - ramp.x;
      const dz = z - ramp.z;
      // Project into ramp-local space: +X along travel, +Z lateral.
      const lx = dx * ramp.ax + dz * ramp.az;
      const lz = dx * ramp.rx + dz * ramp.rz;

      if (lx < 0 || lx > ramp.len || Math.abs(lz) > ramp.halfWidth) continue;

      const t = lx / ramp.len;
      const rampY = ramp.y + ramp.lift + ramp.height * rampProfile(t);
      if (rampY <= bestY || rampY > ceiling) continue;

      bestY = rampY;

      // Slope of the profile at this point — this is what the launch angle is
      // made of, so it comes from the analytic derivative rather than a finite
      // difference.
      const dh = (ramp.height * rampSlope(t)) / ramp.len;

      // Local normal (-dh, 1, 0), rotated back into world space.
      nx = -dh * ramp.ax;
      ny = 1;
      nz = -dh * ramp.az;
      len = Math.hypot(nx, ny, nz) || 1;

      out.y = bestY;
      out.nx = nx / len;
      out.ny = ny / len;
      out.nz = nz / len;
      out.surfaceVy = ramp.liftVel;
    }

    return proj.index;
  }

  /* ------------------------------------------------------ track space --- */

  /** Fills `v.s`, `v.u` and refreshes the spline hint. */
  project(v: VehicleState): void {
    const proj = this.spline.project(v.pos.x, v.pos.z, v.splineHint);
    v.s = proj.s;
    v.u = proj.u;
    v.splineHint = proj.index;
  }

  /**
   * Soft walls. Positional clamp plus a bounce, never a physical rail — a kid
   * must not be able to wedge the car against a barrier.
   *
   * Only applied while grounded or low: yanking a car sideways in mid-air after
   * a big jump over the rails looks broken. Let them fly out and curve back.
   *
   * `release` is the anti-wedge half: a car that has come to rest with its nose
   * in the barrier gets a small shove back onto the road. It is gated on
   * `releaseSpd` so it only ever touches a car that has actually stopped —
   * nudging one that is scraping past at racing speed would change the line.
   */
  resolveBounds(
    v: VehicleState,
    scrub: number,
    bounce: number,
    release = 0,
    releaseSpd = 0,
  ): number {
    const limit = this.halfWidthAt(v.s) - v.radius * 0.5;
    const over = Math.abs(v.u) - limit;
    v.wallContact = over > 0;
    if (over <= 0) return 0;

    const sample = this.spline.sample(v.s);
    const nLen = Math.hypot(sample.nx, sample.nz) || 1;
    const rx = sample.nx / nLen;
    const rz = sample.nz / nLen;
    const side = Math.sign(v.u) || 1;

    v.pos.x -= rx * side * over;
    v.pos.z -= rz * side * over;
    v.u = side * limit;

    const into = (v.vel.x * rx + v.vel.z * rz) * side;
    if (into > 0) {
      v.vel.x -= rx * side * into * bounce;
      v.vel.z -= rz * side * into * bounce;
    }

    // Scale the speed penalty with how hard the car was driving INTO the wall.
    // A flat multiplier every step would compound at 60 Hz and bring a car
    // grazing the barrier to a standstill within a second.
    const severity = clamp(into / 12, 0, 1);
    const k = 1 - (1 - scrub) * severity;
    v.vel.x *= k;
    v.vel.z *= k;

    // Anti-wedge. Driving head-on into a barrier leaves the car with its speed
    // cancelled every step, pinned there for as long as the gas is held. Give
    // a stalled car a nudge back onto the road so it comes free instead of
    // grinding, and so the steering fix has something to work with.
    if (release > 0 && Math.hypot(v.vel.x, v.vel.z) < releaseSpd) {
      v.vel.x -= rx * side * release;
      v.vel.z -= rz * side * release;
    }

    return Math.max(0, into);
  }

  /* --------------------------------------------------------------- lap --- */

  /**
   * Advances checkpoints and laps.
   *
   * Cars start with `nextCheckpoint = 1`: they are deemed to have already
   * crossed the line on the grid, so the first real crossing of checkpoint 0
   * completes lap 1 rather than triggering immediately off the grid.
   *
   * Returns the lap time if a lap was just completed, otherwise 0.
   */
  updateLap(v: VehicleState, now: number): number {
    const cp = this.checkpoints[v.nextCheckpoint];
    if (!cp) return 0;

    // "Passed" = within a short window ahead of the checkpoint, moving forward.
    const d = delta01(cp.s, v.s);
    const reach = 0.5 / this.checkpoints.length;
    if (d < 0 || d > reach) return 0;

    if (cp.index === 0) {
      v.lap++;
      v.nextCheckpoint = 1;
      const lapTime = now - v.lapStartTime;
      v.lapStartTime = now;
      if (lapTime > 0 && (v.bestLap === 0 || lapTime < v.bestLap)) v.bestLap = lapTime;
      return lapTime;
    }

    v.nextCheckpoint = (cp.index + 1) % this.checkpoints.length;
    return 0;
  }

  /** lap + s, offset so the grid does not read as "almost finished". */
  progressOf(v: VehicleState): number {
    const rel = wrap01(v.s - this.def.finishS);
    return v.lap + rel;
  }

  /* ------------------------------------------------------- racing line --- */

  /**
   * Lateral offset of the derived racing line at `s`: cut toward the apex, in
   * proportion to curvature. Positive curvature turns left, so the apex is at
   * negative `u`.
   */
  racingLineU(s: number, caution: number): number {
    const curvature = this.spline.sample(s).curvature;
    const halfW = this.halfWidthAt(s);
    return clamp(-curvature * 900 * caution, -halfW * 0.75, halfW * 0.75);
  }

  /** A safe place to put a car back on track, facing the right way. */
  respawnAt(v: VehicleState): { x: number; y: number; z: number; yaw: number } {
    const cpIndex = (v.nextCheckpoint - 1 + this.checkpoints.length) % this.checkpoints.length;
    const s = this.checkpoints[cpIndex]?.s ?? v.s;
    const u = clamp(v.u, -this.halfWidthAt(s) * 0.6, this.halfWidthAt(s) * 0.6);
    this.spline.toWorld(s, u, this.scratch);
    return {
      x: this.scratch.x,
      y: this.roadHeight(s, u),
      z: this.scratch.z,
      yaw: this.spline.headingAt(s),
    };
  }

  worldAt(s: number, u: number): { x: number; y: number; z: number } {
    this.spline.toWorld(s, u, this.scratch);
    return { x: this.scratch.x, y: this.roadHeight(s, u), z: this.scratch.z };
  }
}

/** Interpolates a sparse `{ s, ... }[]` profile, wrapping around the loop. */
function sampleProfile<K extends string, P extends { s: number } & Record<K, number>>(
  points: readonly P[] | undefined,
  s: number,
  fallback: number,
  key: K,
): number {
  if (!points || points.length === 0) return fallback;
  const first = points[0]!;
  if (points.length === 1) return first[key];

  const sorted = [...points].sort((a, b) => a.s - b.s);
  const t = wrap01(s);

  let prev = sorted[sorted.length - 1]!;
  let next = sorted[0]!;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    if (p.s > t) {
      next = p;
      prev = sorted[(i - 1 + sorted.length) % sorted.length]!;
      break;
    }
    if (i === sorted.length - 1) {
      prev = p;
      next = sorted[0]!;
    }
  }

  let span = next.s - prev.s;
  if (span <= 0) span += 1;
  let along = t - prev.s;
  if (along < 0) along += 1;

  const f = span > 0 ? clamp(along / span, 0, 1) : 0;
  return lerp(prev[key], next[key], smoothstep(f));
}
