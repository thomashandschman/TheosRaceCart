import { arches, line, scatter } from '../scatter';
import type { ItemPlacement, PropPlacement, TrackDef } from '../TrackDef';

/**
 * Level 2 — Wüsten-Canyon.
 *
 * The contrast with the jungle is deliberate: this one CLIMBS. The back half
 * runs along the top of a mesa eleven metres above the start straight, which
 * means the horizon keeps changing and a mega-mode flight has somewhere to fly
 * to. Corners are a shade tighter and the sand patches are wider, so drifting
 * stops being optional around the plateau.
 *
 * Same rule as everywhere else: a new world is one data file. Nothing outside
 * this folder knows the track exists.
 */

const CACTUS_TINTS = [0xffffff, 0xe4f0d8, 0xd0e4c0, 0xf4ffe8];
const ROCK_TINTS = [0xffffff, 0xffe8d0, 0xf0d4b4, 0xffd8b0, 0xe8c8a8];

function desertProps(): PropPlacement[] {
  return [
    ...scatter(0xdeadbee5, [
      // Low scrub right at the verge.
      {
        kinds: [
          { type: 'cactusBall', weight: 3, scale: [0.7, 1.5], tints: CACTUS_TINTS },
          { type: 'rock', weight: 3, scale: [0.6, 1.3], tints: ROCK_TINTS },
          { type: 'bush', weight: 1, scale: [0.6, 1.1], tints: [0xd8d0a0, 0xc8c090, 0xe0d8b0] },
        ],
        count: 115,
        u: [12, 30],
      },
      // Saguaros: the silhouette that says "desert" from a hundred metres out.
      {
        kinds: [
          { type: 'cactus', weight: 4, scale: [0.9, 1.9], tints: CACTUS_TINTS },
          { type: 'rock', weight: 2, scale: [1.0, 2.4], tints: ROCK_TINTS },
        ],
        count: 100,
        u: [22, 60],
        outwardBias: 0.35,
      },
      // Mesas and rock stacks further out, receding into the heat haze.
      {
        kinds: [
          { type: 'boulder', weight: 4, scale: [0.9, 2.4], tints: ROCK_TINTS },
          { type: 'cactus', weight: 2, scale: [1.2, 2.2], tints: CACTUS_TINTS },
          { type: 'stoneRing', weight: 1, scale: [1.0, 2.0], tints: ROCK_TINTS },
        ],
        count: 110,
        u: [55, 150],
        outwardBias: 0.55,
      },
      {
        kinds: [{ type: 'boulder', scale: [1.6, 3.4], tints: ROCK_TINTS }],
        count: 50,
        u: [150, 280],
        outwardBias: 0.7,
      },
      {
        kinds: [{ type: 'balloon', scale: [1.0, 1.6], tints: [0xffffff, 0xffe0c0] }],
        count: 5,
        u: [80, 180],
      },
    ]),

    // Totems marking the two big corner entries, so a kid has a braking point.
    ...line('totem', [0.29, 0.31, 0.66, 0.68], 13, { scale: 1.3 }),
    ...arches([0.07, 0.3, 0.52, 0.78]),
  ];
}

function itemLayout(): ItemPlacement[] {
  const out: ItemPlacement[] = [];
  for (const s of [0.3, 0.42, 0.55, 0.68, 0.82, 0.95]) {
    for (const u of [-4.2, 0, 4.2]) out.push({ kind: 'box', s, u });
  }
  out.push({ kind: 'megaStar', s: 0.5, u: 5.6 });
  out.push({ kind: 'megaStar', s: 0.88, u: -5.6 });
  return out;
}

const desert02: TrackDef = {
  id: 'desert02',
  nameDe: 'Wüsten-Canyon',
  emoji: '🌵',
  blurbDe: 'Hoch auf die Mesa und wieder runter. Enger, sandiger, mit viel Aussicht.',
  theme: 'desert',
  order: 2,

  // Convex loop on purpose: no inward dents, so the spline projection can never
  // jump to the wrong side of the track. It climbs 11 m onto the plateau and
  // comes back down the long left-hand side.
  centerline: [
    // Dead-straight start: five collinear points, grid + finish + big ramp all
    // inside the interior stretch.
    [-200, 0, -160],
    [-120, 0, -160],
    [-40, 0, -160],
    [40, 0, -160],
    [120, 0, -160],
    [190, 0, -155],
    // Right-hander climbing the canyon wall.
    [245, 2.5, -105],
    [268, 6, -30],
    [255, 9, 45],
    // Plateau.
    [205, 11, 105],
    [130, 11, 145],
    [45, 10, 158],
    // Long descent back to the straight.
    [-40, 7, 145],
    [-120, 4, 115],
    [-185, 2, 65],
    [-222, 0.5, 0],
    [-230, 0, -70],
    [-220, 0, -125],
  ],

  widthDefault: 15,
  widthAt: [
    { s: 0.0, width: 16 },
    { s: 0.24, width: 16 },
    { s: 0.36, width: 13 }, // the climb: tighter, so the mesa feels earned
    { s: 0.52, width: 14 },
    { s: 0.68, width: 12 }, // fastest corner on the track, deliberately narrow
    { s: 0.84, width: 15 },
  ],

  bankingAt: [
    { s: 0.33, deg: 9 },
    { s: 0.5, deg: 6 },
    { s: 0.68, deg: 10 },
    { s: 0.88, deg: 6 },
  ],

  surfaces: [
    // Blown sand across the plateau exit — the corner that teaches drifting.
    { s0: 0.55, s1: 0.6, type: 'sand' },
    { s0: 0.72, s1: 0.755, type: 'sand' },
    { s0: 0.19, s1: 0.208, type: 'boost' },
  ],

  startGrid: [
    { s: 0.072, u: -3.4 },
    { s: 0.072, u: 3.4 },
    { s: 0.088, u: -3.4 },
    { s: 0.088, u: 3.4 },
  ],
  finishS: 0.105,
  checkpointCount: 8,

  ramps: [
    { kind: 'static', s: 0.12, u: 0, size: [17, 4.4, 13], big: true },
    { kind: 'static', s: 0.4, u: 4.2, size: [10, 2.2, 7] },
    { kind: 'static', s: 0.61, u: -4.2, size: [10, 2.2, 7] },
    { kind: 'static', s: 0.9, u: 0, size: [12, 2.8, 9] },
    { kind: 'moving', s: 0.76, u: 0, size: [13, 3.2, 11], phase: 1.2, period: 6.8 },
  ],

  props: desertProps(),
  items: itemLayout(),

  ambient: {
    sky: 0xf2c98a,
    ground: 0xd8ac6a,
    fogColor: 0xf6d9a8,
    fogNear: 170,
    fogFar: 560,
    sunDir: [0.55, 0.72, -0.2],
    sunIntensity: 1.25,
    roadColor: 0x5a5148,
    kerbA: 0xcb0f13,
    kerbB: 0xf7e6c8,
  },

  scenery: {
    groundFar: 0xd9ae6d,
    mounds: 20,
    moundColor: 0xc79a5c,
    hills: 30,
    hillColor: 0xc07a48,
    hillColorAlt: 0x9c5f3c,
    hillHeight: [40, 96],
    hillRadius: 350,
    clouds: 7,
    cloudColor: 0xfff2e0,
  },
};

export default desert02;
