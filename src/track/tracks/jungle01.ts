import { arches, scatter } from '../scatter';
import type { ItemPlacement, PropPlacement, TrackDef } from '../TrackDef';

/**
 * Level 1 — Dschungel.
 *
 * Layout intent for a seven-year-old: one long full-throttle straight with the
 * big stunt ramp right after the start line, so the very first thing that
 * happens every lap is a huge jump. Then wide, forgiving sweepers, one tighter
 * left to make drifting worth learning, and a moving stunt ramp on the back
 * section.
 *
 * Track is 15 m wide (halfWidth 7.5) — generous on purpose.
 *
 * The world around it is authored in LAYERS: undergrowth right at the verge,
 * then a wall of palms and giant mushrooms, then canopy trees receding into the
 * fog. Everything is one InstancedMesh per type, so all of it together is about
 * eight draw calls no matter how many thousands of plants there are.
 */

/** Greens to tint the canopy with, so no two trees are the same shade. */
const LEAF_TINTS = [0xffffff, 0xe6f2d8, 0xd2e8bc, 0xf2f7e4, 0xc8dfae, 0xeaf5e0];
const TRUNK_TINTS = [0xffffff, 0xf0e2d0, 0xdfcbb2, 0xffeedd];
const CAP_TINTS = [0xffffff, 0xffd9d0, 0xffb8a8, 0xf0e2ff, 0xffeaa8];

function jungleProps(): PropPlacement[] {
  return [
    ...scatter(0x1a2b3c, [
      // Undergrowth hugging the verge: low, so nothing hides the racing line.
      {
        kinds: [
          { type: 'fern', weight: 3, scale: [0.8, 1.6], tints: LEAF_TINTS },
          { type: 'bush', weight: 2, scale: [0.7, 1.4], tints: LEAF_TINTS },
          { type: 'flower', weight: 2, scale: [0.8, 1.5], tints: CAP_TINTS },
        ],
        count: 95,
        u: [12, 26],
      },
      // The fun layer: giant mushrooms and palms, close enough to read at speed.
      {
        kinds: [
          { type: 'mushroom', weight: 3, scale: [0.9, 2.1], tints: CAP_TINTS },
          { type: 'palm', weight: 3, scale: [0.9, 1.5], tints: TRUNK_TINTS },
          { type: 'rock', weight: 1, scale: [0.8, 1.8] },
        ],
        count: 110,
        u: [20, 48],
        outwardBias: 0.4,
      },
      // Canopy giants, receding into the fog.
      {
        kinds: [
          { type: 'jungleTree', weight: 4, scale: [0.8, 1.5], tints: LEAF_TINTS },
          { type: 'palm', weight: 2, scale: [1.0, 1.9], tints: TRUNK_TINTS },
          { type: 'mushroom', weight: 1, scale: [1.4, 2.8], tints: CAP_TINTS },
        ],
        count: 115,
        u: [46, 130],
        outwardBias: 0.6,
      },
      // A thin far layer so the treeline reaches the fog rather than stopping.
      {
        kinds: [{ type: 'jungleTree', scale: [1.1, 2.0], tints: LEAF_TINTS }],
        count: 55,
        u: [130, 260],
        outwardBias: 0.7,
      },
      // A handful of balloons over the jungle. The geometry floats 26 m up.
      {
        kinds: [{ type: 'balloon', scale: [0.9, 1.5], tints: [0xffffff, 0xd8f0ff, 0xffe6c8] }],
        count: 6,
        u: [70, 170],
      },
    ]),

    // Gateway arches so the speed reads as speed. Kept clear of the landing zone.
    ...arches([0.06, 0.24, 0.44, 0.68, 0.88]),
  ];
}

/** Item boxes in rows of three across the track, plus two mega-star spots. */
function itemLayout(): ItemPlacement[] {
  const out: ItemPlacement[] = [];
  // Deliberately not in the big ramp's landing zone: a kid should be watching
  // the landing, not steering into a box.
  const rows = [0.26, 0.38, 0.52, 0.63, 0.78, 0.95];

  for (const s of rows) {
    for (const u of [-4.4, 0, 4.4]) out.push({ kind: 'box', s, u });
  }

  // Mega stars sit off the racing line, so grabbing one costs you time.
  out.push({ kind: 'megaStar', s: 0.44, u: -5.8 });
  out.push({ kind: 'megaStar', s: 0.84, u: 5.8 });

  return out;
}

