/**
 * ★ Track / world data schema.
 *
 * The core idea: everything is authored in SPLINE SPACE `(s, u)` and never in
 * world XYZ. `s` is normalized arc length along the centreline, `u` is the
 * lateral offset in metres (positive = right of the travel direction).
 *
 * Consequences that make this worth the indirection:
 *   - Reshape the centreline and the entire track moves with it. Props, ramps,
 *     items, hazards and grid slots are all relative.
 *   - AI waypoints are never authored: the racing line is derived from
 *     curvature, so a brand-new track has a competent line the moment its
 *     control points exist.
 *   - Checkpoints are never authored: `checkpointCount` slices `s` evenly.
 *   - Wall collision is analytic (|u| > halfWidth), so there is no wall
 *     geometry to model and nothing to get wedged against.
 *
 * A new world is therefore one data file plus one theme module.
 */

export type ThemeId = 'jungle' | 'desert' | 'beach' | 'space' | 'sea' | 'volcano' | 'night';

export type PropId =
  // forest
  | 'tree'
  | 'pine'
  | 'jungleTree'
  | 'palm'
  // undergrowth and fun
  | 'mushroom'
  | 'fern'
  | 'flower'
  | 'bush'
  // stone
  | 'rock'
  | 'boulder'
  | 'stoneRing'
  // desert
  | 'cactus'
  | 'cactusBall'
  // built
  | 'hut'
  | 'totem'
  | 'parasol'
  | 'banner'
  | 'crystal'
  | 'balloon'
  // track furniture
  | 'post'
  | 'sign'
  | 'arch';

export type SurfaceId = 'normal' | 'sand' | 'ice' | 'slime' | 'boost';

export type HazardId = 'lava' | 'laser' | 'meteor' | 'lavaball';

export interface WidthPoint {
  s: number;
  width: number;
}

export interface BankingPoint {
  s: number;
  deg: number;
}

export interface SurfaceBand {
  s0: number;
  s1: number;
  type: SurfaceId;
}

export interface GridSlot {
  s: number;
  u: number;
}

export interface PropPlacement {
  type: PropId;
  s: number;
  u: number;
  yaw?: number;
  scale?: number;
  /**
   * Per-instance colour MULTIPLIER, applied through `InstancedMesh.instanceColor`.
   * `0xffffff` is "exactly as authored". This is what makes a forest of one
   * geometry not look like a forest of one geometry — and it is free, because
   * the whole scattering is still a single draw call.
   */
  tint?: number;
}

export interface RampPlacement {
  kind: 'static' | 'moving';
  s: number;
  u: number;
  /** Extra yaw relative to the track tangent, in radians. */
  yaw?: number;
  /** [length along travel, height at the lip, width]. */
  size: [number, number, number];
  /** Moving ramps only: phase offset in seconds, and full cycle period. */
  phase?: number;
  period?: number;
  /** Marks the headline jump, for the "MEGA SPRUNG!" popup and AI targeting. */
  big?: boolean;
}

export interface ItemPlacement {
  kind: 'box' | 'megaStar';
  s: number;
  u: number;
  respawn?: number;
}

export interface HazardBand {
  kind: HazardId;
  s0: number;
  s1: number;
  u0: number;
  u1: number;
  /** Damage per second while inside. */
  dps?: number;
  /** Spawns per second, for meteor / lavaball rain. */
  rate?: number;
}

export interface TrackAmbient {
  sky?: number;
  ground?: number;
  fogColor?: number;
  fogNear?: number;
  fogFar?: number;
  sunDir?: [number, number, number];
  sunIntensity?: number;
  hemiIntensity?: number;
  roadColor?: number;
  kerbA?: number;
  kerbB?: number;
}

/**
 * The world BEYOND the verge: the flat ground that stops the map ending in mid
 * air, plus a ring of distant hills and a few clouds.
 *
 * All of it is baked into one merged mesh and translated with the camera, so
 * the whole horizon costs exactly one draw call and never runs out.
 */
export interface TrackScenery {
  /** Flat ground colour past the verge apron. */
  groundFar?: number;
  /** Flat ground either side of the track, at road level. Metres. */
  vergeWidth?: number;
  /**
   * Slope from the verge down to the flat world beyond. Together with
   * `vergeWidth` this is where the shoreline of an island track sits.
   */
  apronWidth?: number;
  /** Number of hills in the horizon ring. 0 disables it. */
  hills?: number;
  hillColor?: number;
  hillColorAlt?: number;
  /** [min, max] hill height in metres. */
  hillHeight?: [number, number];
  /** Distance of the horizon ring from the camera, in metres. */
  hillRadius?: number;
  /** Number of cloud puffs. 0 disables them. */
  clouds?: number;
  cloudColor?: number;
  /** Extra mound layer between the verge and the horizon. */
  mounds?: number;
  moundColor?: number;
}

export interface TrackDef {
  id: string;
  nameDe: string;
  /** Shown on the track-select tile. */
  emoji: string;
  /** One short line of simple German for the track-select tile. */
  blurbDe: string;
  theme: ThemeId;
  /** Sort order on the selection screen; lower comes first. */
  order?: number;
  /** Overrides `T.race.laps` for this track. */
  laps?: number;

  /** Closed loop of control points. Y is used, so tracks can climb. */
  centerline: [number, number, number][];
  widthDefault: number;
  widthAt?: WidthPoint[];
  bankingAt?: BankingPoint[];
  surfaces?: SurfaceBand[];

  startGrid: GridSlot[];
  /**
   * Where the start/finish line sits. Checkpoints are distributed evenly from
   * here, and crossing checkpoint 0 with all the others passed completes a lap.
   */
  finishS: number;
  checkpointCount: number;

  props?: PropPlacement[];
  ramps?: RampPlacement[];
  items?: ItemPlacement[];
  hazards?: HazardBand[];

  ambient?: TrackAmbient;
  scenery?: TrackScenery;
}

/** Grip multipliers per surface — one place, so a new surface is one line. */
export const SURFACE_GRIP: Record<SurfaceId, number> = {
  normal: 1,
  sand: 0.72,
  ice: 0.28,
  slime: 0.55,
  boost: 1,
};

/** Longitudinal push per second for boost strips. */
export const SURFACE_BOOST: Record<SurfaceId, number> = {
  normal: 0,
  sand: 0,
  ice: 0,
  slime: 0,
  boost: 16,
};