const jungle01: TrackDef = {
  id: 'jungle01',
  nameDe: 'Dschungel',
  emoji: '🌴',
  blurbDe: 'Breit, grün und voller Riesenpilze. Der Mega-Sprung kommt gleich nach dem Start.',
  theme: 'jungle',
  order: 1,

  // Closed loop, roughly 1 km. Y climbs gently through the top section so the
  // track is not a flat pancake; the straight and the landing zone stay level.
  centerline: [
    // The start straight is dead straight on purpose: a car with no steering
    // input must stay on it, which is exactly the first thing a seven-year-old
    // will try. Catmull-Rom bends a segment whenever its NEIGHBOURS lie off the
    // line, so the straight needs several collinear points — the truly straight
    // stretch is only the interior ones, roughly s = 0.06 to 0.22, and the grid,
    // the finish line, the big ramp and its landing zone all live inside it.
    [-190, 0, -200],
    [-120, 0, -200],
    [-50, 0, -200],
    [20, 0, -200],
    [90, 0, -200],
    [160, 0, -200],
    // Right-hand sweeper, climbing gently.
    [232, 0, -160],
    [262, 1.5, -85],
    [262, 3, 0],
    [236, 5, 78],
    // Top section, travelling back toward -X.
    [175, 6, 138],
    [95, 6, 172],
    [5, 5, 180],
    // Left-hand section, dropping back down to the straight.
    [-85, 3, 165],
    [-160, 1.5, 125],
    [-215, 0.5, 60],
    [-232, 0, -20],
    [-225, 0, -105],
    [-215, 0, -160],
  ],

  widthDefault: 16,
  widthAt: [
    { s: 0.0, width: 17 },
    { s: 0.22, width: 17 },
    { s: 0.4, width: 15 },
    { s: 0.58, width: 13 }, // the tighter left: narrower, so drifting matters
    { s: 0.74, width: 15 },
    { s: 0.9, width: 17 },
  ],

  bankingAt: [
    { s: 0.3, deg: 7 },
    { s: 0.48, deg: 6 },
    { s: 0.62, deg: 9 },
    { s: 0.86, deg: 5 },
  ],

  surfaces: [
    // A patch of jungle sand you can either avoid or drift through.
    { s0: 0.52, s1: 0.56, type: 'sand' },
    // Boost strip at the end of the landing zone, as a reward for a clean jump.
    { s0: 0.163, s1: 0.181, type: 'boost' },
  ],

  // Grid sits inside the genuinely straight stretch, staggered 2x2, all before
  // the finish line.
  // Measured: the dead-straight stretch is s = 0.05 to 0.185, about 200 m.
  // Everything below lives inside it. tests/track.test.ts guards that.
  startGrid: [
    { s: 0.058, u: -3.6 },
    { s: 0.058, u: 3.6 },
    { s: 0.074, u: -3.6 },
    { s: 0.074, u: 3.6 },
  ],
  finishS: 0.09,
  checkpointCount: 8,

  ramps: [
    // THE big stunt ramp, right after the line — so the first thing that
    // happens every single lap is a huge jump. It ends around s = 0.117 and
    // the landing zone then runs straight and flat for a further 100 m.
    { kind: 'static', s: 0.105, u: 0, size: [18, 4.6, 14], big: true },

    // Small kickers you can take or ignore.
    { kind: 'static', s: 0.34, u: -4.5, size: [10, 2.1, 7] },
    { kind: 'static', s: 0.7, u: 4.5, size: [10, 2.1, 7] },
    { kind: 'static', s: 0.92, u: 0, size: [12, 2.6, 9] },

    // Moving stunt ramp: rises out of the ground, holds, drops back. Drive over
    // it, under it, or off the side of it.
    { kind: 'moving', s: 0.47, u: 0, size: [14, 3.4, 11], phase: 0, period: 7.4 },
  ],

  props: jungleProps(),
  items: itemLayout(),

  ambient: {
    sky: 0x8fd4e8,
    ground: 0x2f6d2a,
    fogColor: 0x9fd8ea,
    // Pushed way out from the original 110/320: the point of the scenery is
    // that you can SEE it. Everything past this fades into the sky colour.
    fogNear: 150,
    fogFar: 520,
    sunDir: [0.42, 0.86, 0.3],
    roadColor: 0x4a4a52,
    kerbA: 0xcb0f13,
    kerbB: 0xf2f2f2,
  },

  scenery: {
    groundFar: 0x357a30,
    mounds: 24,
    moundColor: 0x2a6428,
    hills: 28,
    hillColor: 0x3f7a4a,
    hillColorAlt: 0x336343,
    hillHeight: [30, 78],
    hillRadius: 330,
    clouds: 16,
    cloudColor: 0xffffff,
  },
};

export default jungle01;
